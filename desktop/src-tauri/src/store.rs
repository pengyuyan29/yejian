use crate::assets::catalog_meta;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

pub const DEFAULT_PORT: u16 = 28491;

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn uid() -> String {
    let u = Uuid::new_v4().simple().to_string();
    format!("{}{}", now_ms(), &u[..8])
}

pub fn get_port() -> u16 {
    env::var("YEJIAN_DESKTOP_PORT")
        .ok()
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(DEFAULT_PORT)
}

/// Portable data directory next to the executable (`<exe_dir>/data/`).
/// Never dumps dotfiles into `C:\Users\<user>\`.
pub fn get_data_dir() -> PathBuf {
    if let Ok(custom) = env::var("YEJIAN_DATA_DIR") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom);
        }
    }
    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            return dir.join("data");
        }
    }
    PathBuf::from("data")
}

pub fn get_articles_dir() -> PathBuf {
    let root = get_data_dir();
    if env::var("YEJIAN_DATA_DIR")
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
    {
        return root.join("articles");
    }
    let custom = crate::prefs::read_prefs().articles_dir;
    let trimmed = custom.trim();
    if !trimmed.is_empty() {
        PathBuf::from(trimmed)
    } else {
        root.join("articles")
    }
}

pub fn ensure_dirs() -> (PathBuf, PathBuf, PathBuf, PathBuf) {
    let root = get_data_dir();
    let articles = get_articles_dir();
    let art = root.join("art");
    let _ = fs::create_dir_all(&articles);
    let _ = fs::create_dir_all(&art);
    let state_path = root.join("state.json");
    (root, articles, art, state_path)
}

pub fn migrate_articles_dir(new_dir_raw: &str, migrate_existing: bool) -> Result<(String, usize), String> {
    let old_dir = get_articles_dir();
    let trimmed = new_dir_raw.trim();
    let target = if trimmed.is_empty() {
        get_data_dir().join("articles")
    } else {
        PathBuf::from(trimmed)
    };
    fs::create_dir_all(&target).map_err(|e| format!("无法创建目标文章库目录: {e}"))?;

    let mut copied = 0usize;
    if migrate_existing && old_dir != target && old_dir.is_dir() {
        if let Ok(rd) = fs::read_dir(&old_dir) {
            for ent in rd.flatten() {
                let p = ent.path();
                if p.extension().and_then(|e| e.to_str()) != Some("json") {
                    continue;
                }
                if let Some(fname) = p.file_name() {
                    let dest = target.join(fname);
                    if !dest.exists() {
                        if fs::copy(&p, &dest).is_ok() {
                            copied += 1;
                        }
                    }
                }
            }
        }
    }

    let mut p = crate::prefs::read_prefs();
    p.articles_dir = if trimmed.is_empty() {
        String::new()
    } else {
        target.to_string_lossy().to_string()
    };
    crate::prefs::write_prefs(&p)?;
    Ok((target.to_string_lossy().to_string(), copied))
}

fn atomic_write(path: &Path, text: &str) -> Result<(), String> {
    let tmp = path.with_extension(format!("{}.{}.tmp", std::process::id(), now_ms()));
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    if fs::rename(&tmp, path).is_err() {
        fs::write(path, text).map_err(|e| e.to_string())?;
        let _ = fs::remove_file(&tmp);
    }
    Ok(())
}

pub fn safe_id(raw: &str) -> Result<String, String> {
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if clean.is_empty() {
        Err("无效的文章 ID".to_string())
    } else {
        Ok(clean)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpLogEntry {
    pub id: String,
    pub time: i64,
    pub tool: String,
    pub ok: bool,
    pub summary: String,
    #[serde(rename = "articleId", default)]
    pub article_id: String,
    #[serde(default)]
    pub client: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpClientSession {
    pub id: String,
    pub name: String,
    #[serde(rename = "rawName", default)]
    pub raw_name: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub transport: String,
    #[serde(rename = "connectedAt", default)]
    pub connected_at: i64,
    #[serde(rename = "lastSeenAt", default)]
    pub last_seen_at: i64,
    #[serde(default)]
    pub active: bool,
    #[serde(default)]
    pub pid: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct StoreState {
    #[serde(rename = "activeDocId", default)]
    pub active_doc_id: String,
    #[serde(default)]
    pub revision: u64,
    #[serde(rename = "mcpLogs", default)]
    pub mcp_logs: Vec<McpLogEntry>,
    #[serde(rename = "mcpClients", default)]
    pub mcp_clients: Vec<McpClientSession>,
    #[serde(rename = "updatedAt", default)]
    pub updated_at: i64,
}

pub fn read_state() -> StoreState {
    let (_, _, _, state_path) = ensure_dirs();
    if let Ok(raw) = fs::read_to_string(&state_path) {
        if let Ok(st) = serde_json::from_str::<StoreState>(&raw) {
            return st;
        }
    }
    StoreState::default()
}

pub fn write_state<F: FnOnce(&mut StoreState)>(mutate: F) -> StoreState {
    let (_, _, _, state_path) = ensure_dirs();
    let mut st = read_state();
    mutate(&mut st);
    st.revision += 1;
    st.updated_at = now_ms();
    if st.mcp_logs.len() > 60 {
        st.mcp_logs.truncate(60);
    }
    if let Ok(text) = serde_json::to_string_pretty(&st) {
        let _ = atomic_write(&state_path, &text);
    }
    st
}

pub fn make_block(kind: &str, variant: i64, text: Option<&str>, src: Option<&str>) -> Value {
    let is_title = kind == "title";
    let is_grid = kind == "grid";
    let is_table = kind == "table";
    let default_text = match kind {
        "title" => "小节标题",
        "text" => "在这里输入正文",
        "quote" => "在这里写下一句话",
        "grid" => "双击编辑文字或替换图片。",
        _ => "",
    };
    let align = if (is_title && variant >= 2) || (kind == "quote" && variant == 2) {
        "center"
    } else {
        "left"
    };
    let mut obj = json!({
        "id": uid(),
        "kind": kind,
        "variant": variant,
        "text": text.unwrap_or(default_text),
        "other": if is_grid && variant == 2 { "右栏文字" } else { "" },
        "src": src.unwrap_or("coast.svg"),
        "src2": "coast.svg",
        "size": if is_title { 20 } else if is_grid || is_table { 14 } else { 16 },
        "space": 18,
        "leading": if is_title { 1.5 } else if is_table { 1.6 } else { 1.85 },
        "spacing": if is_table { 0 } else { 1 },
        "align": align,
        "bold": is_title,
        "italic": false,
        "under": false,
        "number": "01",
        "color": "",
        "radius": if kind == "image" && variant == 1 { 16 } else if kind == "image" && variant == 3 { 10 } else { 0 },
        "width": 100
    });
    if is_table {
        obj["rows"] = json!([
            ["表头 1", "表头 2", "表头 3"],
            ["内容 1-1", "内容 1-2", "内容 1-3"],
            ["内容 2-1", "内容 2-2", "内容 2-3"]
        ]);
    }
    obj
}

pub fn default_sample_doc() -> Value {
    json!({
        "id": uid(),
        "title": "沿着海岸，走进蓝色夏天",
        "theme": "#2d658a",
        "updated": now_ms(),
        "blocks": [
            make_block("image", 0, None, Some("coast.svg")),
            make_block("title", 0, Some("去海边，等一阵风"), None),
            make_block("text", 0, Some("清晨的海岸还没有醒来。沿着小径一直往前走，白色的灯塔从树梢后探出头，风穿过草坡，把海浪的声音送到脚边。"), None),
            make_block("quote", 0, Some("把时间交给潮汐，把脚步留给自己。"), None),
            make_block("line", 0, Some(""), None),
            {
                "id": uid(), "kind": "title", "variant": 0, "text": "留住这一刻", "other": "",
                "src": "coast.svg", "src2": "coast.svg", "size": 20, "space": 18, "leading": 1.5,
                "spacing": 1, "align": "left", "bold": true, "italic": false, "under": false,
                "number": "02", "color": "", "radius": 0, "width": 100
            },
            make_block("text", 0, Some("翻开相册，选一张喜欢的照片，为这一天留下自己的注脚。"), None)
        ]
    })
}

pub fn list_articles() -> Vec<Value> {
    let (_, articles_dir, _, _) = ensure_dirs();
    let mut docs = Vec::new();
    if let Ok(rd) = fs::read_dir(&articles_dir) {
        for ent in rd.flatten() {
            let p = ent.path();
            if p.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Ok(raw) = fs::read_to_string(&p) {
                if let Ok(val) = serde_json::from_str::<Value>(&raw) {
                    if val.get("id").and_then(|v| v.as_str()).is_some()
                        && val.get("blocks").and_then(|v| v.as_array()).is_some()
                    {
                        docs.push(val);
                    }
                }
            }
        }
    }
    docs.sort_by(|a, b| {
        let ua = a.get("updated").and_then(|v| v.as_i64()).unwrap_or(0);
        let ub = b.get("updated").and_then(|v| v.as_i64()).unwrap_or(0);
        ub.cmp(&ua)
    });
    docs
}

pub fn list_article_metas() -> Vec<Value> {
    let (_, articles_dir, _, _) = ensure_dirs();
    let mut metas = Vec::new();
    if let Ok(rd) = fs::read_dir(&articles_dir) {
        for ent in rd.flatten() {
            let p = ent.path();
            if p.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Ok(raw) = fs::read_to_string(&p) {
                if let Ok(val) = serde_json::from_str::<Value>(&raw) {
                    if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                        if val.get("blocks").and_then(|v| v.as_array()).is_some() {
                            metas.push(json!({
                                "id": id,
                                "updated": val.get("updated").and_then(|v| v.as_i64()).unwrap_or(0),
                                "title": val.get("title").and_then(|v| v.as_str()).unwrap_or(""),
                                "category": val.get("category").and_then(|v| v.as_str()).unwrap_or(""),
                                "uploaded": val.get("uploaded").and_then(|v| v.as_bool()).unwrap_or(false),
                                "uploadedAt": val.get("uploadedAt").and_then(|v| v.as_i64()).unwrap_or(0),
                            }));
                        }
                    }
                }
            }
        }
    }
    metas.sort_by(|a, b| {
        let ua = a.get("updated").and_then(|v| v.as_i64()).unwrap_or(0);
        let ub = b.get("updated").and_then(|v| v.as_i64()).unwrap_or(0);
        ub.cmp(&ua)
    });
    metas
}

pub fn ensure_initial_article_metas() -> Vec<Value> {
    let mut metas = list_article_metas();
    if metas.is_empty() {
        let sample = default_sample_doc();
        if let Ok(saved) = save_article(sample, true) {
            metas.push(json!({
                "id": saved.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                "updated": saved.get("updated").and_then(|v| v.as_i64()).unwrap_or(0),
                "title": saved.get("title").and_then(|v| v.as_str()).unwrap_or(""),
                "category": saved.get("category").and_then(|v| v.as_str()).unwrap_or(""),
                "uploaded": saved.get("uploaded").and_then(|v| v.as_bool()).unwrap_or(false),
                "uploadedAt": saved.get("uploadedAt").and_then(|v| v.as_i64()).unwrap_or(0),
            }));
        }
    }
    let st = read_state();
    let active_exists = !st.active_doc_id.is_empty()
        && metas
            .iter()
            .any(|d| d.get("id").and_then(|v| v.as_str()) == Some(st.active_doc_id.as_str()));
    if !active_exists {
        if let Some(first_id) = metas.first().and_then(|d| d.get("id")).and_then(|v| v.as_str()) {
            write_state(|s| s.active_doc_id = first_id.to_string());
        }
    }
    metas
}

pub fn ensure_initial_articles() -> Vec<Value> {
    let mut docs = list_articles();
    if docs.is_empty() {
        let sample = default_sample_doc();
        if let Ok(saved) = save_article(sample, true) {
            docs.push(saved);
        }
    }
    let st = read_state();
    let active_exists = !st.active_doc_id.is_empty()
        && docs
            .iter()
            .any(|d| d.get("id").and_then(|v| v.as_str()) == Some(st.active_doc_id.as_str()));
    if !active_exists {
        if let Some(first_id) = docs.first().and_then(|d| d.get("id")).and_then(|v| v.as_str()) {
            write_state(|s| s.active_doc_id = first_id.to_string());
        }
    }
    docs
}

pub fn get_article(id: &str) -> Option<Value> {
    let clean = safe_id(id).ok()?;
    let (_, articles_dir, _, _) = ensure_dirs();
    let p = articles_dir.join(format!("{clean}.json"));
    let raw = fs::read_to_string(p).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn get_active_article() -> Value {
    let docs = ensure_initial_articles();
    let st = read_state();
    docs.iter()
        .find(|d| d.get("id").and_then(|v| v.as_str()) == Some(st.active_doc_id.as_str()))
        .cloned()
        .unwrap_or_else(|| docs.into_iter().next().unwrap_or_else(default_sample_doc))
}

pub fn save_article(mut doc: Value, set_active: bool) -> Result<Value, String> {
    let (_, articles_dir, _, _) = ensure_dirs();
    let id = doc
        .get("id")
        .and_then(|v| v.as_str())
        .map(safe_id)
        .transpose()?
        .unwrap_or_else(uid);
    let obj = doc.as_object_mut().ok_or("文章数据格式错误")?;
    obj.insert("id".into(), Value::String(id.clone()));
    if !obj.contains_key("title") {
        obj.insert("title".into(), Value::String(String::new()));
    }
    if !obj.contains_key("theme") {
        obj.insert("theme".into(), Value::String("#2d5b94".into()));
    }
    let has_blocks = obj
        .get("blocks")
        .and_then(|b| b.as_array())
        .map(|a| !a.is_empty())
        .unwrap_or(false);
    if !has_blocks {
        obj.insert("blocks".into(), json!([make_block("text", 0, Some(""), None)]));
    }
    obj.insert("updated".into(), Value::Number(now_ms().into()));

    if let Some(catalog) = catalog_meta().get("catalog").and_then(|c| c.as_array()) {
        let mut refs = std::collections::HashSet::new();
        if let Some(s) = obj.get("skin").and_then(|v| v.as_str()) {
            refs.insert(s.to_string());
        }
        if let Some(arr) = obj.get("blocks").and_then(|b| b.as_array()) {
            for b in arr {
                if let Some(s) = b.get("skin").and_then(|v| v.as_str()) {
                    refs.insert(s.to_string());
                }
            }
        }
        if !refs.is_empty() {
            let saved: Vec<Value> = catalog
                .iter()
                .filter(|t| {
                    t.get("id")
                        .and_then(|v| v.as_str())
                        .map(|tid| refs.contains(tid))
                        .unwrap_or(false)
                })
                .cloned()
                .collect();
            if !saved.is_empty() {
                obj.insert("savedSkins".into(), Value::Array(saved));
            }
        }
    }

    let path = articles_dir.join(format!("{id}.json"));
    let text = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?;
    atomic_write(&path, &text)?;
    write_state(|s| {
        if set_active {
            s.active_doc_id = id.clone();
        }
    });
    Ok(doc)
}

pub fn set_active_article(id: &str) -> Result<Value, String> {
    let doc = get_article(id).ok_or_else(|| format!("未找到文章: {id}"))?;
    let clean = doc
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or(id)
        .to_string();
    write_state(|s| s.active_doc_id = clean);
    Ok(doc)
}

pub fn delete_article(id: &str) -> Result<bool, String> {
    let clean = safe_id(id)?;
    let (_, articles_dir, _, _) = ensure_dirs();
    let p = articles_dir.join(format!("{clean}.json"));
    if !p.exists() {
        return Ok(false);
    }
    fs::remove_file(&p).map_err(|e| e.to_string())?;
    let remaining = list_articles();
    write_state(|s| {
        if s.active_doc_id == clean {
            s.active_doc_id = remaining
                .first()
                .and_then(|d| d.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
        }
    });
    Ok(true)
}

#[allow(dead_code)]
pub fn append_mcp_log(tool: &str, ok: bool, summary: &str, article_id: &str) -> McpLogEntry {
    append_mcp_log_with_client(tool, ok, summary, article_id, "")
}

pub fn append_mcp_log_with_client(
    tool: &str,
    ok: bool,
    summary: &str,
    article_id: &str,
    client: &str,
) -> McpLogEntry {
    let entry = McpLogEntry {
        id: uid(),
        time: now_ms(),
        tool: tool.to_string(),
        ok,
        summary: summary.to_string(),
        article_id: article_id.to_string(),
        client: client.to_string(),
    };
    let cloned = entry.clone();
    write_state(|s| {
        s.mcp_logs.insert(0, cloned);
    });
    entry
}

pub fn record_mcp_client(
    session_id: &str,
    name: &str,
    raw_name: &str,
    version: &str,
    transport: &str,
    pid: u32,
) -> McpClientSession {
    let now = now_ms();
    let sess = McpClientSession {
        id: session_id.to_string(),
        name: name.to_string(),
        raw_name: raw_name.to_string(),
        version: version.to_string(),
        transport: transport.to_string(),
        connected_at: now,
        last_seen_at: now,
        active: true,
        pid,
    };
    let cloned = sess.clone();
    write_state(|s| {
        s.mcp_clients
            .retain(|c| c.id != session_id && !(c.transport == transport && c.name == name && !c.active));
        s.mcp_clients.insert(0, cloned);
        if s.mcp_clients.len() > 16 {
            s.mcp_clients.truncate(16);
        }
    });
    sess
}

pub fn touch_mcp_client(session_id: &str) {
    if session_id.is_empty() {
        return;
    }
    let now = now_ms();
    write_state(|s| {
        if let Some(c) = s.mcp_clients.iter_mut().find(|c| c.id == session_id) {
            c.last_seen_at = now;
            c.active = true;
        }
    });
}

pub fn disconnect_mcp_client(session_id: &str) {
    if session_id.is_empty() {
        return;
    }
    let now = now_ms();
    write_state(|s| {
        if let Some(c) = s.mcp_clients.iter_mut().find(|c| c.id == session_id) {
            c.active = false;
            c.last_seen_at = now;
        }
    });
}

pub fn list_mcp_clients() -> Vec<McpClientSession> {
    let st = read_state();
    let now = now_ms();
    // Mark HTTP sessions idle if no activity for 15 minutes; keep stdio active for 60 minutes unless closed
    st.mcp_clients
        .into_iter()
        .map(|mut c| {
            let age_ms = now.saturating_sub(c.last_seen_at);
            if c.active {
                let max_idle = if c.transport == "http" {
                    15 * 60 * 1000
                } else {
                    60 * 60 * 1000
                };
                if age_ms > max_idle {
                    c.active = false;
                }
            }
            c
        })
        .collect()
}

pub fn clear_mcp_logs() {
    write_state(|s| s.mcp_logs.clear());
}

pub fn has_photo(b: &Value) -> bool {
    let kind = b.get("kind").and_then(|v| v.as_str()).unwrap_or("");
    let variant = b.get("variant").and_then(|v| v.as_i64()).unwrap_or(0);
    kind == "image" || (kind == "grid" && variant != 2)
}

pub fn article_stats(d: &Value) -> Value {
    let title = d.get("title").and_then(|v| v.as_str()).unwrap_or("");
    let blocks = d
        .get("blocks")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut texts = vec![title.to_string()];
    let mut images = 0usize;
    let mut titles = 0usize;
    for b in &blocks {
        if b.get("kind").and_then(|v| v.as_str()) == Some("title") {
            titles += 1;
        }
        if has_photo(b) {
            let is_pair = b.get("kind").and_then(|v| v.as_str()) == Some("grid")
                && b.get("variant").and_then(|v| v.as_i64()) == Some(3);
            images += if is_pair { 2 } else { 1 };
        }
        if let Some(rows) = b.get("rows").and_then(|v| v.as_array()) {
            for r in rows {
                if let Some(cells) = r.as_array() {
                    for c in cells {
                        if let Some(s) = c.as_str() {
                            texts.push(s.to_string());
                        }
                    }
                }
            }
        } else {
            if let Some(s) = b.get("text").and_then(|v| v.as_str()) {
                texts.push(s.to_string());
            }
            if let Some(s) = b.get("other").and_then(|v| v.as_str()) {
                texts.push(s.to_string());
            }
        }
    }
    let joined = texts.join("\n");
    let mut cjk = 0usize;
    let mut latin_words = 0usize;
    let mut in_latin = false;
    let mut chars = 0usize;
    for ch in joined.chars() {
        if !ch.is_whitespace() {
            chars += 1;
        }
        let u = ch as u32;
        let is_cjk = (0x4E00..=0x9FFF).contains(&u)
            || (0x3400..=0x4DBF).contains(&u)
            || (0xF900..=0xFAFF).contains(&u);
        if is_cjk {
            cjk += 1;
            in_latin = false;
        } else if ch.is_ascii_alphanumeric() {
            if !in_latin {
                latin_words += 1;
                in_latin = true;
            }
        } else {
            in_latin = false;
        }
    }
    let words = cjk + latin_words;
    let minutes = ((words as f64 / 360.0).round() as usize).max(1);
    let title_len = title.trim().chars().count();
    json!({
        "chars": chars,
        "words": words,
        "images": images,
        "titles": titles,
        "minutes": minutes,
        "titleLen": title_len,
        "blocks": blocks.len()
    })
}

pub fn summarize_article(d: &Value, active_id: &str) -> Value {
    let id = d.get("id").and_then(|v| v.as_str()).unwrap_or("");
    let title = d.get("title").and_then(|v| v.as_str()).unwrap_or("未命名文章");
    let snippet: String = d
        .get("blocks")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter(|b| matches!(b.get("kind").and_then(|k| k.as_str()), Some("text" | "quote")))
                .filter_map(|b| b.get("text").and_then(|t| t.as_str()))
                .collect::<Vec<_>>()
                .join(" ")
                .trim()
                .chars()
                .take(96)
                .collect()
        })
        .unwrap_or_default();
    json!({
        "id": id,
        "title": if title.is_empty() { "未命名文章" } else { title },
        "category": d.get("category").and_then(|v| v.as_str()).unwrap_or(""),
        "uploaded": d.get("uploaded").and_then(|v| v.as_bool()).unwrap_or(false),
        "uploadedAt": d.get("uploadedAt").and_then(|v| v.as_i64()).unwrap_or(0),
        "theme": d.get("theme").and_then(|v| v.as_str()).unwrap_or("#2d5b94"),
        "skin": d.get("skin").cloned().unwrap_or(Value::Null),
        "updated": d.get("updated").and_then(|v| v.as_i64()).unwrap_or(0),
        "isActive": id == active_id,
        "snippet": snippet,
        "stats": article_stats(d)
    })
}
