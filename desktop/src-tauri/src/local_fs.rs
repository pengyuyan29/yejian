use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

const IMAGE_EXTS: &[&str] = &["jpg", "jpeg", "png", "webp", "gif", "bmp", "avif", "svg"];
const DOC_EXTS: &[&str] = &["md", "markdown", "txt", "text", "html", "htm", "json", "csv"];

pub struct LocalFs {
    home_dir: PathBuf,
    media_index: Mutex<HashMap<String, PathBuf>>,
    next_id: Mutex<u64>,
}

impl LocalFs {
    pub fn new() -> Self {
        let home = env::var("USERPROFILE")
            .or_else(|_| env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string());
        Self {
            home_dir: PathBuf::from(home),
            media_index: Mutex::new(HashMap::new()),
            next_id: Mutex::new(1),
        }
    }

    fn ext(p: &Path) -> String {
        p.extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase()
    }

    fn mtime_ms(md: &fs::Metadata) -> i64 {
        md.modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0)
    }

    fn is_drive_spec(s: &str) -> bool {
        let b = s.as_bytes();
        b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':'
    }

    fn clean_canon(p: &Path) -> PathBuf {
        let raw = p.to_string_lossy();
        if let Some(stripped) = raw.strip_prefix(r"\\?\") {
            PathBuf::from(stripped)
        } else {
            p.to_path_buf()
        }
    }

    /// Safely resolves either home-relative paths (`Desktop`, `Pictures/a.png`)
    /// or Windows drive paths (`D:`, `F:/Photos/a.png`) while rejecting `..` traversal.
    pub fn resolve_safe_file(&self, rel: &str) -> Option<PathBuf> {
        let trimmed = rel.trim().replace('\\', "/");
        if trimmed.split('/').any(|seg| seg == "..") {
            return None;
        }
        if trimmed.is_empty() {
            return Some(self.home_dir.clone());
        }
        let candidate = if Self::is_drive_spec(&trimmed) {
            let mut s = trimmed.clone();
            if s.len() == 2 {
                s.push('/');
            }
            PathBuf::from(s.replace('/', "\\"))
        } else {
            let clean = trimmed.trim_start_matches('/');
            self.home_dir.join(clean.replace('/', "\\"))
        };
        if candidate.exists() {
            Some(Self::clean_canon(&fs::canonicalize(&candidate).unwrap_or(candidate)))
        } else {
            None
        }
    }

    fn rel_of(&self, abs: &Path) -> String {
        let clean = Self::clean_canon(abs);
        let home_clean = Self::clean_canon(&fs::canonicalize(&self.home_dir).unwrap_or_else(|_| self.home_dir.clone()));
        if clean == home_clean {
            return String::new();
        }
        if let Ok(rel) = clean.strip_prefix(&home_clean) {
            return rel.to_string_lossy().replace('\\', "/");
        }
        let s = clean.to_string_lossy().replace('\\', "/");
        if s.len() == 3 && Self::is_drive_spec(&s) && s.ends_with('/') {
            s[..2].to_string()
        } else {
            s.trim_end_matches('/').to_string()
        }
    }

    fn parent_of(&self, norm_path: &str) -> String {
        if norm_path.is_empty() {
            return String::new();
        }
        if norm_path.len() == 2 && Self::is_drive_spec(norm_path) {
            return String::new();
        }
        match norm_path.rfind('/') {
            Some(pos) => norm_path[..pos].to_string(),
            None => String::new(),
        }
    }

    fn url_encode(s: &str) -> String {
        let mut out = String::with_capacity(s.len());
        for b in s.as_bytes() {
            let c = *b as char;
            if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '~') {
                out.push(c);
            } else {
                out.push_str(&format!("%{:02X}", b));
            }
        }
        out
    }

    fn shortcuts(&self) -> Vec<Value> {
        let candidates = [
            ("Desktop", "桌面"),
            ("Downloads", "下载"),
            ("Documents", "文档"),
            ("Pictures", "图片"),
            ("Pictures/Screenshots", "截图"),
        ];
        let mut out = Vec::new();
        for (rel, name) in candidates {
            if let Some(p) = self.resolve_safe_file(rel) {
                if p.is_dir() {
                    out.push(json!({ "path": rel, "name": name }));
                }
            }
        }
        // Enumerate all available Windows drives (C:, D:, E:, F:, ...)
        for letter in b'C'..=b'Z' {
            let ch = letter as char;
            let root = format!("{ch}:\\");
            if Path::new(&root).is_dir() {
                out.push(json!({ "path": format!("{ch}:"), "name": format!("本地磁盘 ({ch}:)") }));
            }
        }
        out
    }

    pub fn list_local_dir(&self, rel: &str, mode: &str, query: &str) -> Value {
        let dir = self
            .resolve_safe_file(rel)
            .filter(|p| p.is_dir())
            .unwrap_or_else(|| self.home_dir.clone());
        let norm_path = self.rel_of(&dir);
        let parent_path = self.parent_of(&norm_path);
        let allowed = if mode == "document" { DOC_EXTS } else { IMAGE_EXTS };
        let kw = query.trim().to_ascii_lowercase();

        let mut dirs: Vec<Value> = Vec::new();
        let mut files: Vec<Value> = Vec::new();

        let push_file = |files: &mut Vec<Value>, p: &Path, md: &fs::Metadata| {
            let rel_p = self.rel_of(p);
            let enc = Self::url_encode(&rel_p);
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
            let src_name = p
                .parent()
                .and_then(|pp| pp.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or("本机存储")
                .to_string();
            let mut obj = json!({
                "id": format!("fs:{rel_p}"),
                "relPath": rel_p,
                "name": name,
                "source": src_name,
                "size": md.len(),
                "date": Self::mtime_ms(md),
                "ext": Self::ext(p),
                "isDir": false
            });
            if mode != "document" {
                obj["thumb"] = json!(format!("http://yjfs.localhost/fs/raw?path={enc}"));
                obj["src"] = json!(format!("http://yjfs.localhost/fs/raw?path={enc}"));
            }
            files.push(obj);
        };

        if kw.is_empty() {
            if let Ok(rd) = fs::read_dir(&dir) {
                for ent in rd.flatten() {
                    let name = ent.file_name().to_string_lossy().to_string();
                    if name.starts_with('.') || name.starts_with('$') || name == "System Volume Information" {
                        continue;
                    }
                    let p = ent.path();
                    let Ok(md) = fs::metadata(&p) else { continue };
                    if md.is_dir() {
                        let rel_p = self.rel_of(&p);
                        dirs.push(json!({
                            "id": format!("fsdir:{rel_p}"),
                            "relPath": rel_p,
                            "name": name,
                            "date": Self::mtime_ms(&md),
                            "isDir": true
                        }));
                    } else if md.is_file() && allowed.contains(&Self::ext(&p).as_str()) {
                        push_file(&mut files, &p, &md);
                    }
                }
            }
            dirs.sort_by(|a, b| {
                a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_lowercase()
                    .cmp(&b.get("name").and_then(|v| v.as_str()).unwrap_or("").to_lowercase())
            });
            files.sort_by(|a, b| {
                b.get("date").and_then(|v| v.as_i64()).unwrap_or(0)
                    .cmp(&a.get("date").and_then(|v| v.as_i64()).unwrap_or(0))
            });
        } else {
            let mut q = VecDeque::new();
            q.push_back((dir, 0usize));
            let mut visited = 0usize;
            while let Some((cur, depth)) = q.pop_front() {
                if visited >= 200 || files.len() >= 120 {
                    break;
                }
                visited += 1;
                let Ok(rd) = fs::read_dir(&cur) else { continue };
                for ent in rd.flatten() {
                    let name = ent.file_name().to_string_lossy().to_string();
                    if name.starts_with('.') || name.starts_with('$') || name == "node_modules" {
                        continue;
                    }
                    let p = ent.path();
                    let Ok(md) = fs::metadata(&p) else { continue };
                    if md.is_dir() {
                        if depth == 0 && name.to_ascii_lowercase().contains(&kw) && dirs.len() < 40 {
                            let rel_p = self.rel_of(&p);
                            dirs.push(json!({
                                "id": format!("fsdir:{rel_p}"),
                                "relPath": rel_p,
                                "name": name,
                                "date": Self::mtime_ms(&md),
                                "isDir": true
                            }));
                        }
                        if depth < 2 {
                            q.push_back((p, depth + 1));
                        }
                    } else if md.is_file()
                        && allowed.contains(&Self::ext(&p).as_str())
                        && name.to_ascii_lowercase().contains(&kw)
                    {
                        push_file(&mut files, &p, &md);
                        if files.len() >= 120 {
                            break;
                        }
                    }
                }
            }
        }

        dirs.truncate(160);
        files.truncate(240);
        json!({
            "granted": true,
            "rootName": "本机存储",
            "path": norm_path,
            "parent": parent_path,
            "shortcuts": self.shortcuts(),
            "dirs": dirs,
            "files": files
        })
    }

    pub fn read_local_text(&self, rel: &str) -> Value {
        let Some(abs) = self.resolve_safe_file(rel) else {
            return json!({ "ok": false, "error": "无法读取该文件" });
        };
        let Ok(md) = fs::metadata(&abs) else {
            return json!({ "ok": false, "error": "文件不存在" });
        };
        if !md.is_file() {
            return json!({ "ok": false, "error": "目标不是普通文件" });
        }
        if md.len() > 512_000 {
            return json!({ "ok": false, "error": "文件超过 500 KB，请分段后导入" });
        }
        match fs::read_to_string(&abs) {
            Ok(text) if !text.contains('\0') => json!({ "ok": true, "text": text, "size": md.len() }),
            Ok(_) => json!({ "ok": false, "error": "请选择 UTF-8 编码的 Markdown 或纯文本文件" }),
            Err(_) => json!({ "ok": false, "error": "读取文本文件失败" }),
        }
    }

    pub fn list_media(&self, bucket: &str, query: &str) -> Value {
        let folders = [
            ("截图", self.home_dir.join("Pictures").join("Screenshots")),
            ("图片", self.home_dir.join("Pictures")),
            ("桌面", self.home_dir.join("Desktop")),
            ("下载", self.home_dir.join("Downloads")),
        ];
        let kw = query.trim().to_ascii_lowercase();
        let mut counts: Vec<(String, usize)> = Vec::new();
        let mut all_items: Vec<Value> = Vec::new();
        let mut seen: HashSet<PathBuf> = HashSet::new();

        for (bname, dir) in folders {
            if !dir.is_dir() {
                continue;
            }
            let Ok(rd) = fs::read_dir(&dir) else { continue };
            let mut cnt = 0usize;
            for ent in rd.flatten() {
                let p = ent.path();
                if !p.is_file() || !IMAGE_EXTS.contains(&Self::ext(&p).as_str()) {
                    continue;
                }
                if !seen.insert(p.clone()) {
                    continue;
                }
                let Ok(md) = fs::metadata(&p) else { continue };
                cnt += 1;
                let id = self.register_media(&p);
                let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
                all_items.push(json!({
                    "id": id,
                    "name": name,
                    "bucket": bname,
                    "size": md.len(),
                    "date": Self::mtime_ms(&md),
                    "width": 0,
                    "height": 0,
                    "mime": crate::assets::mime_for_name(&name),
                    "thumb": format!("http://yjfs.localhost/media/full/{id}"),
                    "src": format!("http://yjfs.localhost/media/full/{id}")
                }));
            }
            if cnt > 0 {
                counts.push((bname.to_string(), cnt));
            }
        }

        all_items.sort_by(|a, b| {
            b.get("date").and_then(|v| v.as_i64()).unwrap_or(0)
                .cmp(&a.get("date").and_then(|v| v.as_i64()).unwrap_or(0))
        });

        let total = all_items.len();
        let items: Vec<Value> = all_items
            .into_iter()
            .filter(|it| {
                let bn = it.get("bucket").and_then(|v| v.as_str()).unwrap_or("");
                let nm = it.get("name").and_then(|v| v.as_str()).unwrap_or("");
                if !bucket.is_empty() && bucket != "all" && bn != bucket {
                    return false;
                }
                if !kw.is_empty()
                    && !nm.to_ascii_lowercase().contains(&kw)
                    && !bn.to_ascii_lowercase().contains(&kw)
                {
                    return false;
                }
                true
            })
            .take(180)
            .collect();

        let mut buckets = vec![json!({ "id": "all", "name": "全部照片", "count": total })];
        for (name, count) in counts {
            buckets.push(json!({ "id": name, "name": name, "count": count }));
        }
        json!({ "granted": true, "buckets": buckets, "items": items })
    }

    fn register_media(&self, p: &Path) -> String {
        let mut map = self.media_index.lock().unwrap();
        for (k, v) in map.iter() {
            if v == p {
                return k.clone();
            }
        }
        let mut next = self.next_id.lock().unwrap();
        let id = next.to_string();
        *next += 1;
        map.insert(id.clone(), p.to_path_buf());
        id
    }

    pub fn resolve_media(&self, id: &str) -> Option<PathBuf> {
        self.media_index.lock().unwrap().get(id).cloned()
    }
}
