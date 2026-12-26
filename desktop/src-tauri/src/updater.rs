use crate::store::get_data_dir;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::process::Command;
use std::time::Duration;
use tauri::Emitter;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/pengyuyan29/yejian/releases?per_page=15";
const GITHUB_RELEASES_WEB: &str = "https://github.com/pengyuyan29/yejian/releases";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateInfo {
    #[serde(rename = "hasUpdate")]
    pub has_update: bool,
    pub current: String,
    pub latest: String,
    pub tag: String,
    pub title: String,
    pub notes: String,
    #[serde(rename = "downloadUrl")]
    pub download_url: String,
    #[serde(rename = "assetName")]
    pub asset_name: String,
    #[serde(rename = "assetSize")]
    pub asset_size: u64,
    pub sha256: String,
    #[serde(rename = "releaseUrl")]
    pub release_url: String,
    #[serde(rename = "publishedAt")]
    pub published_at: String,
}

fn parse_semver(raw: &str) -> (u64, u64, u64) {
    let stripped = raw
        .trim()
        .trim_start_matches("desktop-v")
        .trim_start_matches("desktop-")
        .trim_start_matches('v')
        .trim_start_matches('V');
    let main = stripped.split('-').next().unwrap_or(stripped);
    let mut parts = main.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
    let major = parts.next().unwrap_or(0);
    let minor = parts.next().unwrap_or(0);
    let patch = parts.next().unwrap_or(0);
    (major, minor, patch)
}

fn clean_version_str(raw: &str) -> String {
    let (a, b, c) = parse_semver(raw);
    format!("{a}.{b}.{c}")
}

fn is_newer(remote: &str, local: &str) -> bool {
    parse_semver(remote) > parse_semver(local)
}

fn pick_windows_asset(assets: &[Value]) -> Option<&Value> {
    // Priority 1: NSIS setup installer (.exe with Setup or 安装包)
    if let Some(a) = assets.iter().find(|a| {
        let name = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let lower = name.to_ascii_lowercase();
        lower.ends_with(".exe")
            && (lower.contains("setup") || name.contains("安装包") || lower.contains("installer"))
    }) {
        return Some(a);
    }
    // Priority 2: any .exe asset
    if let Some(a) = assets.iter().find(|a| {
        let name = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
        name.to_ascii_lowercase().ends_with(".exe")
    }) {
        return Some(a);
    }
    None
}

async fn fetch_expected_sha256(client: &reqwest::Client, assets: &[Value], asset_name: &str) -> String {
    let Some(sums_url) = assets
        .iter()
        .find(|a| {
            let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
            n.eq_ignore_ascii_case("SHA256SUMS.txt")
        })
        .and_then(|a| a.get("browser_download_url"))
        .and_then(|v| v.as_str())
    else {
        return String::new();
    };

    let Ok(resp) = client.get(sums_url).send().await else {
        return String::new();
    };
    if !resp.status().is_success() {
        return String::new();
    }
    let Ok(text) = resp.text().await else {
        return String::new();
    };
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else { continue };
        let Some(fname) = parts.next() else { continue };
        let clean_name = fname.trim_start_matches('*');
        if clean_name.eq_ignore_ascii_case(asset_name) && hash.len() == 64 {
            return hash.to_ascii_lowercase();
        }
    }
    String::new()
}

pub async fn check_github_update() -> Result<UpdateInfo, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent(format!("yejian-desktop/{APP_VERSION}"))
        .build()
        .map_err(|e| format!("网络初始化失败: {e}"))?;

    let resp = client
        .get(GITHUB_RELEASES_API)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("无法连接 GitHub 检查更新: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub 返回状态码 {}", resp.status().as_u16()));
    }

    let releases: Vec<Value> = resp
        .json()
        .await
        .map_err(|e| format!("解析 GitHub 版本信息失败: {e}"))?;

    let mut best: Option<(&Value, &Value, String)> = None;
    for rel in &releases {
        if rel.get("draft").and_then(|v| v.as_bool()).unwrap_or(false) {
            continue;
        }
        let Some(assets) = rel.get("assets").and_then(|v| v.as_array()) else {
            continue;
        };
        let Some(asset) = pick_windows_asset(assets) else {
            continue;
        };
        let tag = rel.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
        if tag.is_empty() {
            continue;
        }
        let ver = clean_version_str(tag);
        let replace = match &best {
            None => true,
            Some((_, _, best_ver)) => is_newer(&ver, best_ver),
        };
        if replace {
            best = Some((rel, asset, ver));
        }
    }

    let Some((rel, asset, latest_ver)) = best else {
        return Ok(UpdateInfo {
            has_update: false,
            current: APP_VERSION.to_string(),
            latest: APP_VERSION.to_string(),
            tag: format!("desktop-v{APP_VERSION}"),
            title: format!("页间 v{APP_VERSION}"),
            notes: String::new(),
            download_url: String::new(),
            asset_name: String::new(),
            asset_size: 0,
            sha256: String::new(),
            release_url: GITHUB_RELEASES_WEB.to_string(),
            published_at: String::new(),
        });
    };

    let tag = rel.get("tag_name").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let title = rel
        .get("name")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or(&tag)
        .to_string();
    let notes = rel.get("body").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let release_url = rel
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or(GITHUB_RELEASES_WEB)
        .to_string();
    let published_at = rel
        .get("published_at")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let asset_name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("Yejian-Setup.exe").to_string();
    let download_url = asset
        .get("browser_download_url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let asset_size = asset.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
    let assets_arr = rel.get("assets").and_then(|v| v.as_array()).map(|a| a.as_slice()).unwrap_or(&[]);
    let sha256 = fetch_expected_sha256(&client, assets_arr, &asset_name).await;

    Ok(UpdateInfo {
        has_update: is_newer(&latest_ver, APP_VERSION),
        current: APP_VERSION.to_string(),
        latest: latest_ver,
        tag,
        title,
        notes,
        download_url,
        asset_name,
        asset_size,
        sha256,
        release_url,
        published_at,
    })
}

fn emit_progress(app: &tauri::AppHandle, pct: u32, text: &str, failed: bool) {
    let _ = app.emit(
        "yejian-update-progress",
        json!({ "pct": pct, "text": text, "failed": failed }),
    );
}

pub async fn download_and_launch_update(app: tauri::AppHandle, info: UpdateInfo) -> Result<Value, String> {
    if info.download_url.is_empty() {
        let msg = "未找到安装包下载地址，请前往 GitHub Releases 手动下载。";
        emit_progress(&app, 0, msg, true);
        return Err(msg.to_string());
    }

    emit_progress(&app, 2, "正在连接 GitHub 下载安装包…", false);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(300))
        .user_agent(format!("yejian-desktop/{APP_VERSION}"))
        .build()
        .map_err(|e| format!("初始化下载客户端失败: {e}"))?;

    let mut resp = client
        .get(&info.download_url)
        .send()
        .await
        .map_err(|e| {
            let m = format!("下载失败，请检查网络连接: {e}");
            emit_progress(&app, 0, &m, true);
            m
        })?;

    if !resp.status().is_success() {
        let m = format!("下载失败（HTTP {}）", resp.status().as_u16());
        emit_progress(&app, 0, &m, true);
        return Err(m);
    }

    let total = resp.content_length().unwrap_or(info.asset_size);
    // Portable updates dir inside <exe_dir>/data/updates — never writes to C:\!
    let updates_dir = get_data_dir().join("updates");
    fs::create_dir_all(&updates_dir).map_err(|e| {
        let m = format!("创建更新目录失败: {e}");
        emit_progress(&app, 0, &m, true);
        m
    })?;

    let safe_name: String = info
        .asset_name
        .chars()
        .filter(|c| !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let final_name = if safe_name.is_empty() {
        format!("Yejian-Desktop-{}-Setup.exe", info.latest)
    } else {
        safe_name
    };
    let dest_path = updates_dir.join(&final_name);
    let tmp_path = dest_path.with_extension("download");

    let mut file = fs::File::create(&tmp_path).map_err(|e| {
        let m = format!("创建临时安装包失败: {e}");
        emit_progress(&app, 0, &m, true);
        m
    })?;

    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();
    let mut last_pct: u32 = 2;

    while let Some(chunk) = resp.chunk().await.map_err(|e| {
        let m = format!("下载中断: {e}");
        emit_progress(&app, 0, &m, true);
        m
    })? {
        file.write_all(&chunk).map_err(|e| {
            let m = format!("写入安装包失败: {e}");
            emit_progress(&app, 0, &m, true);
            m
        })?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;
        if total > 0 {
            let pct = ((downloaded * 96) / total).clamp(2, 96) as u32;
            if pct >= last_pct + 2 || pct == 96 {
                last_pct = pct;
                let mb_done = downloaded as f64 / (1024.0 * 1024.0);
                let mb_total = total as f64 / (1024.0 * 1024.0);
                emit_progress(
                    &app,
                    pct,
                    &format!("正在从 GitHub 下载… {mb_done:.1} / {mb_total:.1} MB"),
                    false,
                );
            }
        }
    }
    drop(file);

    let actual_sha: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if !info.sha256.is_empty() && actual_sha != info.sha256.to_ascii_lowercase() {
        let _ = fs::remove_file(&tmp_path);
        let m = "安装包 SHA-256 校验未通过，已终止安装。";
        emit_progress(&app, 0, m, true);
        return Err(m.to_string());
    }

    if dest_path.exists() {
        let _ = fs::remove_file(&dest_path);
    }
    fs::rename(&tmp_path, &dest_path).map_err(|e| {
        let m = format!("保存安装包失败: {e}");
        emit_progress(&app, 0, &m, true);
        m
    })?;

    emit_progress(&app, 100, "下载与校验完成，正在启动安装程序…", false);

    let mut cmd = Command::new(&dest_path);
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            // NSIS supports /D=TARGETDIR as the last unquoted argument
            cmd.arg(format!("/D={}", dir.to_string_lossy()));
        }
    }
    cmd.spawn().map_err(|e| {
        let m = format!("无法启动安装程序（可手动打开 {}）: {e}", dest_path.display());
        emit_progress(&app, 0, &m, true);
        m
    })?;

    // Exit current instance shortly after launching installer so Windows allows in-place overwrite
    let app_to_exit = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(600));
        app_to_exit.exit(0);
    });

    Ok(json!({
        "ok": true,
        "path": dest_path.to_string_lossy().to_string(),
        "sha256": actual_sha
    }))
}
