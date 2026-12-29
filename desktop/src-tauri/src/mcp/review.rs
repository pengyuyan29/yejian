use super::{esc_html, render_custom_html};
use crate::store::has_photo;
use serde_json::{json, Value};
use std::collections::HashSet;

fn field<'a>(b: &'a Value, key: &str) -> &'a str {
    b[key].as_str().unwrap_or("")
}

fn plain(b: &Value) -> bool {
    b["kind"] == "text"
        && matches!(b["variant"].as_i64(), Some(0 | 1))
        && b["art"].is_null()
        && field(b, "skin").is_empty()
        && field(b, "customHtml").is_empty()
        && b["runs"].as_array().map_or(true, Vec::is_empty)
        && !field(b, "text").trim().is_empty()
        && !field(b, "text").trim_start().starts_with("• ")
}

// 只合并新输入的段落，已保存的组件仍可按原 ID 单独修改。
pub(super) fn merge_input(d: &mut Value) -> usize {
    let Some(blocks) = d["blocks"].as_array_mut() else {
        return 0;
    };
    let count = blocks.len();
    let mut out: Vec<Value> = Vec::with_capacity(count);
    for block in blocks.drain(..) {
        if let Some(prev) = out.last_mut() {
            if plain(prev)
                && plain(&block)
                && [
                    "variant", "size", "leading", "spacing", "align", "color", "bold", "italic",
                    "under", "indent", "space", "label", "other", "number",
                ]
                .iter()
                .all(|&key| prev[key] == block[key])
            {
                if let Value::String(text) = &mut prev["text"] {
                    text.push_str("\n\n");
                    text.push_str(field(&block, "text"));
                    continue;
                }
            }
        }
        out.push(block);
    }
    *blocks = out;
    count - blocks.len()
}

fn text_len(text: &str) -> usize {
    esc_html(text).replace('\n', "<br>").chars().count()
}

// MCP 进程没有 WebView。按组件估算内联样式、表格和图片链接，用于写入后即时反馈。
pub(super) fn draft_review(d: &Value) -> Value {
    let title = field(d, "title").trim().chars().count();
    let mut issues = Vec::new();
    let mut sources = HashSet::new();
    let mut estimated = 0;
    let mut has_body = false;
    let mut largest = (0, 0);
    let mut illustrations = 0;
    let mut previous: Option<&Value> = None;
    if title == 0 || title > 64 {
        issues.push(format!("标题为 {title} 字，请调整到 1 至 64 字。"));
    }
    for (index, b) in d["blocks"].as_array().into_iter().flatten().enumerate() {
        let kind = field(b, "kind");
        let text = field(b, "text");
        let other = field(b, "other");
        has_body |= !text.trim().is_empty()
            || !other.trim().is_empty()
            || has_photo(b)
            || matches!(kind, "table" | "custom");
        let mut cost = text_len(text)
            + text_len(other)
            + match kind {
                "text" if plain(b) => {
                    // 同样式正文在同步时共用外层，后续只增加一个带段距的容器。
                    let shared = previous.is_some_and(|prev| {
                        plain(prev)
                            && [
                                "variant", "size", "leading", "spacing", "align", "color", "bold",
                                "italic", "under", "indent",
                            ]
                            .iter()
                            .all(|&key| prev[key] == b[key])
                    });
                    if shared {
                        44
                    } else {
                        245
                    }
                }
                "custom" => {
                    let html = render_custom_html(
                        field(b, "customHtml"),
                        text,
                        field(d, "theme"),
                        field(b, "color"),
                        field(b, "number"),
                        field(b, "label"),
                    );
                    illustrations += html.matches("<svg").count() + html.matches("<img").count();
                    html.chars().count().saturating_sub(text_len(text)) + 64
                }
                "table" => {
                    let mut total = 500;
                    for row in b["rows"].as_array().into_iter().flatten() {
                        total += 45;
                        for cell in row.as_array().into_iter().flatten() {
                            total += 170 + text_len(cell.as_str().unwrap_or(""));
                        }
                    }
                    total
                }
                _ => 430,
            };
        if has_photo(b) {
            let pair = kind == "grid" && b["variant"] == 3;
            for key in ["src", "src2"].iter().take(if pair { 2 } else { 1 }) {
                let src = field(b, key);
                if src.is_empty() {
                    issues.push(format!("请补齐第 {} 个组件的图片。", index + 1));
                } else {
                    sources.insert(src);
                }
                cost += 256;
            }
        }
        if !b["art"].is_null() {
            illustrations += 1;
            cost += 650;
        }
        if !field(b, "skin").is_empty() {
            cost += 350;
        }
        if cost > largest.1 {
            largest = (index + 1, cost);
        }
        previous = Some(b);
        estimated += cost;
    }
    if !has_body {
        issues.push("请补充正文或图片。".into());
    }
    if sources.is_empty() {
        issues.push("同步时请另选封面。".into());
    }
    let images = sources.len() + illustrations;
    if images > 40 {
        issues.push("图片和插画预计超过 40 张，请减少或复用配图。".into());
    }
    if estimated >= 18000 {
        issues.push(format!(
            "正文含排版预计 {estimated}/20000 字符，第 {} 个组件占用最多，请精简样式或拆分文章。",
            largest.0
        ));
    }
    json!({
        "status": if issues.is_empty() { "ok" } else { "attention" },
        "overLimit": title > 64 || estimated > 20000 || images > 40,
        "estimatedChars": estimated, "charLimit": 20000, "titleChars": title,
        "estimatedImages": images, "imageLimit": 40, "issues": issues
    })
}

// 首段保留可直接解析的完整 JSON，独立文本便于调用端展示提醒。
#[derive(serde::Serialize)]
struct WarnedResult<'a> {
    warning: &'a str,
    #[serde(flatten)]
    data: &'a Value,
}

pub(super) fn tool_result(tool: &str, data: Value) -> Value {
    let review = &data["draftReview"];
    if review["overLimit"] != true || matches!(tool, "get_article" | "open_article") {
        return json!({ "content": [{ "type": "text", "text": serde_json::to_string_pretty(&data).unwrap_or_default() }] });
    }
    let title = review["titleChars"].as_u64().unwrap_or_default();
    let chars = review["estimatedChars"].as_u64().unwrap_or_default();
    let images = review["estimatedImages"].as_u64().unwrap_or_default();
    let mut reasons = Vec::new();
    if title > 64 {
        reasons.push(format!("标题 {title}/64 字，请缩短 {} 字。", title - 64));
    }
    if chars > 20000 {
        reasons.push(format!(
            "正文含排版预计 {chars}/20000 字符，超出约 {} 字符，请精简样式或拆分文章。",
            chars - 20000
        ));
    }
    if images > 40 {
        reasons.push(format!("图片和插画预计 {images}/40 张，请减少或复用配图。"));
    }
    let warning = format!(
        "微信草稿超限提醒，本次编辑已保存。{}请修改原稿并用 get_article 复查。",
        reasons.join("")
    );
    let result = WarnedResult {
        warning: &warning,
        data: &data,
    };
    json!({ "content": [
        { "type": "text", "text": serde_json::to_string_pretty(&result).expect("JSON tool result") },
        { "type": "text", "text": warning }
    ] })
}
