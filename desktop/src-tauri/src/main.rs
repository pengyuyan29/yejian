#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agents;
mod assets;
mod draft_client;
mod local_fs;
mod mcp;
mod store;
mod updater;

use crate::agents::{connect_agent, current_exe_string, disconnect_agent, discover_agents};
use crate::assets::mime_for_name;
use crate::draft_client::{fetch_resource_pack_js, DraftClient};
use crate::local_fs::LocalFs;
use crate::mcp::{handle_jsonrpc, McpSessionCtx, NotifyFn, MCP_TOOL_NAMES};
use crate::store::{
    clear_mcp_logs, delete_article, ensure_initial_articles, get_data_dir, get_port,
    list_mcp_clients, read_state, save_article, set_active_article,
};
use crate::updater::{check_github_update, download_and_launch_update, UpdateInfo, APP_VERSION};
use axum::extract::{DefaultBodyLimit, Query, State as AxumState};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::net::SocketAddr;
use std::sync::atomic::{AtomicU16, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager, State};

struct AppCore {
    #[allow(dead_code)]
    local_fs: Arc<LocalFs>,
    draft_client: Arc<DraftClient>,
    mcp_port: Arc<AtomicU16>,
}

#[derive(Deserialize)]
struct DirQuery {
    rel: Option<String>,
    mode: Option<String>,
    q: Option<String>,
}

#[derive(Deserialize)]
struct RelQuery {
    rel: Option<String>,
}

#[derive(Deserialize)]
struct MediaQuery {
    bucket: Option<String>,
    q: Option<String>,
}

#[derive(Deserialize)]
struct AgentActionBody {
    #[serde(rename = "agentId")]
    agent_id: String,
    #[serde(rename = "useHttp", default)]
    use_http: bool,
}

fn build_mcp_info_payload(port: u16) -> Value {
    let st = read_state();
    let exe_path = current_exe_string();
    let http_url = format!("http://127.0.0.1:{port}/mcp");
    let stdio_cfg = json!({
        "mcpServers": {
            "yejian-editor": {
                "command": exe_path,
                "args": ["--mcp"]
            }
        }
    });
    let http_cfg = json!({
        "mcpServers": {
            "yejian-editor": {
                "url": http_url
            }
        }
    });

    let discovered = discover_agents(port);
    let clients = list_mcp_clients();

    let mut connected_names: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for c in &clients {
        if c.active && !c.name.is_empty() && seen.insert(c.name.clone()) {
            connected_names.push(c.name.clone());
        }
    }
    for a in &discovered {
        if a.status == "connected" && seen.insert(a.name.clone()) {
            connected_names.push(a.name.clone());
        }
    }

    json!({
        "ok": true,
        "appVersion": APP_VERSION,
        "port": port,
        "exePath": exe_path,
        "httpUrl": http_url,
        "dataDir": get_data_dir().to_string_lossy().to_string(),
        "tools": MCP_TOOL_NAMES,
        "stdioConfigJson": serde_json::to_string_pretty(&stdio_cfg).unwrap_or_default(),
        "httpConfigJson": serde_json::to_string_pretty(&http_cfg).unwrap_or_default(),
        "agents": discovered,
        "liveClients": clients,
        "connectedAgents": connected_names,
        "logs": st.mcp_logs
    })
}

#[tauri::command]
fn cmd_get_docs() -> Value {
    let docs = ensure_initial_articles();
    let st = read_state();
    json!({ "docs": docs, "activeDocId": st.active_doc_id, "revision": st.revision })
}

#[tauri::command]
fn cmd_save_doc(doc: Value, set_active: Option<bool>) -> Result<Value, String> {
    let saved = save_article(doc, set_active.unwrap_or(true))?;
    Ok(json!({ "ok": true, "id": saved.get("id") }))
}

#[tauri::command]
fn cmd_delete_doc(id: String) -> Value {
    let _ = delete_article(&id);
    json!({ "ok": true })
}

#[tauri::command]
fn cmd_set_active(id: String) -> Value {
    let _ = set_active_article(&id);
    json!({ "ok": true })
}

#[tauri::command]
fn cmd_mcp_info(core: State<'_, AppCore>) -> Value {
    let port = core.mcp_port.load(Ordering::Relaxed);
    build_mcp_info_payload(port)
}

#[tauri::command]
fn cmd_connect_agent(
    core: State<'_, AppCore>,
    agent_id: String,
    use_http: Option<bool>,
) -> Result<Value, String> {
    let port = core.mcp_port.load(Ordering::Relaxed);
    let updated = connect_agent(&agent_id, port, use_http.unwrap_or(false))?;
    Ok(json!({
        "ok": true,
        "agent": updated,
        "info": build_mcp_info_payload(port)
    }))
}

#[tauri::command]
fn cmd_disconnect_agent(core: State<'_, AppCore>, agent_id: String) -> Result<Value, String> {
    let port = core.mcp_port.load(Ordering::Relaxed);
    let updated = disconnect_agent(&agent_id, port)?;
    Ok(json!({
        "ok": true,
        "agent": updated,
        "info": build_mcp_info_payload(port)
    }))
}

#[tauri::command]
fn cmd_clear_mcp_logs() -> Value {
    clear_mcp_logs();
    json!({ "ok": true })
}

#[tauri::command]
fn cmd_paired(core: State<'_, AppCore>) -> bool {
    core.draft_client.paired()
}

#[tauri::command]
async fn cmd_draft(core: State<'_, AppCore>, action: String, input: String) -> Result<Value, String> {
    Ok(core.draft_client.execute(&action, &input).await)
}

#[tauri::command]
async fn cmd_refresh_pack(app: tauri::AppHandle, local: i64, manual: bool) -> Result<(), String> {
    if let Some(js) = fetch_resource_pack_js(local, manual).await {
        let _ = app.emit("yejian-eval", js);
    }
    Ok(())
}

#[tauri::command]
fn cmd_bridge_port(core: State<'_, AppCore>) -> u16 {
    core.mcp_port.load(Ordering::Relaxed)
}

#[tauri::command]
fn cmd_app_version() -> String {
    APP_VERSION.to_string()
}

#[tauri::command]
async fn cmd_check_update() -> Result<UpdateInfo, String> {
    check_github_update().await
}

#[tauri::command]
async fn cmd_download_update(app: tauri::AppHandle, info: UpdateInfo) -> Result<Value, String> {
    download_and_launch_update(app, info).await
}

#[tauri::command]
fn cmd_win_minimize(window: tauri::Window) {
    let _ = window.minimize();
}

#[tauri::command]
fn cmd_win_toggle_maximize(window: tauri::Window) -> bool {
    let is_max = window.is_maximized().unwrap_or(false);
    if is_max {
        let _ = window.unmaximize();
        false
    } else {
        let _ = window.maximize();
        true
    }
}

#[tauri::command]
fn cmd_win_is_maximized(window: tauri::Window) -> bool {
    window.is_maximized().unwrap_or(false)
}

#[tauri::command]
fn cmd_win_close(window: tauri::Window) {
    let _ = window.close();
}

#[tauri::command]
fn cmd_win_start_drag(window: tauri::Window) {
    let _ = window.start_dragging();
}

struct BgState {
    local_fs: Arc<LocalFs>,
    app_handle: Option<tauri::AppHandle>,
    port: u16,
    http_mcp_ctx: Mutex<McpSessionCtx>,
}

fn emit_sync(app: &Option<tauri::AppHandle>, payload: &Value) {
    if let Some(h) = app {
        let _ = h.emit("yejian-sync", payload.clone());
    }
}

async fn bg_mcp_get(AxumState(st): AxumState<Arc<BgState>>) -> Json<Value> {
    Json(json!({
        "ok": true,
        "name": "yejian-editor",
        "version": APP_VERSION,
        "transport": "streamable-http",
        "endpoint": format!("http://127.0.0.1:{}/mcp", st.port),
        "tools": MCP_TOOL_NAMES
    }))
}

async fn bg_mcp_post(
    AxumState(st): AxumState<Arc<BgState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Response {
    let app_clone = st.app_handle.clone();
    let notify: NotifyFn = Arc::new(move |ev| {
        emit_sync(&app_clone, &ev);
    });
    let mut ctx = st
        .http_mcp_ctx
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| McpSessionCtx::new("http"));

    if ctx.client_name.is_empty() {
        if let Some(ua) = headers.get("user-agent").and_then(|v| v.to_str().ok()) {
            let trimmed = ua.split('/').next().unwrap_or("").trim();
            if !trimmed.is_empty() && !trimmed.eq_ignore_ascii_case("mozilla") {
                ctx.client_name = crate::agents::friendly_client_name(trimmed);
            }
        }
    }

    let resp = handle_jsonrpc(&body, &notify, &mut ctx);
    if let Ok(mut guard) = st.http_mcp_ctx.lock() {
        *guard = ctx;
    }
    match resp {
        Some(r) => Json(r).into_response(),
        None => StatusCode::ACCEPTED.into_response(),
    }
}

async fn bg_sync_notify(
    AxumState(st): AxumState<Arc<BgState>>,
    Json(body): Json<Value>,
) -> Json<Value> {
    emit_sync(&st.app_handle, &body);
    Json(json!({ "ok": true }))
}

async fn bg_list_dir(
    AxumState(st): AxumState<Arc<BgState>>,
    Query(q): Query<DirQuery>,
) -> Json<Value> {
    Json(st.local_fs.list_local_dir(
        q.rel.as_deref().unwrap_or(""),
        q.mode.as_deref().unwrap_or("image"),
        q.q.as_deref().unwrap_or(""),
    ))
}

async fn bg_read_text(
    AxumState(st): AxumState<Arc<BgState>>,
    Query(q): Query<RelQuery>,
) -> Json<Value> {
    Json(st.local_fs.read_local_text(q.rel.as_deref().unwrap_or("")))
}

async fn bg_list_media(
    AxumState(st): AxumState<Arc<BgState>>,
    Query(q): Query<MediaQuery>,
) -> Json<Value> {
    Json(st.local_fs.list_media(
        q.bucket.as_deref().unwrap_or("all"),
        q.q.as_deref().unwrap_or(""),
    ))
}

async fn bg_mcp_info(AxumState(st): AxumState<Arc<BgState>>) -> Json<Value> {
    Json(build_mcp_info_payload(st.port))
}

async fn bg_connect_agent(
    AxumState(st): AxumState<Arc<BgState>>,
    Json(body): Json<AgentActionBody>,
) -> Response {
    match connect_agent(&body.agent_id, st.port, body.use_http) {
        Ok(agent) => Json(json!({
            "ok": true,
            "agent": agent,
            "info": build_mcp_info_payload(st.port)
        }))
        .into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn bg_disconnect_agent(
    AxumState(st): AxumState<Arc<BgState>>,
    Json(body): Json<AgentActionBody>,
) -> Response {
    match disconnect_agent(&body.agent_id, st.port) {
        Ok(agent) => Json(json!({
            "ok": true,
            "agent": agent,
            "info": build_mcp_info_payload(st.port)
        }))
        .into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn bg_check_update() -> Response {
    match check_github_update().await {
        Ok(info) => Json(json!({ "ok": true, "update": info })).into_response(),
        Err(err) => (StatusCode::BAD_GATEWAY, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

fn start_bg_http_server(
    local_fs: Arc<LocalFs>,
    app_handle: Option<tauri::AppHandle>,
    port_slot: Arc<AtomicU16>,
) {
    let preferred = get_port();
    std::thread::spawn(move || {
        let Ok(rt) = tokio::runtime::Builder::new_multi_thread().enable_all().build() else {
            return;
        };
        rt.block_on(async move {
            let listener =
                match tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], preferred))).await
                {
                    Ok(l) => l,
                    Err(_) => match tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0))).await
                    {
                        Ok(l) => l,
                        Err(_) => return,
                    },
                };
            let actual = listener.local_addr().map(|a| a.port()).unwrap_or(preferred);
            port_slot.store(actual, Ordering::Relaxed);
            let bg = Arc::new(BgState {
                local_fs,
                app_handle,
                port: actual,
                http_mcp_ctx: Mutex::new(McpSessionCtx::new("http")),
            });
            let app = Router::new()
                .route("/mcp", get(bg_mcp_get).post(bg_mcp_post))
                .route("/api/sync-notify", post(bg_sync_notify))
                .route("/api/mcp-info", get(bg_mcp_info))
                .route("/api/agents/connect", post(bg_connect_agent))
                .route("/api/agents/disconnect", post(bg_disconnect_agent))
                .route("/api/update/check", get(bg_check_update))
                .route("/api/bridge/listLocalDir", get(bg_list_dir))
                .route("/api/bridge/readLocalText", get(bg_read_text))
                .route("/api/bridge/listMedia", get(bg_list_media))
                .layer(DefaultBodyLimit::max(32 * 1024 * 1024))
                .with_state(bg);
            let _ = axum::serve(listener, app).await;
        });
    });
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn main() {
    let args: Vec<String> = std::env::args().collect();

    // Mode 1: Pure stdio MCP Server (`页间.exe --mcp`)
    if args.iter().any(|a| a == "--mcp") {
        mcp::run_stdio_mcp();
        return;
    }

    let local_fs = Arc::new(LocalFs::new());
    let draft_client = Arc::new(DraftClient::new());
    let mcp_port = Arc::new(AtomicU16::new(get_port()));

    // Mode 2: Headless server test mode (`页间.exe --server-only`)
    if args.iter().any(|a| a == "--server-only") {
        ensure_initial_articles();
        start_bg_http_server(local_fs, None, mcp_port);
        loop {
            std::thread::sleep(std::time::Duration::from_secs(3600));
        }
    }

    // Mode 3: Real Tauri 2 Desktop Application (UI first, MCP in background)
    let fs_proto = local_fs.clone();
    let fs_bg = local_fs.clone();
    let port_bg = mcp_port.clone();

    tauri::Builder::default()
        .manage(AppCore {
            local_fs,
            draft_client,
            mcp_port,
        })
        .register_uri_scheme_protocol("yjfs", move |_ctx, req| {
            let uri = req.uri().to_string();
            let resp_404 = || {
                tauri::http::Response::builder()
                    .status(404)
                    .body(Vec::new())
                    .unwrap()
            };
            if let Some(pos) = uri.find("/fs/raw?path=") {
                let raw_q = &uri[pos + "/fs/raw?path=".len()..];
                let rel = percent_decode(raw_q.split('&').next().unwrap_or(""));
                if let Some(abs) = fs_proto.resolve_safe_file(&rel) {
                    if let Ok(bytes) = fs::read(&abs) {
                        let name = abs.file_name().and_then(|n| n.to_str()).unwrap_or("");
                        return tauri::http::Response::builder()
                            .status(200)
                            .header("Content-Type", mime_for_name(name))
                            .header("Access-Control-Allow-Origin", "*")
                            .body(bytes)
                            .unwrap();
                    }
                }
            } else if let Some(pos) = uri.find("/media/full/") {
                let id = &uri[pos + "/media/full/".len()..];
                let clean_id = id.split('?').next().unwrap_or("");
                if let Some(abs) = fs_proto.resolve_media(clean_id) {
                    if let Ok(bytes) = fs::read(&abs) {
                        let name = abs.file_name().and_then(|n| n.to_str()).unwrap_or("");
                        return tauri::http::Response::builder()
                            .status(200)
                            .header("Content-Type", mime_for_name(name))
                            .header("Access-Control-Allow-Origin", "*")
                            .body(bytes)
                            .unwrap();
                    }
                }
            }
            resp_404()
        })
        .setup(move |app| {
            ensure_initial_articles();
            start_bg_http_server(fs_bg, Some(app.handle().clone()), port_bg);
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            cmd_get_docs,
            cmd_save_doc,
            cmd_delete_doc,
            cmd_set_active,
            cmd_mcp_info,
            cmd_connect_agent,
            cmd_disconnect_agent,
            cmd_clear_mcp_logs,
            cmd_paired,
            cmd_draft,
            cmd_refresh_pack,
            cmd_bridge_port,
            cmd_app_version,
            cmd_check_update,
            cmd_download_update,
            cmd_win_minimize,
            cmd_win_toggle_maximize,
            cmd_win_is_maximized,
            cmd_win_close,
            cmd_win_start_drag
        ])
        .run(tauri::generate_context!())
        .expect("error while running 页间");
}
