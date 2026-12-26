use crate::store::{get_data_dir, now_ms, uid};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomComponent {
    pub id: String,
    pub name: String,
    #[serde(default = "default_cat")]
    pub category: String, // "title" | "card" | "quote" | "decoration" | "line"
    pub html: String,
    #[serde(default)]
    pub default_text: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub accent: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub created_at: i64,
}

fn default_cat() -> String {
    "decoration".to_string()
}

fn store_path() -> PathBuf {
    let root = get_data_dir();
    let _ = fs::create_dir_all(&root);
    root.join("custom-components.json")
}

/// Remove unsafe tags and event handlers so HTML/SVG stays 100% WeChat-safe and XSS-free.
pub fn sanitize_wechat_html(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    // Strip <script>...</script>, <iframe>...</iframe>, <style>...</style> blocks (case-insensitive)
    for tag in ["script", "iframe", "object", "embed", "form", "style"] {
        loop {
            let lower = s.to_ascii_lowercase();
            let open_pat = format!("<{tag}");
            let Some(start) = lower.find(&open_pat) else {
                break;
            };
            let close_pat = format!("</{tag}>");
            if let Some(rel_end) = lower[start..].find(&close_pat) {
                let end = start + rel_end + close_pat.len();
                s.replace_range(start..end, "");
            } else if let Some(rel_gt) = lower[start..].find('>') {
                s.replace_range(start..start + rel_gt + 1, "");
            } else {
                s.truncate(start);
                break;
            }
        }
    }
    // Strip javascript: URIs
    let mut out = String::with_capacity(s.len());
    let lower = s.to_ascii_lowercase();
    let mut i = 0;
    while i < s.len() {
        if lower[i..].starts_with("javascript:") {
            i += "javascript:".len();
            continue;
        }
        // Strip inline on*="..." or on*='...'
        let bytes = s.as_bytes();
        if i + 4 < bytes.len()
            && (bytes[i] == b' ' || bytes[i] == b'\t' || bytes[i] == b'\n')
            && lower[i + 1..].starts_with("on")
        {
            let mut j = i + 3;
            while j < bytes.len() && bytes[j].is_ascii_alphabetic() {
                j += 1;
            }
            let mut k = j;
            while k < bytes.len() && bytes[k].is_ascii_whitespace() {
                k += 1;
            }
            if j > i + 3 && k < bytes.len() && bytes[k] == b'=' {
                k += 1;
                while k < bytes.len() && bytes[k].is_ascii_whitespace() {
                    k += 1;
                }
                if k < bytes.len() && (bytes[k] == b'"' || bytes[k] == b'\'') {
                    let quote = bytes[k];
                    k += 1;
                    while k < bytes.len() && bytes[k] != quote {
                        k += 1;
                    }
                    if k < bytes.len() {
                        k += 1;
                    }
                } else {
                    while k < bytes.len() && !bytes[k].is_ascii_whitespace() && bytes[k] != b'>' {
                        k += 1;
                    }
                }
                i = k;
                continue;
            }
        }
        if let Some(ch) = s[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

pub fn render_custom_html(
    template: &str,
    text: &str,
    theme: &str,
    accent: &str,
    number: &str,
    label: &str,
) -> String {
    let safe_tpl = sanitize_wechat_html(template);
    let esc = |v: &str| {
        v.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
            .replace('"', "&quot;")
            .replace('\'', "&#39;")
            .replace('\n', "<br>")
    };
    let eff_theme = if theme.is_empty() { "#2d5b94" } else { theme };
    let eff_accent = if accent.is_empty() { eff_theme } else { accent };
    let eff_num = if number.is_empty() { "01" } else { number };
    safe_tpl
        .replace("{{text}}", &esc(text))
        .replace("{{theme}}", eff_theme)
        .replace("{{accent}}", eff_accent)
        .replace("{{number}}", &esc(eff_num))
        .replace("{{label}}", &esc(label))
}

fn starter_components() -> Vec<CustomComponent> {
    let now = now_ms();
    vec![
        CustomComponent {
            id: "starter-capsule-title".into(),
            name: "双色胶囊标题".into(),
            category: "title".into(),
            html: "<section style=\"margin:6px 0;text-align:left\"><section style=\"display:inline-flex;align-items:center;gap:8px;padding:6px 14px 6px 8px;border-radius:999px;background:{{theme}}14;border:1px solid {{theme}}38\"><span style=\"display:inline-block;padding:2px 8px;border-radius:999px;background:{{theme}};color:#ffffff;font-size:12px;font-weight:700;letter-spacing:1px\">{{number}}</span><span style=\"font-size:16px;font-weight:700;color:{{theme}}\">{{text}}</span></section></section>".into(),
            default_text: "自制胶囊小节标题".into(),
            label: "SECTION".into(),
            accent: String::new(),
            description: "自带序号胶囊的标题组件，双击画布可直接改文字，自动跟随全文主题色。".into(),
            author: "页间示例".into(),
            created_at: now,
        },
        CustomComponent {
            id: "starter-tip-card".into(),
            name: "重点提示卡片".into(),
            category: "card".into(),
            html: "<section style=\"margin:4px 0;padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,{{theme}}12,{{accent}}10);border:1px solid {{theme}}30\"><section style=\"font-size:12px;font-weight:700;color:{{theme}};letter-spacing:1.2px;margin-bottom:6px\">✦ {{label}}</section><section style=\"font-size:15px;line-height:1.8;color:#2c3440\">{{text}}</section></section>".into(),
            default_text: "这里是一段重点导读或操作提示，可由 AI Agent 或你自由改写。".into(),
            label: "KEY TAKEAWAY".into(),
            accent: "#278477".into(),
            description: "适合放要点总结、行动建议或小贴士的微信安全卡片组件。".into(),
            author: "页间示例".into(),
            created_at: now,
        },
        CustomComponent {
            id: "starter-diamond-divider".into(),
            name: "星芒菱形装饰线".into(),
            category: "decoration".into(),
            html: "<section style=\"padding:10px 0;text-align:center\"><svg width=\"100%\" height=\"22\" viewBox=\"0 0 320 22\" xmlns=\"http://www.w3.org/2000/svg\" style=\"display:block;max-width:320px;margin:0 auto\"><line x1=\"12\" y1=\"11\" x2=\"126\" y2=\"11\" stroke=\"{{theme}}\" stroke-opacity=\"0.35\" stroke-width=\"1.2\"/><line x1=\"194\" y1=\"11\" x2=\"308\" y2=\"11\" stroke=\"{{theme}}\" stroke-opacity=\"0.35\" stroke-width=\"1.2\"/><polygon points=\"160,3 168,11 160,19 152,11\" fill=\"{{theme}}\"/><circle cx=\"138\" cy=\"11\" r=\"2.3\" fill=\"{{accent}}\"/><circle cx=\"182\" cy=\"11\" r=\"2.3\" fill=\"{{accent}}\"/></svg></section>".into(),
            default_text: String::new(),
            label: "DECOR".into(),
            accent: "#ff8253".into(),
            description: "纯内联 SVG 矢量装饰分割线，自动适配主题色，复制到微信公众号不失真。".into(),
            author: "页间示例".into(),
            created_at: now,
        },
    ]
}

pub fn list_custom_components() -> Vec<CustomComponent> {
    let p = store_path();
    if let Ok(raw) = fs::read_to_string(&p) {
        if let Ok(items) = serde_json::from_str::<Vec<CustomComponent>>(&raw) {
            return items;
        }
    }
    let seeds = starter_components();
    let _ = save_all(&seeds);
    seeds
}

fn save_all(items: &[CustomComponent]) -> Result<(), String> {
    let p = store_path();
    let text = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    fs::write(&p, text).map_err(|e| e.to_string())
}

pub fn get_custom_component(id: &str) -> Option<CustomComponent> {
    list_custom_components().into_iter().find(|c| c.id == id)
}

pub fn upsert_custom_component(spec: &Value, default_author: &str) -> Result<CustomComponent, String> {
    let name = spec
        .get("name")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .ok_or("组件缺少 name 名称")?;

    let raw_html = spec
        .get("html")
        .or_else(|| spec.get("svg"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .ok_or("组件缺少 html 或 svg 模板内容")?;

    let clean_html = sanitize_wechat_html(raw_html);
    if clean_html.trim().is_empty() {
        return Err("组件 HTML 内容经过安全清洗后为空，请检查是否只包含内联安全标签".to_string());
    }

    let final_html = if clean_html.trim_start().to_ascii_lowercase().starts_with("<svg") {
        format!("<section style=\"padding:6px 0;text-align:center\">{clean_html}</section>")
    } else {
        clean_html
    };

    let category = spec
        .get("category")
        .and_then(|v| v.as_str())
        .unwrap_or("decoration")
        .trim()
        .to_string();
    let id = spec
        .get("id")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("custom-{}", uid()));

    let comp = CustomComponent {
        id: id.clone(),
        name: name.to_string(),
        category: if category.is_empty() {
            "decoration".to_string()
        } else {
            category
        },
        html: final_html,
        default_text: spec
            .get("defaultText")
            .or_else(|| spec.get("default_text"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        label: spec
            .get("label")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        accent: spec
            .get("accent")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        description: spec
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        author: spec
            .get("author")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(default_author)
            .to_string(),
        created_at: now_ms(),
    };

    let mut list = list_custom_components();
    list.retain(|c| c.id != id);
    list.insert(0, comp.clone());
    save_all(&list)?;
    Ok(comp)
}

pub fn delete_custom_component(id: &str) -> Result<bool, String> {
    let mut list = list_custom_components();
    let before = list.len();
    list.retain(|c| c.id != id);
    if list.len() == before {
        return Ok(false);
    }
    save_all(&list)?;
    Ok(true)
}

pub fn build_block_from_custom(comp: &CustomComponent, text_override: Option<&str>) -> Value {
    let text = text_override.unwrap_or(&comp.default_text);
    let mut b = crate::store::make_block("custom", 0, Some(text), None);
    b["customId"] = json!(comp.id);
    b["customName"] = json!(comp.name);
    b["customCategory"] = json!(comp.category);
    b["customHtml"] = json!(comp.html);
    if !comp.label.is_empty() {
        b["label"] = json!(comp.label);
    }
    if !comp.accent.is_empty() {
        b["color"] = json!(comp.accent);
    }
    b
}
