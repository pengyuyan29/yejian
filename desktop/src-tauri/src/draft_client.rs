use crate::assets::{OFFLINE_LIBRARY_JSON, OFFLINE_RESOURCES_JSON};
use crate::store::ensure_dirs;
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use rand::RngCore;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::env;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

const SYNC_HOST: &str = "https://editer.660304.xyz";
const RELEASES_HOST: &str = "https://editer.660304.xyz/releases/";

pub struct DraftClient {
    key_file: PathBuf,
    http: reqwest::Client,
}

impl DraftClient {
    pub fn new() -> Self {
        let (root, _, _, _) = ensure_dirs();
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(60))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            key_file: root.join("draft-connection.json"),
            http,
        }
    }

    pub fn paired(&self) -> bool {
        fs::read_to_string(&self.key_file)
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .and_then(|v| v.get("data").and_then(|d| d.as_str()).map(|x| !x.is_empty()))
            .unwrap_or(false)
    }

    fn machine_key() -> [u8; 32] {
        let host = env::var("COMPUTERNAME")
            .or_else(|_| env::var("HOSTNAME"))
            .unwrap_or_else(|_| "win".into());
        let user = env::var("USERNAME")
            .or_else(|_| env::var("USER"))
            .unwrap_or_else(|_| "user".into());
        let mut h = Sha256::new();
        h.update(format!("{host}:{user}:yejian-desktop-v1").as_bytes());
        let out = h.finalize();
        let mut key = [0u8; 32];
        key.copy_from_slice(&out);
        key
    }

    fn save_key(&self, val: &str) -> Result<(), String> {
        let cipher = Aes256Gcm::new_from_slice(&Self::machine_key()).map_err(|e| e.to_string())?;
        let mut iv = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut iv);
        let nonce = Nonce::from_slice(&iv);
        let ct = cipher.encrypt(nonce, val.as_bytes()).map_err(|e| e.to_string())?;
        let mut raw = Vec::with_capacity(12 + ct.len());
        raw.extend_from_slice(&iv);
        raw.extend_from_slice(&ct);
        let payload = json!({ "mode": "gcm-native", "data": B64.encode(raw) });
        fs::write(&self.key_file, serde_json::to_string_pretty(&payload).unwrap())
            .map_err(|e| e.to_string())
    }

    fn read_key(&self) -> Result<String, String> {
        let raw_json = fs::read_to_string(&self.key_file).map_err(|e| e.to_string())?;
        let parsed: Value = serde_json::from_str(&raw_json).map_err(|e| e.to_string())?;
        let b64 = parsed.get("data").and_then(|v| v.as_str()).ok_or("missing key data")?;
        let bytes = B64.decode(b64).map_err(|e| e.to_string())?;
        if bytes.len() < 29 {
            return Err("corrupted key".into());
        }
        let cipher = Aes256Gcm::new_from_slice(&Self::machine_key()).map_err(|e| e.to_string())?;
        let nonce = Nonce::from_slice(&bytes[..12]);
        let pt = cipher.decrypt(nonce, &bytes[12..]).map_err(|_| "decrypt failed".to_string())?;
        String::from_utf8(pt).map_err(|e| e.to_string())
    }

    async fn request(&self, key: &str, article: Option<&str>) -> Value {
        let endpoint = if article.is_none() { "/v1/check" } else { "/v1/drafts" };
        let url = format!("{SYNC_HOST}{endpoint}");
        let req = if let Some(body) = article {
            if body.len() > 16_777_216 {
                return json!({ "error": "图文超过 16 MB，请减少图片。" });
            }
            self.http
                .post(&url)
                .timeout(Duration::from_secs(310))
                .header("Authorization", format!("Bearer {key}"))
                .header("Content-Type", "application/json")
                .body(body.to_string())
        } else {
            self.http.get(&url).header("Authorization", format!("Bearer {key}"))
        };

        match req.send().await {
            Ok(resp) => {
                let code = resp.status().as_u16();
                let parsed = resp.json::<Value>().await.ok();
                if code != 200 {
                    let fallback = match code {
                        401 => "请核对连接码",
                        413 => "图文过大，请减少图片",
                        _ => "请检查反向代理和服务状态，提交后请先查看微信草稿箱",
                    };
                    let msg = parsed
                        .as_ref()
                        .and_then(|v| v.get("error").and_then(|e| e.as_str()))
                        .filter(|s| !s.is_empty())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("HTTP {code} · {fallback}"));
                    return json!({ "error": msg });
                }
                parsed.unwrap_or_else(|| json!({ "error": "响应格式不正确，请检查服务器配置。" }))
            }
            Err(_) => {
                let msg = if article.is_some() {
                    "连接中断，请先核对微信草稿箱，避免重复创建。"
                } else {
                    "无法连接，请检查网络及服务器配置。"
                };
                json!({ "error": msg })
            }
        }
    }

    pub async fn execute(&self, action: &str, input: &str) -> Value {
        match action {
            "clear" => {
                let _ = fs::remove_file(&self.key_file);
                json!({ "cleared": true })
            }
            "check" => {
                let key = if input.trim().is_empty() && self.paired() {
                    match self.read_key() {
                        Ok(k) => k,
                        Err(_) => return json!({ "error": "无法读取本机连接设置，请重新输入连接码。" }),
                    }
                } else {
                    input.trim().to_string()
                };
                let valid = key.len() >= 32
                    && key.len() <= 128
                    && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
                if !valid {
                    return json!({ "error": "请输入服务器生成的连接码。" });
                }
                let reply = self.request(&key, None).await;
                if reply.get("count").and_then(|v| v.as_i64()).unwrap_or(-1) >= 0 && reply.get("error").is_none() {
                    let _ = self.save_key(&key);
                    reply
                } else if reply.get("error").is_some() {
                    reply
                } else {
                    json!({ "error": "未能验证草稿读取权限。" })
                }
            }
            "send" => {
                let Ok(key) = self.read_key() else {
                    return json!({ "error": "无法读取本机连接设置，请重新输入连接码。" });
                };
                let reply = self.request(&key, Some(input)).await;
                if reply.get("error").is_some()
                    || reply.get("media_id").and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false)
                {
                    reply
                } else {
                    json!({ "error": "没有收到草稿编号，请到微信后台核对。" })
                }
            }
            _ => json!({ "error": "无法识别的操作" }),
        }
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

pub async fn fetch_resource_pack_js(local_version: i64, manual: bool) -> Option<String> {
    let (_, _, art_dir, _) = ensure_dirs();
    if let Ok(client) = reqwest::Client::builder().timeout(Duration::from_secs(10)).build() {
        if let Ok(resp) = client.get(format!("{RELEASES_HOST}resources.json")).send().await {
            if resp.status().is_success() {
                if let Ok(meta) = resp.json::<Value>().await {
                    let ver = meta.get("version").and_then(|v| v.as_i64()).unwrap_or(0);
                    if ver > local_version {
                        if let (Some(expected), Ok(pack_resp)) = (
                            meta.get("sha256").and_then(|v| v.as_str()),
                            client.get(format!("{RELEASES_HOST}library-{ver}.json")).send().await,
                        ) {
                            if let Ok(bytes) = pack_resp.bytes().await {
                                if sha256_hex(&bytes) == expected {
                                    if let Ok(raw) = String::from_utf8(bytes.to_vec()) {
                                        if let Ok(pack) = serde_json::from_str::<Value>(&raw) {
                                            if let Some(assets) = pack.get("assets").and_then(|a| a.as_array()) {
                                                for item in assets {
                                                    let Some(name) = item.get("file").and_then(|v| v.as_str()) else { continue };
                                                    let Some(hash) = item.get("sha256").and_then(|v| v.as_str()) else { continue };
                                                    let dest = art_dir.join(name);
                                                    if dest.is_file() && fs::read(&dest).map(|b| sha256_hex(&b) == hash).unwrap_or(false) {
                                                        continue;
                                                    }
                                                    if let Ok(r) = client.get(format!("{RELEASES_HOST}art/{name}")).send().await {
                                                        if let Ok(b) = r.bytes().await {
                                                            if sha256_hex(&b) == hash {
                                                                let _ = fs::write(&dest, &b);
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                            return Some(format!(
                                                "window.loadPack && loadPack({}, {})",
                                                serde_json::to_string(&raw).unwrap(),
                                                manual
                                            ));
                                        }
                                    }
                                }
                            }
                        }
                    } else if manual {
                        return Some("window.notify && notify(\"模板和组件已是最新版本\")".into());
                    }
                }
            }
        }
    }

    if let Ok(meta) = serde_json::from_str::<Value>(OFFLINE_RESOURCES_JSON) {
        let ver = meta.get("version").and_then(|v| v.as_i64()).unwrap_or(0);
        if ver > local_version {
            return Some(format!(
                "window.loadPack && loadPack({}, {})",
                serde_json::to_string(OFFLINE_LIBRARY_JSON).unwrap(),
                manual
            ));
        }
    }

    if manual {
        Some("window.notify && notify(\"模板和组件已是本地最新版本\")".into())
    } else {
        None
    }
}
