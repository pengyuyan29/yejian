use serde_json::Value;
use std::sync::OnceLock;

static CATALOG_META_RAW: &str = include_str!("../assets/catalog-meta.json");
pub static OFFLINE_RESOURCES_JSON: &str = include_str!("../assets/resources.json");
pub static OFFLINE_LIBRARY_JSON: &str = include_str!("../assets/library-1.json");
static CATALOG_META: OnceLock<Value> = OnceLock::new();

pub fn catalog_meta() -> &'static Value {
    CATALOG_META.get_or_init(|| {
        serde_json::from_str(CATALOG_META_RAW).expect("valid embedded catalog-meta.json")
    })
}

pub fn mime_for_name(name: &str) -> &'static str {
    let ext = name.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "svg" => "image/svg+xml; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "json" => "application/json; charset=utf-8",
        "md" | "markdown" | "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}
