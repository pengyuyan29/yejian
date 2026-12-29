mod review;
use review::{draft_review, merge_input};
use crate::agent_guide::{AGENT_GUIDE_MD, USER_COPY_AGENT_PROMPT};
use crate::agents::friendly_client_name;
use crate::assets::catalog_meta;
use crate::custom_parts::{
    build_block_from_custom, delete_custom_component, get_custom_component,
    list_custom_components, render_custom_html, sanitize_wechat_html, upsert_custom_component,
};
use crate::store::{
    append_mcp_log_with_client, article_stats, delete_article, disconnect_mcp_client,
    ensure_initial_articles, get_active_article, get_article, get_port, make_block, read_state,
    record_mcp_client, save_article, set_active_article, summarize_article, touch_mcp_client, uid,
};
use crate::updater::APP_VERSION;
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::Path;
use std::sync::Arc;

pub type NotifyFn = Arc<dyn Fn(Value) + Send + Sync>;

#[derive(Debug, Clone)]
pub struct McpSessionCtx {
    pub session_id: String,
    pub client_name: String,
    pub transport: String,
}

impl McpSessionCtx {
    pub fn new(transport: &str) -> Self {
        Self {
            session_id: format!("{}-{}", transport, uid()),
            client_name: String::new(),
            transport: transport.to_string(),
        }
    }
}

pub const MCP_TOOL_NAMES: &[&str] = &[
    "get_agent_guide",
    "list_custom_components",
    "import_custom_component",
    "delete_custom_component",
    "list_articles",
    "get_article",
    "list_styles_and_templates",
    "create_article",
    "update_article_meta",
    "add_block",
    "update_block",
    "delete_block",
    "move_block",
    "apply_template",
    "import_markdown",
    "quick_format",
    "export_article",
    "open_article",
    "delete_article",
];

fn pangu_text(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len() + 16);
    let is_cjk = |c: char| {
        let u = c as u32;
        (0x4E00..=0x9FFF).contains(&u) || (0x3400..=0x4DBF).contains(&u)
    };
    for i in 0..chars.len() {
        let c = chars[i];
        out.push(c);
        if i + 1 < chars.len() {
            let n = chars[i + 1];
            if (is_cjk(c) && n.is_ascii_alphanumeric()) || (c.is_ascii_alphanumeric() && is_cjk(n)) {
                out.push(' ');
            }
        }
    }
    out
}

fn clean_text(s: &str) -> String {
    let normalized = s.replace('\r', "");
    let lines: Vec<&str> = normalized.lines().map(|l| l.trim_end()).collect();
    let mut out = Vec::new();
    let mut blank_run = 0;
    for l in lines {
        if l.is_empty() {
            blank_run += 1;
            if blank_run <= 1 {
                out.push(l);
            }
        } else {
            blank_run = 0;
            out.push(l);
        }
    }
    out.join("\n").trim().to_string()
}

fn resolve_image_source(raw: &str) -> Result<String, String> {
    let s = raw.trim();
    if s.is_empty() {
        return Ok("coast.svg".into());
    }
    if s.starts_with("data:image/")
        || matches!(s, "coast.svg" | "hill.svg" | "dusk.svg")
        || s.starts_with("art/")
    {
        return Ok(s.to_string());
    }
    let p = Path::new(s);
    if !p.is_file() {
        return Err(format!("图片文件不存在: {s}"));
    }
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        _ => return Err(format!("不支持的图片格式 (.{ext}): {s}")),
    };
    let bytes = fs::read(p).map_err(|e| format!("读取图片失败: {e}"))?;
    Ok(format!("data:{mime};base64,{}", B64.encode(bytes)))
}

fn find_edition(motif_or_name: &str) -> Option<&'static Value> {
    catalog_meta()
        .get("editions")
        .and_then(|v| v.as_array())?
        .iter()
        .find(|e| {
            e.get("motif").and_then(|v| v.as_str()) == Some(motif_or_name)
                || e.get("name").and_then(|v| v.as_str()) == Some(motif_or_name)
        })
}

fn find_catalog_skin(id_or_name: &str) -> Option<&'static Value> {
    catalog_meta()
        .get("catalog")
        .and_then(|v| v.as_array())?
        .iter()
        .find(|t| {
            let tid = t.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let tname = t.get("name").and_then(|v| v.as_str()).unwrap_or("");
            tid == id_or_name || tid.starts_with(&format!("{id_or_name}-")) || tname == id_or_name
        })
}

fn art_kind_for(art_type: &str) -> Option<&'static str> {
    match art_type {
        "hero" | "badge" => Some("title"),
        "body" => Some("text"),
        "quote" => Some("quote"),
        "frame" => Some("image"),
        "story" => Some("grid"),
        "scene" | "end" => Some("line"),
        _ => None,
    }
}

fn apply_art_to_block(b: &mut Value, ed: &Value, art_type: &str) {
    let kind = art_kind_for(art_type).unwrap_or("text");
    let obj = b.as_object_mut().unwrap();
    obj.remove("skin");
    obj.insert("kind".into(), json!(kind));
    obj.insert("variant".into(), json!(0));
    let label = ed.get("label").and_then(|v| v.as_str()).unwrap_or("");
    let motif = ed.get("motif").and_then(|v| v.as_str()).unwrap_or("tide");
    let ink = ed.get("ink").and_then(|v| v.as_str()).unwrap_or("#2d5b94");
    let accent = ed.get("accent").and_then(|v| v.as_str()).unwrap_or("#ff8253");
    let name = ed.get("name").and_then(|v| v.as_str()).unwrap_or("");
    let mut art_obj = json!({
        "defaultLabel": label,
        "motif": motif,
        "ink": ink,
        "accent": accent,
        "name": name,
        "type": art_type
    });
    if let Some(a) = ed.get("art").and_then(|v| v.as_object()) {
        if let Some(st) = a.get("style") {
            art_obj["style"] = st.clone();
        }
        if let Some(hw) = a.get("heroWide") {
            art_obj["heroWide"] = hw.clone();
        }
    }
    obj.insert("art".into(), art_obj);
    obj.insert("label".into(), json!(if art_type == "end" { "END" } else { label }));
    obj.insert("align".into(), json!(if matches!(art_type, "hero" | "quote" | "end") { "center" } else { "left" }));
    obj.insert("ownAccent".into(), json!(true));
}

fn build_block_from_spec(spec: &Value) -> Result<Value, String> {
    if let Some(cid) = spec
        .get("custom_component_id")
        .or_else(|| spec.get("customId"))
        .and_then(|v| v.as_str())
    {
        let comp = get_custom_component(cid)
            .ok_or_else(|| format!("未找到自制组件 ID: {cid}"))?;
        let mut b = build_block_from_custom(&comp, spec.get("text").and_then(|v| v.as_str()));
        patch_block_fields(&mut b, spec)?;
        return Ok(b);
    }
    if let Some(raw_html) = spec
        .get("custom_html")
        .or_else(|| spec.get("customHtml"))
        .and_then(|v| v.as_str())
    {
        let clean = sanitize_wechat_html(raw_html);
        if clean.trim().is_empty() {
            return Err("custom_html 内容无效".into());
        }
        let mut b = make_block("custom", 0, spec.get("text").and_then(|v| v.as_str()), None);
        b["customHtml"] = json!(clean);
        b["customName"] = json!(spec.get("custom_name").or_else(|| spec.get("name")).and_then(|v| v.as_str()).unwrap_or("自制组件"));
        b["customCategory"] = json!(spec.get("category").and_then(|v| v.as_str()).unwrap_or("decoration"));
        patch_block_fields(&mut b, spec)?;
        return Ok(b);
    }

    if !spec.is_object() { return Err("组件应为对象".into()); }
    let kind = spec.get("kind").map_or(Some("text"), Value::as_str).ok_or("kind 应为字符串")?;
    if !matches!(kind, "title" | "text" | "image" | "quote" | "grid" | "line" | "table") {
        return Err(format!("不支持的组件类型 {kind}，自制组件请提供 custom_html 或 custom_component_id"));
    }
    let variant = spec.get("variant").and_then(|v| v.as_i64()).unwrap_or(0);
    let mut b = make_block(kind, variant, spec.get("text").and_then(|v| v.as_str()), None);

    if let (Some(motif), Some(art_type)) = (
        spec.get("art_motif").and_then(|v| v.as_str()),
        spec.get("art_type").and_then(|v| v.as_str()),
    ) {
        let ed = find_edition(motif).ok_or_else(|| format!("未找到插画系列: {motif}"))?;
        if art_kind_for(art_type).is_none() {
            return Err(format!("不支持的插画组件类型: {art_type}"));
        }
        apply_art_to_block(&mut b, ed, art_type);
        if spec.get("text").is_none() {
            let def = match art_type {
                "hero" => ed.get("title"),
                "badge" => ed.get("subject"),
                "body" | "story" => ed.get("body"),
                "quote" => ed.get("quote"),
                _ => None,
            }
            .and_then(|v| v.as_str())
            .unwrap_or("");
            b["text"] = json!(def);
        }
    } else if let Some(skin_key) = spec.get("skin").and_then(|v| v.as_str()) {
        if let Some(t) = find_catalog_skin(skin_key) {
            if let Some(tid) = t.get("id").and_then(|v| v.as_str()) {
                b["skin"] = json!(tid);
                b["ownAccent"] = json!(spec.get("own_accent").and_then(|v| v.as_bool()).unwrap_or(true));
            }
        }
    }

    patch_block_fields(&mut b, spec)?;
    Ok(b)
}

fn patch_block_fields(b: &mut Value, patch: &Value) -> Result<(), String> {
    if let (Some(motif), Some(art_type)) = (
        patch.get("art_motif").and_then(|v| v.as_str()),
        patch.get("art_type").and_then(|v| v.as_str()),
    ) {
        let ed = find_edition(motif).ok_or_else(|| format!("未找到插画系列: {motif}"))?;
        apply_art_to_block(b, ed, art_type);
    } else if let Some(skin_key) = patch.get("skin").and_then(|v| v.as_str()) {
        if let Some(t) = find_catalog_skin(skin_key) {
            b.as_object_mut().unwrap().remove("art");
            b["skin"] = t.get("id").cloned().unwrap_or(Value::Null);
            b["ownAccent"] = json!(true);
        }
    } else if let Some(v) = patch.get("variant").and_then(|x| x.as_i64()) {
        if patch.get("art_motif").is_none() && patch.get("skin").is_none() {
            b["variant"] = json!(v);
        }
    }

    if let Some(raw_html) = patch
        .get("custom_html")
        .or_else(|| patch.get("customHtml"))
        .and_then(|v| v.as_str())
    {
        let clean = sanitize_wechat_html(raw_html);
        if !clean.trim().is_empty() {
            b["customHtml"] = json!(clean);
        }
    }
    if let Some(cn) = patch.get("custom_name").or_else(|| patch.get("customName")).and_then(|v| v.as_str()) {
        b["customName"] = json!(cn);
    }
    if let Some(cc) = patch.get("custom_category").or_else(|| patch.get("customCategory")).and_then(|v| v.as_str()) {
        b["customCategory"] = json!(cc);
    }
    for key in ["text", "other", "label", "number", "align", "color"] {
        if let Some(v) = patch.get(key) {
            if !v.is_string() { return Err(format!("{key} 应为字符串")); }
            b[key] = v.clone();
        }
    }
    for key in ["size", "leading", "spacing", "bold", "italic", "under", "indent", "radius", "width", "space"] {
        if let Some(v) = patch.get(key) {
            b[key] = v.clone();
        }
    }
    if let Some(v) = patch.get("own_accent") {
        b["ownAccent"] = v.clone();
    }
    if let Some(value) = patch.get("rows") {
        let rows = value.as_array().ok_or("rows 应为二维数组")?;
        if rows.is_empty() || !rows.iter().all(|r| r.as_array().is_some_and(|cells| !cells.is_empty() && cells.iter().all(Value::is_string))) {
            return Err("表格应包含非空行，每个单元格应为字符串".into());
        }
        b["rows"] = Value::Array(rows.clone());
    }
    if let Some(p) = patch.get("image_path").or_else(|| patch.get("src")).and_then(|v| v.as_str()) {
        b["src"] = json!(resolve_image_source(p)?);
    }
    if let Some(p2) = patch.get("image_path_2").or_else(|| patch.get("src2")).and_then(|v| v.as_str()) {
        b["src2"] = json!(resolve_image_source(p2)?);
    }
    Ok(())
}

fn parse_markdown_native(source: &str, scheme: &str) -> Result<Value, String> {
    let mut title = String::new();
    let mut blocks: Vec<Value> = Vec::new();
    let ed = find_edition(scheme);
    let theme = ed.and_then(|e| e.get("ink").and_then(|v| v.as_str())).unwrap_or("#2d5b94").to_string();

    let mut part = 0usize;
    let mut in_code = false;
    let mut code_lines: Vec<String> = Vec::new();
    let mut para_buf: Vec<String> = Vec::new();

    let flush_para = |para_buf: &mut Vec<String>, blocks: &mut Vec<Value>| {
        if para_buf.is_empty() { return; }
        let text = para_buf.join("\n").trim().to_string();
        para_buf.clear();
        if text.is_empty() { return; }
        blocks.push(make_block("text", if scheme == "journal" { 1 } else { 0 }, Some(&text), None));
    };

    for raw_line in source.replace('\r', "").lines() {
        let trimmed = raw_line.trim();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            flush_para(&mut para_buf, &mut blocks);
            if in_code {
                let mut cb = make_block("text", 2, Some(&code_lines.join("\n")), None);
                cb["size"] = json!(14);
                cb["spacing"] = json!(0);
                blocks.push(cb);
                code_lines.clear();
                in_code = false;
            } else {
                in_code = true;
            }
            continue;
        }
        if in_code {
            code_lines.push(raw_line.to_string());
            continue;
        }
        if trimmed.is_empty() {
            flush_para(&mut para_buf, &mut blocks);
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("# ") {
            flush_para(&mut para_buf, &mut blocks);
            if title.is_empty() && blocks.is_empty() {
                title = rest.trim().to_string();
            } else {
                part += 1;
                let mut tb = make_block("title", if scheme == "journal" { 0 } else { 1 }, Some(rest.trim()), None);
                tb["number"] = json!(format!("{part:02}"));
                if let Some(e) = ed { apply_art_to_block(&mut tb, e, "badge"); }
                blocks.push(tb);
            }
        } else if trimmed.starts_with("## ") || trimmed.starts_with("### ") {
            flush_para(&mut para_buf, &mut blocks);
            let h = trimmed.trim_start_matches('#').trim();
            part += 1;
            let mut tb = make_block("title", if scheme == "journal" { 0 } else { 1 }, Some(h), None);
            tb["number"] = json!(format!("{part:02}"));
            if let Some(e) = ed { apply_art_to_block(&mut tb, e, "badge"); }
            blocks.push(tb);
        } else if trimmed == "---" || trimmed == "***" {
            flush_para(&mut para_buf, &mut blocks);
            let mut lb = make_block("line", 0, Some(""), None);
            if let Some(e) = ed { apply_art_to_block(&mut lb, e, "scene"); }
            blocks.push(lb);
        } else if let Some(q) = trimmed.strip_prefix("> ") {
            flush_para(&mut para_buf, &mut blocks);
            let mut qb = make_block("quote", if scheme == "journal" { 0 } else { 1 }, Some(q.trim()), None);
            if let Some(e) = ed { apply_art_to_block(&mut qb, e, "quote"); }
            blocks.push(qb);
        } else if let Some(item) = trimmed.strip_prefix("- ").or_else(|| trimmed.strip_prefix("* ")) {
            flush_para(&mut para_buf, &mut blocks);
            let mut b = make_block("text", 0, Some(&format!("• {}", item.trim())), None);
            b["space"] = json!(8);
            blocks.push(b);
        } else {
            para_buf.push(raw_line.to_string());
        }
    }
    flush_para(&mut para_buf, &mut blocks);
    if title.is_empty() && blocks.is_empty() {
        return Err("请先输入 Markdown 内容".into());
    }
    Ok(json!({ "title": title, "theme": theme, "blocks": blocks }))
}

fn doc_to_markdown(d: &Value) -> String {
    let mut lines: Vec<String> = Vec::new();
    if let Some(t) = d.get("title").and_then(|v| v.as_str()) {
        if !t.is_empty() { lines.push(format!("# {t}")); lines.push(String::new()); }
    }
    if let Some(blocks) = d.get("blocks").and_then(|v| v.as_array()) {
        for b in blocks {
            let kind = b.get("kind").and_then(|v| v.as_str()).unwrap_or("text");
            let text = b.get("text").and_then(|v| v.as_str()).unwrap_or("");
            match kind {
                "title" => { lines.push(format!("## {text}")); lines.push(String::new()); }
                "quote" => { for l in text.lines() { lines.push(format!("> {l}")); } lines.push(String::new()); }
                "line" => { lines.push("---".into()); lines.push(String::new()); }
                "image" => {
                    let src = b.get("src").and_then(|v| v.as_str()).unwrap_or("");
                    let alt = if text.is_empty() { "图片" } else { text };
                    lines.push(format!("![{alt}]({src})"));
                    lines.push(String::new());
                }
                "table" => {
                    if let Some(rows) = b.get("rows").and_then(|v| v.as_array()) {
                        if let Some(head) = rows.first().and_then(|r| r.as_array()) {
                            let h: Vec<String> = head.iter().map(|c| c.as_str().unwrap_or("").replace('|', "\\|")).collect();
                            lines.push(format!("| {} |", h.join(" | ")));
                            lines.push(format!("| {} |", vec!["---"; h.len()].join(" | ")));
                            for r in rows.iter().skip(1) {
                                if let Some(cells) = r.as_array() {
                                    let row: Vec<String> = cells.iter().map(|c| c.as_str().unwrap_or("").replace('|', "\\|")).collect();
                                    lines.push(format!("| {} |", row.join(" | ")));
                                }
                            }
                            lines.push(String::new());
                        }
                    }
                }
                _ => { lines.push(text.to_string()); lines.push(String::new()); }
            }
        }
    }
    format!("{}\n", lines.join("\n").trim())
}

fn esc_html(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&#39;")
}

fn doc_to_wechat_html(d: &Value) -> String {
    let theme = d.get("theme").and_then(|v| v.as_str()).unwrap_or("#2d5b94");
    let mut out = String::new();
    if let Some(blocks) = d.get("blocks").and_then(|v| v.as_array()) {
        for b in blocks {
            let kind = b.get("kind").and_then(|v| v.as_str()).unwrap_or("text");
            let text = esc_html(b.get("text").and_then(|v| v.as_str()).unwrap_or("")).replace('\n', "<br>");
            let space = b.get("space").and_then(|v| v.as_i64()).unwrap_or(18);
            let size = b.get("size").and_then(|v| v.as_i64()).unwrap_or(16);
            let leading = b.get("leading").and_then(|v| v.as_f64()).unwrap_or(1.85);
            let inner = match kind {
                "title" => {
                    let num = esc_html(b.get("number").and_then(|v| v.as_str()).unwrap_or("01"));
                    format!("<section style=\"font-size:{size}px;font-weight:700;color:{theme};border-left:4px solid {theme};padding-left:12px;line-height:{leading}\">{num} · {text}</section>")
                }
                "quote" => format!("<section style=\"background:{theme}12;border-left:3px solid {theme};border-radius:10px;padding:14px 18px;font-size:{size}px;line-height:{leading};color:{theme}\">{text}</section>"),
                "image" => {
                    let src = esc_html(b.get("src").and_then(|v| v.as_str()).unwrap_or(""));
                    let radius = b.get("radius").and_then(|v| v.as_i64()).unwrap_or(8);
                    let width = b.get("width").and_then(|v| v.as_i64()).unwrap_or(100);
                    let cap = if !text.is_empty() && b.get("variant").and_then(|v| v.as_i64()) == Some(3) {
                        format!("<section style=\"margin-top:8px;font-size:13px;color:#6e7a8a;text-align:center\">{text}</section>")
                    } else { String::new() };
                    format!("<section style=\"width:{width}%;margin:auto\"><img style=\"display:block;width:100%;height:auto;border-radius:{radius}px\" src=\"{src}\" alt=\"\">{cap}</section>")
                }
                "table" => {
                    let mut rows_html = String::new();
                    if let Some(rows) = b.get("rows").and_then(|v| v.as_array()) {
                        for (ri, r) in rows.iter().enumerate() {
                            let bg = if ri == 0 { theme } else if ri % 2 == 0 { "#f7f9fc" } else { "#ffffff" };
                            let fg = if ri == 0 { "#ffffff" } else { "#313944" };
                            let mut cells = String::new();
                            if let Some(arr) = r.as_array() {
                                for c in arr {
                                    let val = esc_html(c.as_str().unwrap_or(""));
                                    cells.push_str(&format!("<section style=\"display:table-cell;padding:9px 10px;background:{bg};color:{fg};border-bottom:1px solid {theme}30;font-weight:{}\">{val}</section>", if ri == 0 { 700 } else { 400 }));
                                }
                            }
                            rows_html.push_str(&format!("<section style=\"display:table-row\">{cells}</section>"));
                        }
                    }
                    format!("<section style=\"display:table;width:100%;border-collapse:collapse;border:1px solid {theme}38;border-radius:8px;overflow:hidden;font-size:{size}px;line-height:{leading}\">{rows_html}</section>")
                }
                "line" => format!("<section style=\"text-align:center;color:{theme};letter-spacing:4px\">─── ✦ ───</section>"),
                "custom" => {
                    if let Some(tpl) = b.get("customHtml").and_then(|v| v.as_str()) {
                        let raw_text = b.get("text").and_then(|v| v.as_str()).unwrap_or("");
                        let accent = b.get("color").and_then(|v| v.as_str()).unwrap_or("");
                        let num = b.get("number").and_then(|v| v.as_str()).unwrap_or("01");
                        let label = b.get("label").and_then(|v| v.as_str()).unwrap_or("");
                        render_custom_html(tpl, raw_text, theme, accent, num, label)
                    } else {
                        format!("<section style=\"font-size:{size}px;line-height:{leading};color:#313944\">{text}</section>")
                    }
                }
                _ => format!("<section style=\"font-size:{size}px;line-height:{leading};color:#313944\">{text}</section>"),
            };
            out.push_str(&format!("<section style=\"padding:0 0 {space}px\">{inner}</section>"));
        }
    }
    out
}

fn summarize_blocks(blocks: &[Value]) -> Value {
    Value::Array(
        blocks
            .iter()
            .enumerate()
            .map(|(i, b)| {
                json!({
                    "index": i,
                    "id": b.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                    "kind": b.get("kind").and_then(|v| v.as_str()).unwrap_or(""),
                    "variant": b.get("variant").and_then(|v| v.as_i64()).unwrap_or(0),
                    "text": b.get("text").and_then(|v| v.as_str()).unwrap_or("").chars().take(80).collect::<String>()
                })
            })
            .collect(),
    )
}

fn tools_schema() -> Value {
    json!([
        { "name": "get_agent_guide", "description": "获取页间 MCP 完整使用说明与自制组件/装饰（WeChat安全HTML/SVG）开发规范", "inputSchema": { "type": "object", "properties": {} } },
        { "name": "list_custom_components", "description": "列出当前组件库中已保存的全部自制组件与装饰", "inputSchema": { "type": "object", "properties": {} } },
        { "name": "import_custom_component", "description": "创建或导入一个自制组件/装饰（支持微信安全内联 HTML/SVG 与 {{text}}/{{theme}}/{{accent}}/{{number}}/{{label}} 变量），可选直接插入当前文章", "inputSchema": { "type": "object", "properties": { "name": { "type": "string" }, "category": { "type": "string", "description": "title | card | quote | decoration | line" }, "html": { "type": "string", "description": "微信安全内联样式 HTML 或 SVG 片段" }, "default_text": { "type": "string" }, "label": { "type": "string" }, "accent": { "type": "string" }, "description": { "type": "string" }, "insert_into_article": { "type": "boolean" }, "article_id": { "type": "string" }, "text": { "type": "string" } }, "required": ["name", "html"] } },
        { "name": "delete_custom_component", "description": "从组件库删除指定 ID 的自制组件", "inputSchema": { "type": "object", "properties": { "component_id": { "type": "string" } }, "required": ["component_id"] } },
        { "name": "list_articles", "description": "列出文章库中的全部文章", "inputSchema": { "type": "object", "properties": {} } },
        { "name": "get_article", "description": "读取指定文章（默认当前文章）的完整组件与统计信息", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "include_image_data": { "type": "boolean" } } } },
        { "name": "list_styles_and_templates", "description": "获取全部组件类型、6 套色系、14 套插画系列与 28+ 全文主题模板", "inputSchema": { "type": "object", "properties": {} } },
        { "name": "create_article", "description": "创建新推文（支持结构化 blocks、custom_component_id 或 Markdown，可指定分类 category）并设为当前打开文章", "inputSchema": { "type": "object", "properties": { "title": { "type": "string" }, "category": { "type": "string" }, "theme": { "type": "string" }, "markdown": { "type": "string" }, "scheme": { "type": "string" }, "blocks": { "type": "array", "items": { "type": "object" } }, "template_id": { "type": "string" }, "set_active": { "type": "boolean" } } } },
        { "name": "update_article_meta", "description": "修改文章标题、分类或主题色", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "title": { "type": "string" }, "category": { "type": "string" }, "theme": { "type": "string" } } } },
        { "name": "add_block", "description": "插入新组件（标题/正文/图片/引用/分隔线/双栏/表格/插画/自制组件 custom_component_id 或 custom_html）", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "index": { "type": "integer" }, "block": { "type": "object" } }, "required": ["block"] } },
        { "name": "update_block", "description": "修改指定索引或 ID 的组件内容、图片或样式", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "block_index": { "type": "integer" }, "block_id": { "type": "string" }, "patch": { "type": "object" } }, "required": ["patch"] } },
        { "name": "delete_block", "description": "删除文章中的一个组件", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "block_index": { "type": "integer" }, "block_id": { "type": "string" } } } },
        { "name": "move_block", "description": "调整文章组件顺序", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "from_index": { "type": "integer" }, "to_index": { "type": "integer" } }, "required": ["from_index", "to_index"] } },
        { "name": "apply_template", "description": "保留图文内容一键套用模板", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "template_id": { "type": "string" } }, "required": ["template_id"] } },
        { "name": "import_markdown", "description": "将 Markdown 解析为独立组件并新建、追加或替换文章", "inputSchema": { "type": "object", "properties": { "markdown": { "type": "string" }, "scheme": { "type": "string" }, "mode": { "type": "string" }, "article_id": { "type": "string" }, "title": { "type": "string" }, "set_active": { "type": "boolean" } }, "required": ["markdown"] } },
        { "name": "quick_format", "description": "执行一键排版：中英文空格、清理空行、自动重编号", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "pangu": { "type": "boolean" }, "clean": { "type": "boolean" }, "renumber": { "type": "boolean" }, "unify_color": { "type": "boolean" } } } },
        { "name": "export_article", "description": "导出文章为 wechat_html / markdown / json，可选写入本地路径", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" }, "format": { "type": "string" }, "output_path": { "type": "string" } } } },
        { "name": "open_article", "description": "在编辑器中切换打开指定文章", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" } }, "required": ["article_id"] } },
        { "name": "delete_article", "description": "删除指定文章", "inputSchema": { "type": "object", "properties": { "article_id": { "type": "string" } }, "required": ["article_id"] } }
    ])
}

fn resolve_target_doc(args: &Value) -> Result<Value, String> {
    if let Some(id) = args.get("article_id").and_then(|v| v.as_str()) {
        if !id.is_empty() {
            return get_article(id).ok_or_else(|| format!("未找到文章 ID: {id}"));
        }
    }
    Ok(get_active_article())
}

fn apply_edition_to_doc(d: &mut Value, ed: &Value) {
    d["theme"] = ed.get("ink").cloned().unwrap_or(json!("#2d5b94"));
    d.as_object_mut().unwrap().remove("skin");
    let mut first_title = true;
    if let Some(blocks) = d.get_mut("blocks").and_then(|b| b.as_array_mut()) {
        for b in blocks {
            let k = b.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            let variant = b.get("variant").and_then(|v| v.as_i64()).unwrap_or(0);
            if k == "grid" && variant >= 2 { continue; }
            let art_type = match k {
                "title" => { let t = if first_title { "hero" } else { "badge" }; first_title = false; Some(t) }
                "image" => Some("frame"),
                "text" => Some("body"),
                "grid" => Some("story"),
                "quote" => Some("quote"),
                "line" => Some("scene"),
                _ => None,
            };
            if let Some(t) = art_type { apply_art_to_block(b, ed, t); }
        }
    }
}

fn apply_template_to_doc(d: &mut Value, template_id: &str) -> Result<String, String> {
    let editions = catalog_meta().get("editions").and_then(|v| v.as_array());
    let themes = catalog_meta().get("themes").and_then(|v| v.as_array());
    let catalog = catalog_meta().get("catalog").and_then(|v| v.as_array());

    if let Some(rest) = template_id.strip_prefix("art:") {
        let ed = find_edition(rest).ok_or_else(|| format!("未找到插画模板: {template_id}"))?;
        apply_edition_to_doc(d, ed);
        return Ok(ed.get("name").and_then(|v| v.as_str()).unwrap_or(rest).to_string());
    }
    if let Some(rest) = template_id.strip_prefix("art") {
        if let Ok(idx) = rest.parse::<usize>() {
            if let Some(ed) = editions.and_then(|a| a.get(idx)) {
                apply_edition_to_doc(d, ed);
                return Ok(ed.get("name").and_then(|v| v.as_str()).unwrap_or(template_id).to_string());
            }
        }
    }
    if let Some(rest) = template_id.strip_prefix("base") {
        if let Ok(idx) = rest.parse::<usize>() {
            if let Some(t) = themes.and_then(|a| a.get(idx)).and_then(|v| v.as_array()) {
                let name = t.first().and_then(|v| v.as_str()).unwrap_or("原创模板");
                let color = t.get(2).and_then(|v| v.as_str()).unwrap_or("#2d5b94");
                d["theme"] = json!(color);
                d.as_object_mut().unwrap().remove("skin");
                if let Some(blocks) = d.get_mut("blocks").and_then(|b| b.as_array_mut()) {
                    for b in blocks {
                        b.as_object_mut().unwrap().remove("art");
                        b.as_object_mut().unwrap().remove("skin");
                    }
                }
                return Ok(name.to_string());
            }
        }
    }
    if let Some(skin) = find_catalog_skin(template_id).or_else(|| {
        template_id.parse::<usize>().ok().and_then(|i| catalog.and_then(|a| a.get(i)))
    }) {
        let tid = skin.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let primary = skin.get("primary").and_then(|v| v.as_str()).unwrap_or("#2d5b94");
        let name = skin.get("name").and_then(|v| v.as_str()).unwrap_or(tid);
        d["theme"] = json!(primary);
        d["skin"] = json!(tid);
        if let Some(blocks) = d.get_mut("blocks").and_then(|b| b.as_array_mut()) {
            for b in blocks {
                let k = b.get("kind").and_then(|v| v.as_str()).unwrap_or("");
                if matches!(k, "title" | "text" | "quote" | "line") {
                    b.as_object_mut().unwrap().remove("art");
                    b["skin"] = json!(tid);
                    b["ownAccent"] = json!(false);
                }
            }
        }
        return Ok(name.to_string());
    }
    if let Some(ed) = find_edition(template_id) {
        apply_edition_to_doc(d, ed);
        return Ok(ed.get("name").and_then(|v| v.as_str()).unwrap_or(template_id).to_string());
    }
    Err(format!("未找到模板: {template_id}"))
}

fn execute_tool(name: &str, args: &Value, notify: &NotifyFn, client: &str) -> Result<Value, String> {
    let log_it = |ok: bool, summary: &str, article_id: &str| {
        append_mcp_log_with_client(name, ok, summary, article_id, client)
    };
    match name {
        "get_agent_guide" => {
            log_it(true, "读取 Agent 使用说明与自制组件规范", "");
            Ok(json!({
                "guideMarkdown": AGENT_GUIDE_MD,
                "userPromptTemplate": USER_COPY_AGENT_PROMPT,
                "placeholders": ["{{text}}", "{{theme}}", "{{accent}}", "{{number}}", "{{label}}"],
                "categories": ["title", "card", "quote", "decoration", "line"]
            }))
        }
        "list_custom_components" => {
            let items = list_custom_components();
            log_it(true, &format!("查询自制组件库（共 {} 款）", items.len()), "");
            Ok(json!({ "total": items.len(), "components": items }))
        }
        "import_custom_component" => {
            let author = if client.is_empty() { "MCP Agent" } else { client };
            let comp = upsert_custom_component(args, author)?;
            let mut inserted_article_id = Value::Null;
            let mut review = Value::Null;
            if args.get("insert_into_article").and_then(|v| v.as_bool()).unwrap_or(false) {
                let mut d = resolve_target_doc(args)?;
                let b = build_block_from_custom(&comp, args.get("text").and_then(|v| v.as_str()));
                d.get_mut("blocks").and_then(|v| v.as_array_mut()).unwrap().push(b);
                let saved = save_article(d, false)?;
                let aid = saved.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                inserted_article_id = json!(aid.clone());
                review = draft_review(&saved);
                notify(json!({
                    "type": "article_updated",
                    "articleId": aid,
                    "setActive": false,
                    "source": "mcp",
                    "client": client,
                    "summary": format!("导入并插入自制组件「{}」", comp.name)
                }));
            }
            let summary = format!("导入自制组件「{}」({})", comp.name, comp.category);
            log_it(true, &summary, &comp.id);
            notify(json!({
                "type": "custom_parts_updated",
                "componentId": comp.id,
                "client": client,
                "summary": summary
            }));
            Ok(json!({
                "ok": true,
                "component": comp,
                "draftReview": review,
                "insertedIntoArticleId": inserted_article_id
            }))
        }
        "delete_custom_component" => {
            let cid = args.get("component_id").and_then(|v| v.as_str()).ok_or("缺少 component_id")?;
            if !delete_custom_component(cid)? {
                return Err(format!("未找到自制组件: {cid}"));
            }
            let summary = format!("删除自制组件 {cid}");
            log_it(true, &summary, cid);
            notify(json!({ "type": "custom_parts_updated", "componentId": cid, "client": client, "summary": summary }));
            Ok(json!({ "deleted": true, "componentId": cid }))
        }
        "list_articles" => {
            let docs = ensure_initial_articles();
            let st = read_state();
            let items: Vec<Value> = docs.iter().map(|d| summarize_article(d, &st.active_doc_id)).collect();
            log_it(true, &format!("查询文章库（共 {} 篇）", items.len()), "");
            Ok(json!({ "total": items.len(), "activeDocId": st.active_doc_id, "articles": items }))
        }
        "get_article" => {
            let d = resolve_target_doc(args)?;
            let include_img = args.get("include_image_data").and_then(|v| v.as_bool()).unwrap_or(false);
            let mut blocks = d.get("blocks").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            if !include_img {
                for b in &mut blocks {
                    for key in ["src", "src2"] {
                        if let Some(s) = b.get(key).and_then(|v| v.as_str()) {
                            if s.starts_with("data:") {
                                b[key] = json!(format!("[data-uri length={}]", s.len()));
                            }
                        }
                    }
                }
            }
            let id = d.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let title = d.get("title").and_then(|v| v.as_str()).unwrap_or("未命名文章");
            log_it(true, &format!("读取《{title}》"), id);
            Ok(json!({ "id": id, "title": title, "category": d.get("category").and_then(|v| v.as_str()).unwrap_or(""), "theme": d.get("theme"), "skin": d.get("skin"), "updated": d.get("updated"), "draftReview": draft_review(&d), "stats": article_stats(&d), "blocks": blocks }))
        }
        "list_styles_and_templates" => {
            log_it(true, "查询模板与插画组件目录", "");
            Ok(catalog_meta().get("summary").cloned().unwrap_or(json!({})))
        }
        "create_article" => {
            let set_active = args.get("set_active").and_then(|v| v.as_bool()).unwrap_or(true);
            let mut d = if let Some(md) = args.get("markdown").and_then(|v| v.as_str()) {
                if !md.trim().is_empty() {
                    parse_markdown_native(md, args.get("scheme").and_then(|v| v.as_str()).unwrap_or("clean"))?
                } else {
                    json!({ "title": "未命名文章", "theme": "#2d5b94", "blocks": [] })
                }
            } else {
                json!({ "title": "未命名文章", "theme": "#2d5b94", "blocks": [] })
            };
            if let Some(t) = args.get("title").and_then(|v| v.as_str()) { d["title"] = json!(t); }
            if let Some(cat) = args.get("category").and_then(|v| v.as_str()) { d["category"] = json!(cat.trim()); }
            if let Some(th) = args.get("theme").and_then(|v| v.as_str()) { d["theme"] = json!(th); }
            if let Some(specs) = args.get("blocks").and_then(|v| v.as_array()) {
                let arr = d.get_mut("blocks").and_then(|b| b.as_array_mut()).unwrap();
                let mut seq = arr.iter().filter(|b| b.get("kind").and_then(|v| v.as_str()) == Some("title")).count();
                for spec in specs {
                    let mut built = build_block_from_spec(spec)?;
                    let is_title = built.get("kind").and_then(|v| v.as_str()) == Some("title");
                    let is_hero = built.get("art").and_then(|a| a.get("type")).and_then(|v| v.as_str()) == Some("hero");
                    if is_title && !is_hero && spec.get("number").is_none() {
                        seq += 1;
                        built["number"] = json!(format!("{seq:02}"));
                    }
                    arr.push(built);
                }
            }
            let mut applied_tpl = Value::Null;
            if let Some(tid) = args.get("template_id").and_then(|v| v.as_str()) {
                applied_tpl = json!(apply_template_to_doc(&mut d, tid)?);
            }
            let merged = merge_input(&mut d);
            let saved = save_article(d, set_active)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let title = saved.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let cnt = saved.get("blocks").and_then(|b| b.as_array()).map(|a| a.len()).unwrap_or(0);
            let summary = format!("创建《{title}》（{cnt} 个组件）");
            let log = log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": set_active, "source": "mcp", "client": client, "summary": summary, "log": log }));
            Ok(json!({ "id": id, "title": title, "theme": saved.get("theme"), "mergedParagraphs": merged, "appliedTemplate": applied_tpl, "draftReview": draft_review(&saved), "stats": article_stats(&saved), "blocks": summarize_blocks(saved.get("blocks").and_then(|b| b.as_array()).map(|v| v.as_slice()).unwrap_or(&[])) }))
        }
        "update_article_meta" => {
            let mut d = resolve_target_doc(args)?;
            if let Some(t) = args.get("title").and_then(|v| v.as_str()) { d["title"] = json!(t); }
            if let Some(cat) = args.get("category").and_then(|v| v.as_str()) { d["category"] = json!(cat.trim()); }
            if let Some(th) = args.get("theme").and_then(|v| v.as_str()) {
                d["theme"] = json!(th);
                if args.get("unify_accent").and_then(|v| v.as_bool()).unwrap_or(true) {
                    if let Some(blocks) = d.get_mut("blocks").and_then(|b| b.as_array_mut()) {
                        for b in blocks { b["ownAccent"] = json!(false); }
                    }
                }
            }
            let saved = save_article(d, false)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let title = saved.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("更新元信息《{title}》");
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": false, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "id": id, "title": title, "category": saved.get("category").and_then(|v| v.as_str()).unwrap_or(""), "theme": saved.get("theme"), "draftReview": draft_review(&saved), "stats": article_stats(&saved) }))
        }
        "add_block" => {
            let mut d = resolve_target_doc(args)?;
            let spec = args.get("block").ok_or("缺少 block 参数")?;
            let built = build_block_from_spec(spec)?;
            let bid = built.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let bkind = built.get("kind").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let arr = d.get_mut("blocks").and_then(|b| b.as_array_mut()).unwrap();
            let pos = args.get("index").and_then(|v| v.as_u64()).map(|i| (i as usize).min(arr.len())).unwrap_or(arr.len());
            arr.insert(pos, built);
            let saved = save_article(d, false)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("插入 {bkind} 组件到第 {} 位", pos + 1);
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": false, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "articleId": id, "insertedIndex": pos, "blockId": bid, "draftReview": draft_review(&saved), "stats": article_stats(&saved) }))
        }
        "update_block" => {
            let mut d = resolve_target_doc(args)?;
            let patch = args.get("patch").ok_or("缺少 patch 参数")?;
            let arr = d.get_mut("blocks").and_then(|b| b.as_array_mut()).unwrap();
            let idx = if let Some(bid) = args.get("block_id").and_then(|v| v.as_str()) {
                arr.iter().position(|b| b.get("id").and_then(|v| v.as_str()) == Some(bid)).ok_or("未找到目标 block_id")?
            } else {
                let i = args.get("block_index").and_then(|v| v.as_u64()).ok_or("请提供 block_index 或 block_id")? as usize;
                if i >= arr.len() { return Err("block_index 越界".into()); }
                i
            };
            patch_block_fields(&mut arr[idx], patch)?;
            let bid = arr[idx].get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let saved = save_article(d, false)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("更新第 {} 个组件", idx + 1);
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": false, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "articleId": id, "updatedIndex": idx, "blockId": bid, "draftReview": draft_review(&saved), "stats": article_stats(&saved) }))
        }
        "delete_block" => {
            let mut d = resolve_target_doc(args)?;
            let arr = d.get_mut("blocks").and_then(|b| b.as_array_mut()).unwrap();
            let idx = if let Some(bid) = args.get("block_id").and_then(|v| v.as_str()) {
                arr.iter().position(|b| b.get("id").and_then(|v| v.as_str()) == Some(bid)).ok_or("未找到目标 block_id")?
            } else {
                let i = args.get("block_index").and_then(|v| v.as_u64()).ok_or("请提供 block_index 或 block_id")? as usize;
                if i >= arr.len() { return Err("block_index 越界".into()); }
                i
            };
            let removed = arr.remove(idx);
            let rkind = removed.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            let saved = save_article(d, false)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("删除第 {} 个组件 ({rkind})", idx + 1);
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": false, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "articleId": id, "draftReview": draft_review(&saved), "removedKind": rkind, "remainingBlocks": saved.get("blocks").and_then(|b| b.as_array()).map(|a| a.len()).unwrap_or(0) }))
        }
        "move_block" => {
            let mut d = resolve_target_doc(args)?;
            let from = args.get("from_index").and_then(|v| v.as_u64()).ok_or("缺少 from_index")? as usize;
            let to = args.get("to_index").and_then(|v| v.as_u64()).ok_or("缺少 to_index")? as usize;
            let arr = d.get_mut("blocks").and_then(|b| b.as_array_mut()).unwrap();
            if from >= arr.len() { return Err("from_index 越界".into()); }
            let item = arr.remove(from);
            let clamped = to.min(arr.len());
            arr.insert(clamped, item);
            let saved = save_article(d, false)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("移动组件 {from} → {clamped}");
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": false, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "articleId": id, "from_index": from, "to_index": clamped, "draftReview": draft_review(&saved) }))
        }
        "apply_template" => {
            let mut d = resolve_target_doc(args)?;
            let tid = args.get("template_id").and_then(|v| v.as_str()).ok_or("缺少 template_id")?;
            let tname = apply_template_to_doc(&mut d, tid)?;
            let saved = save_article(d, false)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("套用模板「{tname}」");
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": false, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "articleId": id, "template": tname, "theme": saved.get("theme"), "draftReview": draft_review(&saved), "stats": article_stats(&saved) }))
        }
        "import_markdown" => {
            let md = args.get("markdown").and_then(|v| v.as_str()).ok_or("缺少 markdown")?;
            let scheme = args.get("scheme").and_then(|v| v.as_str()).unwrap_or("clean");
            let mode = args.get("mode").and_then(|v| v.as_str()).unwrap_or("new_article");
            let set_active = args.get("set_active").and_then(|v| v.as_bool()).unwrap_or(true);
            let mut parsed = parse_markdown_native(md, scheme)?;
            if let Some(t) = args.get("title").and_then(|v| v.as_str()) { parsed["title"] = json!(t); }
            let merged = merge_input(&mut parsed);
            let imported_cnt = parsed.get("blocks").and_then(|b| b.as_array()).map(|a| a.len()).unwrap_or(0);
            let saved = if mode == "new_article" {
                if parsed.get("title").and_then(|v| v.as_str()).unwrap_or("").is_empty() {
                    parsed["title"] = json!("Markdown 导入文章");
                }
                save_article(parsed, set_active)?
            } else {
                let mut d = resolve_target_doc(args)?;
                let new_blocks = parsed.get("blocks").and_then(|b| b.as_array()).cloned().unwrap_or_default();
                if mode == "replace" { d["blocks"] = Value::Array(new_blocks); }
                else { d.get_mut("blocks").and_then(|b| b.as_array_mut()).unwrap().extend(new_blocks); }
                save_article(d, set_active)?
            };
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let title = saved.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("Markdown {mode} →《{title}》（{imported_cnt} 块）");
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": set_active, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "articleId": id, "title": title, "mergedParagraphs": merged, "importedBlocks": imported_cnt, "draftReview": draft_review(&saved), "stats": article_stats(&saved) }))
        }
        "quick_format" => {
            let mut d = resolve_target_doc(args)?;
            let pangu = args.get("pangu").and_then(|v| v.as_bool()).unwrap_or(true);
            let clean = args.get("clean").and_then(|v| v.as_bool()).unwrap_or(true);
            let renumber = args.get("renumber").and_then(|v| v.as_bool()).unwrap_or(true);
            let unify_color = args.get("unify_color").and_then(|v| v.as_bool()).unwrap_or(false);

            if let Some(t) = d.get("title").and_then(|v| v.as_str()).map(|s| s.to_string()) {
                let mut nt = t;
                if clean { nt = clean_text(&nt); }
                if pangu { nt = pangu_text(&nt); }
                d["title"] = json!(nt);
            }
            let mut seq = 0usize;
            if let Some(blocks) = d.get_mut("blocks").and_then(|b| b.as_array_mut()) {
                for b in blocks {
                    for key in ["text", "other"] {
                        if let Some(val) = b.get(key).and_then(|v| v.as_str()).map(|s| s.to_string()) {
                            let mut nv = val;
                            if clean { nv = clean_text(&nv); }
                            if pangu { nv = pangu_text(&nv); }
                            b[key] = json!(nv);
                        }
                    }
                    let is_title = b.get("kind").and_then(|v| v.as_str()) == Some("title");
                    let is_hero = b.get("art").and_then(|a| a.get("type")).and_then(|v| v.as_str()) == Some("hero");
                    if is_title && renumber && !is_hero {
                        seq += 1;
                        b["number"] = json!(format!("{seq:02}"));
                    }
                    if unify_color {
                        b["color"] = json!("");
                        b["ownAccent"] = json!(false);
                    }
                }
            }
            let saved = save_article(d, false)?;
            let id = saved.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let title = saved.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("一键排版《{title}》");
            log_it(true, &summary, id);
            notify(json!({ "type": "article_updated", "articleId": id, "setActive": false, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "articleId": id, "title": title, "draftReview": draft_review(&saved), "stats": article_stats(&saved) }))
        }
        "export_article" => {
            let d = resolve_target_doc(args)?;
            let fmt = args.get("format").and_then(|v| v.as_str()).unwrap_or("wechat_html");
            let content = match fmt {
                "markdown" => doc_to_markdown(&d),
                "json" => serde_json::to_string_pretty(&d).unwrap_or_default(),
                _ => doc_to_wechat_html(&d),
            };
            let mut written = Value::Null;
            if let Some(out_path) = args.get("output_path").and_then(|v| v.as_str()) {
                let p = Path::new(out_path);
                if let Some(parent) = p.parent() { let _ = fs::create_dir_all(parent); }
                fs::write(p, &content).map_err(|e| format!("写入文件失败: {e}"))?;
                written = json!(out_path);
            }
            let id = d.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let title = d.get("title").and_then(|v| v.as_str()).unwrap_or("");
            log_it(true, &format!("导出《{title}》({fmt})"), id);
            let mut resp = json!({ "articleId": id, "title": title, "format": fmt, "bytes": content.len(), "writtenPath": written, "preview": content.chars().take(1000).collect::<String>() });
            if written.is_null() { resp["content"] = json!(content); }
            Ok(resp)
        }
        "open_article" => {
            let id = args.get("article_id").and_then(|v| v.as_str()).ok_or("缺少 article_id")?;
            let d = set_active_article(id)?;
            let title = d.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let summary = format!("打开《{title}》");
            log_it(true, &summary, id);
            notify(json!({ "type": "active_changed", "articleId": id, "setActive": true, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "opened": true, "id": id, "title": title, "draftReview": draft_review(&d), "stats": article_stats(&d) }))
        }
        "delete_article" => {
            let id = args.get("article_id").and_then(|v| v.as_str()).ok_or("缺少 article_id")?;
            if !delete_article(id)? { return Err(format!("未找到文章: {id}")); }
            let summary = format!("删除文章 {id}");
            log_it(true, &summary, id);
            notify(json!({ "type": "article_deleted", "articleId": id, "source": "mcp", "client": client, "summary": summary }));
            Ok(json!({ "deleted": true, "articleId": id }))
        }
        _ => Err(format!("未知工具: {name}")),
    }
}

pub fn handle_jsonrpc(req: &Value, notify: &NotifyFn, ctx: &mut McpSessionCtx) -> Option<Value> {
    let id = req.get("id").cloned();
    let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let params = req.get("params").cloned().unwrap_or(json!({}));
    if id.is_none() && method.starts_with("notifications/") { return None; }

    let result = match method {
        "initialize" => {
            let raw_name = params
                .get("clientInfo")
                .and_then(|ci| ci.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            let raw_ver = params
                .get("clientInfo")
                .and_then(|ci| ci.get("version"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            let display = friendly_client_name(raw_name);
            ctx.client_name = display.clone();
            let sess = record_mcp_client(
                &ctx.session_id,
                &display,
                raw_name,
                raw_ver,
                &ctx.transport,
                std::process::id(),
            );
            notify(json!({
                "type": "mcp_client_connected",
                "client": sess
            }));
            Ok(json!({
                "protocolVersion": params.get("protocolVersion").and_then(|v| v.as_str()).unwrap_or("2025-03-26"),
                "capabilities": {
                    "tools": { "listChanged": false },
                    "resources": { "subscribe": false, "listChanged": false },
                    "prompts": { "listChanged": false }
                },
                "serverInfo": { "name": "yejian-editor", "version": APP_VERSION }
            }))
        }
        "ping" => {
            touch_mcp_client(&ctx.session_id);
            Ok(json!({}))
        }
        "tools/list" => {
            touch_mcp_client(&ctx.session_id);
            Ok(json!({ "tools": tools_schema() }))
        }
        "tools/call" => {
            touch_mcp_client(&ctx.session_id);
            let tname = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let targs = params.get("arguments").cloned().unwrap_or(json!({}));
            match execute_tool(tname, &targs, notify, &ctx.client_name) {
                Ok(data) => Ok(json!({ "content": [{ "type": "text", "text": serde_json::to_string_pretty(&data).unwrap_or_default() }] })),
                Err(err) => {
                    append_mcp_log_with_client(tname, false, &err, "", &ctx.client_name);
                    Ok(json!({ "isError": true, "content": [{ "type": "text", "text": err }] }))
                }
            }
        }
        "resources/list" => {
            touch_mcp_client(&ctx.session_id);
            Ok(json!({
                "resources": [
                    { "uri": "yejian://agent-guide", "name": "agent-guide", "description": "页间 MCP Agent 使用与自制组件/装饰规范指南", "mimeType": "text/markdown" },
                    { "uri": "yejian://custom-components", "name": "custom-components", "description": "用户当前已保存的自制组件与装饰列表", "mimeType": "application/json" },
                    { "uri": "yejian://articles", "name": "articles", "mimeType": "application/json" },
                    { "uri": "yejian://active-article", "name": "active-article", "mimeType": "application/json" },
                    { "uri": "yejian://catalog", "name": "catalog", "mimeType": "application/json" }
                ]
            }))
        }
        "resources/read" => {
            touch_mcp_client(&ctx.session_id);
            let uri = params.get("uri").and_then(|v| v.as_str()).unwrap_or("");
            if uri == "yejian://agent-guide" {
                Ok(json!({ "contents": [{ "uri": uri, "mimeType": "text/markdown", "text": AGENT_GUIDE_MD }] }))
            } else {
                let payload = match uri {
                    "yejian://custom-components" => json!(list_custom_components()),
                    "yejian://articles" => {
                        let docs = ensure_initial_articles();
                        let st = read_state();
                        json!(docs.iter().map(|d| summarize_article(d, &st.active_doc_id)).collect::<Vec<_>>())
                    }
                    "yejian://active-article" => {
                        let d = get_active_article();
                        json!({ "id": d.get("id"), "title": d.get("title"), "theme": d.get("theme"), "draftReview": draft_review(&d), "stats": article_stats(&d), "blocks": summarize_blocks(d.get("blocks").and_then(|b| b.as_array()).map(|v| v.as_slice()).unwrap_or(&[])) })
                    }
                    "yejian://catalog" => catalog_meta().get("summary").cloned().unwrap_or(json!({})),
                    _ => return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32602, "message": format!("Unknown resource: {uri}") } })),
                };
                Ok(json!({ "contents": [{ "uri": uri, "mimeType": "application/json", "text": serde_json::to_string_pretty(&payload).unwrap_or_default() }] }))
            }
        }
        "prompts/list" => {
            touch_mcp_client(&ctx.session_id);
            Ok(json!({
                "prompts": [
                    {
                        "name": "create_custom_component",
                        "description": "引导 Agent 按微信安全 HTML/SVG 规范制作自制组件或装饰并导入页间",
                        "arguments": [
                            { "name": "requirement", "description": "用户想要的组件/装饰风格与用途", "required": false }
                        ]
                    },
                    {
                        "name": "write_wechat_article",
                        "description": "引导 Agent 使用页间 MCP 创建一篇排版精美的微信公众号推文",
                        "arguments": [
                            { "name": "topic", "description": "推文主题", "required": false }
                        ]
                    }
                ]
            }))
        }
        "prompts/get" => {
            touch_mcp_client(&ctx.session_id);
            let pname = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let args = params.get("arguments").cloned().unwrap_or(json!({}));
            match pname {
                "create_custom_component" => {
                    let req_text = args.get("requirement").and_then(|v| v.as_str()).unwrap_or("请为用户设计一款美观、适配主题色的公众号自制组件");
                    Ok(json!({
                        "description": "自制微信安全组件与装饰",
                        "messages": [{
                            "role": "user",
                            "content": {
                                "type": "text",
                                "text": format!("{AGENT_GUIDE_MD}\n\n---\n用户需求：{req_text}\n请直接调用 `import_custom_component`（可设 `insert_into_article: true`）完成导入。")
                            }
                        }]
                    }))
                }
                "write_wechat_article" => {
                    let topic = args.get("topic").and_then(|v| v.as_str()).unwrap_or("由用户指定主题");
                    Ok(json!({
                        "description": "创作公众号推文",
                        "messages": [{
                            "role": "user",
                            "content": {
                                "type": "text",
                                "text": format!("请使用页间 MCP 工具为以下主题创作一篇结构清晰、图文并茂的公众号推文：{topic}。先用 `list_styles_and_templates` 了解可用插画与模板，再用 `create_article` 生成，最后执行 `quick_format` 优化排版。")
                            }
                        }]
                    }))
                }
                _ => Err((-32602, format!("Unknown prompt: {pname}"))),
            }
        }
        _ => Err((-32601, format!("Method not found: {method}"))),
    };

    let req_id = id.unwrap_or(Value::Null);
    match result {
        Ok(res) => Some(json!({ "jsonrpc": "2.0", "id": req_id, "result": res })),
        Err((code, msg)) => Some(json!({ "jsonrpc": "2.0", "id": req_id, "error": { "code": code, "message": msg } })),
    }
}

pub fn run_stdio_mcp() {
    let port = get_port();
    let notify: NotifyFn = Arc::new(move |payload| {
        if std::env::var("YEJIAN_DISABLE_IPC_NOTIFY").as_deref() == Ok("1") { return; }
        let body = payload.to_string();
        std::thread::spawn(move || {
            if let Ok(rt) = tokio::runtime::Builder::new_current_thread().enable_all().build() {
                rt.block_on(async move {
                    if let Ok(client) = reqwest::Client::builder().timeout(std::time::Duration::from_millis(450)).build() {
                        let _ = client.post(format!("http://127.0.0.1:{port}/api/sync-notify"))
                            .header("Content-Type", "application/json")
                            .body(body)
                            .send()
                            .await;
                    }
                });
            }
        });
    });

    let mut ctx = McpSessionCtx::new("stdio");
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines() {
        let Ok(raw) = line else { break };
        let trimmed = raw.trim();
        if trimmed.is_empty() { continue; }
        let Ok(msg) = serde_json::from_str::<Value>(trimmed) else { continue };
        if let Some(resp) = handle_jsonrpc(&msg, &notify, &mut ctx) {
            if let Ok(out) = serde_json::to_string(&resp) {
                let _ = writeln!(stdout, "{out}");
                let _ = stdout.flush();
            }
        }
    }
    if !ctx.client_name.is_empty() {
        disconnect_mcp_client(&ctx.session_id);
        notify(json!({
            "type": "mcp_client_disconnected",
            "sessionId": ctx.session_id,
            "clientName": ctx.client_name
        }));
    }
}
