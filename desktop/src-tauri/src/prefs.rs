use crate::store::get_data_dir;
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preferences {
    #[serde(default = "default_theme_mode")]
    pub theme_mode: String, // "light" | "dark" | "system"
    #[serde(default = "default_skin")]
    pub skin: String, // "glass" | "minimal-white" | "warm-paper" | "midnight" | "obsidian" | "pine-ink"
    #[serde(default = "default_close_action")]
    pub close_action: String, // "exit" | "tray"
    #[serde(default = "default_true")]
    pub auto_check_update: bool,
    #[serde(default = "default_bg_type")]
    pub custom_bg_type: String, // "none" | "image" | "gradient" | "color"
    #[serde(default)]
    pub custom_bg_value: String,
    #[serde(default)]
    pub custom_bg_blur: u32,
    #[serde(default = "default_bg_dim")]
    pub custom_bg_dim: u32,
    #[serde(default)]
    pub dark_soft_paper: bool,
    #[serde(default)]
    pub sync_server_url: String,
    #[serde(default)]
    pub articles_dir: String,
    #[serde(default)]
    pub article_categories: Vec<String>,
}

fn default_theme_mode() -> String {
    "light".to_string()
}
fn default_skin() -> String {
    "glass".to_string()
}
fn default_close_action() -> String {
    "exit".to_string()
}
fn default_true() -> bool {
    true
}
fn default_bg_type() -> String {
    "none".to_string()
}
fn default_bg_dim() -> u32 {
    14
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            theme_mode: default_theme_mode(),
            skin: default_skin(),
            close_action: default_close_action(),
            auto_check_update: true,
            custom_bg_type: default_bg_type(),
            custom_bg_value: String::new(),
            custom_bg_blur: 0,
            custom_bg_dim: default_bg_dim(),
            dark_soft_paper: false,
            sync_server_url: String::new(),
            articles_dir: String::new(),
            article_categories: Vec::new(),
        }
    }
}

fn prefs_path() -> PathBuf {
    let root = get_data_dir();
    let _ = fs::create_dir_all(&root);
    root.join("preferences.json")
}

pub fn backgrounds_dir() -> PathBuf {
    let dir = get_data_dir().join("backgrounds");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn read_prefs() -> Preferences {
    let p = prefs_path();
    if let Ok(raw) = fs::read_to_string(&p) {
        if let Ok(parsed) = serde_json::from_str::<Preferences>(&raw) {
            return parsed;
        }
    }
    Preferences::default()
}

pub fn write_prefs(prefs: &Preferences) -> Result<Preferences, String> {
    let p = prefs_path();
    let text = serde_json::to_string_pretty(prefs).map_err(|e| e.to_string())?;
    fs::write(&p, text).map_err(|e| e.to_string())?;
    Ok(prefs.clone())
}

pub fn save_custom_bg_data_url(data_url: &str, orig_name: &str) -> Result<String, String> {
    let Some(comma) = data_url.find(',') else {
        return Err("无效的图片数据格式".to_string());
    };
    let header = &data_url[..comma];
    let payload = &data_url[comma + 1..];
    let ext = if header.contains("image/png") {
        "png"
    } else if header.contains("image/webp") {
        "webp"
    } else if header.contains("image/gif") {
        "gif"
    } else if header.contains("image/svg") {
        "svg"
    } else if orig_name.to_ascii_lowercase().ends_with(".png") {
        "png"
    } else if orig_name.to_ascii_lowercase().ends_with(".webp") {
        "webp"
    } else {
        "jpg"
    };
    let bytes = B64
        .decode(payload.trim())
        .map_err(|e| format!("解码图片失败: {e}"))?;
    if bytes.len() > 20 * 1024 * 1024 {
        return Err("背景图片不能超过 20 MB".to_string());
    }
    let dir = backgrounds_dir();
    // Keep folder tidy: clean previous custom-bg.* files
    if let Ok(rd) = fs::read_dir(&dir) {
        for ent in rd.flatten() {
            let name = ent.file_name().to_string_lossy().to_string();
            if name.starts_with("custom-bg-") {
                let _ = fs::remove_file(ent.path());
            }
        }
    }
    let stamp = crate::store::now_ms();
    let filename = format!("custom-bg-{stamp}.{ext}");
    let dest = dir.join(&filename);
    fs::write(&dest, bytes).map_err(|e| format!("保存背景图片失败: {e}"))?;
    Ok(filename)
}

pub fn resolve_bg_file(filename: &str) -> Option<PathBuf> {
    let clean: String = filename
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .collect();
    if clean.is_empty() || clean.contains("..") {
        return None;
    }
    let p = backgrounds_dir().join(clean);
    if p.is_file() {
        Some(p)
    } else {
        None
    }
}
