#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent_guide;
mod agents;
mod assets;
mod custom_parts;
mod draft_client;
mod local_fs;
mod mcp;
mod prefs;
mod store;
mod updater;

use crate::agent_guide::{AGENT_GUIDE_MD, USER_COPY_AGENT_PROMPT};
use crate::agents::{connect_agent, current_exe_string, disconnect_agent, discover_agents};
use crate::assets::mime_for_name;
use crate::custom_parts::{
    delete_custom_component, list_custom_components, upsert_custom_component,
};
use crate::draft_client::{fetch_resource_pack_js, DraftClient};
use crate::local_fs::LocalFs;
use crate::mcp::{handle_jsonrpc, McpSessionCtx, NotifyFn, MCP_TOOL_NAMES};
use crate::prefs::{
    read_prefs, resolve_bg_file, save_custom_bg_data_url, write_prefs, Preferences,
};
use crate::store::{
    clear_mcp_logs, delete_article, ensure_initial_article_metas, ensure_initial_articles,
    get_article, get_articles_dir, get_data_dir, get_port, list_mcp_clients, migrate_articles_dir,
    read_state, save_article, set_active_article,
};
use crate::updater::{check_github_update, download_and_launch_update, UpdateInfo, APP_VERSION};
use axum::extract::{DefaultBodyLimit, Query, Request, State as AxumState};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::net::SocketAddr;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, State, WindowEvent};

struct AppCore {
    #[allow(dead_code)]
    local_fs: Arc<LocalFs>,
    draft_client: Arc<DraftClient>,
    mcp_port: Arc<AtomicU16>,
    close_to_tray: Arc<AtomicBool>,
    quitting: Arc<AtomicBool>,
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
fn cmd_list_doc_metas() -> Value {
    let metas = ensure_initial_article_metas();
    let st = read_state();
    json!({ "metas": metas, "activeDocId": st.active_doc_id, "revision": st.revision })
}

#[tauri::command]
fn cmd_get_doc(id: String) -> Result<Value, String> {
    let doc = get_article(&id).ok_or_else(|| format!("未找到文章: {id}"))?;
    Ok(json!({ "ok": true, "doc": doc }))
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
fn cmd_get_articles_dir() -> Value {
    json!({
        "articlesDir": get_articles_dir().to_string_lossy().to_string(),
        "defaultDir": get_data_dir().join("articles").to_string_lossy().to_string(),
        "isCustom": !read_prefs().articles_dir.trim().is_empty()
    })
}

#[tauri::command]
fn cmd_set_articles_dir(
    app: tauri::AppHandle,
    dir: String,
    migrate: Option<bool>,
) -> Result<Value, String> {
    let (resolved, migrated) = migrate_articles_dir(&dir, migrate.unwrap_or(true))?;
    let _ = ensure_initial_articles();
    let _ = app.emit(
        "yejian-sync",
        json!({ "type": "article_updated", "source": "prefs", "summary": "文章库路径已切换" }),
    );
    Ok(json!({
        "ok": true,
        "articlesDir": resolved,
        "migrated": migrated,
        "prefs": read_prefs()
    }))
}

#[tauri::command]
fn cmd_pick_folder(initial: Option<String>) -> Result<Value, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let init_dir = initial
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| get_articles_dir().to_string_lossy().to_string());
        let escaped = init_dir.replace('\'', "''");
        let ps = format!(
            "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = '选择文章库存放文件夹'; $d.ShowNewFolderButton = $true; if (Test-Path '{escaped}') {{ $d.SelectedPath = '{escaped}' }}; if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $d.SelectedPath }}"
        );
        let out = std::process::Command::new("powershell")
            .args(["-NoProfile", "-STA", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("无法打开文件夹选择器: {e}"))?;
        let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
        Ok(json!({ "ok": !chosen.is_empty(), "path": chosen }))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = initial;
        Ok(json!({ "ok": false, "path": "" }))
    }
}

fn skin_background_color(prefs: &Preferences) -> tauri::window::Color {
    let is_dark_skin = matches!(prefs.skin.as_str(), "midnight" | "obsidian" | "pine-ink");
    if prefs.theme_mode == "dark" && !is_dark_skin {
        return tauri::window::Color(11, 13, 18, 255);
    }
    if prefs.theme_mode == "light" && is_dark_skin {
        return tauri::window::Color(238, 243, 249, 255);
    }
    match prefs.skin.as_str() {
        "midnight" => tauri::window::Color(11, 13, 18, 255),
        "obsidian" => tauri::window::Color(16, 23, 36, 255),
        "pine-ink" => tauri::window::Color(14, 27, 24, 255),
        "minimal-white" => tauri::window::Color(246, 247, 249, 255),
        "warm-paper" => tauri::window::Color(242, 235, 223, 255),
        _ => tauri::window::Color(238, 243, 249, 255),
    }
}

#[tauri::command]
fn cmd_get_prefs() -> Preferences {
    read_prefs()
}

#[tauri::command]
fn cmd_save_prefs(
    app: tauri::AppHandle,
    core: State<'_, AppCore>,
    prefs: Preferences,
) -> Result<Preferences, String> {
    let saved = write_prefs(&prefs)?;
    core.close_to_tray
        .store(saved.close_action == "tray", Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_background_color(Some(skin_background_color(&saved)));
    }
    Ok(saved)
}

#[tauri::command]
fn cmd_save_custom_bg(
    core: State<'_, AppCore>,
    data_url: String,
    file_name: Option<String>,
) -> Result<Preferences, String> {
    let saved_file = save_custom_bg_data_url(&data_url, file_name.as_deref().unwrap_or("bg.jpg"))?;
    let mut p = read_prefs();
    p.custom_bg_type = "image".to_string();
    p.custom_bg_value = saved_file;
    let saved = write_prefs(&p)?;
    core.close_to_tray
        .store(saved.close_action == "tray", Ordering::Relaxed);
    Ok(saved)
}

#[tauri::command]
fn cmd_list_custom_parts() -> Value {
    let items = list_custom_components();
    json!({ "ok": true, "components": items })
}

#[tauri::command]
fn cmd_import_custom_part(spec: Value) -> Result<Value, String> {
    let mut imported = Vec::new();
    if let Some(arr) = spec.as_array() {
        for item in arr {
            imported.push(upsert_custom_component(item, "用户自制")?);
        }
    } else if let Some(arr) = spec.get("components").and_then(|v| v.as_array()) {
        for item in arr {
            imported.push(upsert_custom_component(item, "用户自制")?);
        }
    } else {
        imported.push(upsert_custom_component(&spec, "用户自制")?);
    }
    Ok(json!({
        "ok": true,
        "imported": imported,
        "components": list_custom_components()
    }))
}

#[tauri::command]
fn cmd_delete_custom_part(id: String) -> Result<Value, String> {
    let ok = delete_custom_component(&id)?;
    Ok(json!({
        "ok": ok,
        "components": list_custom_components()
    }))
}

#[tauri::command]
fn cmd_get_agent_guide() -> Value {
    json!({
        "ok": true,
        "guideMarkdown": AGENT_GUIDE_MD,
        "userPromptTemplate": USER_COPY_AGENT_PROMPT
    })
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
fn cmd_win_close(core: State<'_, AppCore>, window: tauri::Window) {
    if core.close_to_tray.load(Ordering::Relaxed) {
        let _ = window.hide();
    } else {
        core.quitting.store(true, Ordering::Relaxed);
        let _ = window.close();
    }
}

#[tauri::command]
fn cmd_quit_app(core: State<'_, AppCore>, app: tauri::AppHandle) {
    core.quitting.store(true, Ordering::Relaxed);
    app.exit(0);
}

#[tauri::command]
fn cmd_win_start_drag(window: tauri::Window) {
    let _ = window.start_dragging();
}

#[tauri::command]
fn cmd_win_show(window: tauri::WebviewWindow) {
    if !window.is_visible().unwrap_or(false) {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
async fn cmd_list_local_dir(
    core: State<'_, AppCore>,
    rel: Option<String>,
    mode: Option<String>,
    q: Option<String>,
) -> Result<Value, String> {
    let fs = core.local_fs.clone();
    let rel_s = rel.unwrap_or_default();
    let mode_s = mode.unwrap_or_else(|| "image".to_string());
    let q_s = q.unwrap_or_default();
    tokio::task::spawn_blocking(move || fs.list_local_dir(&rel_s, &mode_s, &q_s))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn cmd_read_local_text(core: State<'_, AppCore>, rel: Option<String>) -> Result<Value, String> {
    let fs = core.local_fs.clone();
    let rel_s = rel.unwrap_or_default();
    tokio::task::spawn_blocking(move || fs.read_local_text(&rel_s))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn cmd_list_media(
    core: State<'_, AppCore>,
    bucket: Option<String>,
    q: Option<String>,
) -> Result<Value, String> {
    let fs = core.local_fs.clone();
    let bucket_s = bucket.unwrap_or_else(|| "all".to_string());
    let q_s = q.unwrap_or_default();
    tokio::task::spawn_blocking(move || fs.list_media(&bucket_s, &q_s))
        .await
        .map_err(|e| e.to_string())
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

async fn bg_get_prefs() -> Json<Preferences> {
    Json(read_prefs())
}

async fn bg_save_prefs(Json(prefs): Json<Preferences>) -> Response {
    match write_prefs(&prefs) {
        Ok(saved) => Json(saved).into_response(),
        Err(e) => (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response(),
    }
}

async fn bg_list_custom_parts() -> Json<Value> {
    Json(json!({ "ok": true, "components": list_custom_components() }))
}

async fn bg_import_custom_part(Json(spec): Json<Value>) -> Response {
    match cmd_import_custom_part(spec) {
        Ok(v) => Json(v).into_response(),
        Err(e) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": e }))).into_response(),
    }
}

async fn bg_delete_custom_part(
    axum::extract::Path(id): axum::extract::Path<String>,
) -> Json<Value> {
    let ok = delete_custom_component(&id).unwrap_or(false);
    Json(json!({ "ok": ok, "components": list_custom_components() }))
}

async fn bg_agent_guide() -> Json<Value> {
    Json(json!({
        "ok": true,
        "guideMarkdown": AGENT_GUIDE_MD,
        "userPromptTemplate": USER_COPY_AGENT_PROMPT
    }))
}

async fn cors_layer(req: Request, next: Next) -> Response {
    if req.method() == Method::OPTIONS {
        return Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, POST, DELETE, OPTIONS")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Content-Type, Authorization")
            .body(axum::body::Body::empty())
            .unwrap();
    }
    let mut resp = next.run(req).await;
    let headers = resp.headers_mut();
    headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, POST, DELETE, OPTIONS"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Content-Type, Authorization"),
    );
    resp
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
                .route("/api/prefs", get(bg_get_prefs).post(bg_save_prefs))
                .route("/api/custom-parts", get(bg_list_custom_parts).post(bg_import_custom_part))
                .route("/api/custom-parts/{id}", delete(bg_delete_custom_part))
                .route("/api/agent-guide", get(bg_agent_guide))
                .route("/api/bridge/listLocalDir", get(bg_list_dir))
                .route("/api/bridge/readLocalText", get(bg_read_text))
                .route("/api/bridge/listMedia", get(bg_list_media))
                .layer(middleware::from_fn(cors_layer))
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
    let initial_prefs = read_prefs();
    let close_to_tray = Arc::new(AtomicBool::new(initial_prefs.close_action == "tray"));
    let quitting = Arc::new(AtomicBool::new(false));

    // Mode 2: Headless server test mode (`页间.exe --server-only`)
    if args.iter().any(|a| a == "--server-only") {
        ensure_initial_articles();
        start_bg_http_server(local_fs, None, mcp_port);
        loop {
            std::thread::sleep(std::time::Duration::from_secs(3600));
        }
    }

    // Mode 3: Real Tauri 2 Desktop Application (UI first, MCP + Tray in background)
    // Keep WebView2 user data folder inside portable `<exe_dir>/data/webview2` (zero C: drive cache, isolated per install)
    let wv2_dir = get_data_dir().join("webview2");
    let _ = fs::create_dir_all(&wv2_dir);
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &wv2_dir);
    }

    let fs_proto = local_fs.clone();
    let fs_bg = local_fs.clone();
    let port_bg = mcp_port.clone();

    tauri::Builder::default()
        .manage(AppCore {
            local_fs,
            draft_client,
            mcp_port,
            close_to_tray,
            quitting,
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
            } else if let Some(pos) = uri.find("/bg/") {
                let fname = &uri[pos + "/bg/".len()..];
                let clean_name = percent_decode(fname.split('?').next().unwrap_or(""));
                if let Some(abs) = resolve_bg_file(&clean_name) {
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
            } else if let Some(pos) = uri.find("/art/") {
                let fname = &uri[pos + "/art/".len()..];
                let clean_name: String = percent_decode(fname.split('?').next().unwrap_or(""))
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
                    .collect();
                if !clean_name.is_empty() && !clean_name.contains("..") {
                    let abs = get_data_dir().join("art").join(&clean_name);
                    if abs.is_file() {
                        if let Ok(bytes) = fs::read(&abs) {
                            return tauri::http::Response::builder()
                                .status(200)
                                .header("Content-Type", mime_for_name(&clean_name))
                                .header("Access-Control-Allow-Origin", "*")
                                .body(bytes)
                                .unwrap();
                        }
                    }
                }
            }
            resp_404()
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let core = window.state::<AppCore>();
                if core.close_to_tray.load(Ordering::Relaxed)
                    && !core.quitting.load(Ordering::Relaxed)
                {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .setup(move |app| {
            ensure_initial_articles();
            start_bg_http_server(fs_bg, Some(app.handle().clone()), port_bg);

            // Build native Windows system tray icon + menu
            if let (Ok(show_item), Ok(mcp_item), Ok(prefs_item), Ok(quit_item)) = (
                MenuItemBuilder::with_id("tray_show", "显示页间").build(app),
                MenuItemBuilder::with_id("tray_mcp", "MCP 服务…").build(app),
                MenuItemBuilder::with_id("tray_prefs", "首选项…").build(app),
                MenuItemBuilder::with_id("tray_quit", "退出页间").build(app),
            ) {
                if let Ok(tray_menu) = MenuBuilder::new(app)
                    .item(&show_item)
                    .item(&mcp_item)
                    .item(&prefs_item)
                    .separator()
                    .item(&quit_item)
                    .build()
                {
                    let mut builder = TrayIconBuilder::with_id("yejian-tray")
                        .tooltip("页间")
                        .menu(&tray_menu)
                        .show_menu_on_left_click(false)
                        .on_menu_event(|app, ev| match ev.id().as_ref() {
                            "tray_show" => {
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.unminimize();
                                    let _ = w.show();
                                    let _ = w.set_focus();
                                }
                            }
                            "tray_mcp" => {
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.unminimize();
                                    let _ = w.show();
                                    let _ = w.set_focus();
                                }
                                let _ = app.emit("yejian-ui-action", "open_mcp");
                            }
                            "tray_prefs" => {
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.unminimize();
                                    let _ = w.show();
                                    let _ = w.set_focus();
                                }
                                let _ = app.emit("yejian-ui-action", "open_prefs");
                            }
                            "tray_quit" => {
                                let core = app.state::<AppCore>();
                                core.quitting.store(true, Ordering::Relaxed);
                                app.exit(0);
                            }
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| {
                            if let TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } = event
                            {
                                let app = tray.app_handle();
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.unminimize();
                                    let _ = w.show();
                                    let _ = w.set_focus();
                                }
                            }
                        });
                    if let Some(icon) = app.default_window_icon().cloned() {
                        builder = builder.icon(icon);
                    }
                    let _ = builder.build(app);
                }
            }

            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_background_color(Some(skin_background_color(&initial_prefs)));
                let fallback_win = win.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(450));
                    if !fallback_win.is_visible().unwrap_or(true) {
                        let _ = fallback_win.show();
                        let _ = fallback_win.set_focus();
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            cmd_get_docs,
            cmd_list_doc_metas,
            cmd_get_doc,
            cmd_save_doc,
            cmd_delete_doc,
            cmd_set_active,
            cmd_mcp_info,
            cmd_connect_agent,
            cmd_disconnect_agent,
            cmd_clear_mcp_logs,
            cmd_get_articles_dir,
            cmd_set_articles_dir,
            cmd_pick_folder,
            cmd_get_prefs,
            cmd_save_prefs,
            cmd_save_custom_bg,
            cmd_list_custom_parts,
            cmd_import_custom_part,
            cmd_delete_custom_part,
            cmd_get_agent_guide,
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
            cmd_quit_app,
            cmd_win_start_drag,
            cmd_win_show,
            cmd_list_local_dir,
            cmd_read_local_text,
            cmd_list_media
        ])
        .run(tauri::generate_context!())
        .expect("error while running 页间");
}
