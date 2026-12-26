use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

const SERVER_KEY: &str = "yejian-editor";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentInfo {
    pub id: String,
    pub name: String,
    pub category: String,
    pub detected: bool,
    pub status: String, // "connected" | "outdated" | "available" | "manual" | "not_installed"
    #[serde(rename = "canAutoConnect")]
    pub can_auto_connect: bool,
    #[serde(rename = "configPath")]
    pub config_path: String,
    #[serde(rename = "configuredCommand")]
    pub configured_command: String,
    pub transport: String,
    pub note: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ConfigFormat {
    JsonMcpServers,      // { "mcpServers": { "yejian-editor": { command, args } } }
    JsonClaudeCode,      // { "mcpServers": { "yejian-editor": { type: "stdio", command, args } } }
    JsonVsCodeServers,   // { "servers": { "yejian-editor": { type: "stdio", command, args } } }
    JsonClineServers,    // { "mcpServers": { "yejian-editor": { command, args, disabled: false } } }
    JsonOpenCode,        // { "mcp": { "yejian-editor": { type: "local", command: [exe, "--mcp"], enabled: true } } }
    TomlCodex,           // [mcp_servers.yejian-editor]
    ManualOnly,          // GUI-DB based clients (e.g. Cherry Studio)
}

struct AgentSpec {
    id: &'static str,
    name: &'static str,
    category: &'static str,
    format: ConfigFormat,
    config_path: PathBuf,
    detect_paths: Vec<PathBuf>,
    note: &'static str,
}

fn home_dir() -> PathBuf {
    env::var("USERPROFILE")
        .or_else(|_| env::var("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."))
}

fn appdata_dir() -> PathBuf {
    env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| home_dir().join("AppData").join("Roaming"))
}

fn local_appdata_dir() -> PathBuf {
    env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| home_dir().join("AppData").join("Local"))
}

pub fn current_exe_string() -> String {
    env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| "页间.exe".to_string())
}

fn normalize_path_cmp(p: &str) -> String {
    p.trim()
        .trim_matches('"')
        .replace('/', "\\")
        .to_ascii_lowercase()
}

fn build_agent_specs() -> Vec<AgentSpec> {
    let home = home_dir();
    let appdata = appdata_dir();
    let local = local_appdata_dir();

    vec![
        AgentSpec {
            id: "antigravity",
            name: "Antigravity",
            category: "AI IDE",
            format: ConfigFormat::JsonMcpServers,
            config_path: if home.join(".gemini").join("config").exists() {
                home.join(".gemini").join("config").join("mcp_config.json")
            } else {
                home.join(".gemini").join("antigravity").join("mcp_config.json")
            },
            detect_paths: vec![
                home.join(".gemini").join("config"),
                home.join(".gemini").join("antigravity"),
            ],
            note: "写入 ~/.gemini/config/mcp_config.json（旧版回退至 ~/.gemini/antigravity/mcp_config.json）",
        },
        AgentSpec {
            id: "claude-code",
            name: "Claude Code",
            category: "CLI Agent",
            format: ConfigFormat::JsonClaudeCode,
            config_path: home.join(".claude.json"),
            detect_paths: vec![home.join(".claude.json"), home.join(".claude")],
            note: "写入 ~/.claude.json 的 mcpServers",
        },
        AgentSpec {
            id: "codex",
            name: "Codex",
            category: "CLI Agent",
            format: ConfigFormat::TomlCodex,
            config_path: home.join(".codex").join("config.toml"),
            detect_paths: vec![home.join(".codex")],
            note: "写入 ~/.codex/config.toml 的 [mcp_servers.yejian-editor]",
        },
        AgentSpec {
            id: "claude-desktop",
            name: "Claude Desktop",
            category: "桌面端",
            format: ConfigFormat::JsonMcpServers,
            config_path: appdata.join("Claude").join("claude_desktop_config.json"),
            detect_paths: vec![appdata.join("Claude"), local.join("AnthropicClaude")],
            note: "写入 Claude Desktop 配置文件，接入后重启 Claude 生效",
        },
        AgentSpec {
            id: "cursor",
            name: "Cursor",
            category: "AI IDE",
            format: ConfigFormat::JsonMcpServers,
            config_path: home.join(".cursor").join("mcp.json"),
            detect_paths: vec![home.join(".cursor"), appdata.join("Cursor")],
            note: "写入 ~/.cursor/mcp.json 全局 MCP 配置",
        },
        AgentSpec {
            id: "windsurf",
            name: "Windsurf",
            category: "AI IDE",
            format: ConfigFormat::JsonMcpServers,
            config_path: home.join(".codeium").join("windsurf").join("mcp_config.json"),
            detect_paths: vec![home.join(".codeium").join("windsurf"), appdata.join("Windsurf")],
            note: "写入 ~/.codeium/windsurf/mcp_config.json",
        },
        AgentSpec {
            id: "gemini-cli",
            name: "Gemini CLI",
            category: "CLI Agent",
            format: ConfigFormat::JsonMcpServers,
            config_path: home.join(".gemini").join("settings.json"),
            detect_paths: vec![home.join(".gemini").join("settings.json")],
            note: "写入 ~/.gemini/settings.json",
        },
        AgentSpec {
            id: "vscode",
            name: "VS Code",
            category: "编辑器",
            format: ConfigFormat::JsonVsCodeServers,
            config_path: appdata.join("Code").join("User").join("mcp.json"),
            detect_paths: vec![appdata.join("Code").join("User")],
            note: "写入 VS Code 用户级 mcp.json",
        },
        AgentSpec {
            id: "cline",
            name: "Cline",
            category: "VS Code 插件",
            format: ConfigFormat::JsonClineServers,
            config_path: appdata
                .join("Code")
                .join("User")
                .join("globalStorage")
                .join("saoudrizwan.claude-dev")
                .join("settings")
                .join("cline_mcp_settings.json"),
            detect_paths: vec![appdata
                .join("Code")
                .join("User")
                .join("globalStorage")
                .join("saoudrizwan.claude-dev")],
            note: "写入 Cline MCP 配置文件",
        },
        AgentSpec {
            id: "roo-code",
            name: "Roo Code",
            category: "VS Code 插件",
            format: ConfigFormat::JsonClineServers,
            config_path: appdata
                .join("Code")
                .join("User")
                .join("globalStorage")
                .join("rooveterinaryinc.roo-cline")
                .join("settings")
                .join("mcp_settings.json"),
            detect_paths: vec![appdata
                .join("Code")
                .join("User")
                .join("globalStorage")
                .join("rooveterinaryinc.roo-cline")],
            note: "写入 Roo Code MCP 配置文件",
        },
        AgentSpec {
            id: "trae",
            name: "Trae",
            category: "AI IDE",
            format: ConfigFormat::JsonMcpServers,
            config_path: appdata.join("Trae").join("User").join("mcp.json"),
            detect_paths: vec![appdata.join("Trae").join("User")],
            note: "写入 Trae 全局 mcp.json",
        },
        AgentSpec {
            id: "kiro",
            name: "Kiro",
            category: "AI IDE",
            format: ConfigFormat::JsonMcpServers,
            config_path: home.join(".kiro").join("settings").join("mcp.json"),
            detect_paths: vec![home.join(".kiro")],
            note: "写入 ~/.kiro/settings/mcp.json",
        },
        AgentSpec {
            id: "opencode",
            name: "OpenCode",
            category: "CLI Agent",
            format: ConfigFormat::JsonOpenCode,
            config_path: home.join(".config").join("opencode").join("opencode.json"),
            detect_paths: vec![home.join(".config").join("opencode")],
            note: "写入 ~/.config/opencode/opencode.json",
        },
        AgentSpec {
            id: "cherry-studio",
            name: "Cherry Studio",
            category: "桌面端",
            format: ConfigFormat::ManualOnly,
            config_path: appdata.join("CherryStudio"),
            detect_paths: vec![
                appdata.join("CherryStudio"),
                local.join("Programs").join("Cherry Studio"),
            ],
            note: "Cherry Studio 使用内部数据库，请复制下方配置在「设置 → MCP 服务器」中粘贴导入",
        },
    ]
}

fn find_json_server<'a>(root: &'a Value, format: ConfigFormat) -> Option<&'a Value> {
    let container_key = match format {
        ConfigFormat::JsonVsCodeServers => "servers",
        ConfigFormat::JsonOpenCode => "mcp",
        _ => "mcpServers",
    };
    let map = root.get(container_key)?.as_object()?;
    map.get(SERVER_KEY).or_else(|| map.get("yejian"))
}

fn extract_json_command(entry: &Value, format: ConfigFormat) -> (String, String) {
    if let Some(url) = entry
        .get("url")
        .or_else(|| entry.get("serverUrl"))
        .and_then(|v| v.as_str())
    {
        return (url.to_string(), "http".to_string());
    }
    if format == ConfigFormat::JsonOpenCode {
        if let Some(arr) = entry.get("command").and_then(|v| v.as_array()) {
            let cmd = arr.first().and_then(|v| v.as_str()).unwrap_or("");
            return (cmd.to_string(), "stdio".to_string());
        }
    }
    let cmd = entry
        .get("command")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    (cmd.to_string(), "stdio".to_string())
}

fn is_toml_section_header(line: &str) -> bool {
    let t = line.trim();
    t.starts_with('[') && t.ends_with(']') && !t.starts_with("[[")
}

fn is_yejian_toml_header(line: &str) -> bool {
    let t = line.trim();
    matches!(
        t,
        "[mcp_servers.yejian-editor]"
            | "[mcp_servers.\"yejian-editor\"]"
            | "[mcp_servers.'yejian-editor']"
            | "[mcp_servers.yejian]"
    )
}

fn parse_toml_yejian(content: &str) -> Option<(String, String)> {
    let mut in_section = false;
    let mut cmd = String::new();
    let mut transport = "stdio".to_string();
    for line in content.lines() {
        let trimmed = line.trim();
        if is_toml_section_header(trimmed) {
            if is_yejian_toml_header(trimmed) {
                in_section = true;
                continue;
            } else if in_section {
                break;
            }
        }
        if in_section {
            if let Some((k, v)) = trimmed.split_once('=') {
                let key = k.trim();
                let val = v.trim();
                let unquoted = if (val.starts_with('"') && val.ends_with('"')) && val.len() >= 2 {
                    val[1..val.len() - 1].replace("\\\\", "\\")
                } else if (val.starts_with('\'') && val.ends_with('\'')) && val.len() >= 2 {
                    val[1..val.len() - 1].to_string()
                } else {
                    val.to_string()
                };
                if key == "command" {
                    cmd = unquoted;
                    transport = "stdio".to_string();
                } else if key == "url" {
                    cmd = unquoted;
                    transport = "http".to_string();
                }
            }
        }
    }
    if in_section || !cmd.is_empty() {
        Some((cmd, transport))
    } else {
        None
    }
}

fn remove_toml_yejian_section(content: &str) -> String {
    let mut out: Vec<&str> = Vec::new();
    let mut skipping = false;
    for line in content.lines() {
        let trimmed = line.trim();
        if is_toml_section_header(trimmed) {
            if is_yejian_toml_header(trimmed) {
                skipping = true;
                continue;
            } else {
                skipping = false;
            }
        }
        if !skipping {
            out.push(line);
        }
    }
    let joined = out.join("\n").trim_end().to_string();
    if joined.is_empty() {
        String::new()
    } else {
        format!("{joined}\n")
    }
}

fn inspect_spec(spec: &AgentSpec, current_exe: &str, http_url: &str) -> AgentInfo {
    let detected = spec.config_path.exists() || spec.detect_paths.iter().any(|p| p.exists());
    let cur_norm = normalize_path_cmp(current_exe);
    let url_norm = http_url.trim().to_ascii_lowercase();

    let mut configured_cmd = String::new();
    let mut transport = "stdio".to_string();
    let mut has_entry = false;

    if spec.config_path.is_file() {
        if let Ok(raw) = fs::read_to_string(&spec.config_path) {
            match spec.format {
                ConfigFormat::TomlCodex => {
                    if let Some((c, t)) = parse_toml_yejian(&raw) {
                        has_entry = true;
                        configured_cmd = c;
                        transport = t;
                    }
                }
                ConfigFormat::ManualOnly => {}
                fmt => {
                    if let Ok(val) = serde_json::from_str::<Value>(&raw) {
                        if let Some(entry) = find_json_server(&val, fmt) {
                            let (c, t) = extract_json_command(entry, fmt);
                            has_entry = true;
                            configured_cmd = c;
                            transport = t;
                        }
                    }
                }
            }
        }
    }

    let status = if spec.format == ConfigFormat::ManualOnly {
        if detected { "manual" } else { "not_installed" }
    } else if has_entry {
        let cfg_norm = normalize_path_cmp(&configured_cmd);
        let matches_exe = !cfg_norm.is_empty() && cfg_norm == cur_norm;
        let matches_http = transport == "http" && configured_cmd.trim().to_ascii_lowercase() == url_norm;
        if matches_exe || matches_http {
            "connected"
        } else {
            "outdated"
        }
    } else if detected {
        "available"
    } else {
        "not_installed"
    };

    AgentInfo {
        id: spec.id.to_string(),
        name: spec.name.to_string(),
        category: spec.category.to_string(),
        detected,
        status: status.to_string(),
        can_auto_connect: spec.format != ConfigFormat::ManualOnly,
        config_path: spec.config_path.to_string_lossy().to_string(),
        configured_command: configured_cmd,
        transport,
        note: spec.note.to_string(),
    }
}

pub fn discover_agents(port: u16) -> Vec<AgentInfo> {
    let exe = current_exe_string();
    let http_url = format!("http://127.0.0.1:{port}/mcp");
    let mut list: Vec<AgentInfo> = build_agent_specs()
        .iter()
        .map(|s| inspect_spec(s, &exe, &http_url))
        .collect();

    list.sort_by_key(|a| match a.status.as_str() {
        "connected" => 0,
        "outdated" => 1,
        "available" => 2,
        "manual" => 3,
        _ => 4,
    });
    list
}

fn atomic_write_file(path: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("无法创建配置目录: {e}"))?;
    }
    let tmp = path.with_extension(format!("yejian.{}.tmp", std::process::id()));
    fs::write(&tmp, content).map_err(|e| format!("写入临时配置失败: {e}"))?;
    if fs::rename(&tmp, path).is_err() {
        fs::write(path, content).map_err(|e| format!("写入配置失败: {e}"))?;
        let _ = fs::remove_file(&tmp);
    }
    Ok(())
}

pub fn connect_agent(agent_id: &str, port: u16, use_http: bool) -> Result<AgentInfo, String> {
    let specs = build_agent_specs();
    let spec = specs
        .iter()
        .find(|s| s.id == agent_id)
        .ok_or_else(|| format!("未识别的 Agent: {agent_id}"))?;

    if spec.format == ConfigFormat::ManualOnly {
        return Err(format!("{} 暂不支持自动写入，请使用下方手动配置导入。", spec.name));
    }

    let exe = current_exe_string();
    let http_url = format!("http://127.0.0.1:{port}/mcp");

    match spec.format {
        ConfigFormat::TomlCodex => {
            let existing = fs::read_to_string(&spec.config_path).unwrap_or_default();
            let cleaned = remove_toml_yejian_section(&existing);
            let block = if use_http {
                format!(
                    "\n[mcp_servers.{SERVER_KEY}]\nurl = \"{}\"\n",
                    http_url.replace('\\', "\\\\")
                )
            } else {
                format!(
                    "\n[mcp_servers.{SERVER_KEY}]\ncommand = '{}'\nargs = [\"--mcp\"]\n",
                    exe.replace('\'', "''")
                )
            };
            let next = if cleaned.is_empty() {
                block.trim_start().to_string()
            } else {
                format!("{cleaned}{block}")
            };
            atomic_write_file(&spec.config_path, &next)?;
        }
        fmt => {
            let mut root: Value = if spec.config_path.is_file() {
                let raw = fs::read_to_string(&spec.config_path)
                    .map_err(|e| format!("读取配置失败: {e}"))?;
                if raw.trim().is_empty() {
                    json!({})
                } else {
                    serde_json::from_str(&raw)
                        .map_err(|e| format!("原配置文件 JSON 格式异常，为避免覆盖已取消写入: {e}"))?
                }
            } else {
                json!({})
            };

            let root_obj = root
                .as_object_mut()
                .ok_or("原配置文件根节点不是 JSON 对象，已取消写入")?;

            let container_key = match fmt {
                ConfigFormat::JsonVsCodeServers => "servers",
                ConfigFormat::JsonOpenCode => "mcp",
                _ => "mcpServers",
            };

            if !root_obj.get(container_key).map(|v| v.is_object()).unwrap_or(false) {
                root_obj.insert(container_key.to_string(), json!({}));
            }
            let servers = root_obj
                .get_mut(container_key)
                .and_then(|v| v.as_object_mut())
                .ok_or("无法初始化 MCP 配置节")?;

            let entry = if use_http {
                match fmt {
                    ConfigFormat::JsonOpenCode => json!({
                        "type": "remote",
                        "url": http_url,
                        "enabled": true
                    }),
                    ConfigFormat::JsonClaudeCode | ConfigFormat::JsonVsCodeServers => json!({
                        "type": "http",
                        "url": http_url
                    }),
                    _ => json!({
                        "url": http_url
                    }),
                }
            } else {
                match fmt {
                    ConfigFormat::JsonOpenCode => json!({
                        "type": "local",
                        "command": [exe, "--mcp"],
                        "enabled": true
                    }),
                    ConfigFormat::JsonClaudeCode | ConfigFormat::JsonVsCodeServers => json!({
                        "type": "stdio",
                        "command": exe,
                        "args": ["--mcp"]
                    }),
                    ConfigFormat::JsonClineServers => json!({
                        "command": exe,
                        "args": ["--mcp"],
                        "disabled": false
                    }),
                    _ => json!({
                        "command": exe,
                        "args": ["--mcp"]
                    }),
                }
            };

            servers.remove("yejian");
            servers.insert(SERVER_KEY.to_string(), entry);
            let pretty = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?;
            atomic_write_file(&spec.config_path, &format!("{pretty}\n"))?;
        }
    }

    Ok(inspect_spec(spec, &exe, &http_url))
}

pub fn disconnect_agent(agent_id: &str, port: u16) -> Result<AgentInfo, String> {
    let specs = build_agent_specs();
    let spec = specs
        .iter()
        .find(|s| s.id == agent_id)
        .ok_or_else(|| format!("未识别的 Agent: {agent_id}"))?;

    if spec.format == ConfigFormat::ManualOnly {
        return Err(format!("{} 请在其软件设置中移除。", spec.name));
    }

    let exe = current_exe_string();
    let http_url = format!("http://127.0.0.1:{port}/mcp");

    if spec.config_path.is_file() {
        match spec.format {
            ConfigFormat::TomlCodex => {
                let existing = fs::read_to_string(&spec.config_path).unwrap_or_default();
                let cleaned = remove_toml_yejian_section(&existing);
                atomic_write_file(&spec.config_path, &cleaned)?;
            }
            fmt => {
                let raw = fs::read_to_string(&spec.config_path)
                    .map_err(|e| format!("读取配置失败: {e}"))?;
                if let Ok(mut root) = serde_json::from_str::<Value>(&raw) {
                    let container_key = match fmt {
                        ConfigFormat::JsonVsCodeServers => "servers",
                        ConfigFormat::JsonOpenCode => "mcp",
                        _ => "mcpServers",
                    };
                    if let Some(servers) = root
                        .get_mut(container_key)
                        .and_then(|v| v.as_object_mut())
                    {
                        servers.remove(SERVER_KEY);
                        servers.remove("yejian");
                        let pretty = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?;
                        atomic_write_file(&spec.config_path, &format!("{pretty}\n"))?;
                    }
                }
            }
        }
    }

    Ok(inspect_spec(spec, &exe, &http_url))
}

pub fn friendly_client_name(raw: &str) -> String {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return "未知 Agent".to_string();
    }
    if lower.contains("antigravity") {
        "Antigravity".to_string()
    } else if lower.contains("claude-code") || lower == "claude code" {
        "Claude Code".to_string()
    } else if lower.contains("claude-desktop") || lower == "claude-ai" || lower == "claude" {
        "Claude Desktop".to_string()
    } else if lower.contains("cursor") {
        "Cursor".to_string()
    } else if lower.contains("codex") {
        "Codex".to_string()
    } else if lower.contains("windsurf") || lower.contains("codeium") {
        "Windsurf".to_string()
    } else if lower.contains("cherry") {
        "Cherry Studio".to_string()
    } else if lower.contains("cline") {
        "Cline".to_string()
    } else if lower.contains("roo") {
        "Roo Code".to_string()
    } else if lower.contains("trae") {
        "Trae".to_string()
    } else if lower.contains("kiro") {
        "Kiro".to_string()
    } else if lower.contains("opencode") {
        "OpenCode".to_string()
    } else if lower.contains("gemini") {
        "Gemini CLI".to_string()
    } else if lower.contains("vscode") || lower.contains("visual studio code") {
        "VS Code".to_string()
    } else {
        raw.trim().to_string()
    }
}
