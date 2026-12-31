'use strict'
// 页间桌面端桥接（Tauri 2 原生 IPC + 融合标题栏 + 托盘 + 首选项/皮肤/背景 + 自制组件与装饰 + Agent 一键 MCP + GitHub 自动更新）
;(function initYejianDesktop() {
  const tauriCore = window.__TAURI__?.core
  const tauriEvent = window.__TAURI__?.event
  const isTauri = Boolean(tauriCore?.invoke)

  let bridgePort = 28491
  let pairedCache = false
  let appVersion = '1.8.1'
  let pendingUpdate = null
  let lastMcpInfo = null
  let articlesDirInfo = { articlesDir: '', defaultDir: '', isCustom: false }
  let customPartsCache = []
  window.YejianCustomParts = customPartsCache
  let agentGuideCache = null
  let activeSettingsTab = 'appearance'
  let activeCustomSubTab = 'library'
  let activeAboutSubTab = 'start'
  let desktopSyncMuted = false
  let initialSyncDone = false
  let sse = null

  const DEFAULT_PREFS = {
    themeMode: 'light',
    skin: 'glass',
    closeAction: 'exit',
    autoCheckUpdate: true,
    customBgType: 'none',
    customBgValue: '',
    customBgBlur: 0,
    customBgDim: 14,
    darkSoftPaper: false,
    syncServerUrl: '',
    articlesDir: '',
    articleCategories: [],
  }
  let prefs = { ...DEFAULT_PREFS }

  const SKINS = [
    { id: 'glass', name: '海雾琉璃', mode: 'light', swatch: 'linear-gradient(135deg,#e6eef8,#f7fafe)', desc: '经典液态玻璃' },
    { id: 'minimal-white', name: '极简白', mode: 'light', swatch: 'linear-gradient(135deg,#ffffff,#f3f5f8)', desc: '纯净零干扰' },
    { id: 'warm-paper', name: '暖纸米白', mode: 'light', swatch: 'linear-gradient(135deg,#f8f3e9,#eee6d8)', desc: '护眼暖调纸感' },
    { id: 'midnight', name: '午夜黑', mode: 'dark', swatch: 'linear-gradient(135deg,#0c0e13,#171a22)', desc: '深邃纯净暗黑' },
    { id: 'obsidian', name: '深空曜石', mode: 'dark', swatch: 'linear-gradient(135deg,#121926,#1d283a)', desc: '深蓝灰科技玻璃' },
    { id: 'pine-ink', name: '松烟墨绿', mode: 'dark', swatch: 'linear-gradient(135deg,#0f1a18,#1a2c29)', desc: '沉静墨绿暗室' },
  ]

  const BG_PRESETS = [
    { id: 'none', name: '皮肤默认', type: 'none', value: '' },
    { id: 'pure-white', name: '纯净留白', type: 'color', value: '#f6f7f9' },
    { id: 'aurora', name: '晨曦极光', type: 'gradient', value: 'linear-gradient(135deg,#dbeafe 0%,#e0f2fe 45%,#fce7f3 100%)' },
    { id: 'night-nebula', name: '暗夜星云', type: 'gradient', value: 'radial-gradient(circle at 20% 20%,#1e3a5f 0%,#0f172a 55%,#090d16 100%)' },
    { id: 'emerald-mist', name: '松林薄雾', type: 'gradient', value: 'linear-gradient(145deg,#0e2421 0%,#173832 52%,#0c1716 100%)' },
  ]

  if (isTauri) {
    tauriCore.invoke('cmd_bridge_port').then((p) => { if (p) bridgePort = p }).catch(() => {})
    tauriCore.invoke('cmd_paired').then((v) => { pairedCache = Boolean(v) }).catch(() => {})
    tauriCore.invoke('cmd_app_version').then((v) => { if (v) appVersion = v }).catch(() => {})
    tauriCore.invoke('cmd_get_articles_dir').then((v) => { if (v) articlesDirInfo = v }).catch(() => {})
  } else {
    fetch('/api/bridge/paired')
      .then((r) => r.json())
      .then((d) => { pairedCache = Boolean(d?.paired) })
      .catch(() => {})
  }

  let themeTransitionTimer = null
  function triggerThemeTransition() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const root = document.documentElement
    root.classList.add('theme-transitioning')
    clearTimeout(themeTransitionTimer)
    themeTransitionTimer = setTimeout(() => root.classList.remove('theme-transitioning'), 260)
  }

  async function apiJson(url, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status)
    return data
  }

  // ---- Preferences & Theme/Skin Engine ----
  function ensureBgLayers() {
    if (!document.getElementById('yejianBgLayer')) {
      const layer = document.createElement('div')
      layer.id = 'yejianBgLayer'
      layer.setAttribute('aria-hidden', 'true')
      const tint = document.createElement('div')
      tint.id = 'yejianBgTint'
      tint.setAttribute('aria-hidden', 'true')
      document.body.prepend(tint)
      document.body.prepend(layer)
    }
  }

  function resolveEffectiveMode(p) {
    if (p.themeMode === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
    return p.themeMode === 'dark' ? 'dark' : 'light'
  }

  function applyPreferencesToDOM(p, animate = false) {
    const prevMode = document.documentElement.dataset.mode
    const prevSkin = document.documentElement.dataset.skin
    prefs = { ...DEFAULT_PREFS, ...(p || {}) }
    ensureBgLayers()
    const root = document.documentElement
    const mode = resolveEffectiveMode(prefs)
    const skinMeta = SKINS.find((s) => s.id === prefs.skin)
    let activeSkin = prefs.skin || 'glass'
    // If mode is explicitly dark/light via system, make sure skin aligns harmoniously when following system
    if (prefs.themeMode === 'system' && skinMeta && skinMeta.mode !== mode) {
      activeSkin = mode === 'dark' ? 'midnight' : 'glass'
    }
    if (animate && (prevMode !== mode || prevSkin !== activeSkin)) {
      triggerThemeTransition()
    }
    root.dataset.mode = mode
    root.dataset.skin = activeSkin
    root.classList.toggle('dark-soft-paper', Boolean(prefs.darkSoftPaper && mode === 'dark'))

    const layer = document.getElementById('yejianBgLayer')
    const tint = document.getElementById('yejianBgTint')
    if (layer && tint) {
      const hasCustom = prefs.customBgType && prefs.customBgType !== 'none' && prefs.customBgValue
      root.classList.toggle('has-custom-bg', Boolean(hasCustom))
      if (!hasCustom) {
        layer.style.backgroundImage = ''
        layer.style.backgroundColor = ''
        layer.style.filter = ''
        layer.style.opacity = '0'
        tint.style.opacity = '0'
      } else {
        layer.style.opacity = '1'
        if (prefs.customBgType === 'image') {
          const url = prefs.customBgValue.startsWith('data:')
            ? prefs.customBgValue
            : `http://yjfs.localhost/bg/${encodeURIComponent(prefs.customBgValue)}`
          layer.style.backgroundColor = ''
          layer.style.backgroundImage = `url("${url}")`
        } else if (prefs.customBgType === 'gradient') {
          layer.style.backgroundColor = ''
          layer.style.backgroundImage = prefs.customBgValue
        } else if (prefs.customBgType === 'color') {
          layer.style.backgroundImage = 'none'
          layer.style.backgroundColor = prefs.customBgValue
        }
        const blur = Math.max(0, Math.min(30, Number(prefs.customBgBlur || 0)))
        layer.style.filter = blur > 0 ? `blur(${blur}px)` : 'none'
        layer.style.transform = blur > 0 ? 'scale(1.06)' : 'none'
        const dim = Math.max(0, Math.min(80, Number(prefs.customBgDim || 0))) / 100
        tint.style.background = mode === 'dark' ? `rgba(6, 9, 14, ${dim})` : `rgba(255, 255, 255, ${dim})`
        tint.style.opacity = '1'
      }
    }
  }

  async function loadPrefsFromBackend() {
    try {
      const loaded = isTauri ? await tauriCore.invoke('cmd_get_prefs') : await apiJson('/api/prefs')
      applyPreferencesToDOM(loaded, false)
      if (Array.isArray(loaded?.articleCategories) && loaded.articleCategories.length && typeof window.saveArticleCategories === 'function') {
        const merged = [...new Set([...loaded.articleCategories, ...(window.getStoredArticleCategories?.() || [])])]
        window.saveArticleCategories(merged, true)
      }
    } catch {
      applyPreferencesToDOM(prefs, false)
    } finally {
      if (isTauri) {
        requestAnimationFrame(() => {
          tauriCore.invoke('cmd_win_show').catch(() => {})
        })
      }
    }
  }

  async function savePrefsToBackend(patch) {
    const next = { ...prefs, ...patch }
    applyPreferencesToDOM(next, true)
    try {
      const saved = isTauri
        ? await tauriCore.invoke('cmd_save_prefs', { prefs: next })
        : await apiJson('/api/prefs', { method: 'POST', body: JSON.stringify(next) })
      applyPreferencesToDOM(saved, false)
      return saved
    } catch (err) {
      notify(typeof err === 'string' ? err : err?.message || '保存首选项失败')
      return next
    }
  }

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (prefs.themeMode === 'system') applyPreferencesToDOM(prefs, true)
    })
  }

  // Fallback loader for future GitHub hot-updated art assets downloaded to `<exe_dir>/data/art/`
  if (isTauri) {
    document.addEventListener(
      'error',
      (e) => {
        const img = e.target
        if (!img || img.tagName !== 'IMG' || img.dataset.artRetried) return
        const rawSrc = img.getAttribute('src') || ''
        if (rawSrc.startsWith('art/')) {
          img.dataset.artRetried = '1'
          img.src = 'http://yjfs.localhost/' + rawSrc
        }
      },
      true,
    )
  }

  // ---- Override WeChat Draft Connection Dialog (Self-Hosted Server URL + Setup Guide, Zero Private Server) ----
  const DEPLOY_BASH_SNIPPET =
    'git clone https://github.com/pengyuyan29/yejian.git\n' +
    'cd yejian/server\n' +
    'sudo bash install.sh\n' +
    'sudo bash https.sh sync.example.com\n' +
    'sudo /opt/yejian/configure.sh\n' +
    'curl -fsS https://sync.example.com/healthz'

  const NGINX_PROXY_SNIPPET =
    'location ~ ^/(healthz|v1/(check|drafts))$ {\n' +
    '    proxy_pass http://127.0.0.1:18743;\n' +
    '    proxy_set_header Host $host;\n' +
    '    proxy_set_header Authorization $http_authorization;\n' +
    '    proxy_read_timeout 300s;\n' +
    '    proxy_next_upstream off;\n' +
    '}'

  function openWechatSyncGuideDialog() {
    if (typeof window.openHelpDialog === 'function') {
      window.openHelpDialog('sync')
      return
    }
  }

  // ---- Custom Component / Decoration Renderer (Patch global render()) ----
  function sanitizeCustomHtml(raw) {
    let s = String(raw || '').trim()
    s = s.replace(/<(script|iframe|object|embed|form|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    s = s.replace(/<(script|iframe|object|embed|form|style)\b[^>]*\/?>/gi, '')
    s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    s = s.replace(/javascript:/gi, '')
    return s
  }

  function renderCustomTemplateHtml(tpl, opts = {}) {
    const safe = sanitizeCustomHtml(tpl)
    const theme = opts.theme || '#2d5b94'
    const accent = opts.accent || theme
    const num = opts.number || '01'
    const label = opts.label || ''
    const rawText = opts.text ?? ''
    const indentStyle =
      opts.indent === true ? 'display:block;text-indent:2em;' : opts.indent === false ? 'display:block;text-indent:0;' : ''
    const textHtml = opts.editable
      ? '<span' +
        (indentStyle ? ' style="' + indentStyle + '"' : '') +
        ' data-key="text" contenteditable="false" spellcheck="false">' +
        (esc(rawText).replace(/\n/g, '<br>') || '双击编辑文字') +
        '</span>'
      : indentStyle
        ? '<span style="' + indentStyle + '">' + esc(rawText).replace(/\n/g, '<br>') + '</span>'
        : esc(rawText).replace(/\n/g, '<br>')
    return safe
      .replace(/\{\{text\}\}/g, textHtml)
      .replace(/\{\{theme\}\}/g, esc(theme))
      .replace(/\{\{accent\}\}/g, esc(accent))
      .replace(/\{\{number\}\}/g, esc(num))
      .replace(/\{\{label\}\}/g, esc(label))
  }

  const origRender = window.render
  if (typeof origRender === 'function') {
    window.render = function patchedRender(b, theme, edit, flow) {
      if (b && (b.kind === 'custom' || b.customHtml)) {
        const inner = renderCustomTemplateHtml(b.customHtml || '', {
          theme: theme || '#2d5b94',
          accent: b.color || theme || '#2d5b94',
          number: b.number || '01',
          label: b.label || '',
          text: b.text || '',
          indent: typeof b.indent === 'boolean' ? b.indent : undefined,
          editable: Boolean(edit),
        })
        const wrapIndent = b.indent === true ? ';text-indent:2em' : b.indent === false ? ';text-indent:0' : ''
        return '<section style="box-sizing:border-box;width:100%' + wrapIndent + '">' + inner + '</section>'
      }
      return origRender(b, theme, edit, flow)
    }
  }

  async function fetchCustomParts() {
    try {
      const res = isTauri
        ? await tauriCore.invoke('cmd_list_custom_parts')
        : await apiJson('/api/custom-parts')
      customPartsCache = res?.components || []
      window.YejianCustomParts = customPartsCache
      return customPartsCache
    } catch {
      window.YejianCustomParts = customPartsCache
      return customPartsCache
    }
  }

  async function importCustomPartBackend(spec) {
    const res = isTauri
      ? await tauriCore.invoke('cmd_import_custom_part', { spec })
      : await apiJson('/api/custom-parts', { method: 'POST', body: JSON.stringify(spec) })
    if (res?.components) {
      customPartsCache = res.components
      window.YejianCustomParts = customPartsCache
    }
    return res
  }

  async function deleteCustomPartBackend(id) {
    const res = isTauri
      ? await tauriCore.invoke('cmd_delete_custom_part', { id })
      : await apiJson('/api/custom-parts/' + encodeURIComponent(id), { method: 'DELETE' })
    if (res?.components) {
      customPartsCache = res.components
      window.YejianCustomParts = customPartsCache
    }
    return res
  }

  async function fetchAgentGuide() {
    if (agentGuideCache) return agentGuideCache
    try {
      agentGuideCache = isTauri
        ? await tauriCore.invoke('cmd_get_agent_guide')
        : await apiJson('/api/agent-guide')
      return agentGuideCache
    } catch {
      return { guideMarkdown: '', userPromptTemplate: '' }
    }
  }

  function insertCustomComponentIntoCanvas(comp) {
    if (!comp || !doc || typeof change !== 'function') return
    change(() => {
      const b = block('text', 0, comp.defaultText || '')
      b.kind = 'custom'
      b.customId = comp.id
      b.customName = comp.name
      b.customCategory = comp.category || 'decoration'
      b.customHtml = comp.html
      if (comp.label) b.label = comp.label
      if (comp.accent) b.color = comp.accent
      doc.blocks.splice(++index, 0, b)
    }, true)
    notify('已插入自制组件「' + comp.name + '」')
  }

  // ---- GitHub Auto-Update ----
  async function checkAppUpdate(manual = false) {
    if (manual) notify('正在从 GitHub 检查更新…')
    try {
      let info = null
      if (isTauri) {
        info = await tauriCore.invoke('cmd_check_update')
      } else {
        const res = await apiJson('/api/update/check')
        info = res.update || res
      }
      if (!info) return
      if (info.current) appVersion = info.current
      if (info.hasUpdate) {
        pendingUpdate = info
        updateHeaderUpdateBadge(info)
        if (typeof window.showUpdateDialog === 'function') {
          window.showUpdateDialog({
            version: info.latest,
            current: info.current || appVersion,
            notes: info.notes || '包含桌面端功能改进与稳定性优化。',
          })
        } else if (manual) {
          notify('发现新版本 v' + info.latest)
        }
      } else if (manual) {
        notify('页间 v' + (info.current || appVersion) + ' 已是最新版本')
      }
    } catch (err) {
      if (manual) notify(err?.message || String(err) || '无法连接 GitHub 检查更新')
    }
  }

  async function triggerDownloadUpdate() {
    if (!pendingUpdate) {
      await checkAppUpdate(true)
      return
    }
    if (!isTauri) {
      if (pendingUpdate.downloadUrl || pendingUpdate.releaseUrl) {
        window.open(pendingUpdate.downloadUrl || pendingUpdate.releaseUrl, '_blank')
      }
      return
    }
    try {
      if (typeof window.updateProgress === 'function') {
        window.updateProgress(2, '正在连接 GitHub 下载安装包…', false)
      }
      await tauriCore.invoke('cmd_download_update', { info: pendingUpdate })
    } catch (err) {
      const msg = typeof err === 'string' ? err : err?.message || '下载失败，请稍后重试。'
      if (typeof window.updateProgress === 'function') {
        window.updateProgress(0, msg, true)
      } else {
        notify(msg)
      }
    }
  }

  if (!window.Yejian && (isTauri || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    window.Yejian = {
      isDesktop: true,
      keyboard: () => {},
      autoUpdate: (local) => {
        if (isTauri) {
          tauriCore.invoke('cmd_refresh_pack', { local: Number(local || 0), manual: false }).catch(() => {})
        } else {
          fetch('/api/bridge/refreshPack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ local: Number(local || 0), manual: false }),
          }).catch(() => {})
        }
      },
      refreshPack: (local) => {
        if (isTauri) {
          tauriCore.invoke('cmd_refresh_pack', { local: Number(local || 0), manual: true }).catch(() => {})
        } else {
          fetch('/api/bridge/refreshPack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ local: Number(local || 0), manual: true }),
          }).catch(() => {})
        }
      },
      updates: () => { checkAppUpdate(true) },
      installUpdate: () => { triggerDownloadUpdate() },
      hasMediaPermission: () => true,
      requestMediaPermission: () => window.onFinderPermission && onFinderPermission(true),
      listMediaAsync: (bucket, query) => {
        if (isTauri) {
          return tauriCore.invoke('cmd_list_media', {
            bucket: String(bucket || 'all'),
            q: String(query || ''),
          })
        }
        return apiJson(
          '/api/bridge/listMedia?bucket=' +
            encodeURIComponent(bucket || 'all') +
            '&q=' +
            encodeURIComponent(query || ''),
        )
      },
      hasStoragePermission: () => true,
      requestStoragePermission: () => window.onFinderStoragePermission && onFinderStoragePermission(true),
      listLocalDirAsync: (relPath, mode, query) => {
        if (isTauri) {
          return tauriCore.invoke('cmd_list_local_dir', {
            rel: String(relPath || ''),
            mode: String(mode || 'image'),
            q: String(query || ''),
          })
        }
        return apiJson(
          '/api/bridge/listLocalDir?rel=' +
            encodeURIComponent(relPath || '') +
            '&mode=' +
            encodeURIComponent(mode || 'image') +
            '&q=' +
            encodeURIComponent(query || ''),
        )
      },
      readLocalTextAsync: (relPath) => {
        if (isTauri) {
          return tauriCore.invoke('cmd_read_local_text', { rel: String(relPath || '') })
        }
        return apiJson('/api/bridge/readLocalText?rel=' + encodeURIComponent(relPath || ''))
      },
      paired: () => pairedCache,
      getSyncServer: () => prefs.syncServerUrl || '',
      setSyncServer: (url) => {
        const clean = String(url || '').trim().replace(/\/+$/, '')
        prefs.syncServerUrl = clean
        savePrefsToBackend({ syncServerUrl: clean })
        return true
      },
      draft: (action, input) => {
        if (isTauri) {
          tauriCore
            .invoke('cmd_draft', { action: String(action || ''), input: String(input || '') })
            .then((res) => {
              tauriCore.invoke('cmd_paired').then((v) => { pairedCache = Boolean(v) }).catch(() => {})
              window.draftResult && draftResult(action, res)
            })
            .catch(() => window.draftResult && draftResult(action, { error: '同步请求失败' }))
        } else {
          fetch('/api/bridge/draft', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, input }),
          })
            .then((r) => r.json())
            .then((res) => {
              fetch('/api/bridge/paired')
                .then((r) => r.json())
                .then((d) => { pairedCache = Boolean(d?.paired) })
                .catch(() => {})
              window.draftResult && draftResult(action, res)
            })
            .catch(() => window.draftResult && draftResult(action, { error: '无法连接同步服务' }))
        }
      },
      prepare: () => notify('请使用官方草稿箱直连同步公众号'),
    }
  }
  if (!window.Yejian?.isDesktop) return

  // ---- Doc Sync Backend (Incremental, OOM-safe) ----
  async function fetchDocMetasFromBackend() {
    if (isTauri) return tauriCore.invoke('cmd_list_doc_metas')
    return apiJson('/api/docs/metas')
  }
  async function fetchSingleDocFromBackend(id) {
    if (!id) return null
    const res = isTauri
      ? await tauriCore.invoke('cmd_get_doc', { id })
      : await apiJson('/api/docs/' + encodeURIComponent(id))
    return res?.doc || null
  }
  async function saveDocToBackend(d, setActive = true) {
    if (isTauri) return tauriCore.invoke('cmd_save_doc', { doc: d, setActive })
    return apiJson('/api/docs', { method: 'POST', body: JSON.stringify({ doc: d, setActive }) })
  }
  async function deleteDocInBackend(id) {
    if (isTauri) return tauriCore.invoke('cmd_delete_doc', { id })
    return apiJson('/api/docs/' + encodeURIComponent(id), { method: 'DELETE' })
  }
  async function setActiveInBackend(id) {
    if (isTauri) return tauriCore.invoke('cmd_set_active', { id })
    return apiJson('/api/active', { method: 'POST', body: JSON.stringify({ id }) })
  }
  async function fetchMcpInfo() {
    if (isTauri) return tauriCore.invoke('cmd_mcp_info')
    return apiJson('/api/mcp-info')
  }
  async function connectAgentBackend(agentId, useHttp = false) {
    if (isTauri) return tauriCore.invoke('cmd_connect_agent', { agentId, useHttp })
    return apiJson('/api/agents/connect', { method: 'POST', body: JSON.stringify({ agentId, useHttp }) })
  }
  async function disconnectAgentBackend(agentId) {
    if (isTauri) return tauriCore.invoke('cmd_disconnect_agent', { agentId })
    return apiJson('/api/agents/disconnect', { method: 'POST', body: JSON.stringify({ agentId }) })
  }
  async function clearMcpLogsBackend() {
    if (isTauri) return tauriCore.invoke('cmd_clear_mcp_logs')
    return apiJson('/api/mcp-logs', { method: 'DELETE' })
  }

  function readIdbMetaMap() {
    return new Promise((resolve, reject) => {
      const map = new Map()
      const tx = db.transaction('docs', 'readonly')
      const req = tx.objectStore('docs').openCursor()
      req.onsuccess = (ev) => {
        const cursor = ev.target.result
        if (cursor) {
          const v = cursor.value
          if (v && v.id) {
            map.set(v.id, {
              updated: Number(v.updated || 0),
              title: v.title || '',
              category: v.category || '',
              uploaded: Boolean(v.uploaded),
            })
          }
          cursor.continue()
        } else {
          resolve(map)
        }
      }
      req.onerror = () => reject(req.error)
    })
  }

  async function putOneIntoIdb(d) {
    if (!db || !d || !d.id) return
    await request(dbStore('readwrite').put(d))
  }

  async function deleteOneFromIdb(id) {
    if (!db || !id) return
    await request(dbStore('readwrite').delete(id))
  }

  let syncQueue = Promise.resolve()
  let pendingSyncOpts = null
  const lastMirroredStamp = new Map()

  function scheduleSyncFromDisk(opts = {}) {
    pendingSyncOpts = pendingSyncOpts
      ? {
          openTargetId: opts.openTargetId || pendingSyncOpts.openTargetId || '',
          changedId:
            pendingSyncOpts.full || !opts.changedId || (pendingSyncOpts.changedId && pendingSyncOpts.changedId !== opts.changedId)
              ? ''
              : opts.changedId,
          deletedId: opts.deletedId || pendingSyncOpts.deletedId || '',
          full: Boolean(pendingSyncOpts.full || opts.full || (!opts.changedId && !opts.deletedId)),
          silent: pendingSyncOpts.silent !== false && opts.silent !== false,
          toastMsg: opts.toastMsg || pendingSyncOpts.toastMsg || '',
        }
      : {
          openTargetId: opts.openTargetId || '',
          changedId: opts.changedId || '',
          deletedId: opts.deletedId || '',
          full: Boolean(opts.full || (!opts.changedId && !opts.deletedId)),
          silent: opts.silent !== false,
          toastMsg: opts.toastMsg || '',
        }
    syncQueue = syncQueue.then(async () => {
      if (!pendingSyncOpts) return
      const runOpts = pendingSyncOpts
      pendingSyncOpts = null
      await syncFromDisk(runOpts)
      if (runOpts.toastMsg) notify(runOpts.toastMsg)
    })
    return syncQueue
  }

  async function syncFromDisk({ openTargetId = '', changedId = '', deletedId = '', full = false, silent = true } = {}) {
    if (!db) return
    try {
      desktopSyncMuted = true

      // Fast incremental path: single deleted article
      if (!full && deletedId && !changedId) {
        await deleteOneFromIdb(deletedId)
        lastMirroredStamp.delete(deletedId)
        if (doc && doc.id === deletedId) {
          const metaRes = await fetchDocMetasFromBackend()
          const nextId = metaRes?.activeDocId || metaRes?.metas?.[0]?.id || ''
          if (nextId) {
            let nextDoc = await request(dbStore().get(nextId))
            if (!nextDoc) {
              nextDoc = await fetchSingleDocFromBackend(nextId)
              if (nextDoc) await putOneIntoIdb(nextDoc)
            }
            if (nextDoc) openDoc(nextDoc, false)
          }
        }
        return
      }

      // Fast incremental path: single updated article (e.g. MCP tool call)
      if (!full && changedId) {
        const single = await fetchSingleDocFromBackend(changedId)
        if (single && single.id) {
          await putOneIntoIdb(single)
          lastMirroredStamp.set(single.id, docMirrorSig(single))
          const shouldOpen = openTargetId === single.id || (doc && doc.id === single.id)
          if (shouldOpen) {
            const wasSame = doc && doc.id === single.id
            const prevIndex = wasSame ? index : -1
            openDoc(single, false)
            if (wasSame && prevIndex >= 0 && prevIndex < doc.blocks.length) {
              select(prevIndex)
            }
          }
        }
        if (!silent) notify('已同步最新文章')
        return
      }

      // Lightweight full reconciliation: fetch ONLY metadata list, then stream changed docs one by one
      const data = await fetchDocMetasFromBackend()
      const metas = data?.metas || []
      const activeId = openTargetId || data?.activeDocId || metas[0]?.id || ''
      if (!metas.length) return

      const idbMeta = await readIdbMetaMap()
      const diskIds = new Set(metas.map((m) => m.id))

      // Remove articles deleted on disk
      for (const oldId of idbMeta.keys()) {
        if (!diskIds.has(oldId)) {
          await deleteOneFromIdb(oldId)
          lastMirroredStamp.delete(oldId)
        }
      }

      // Pull only missing or newer articles from disk, ONE AT A TIME to keep peak RAM low
      for (const m of metas) {
        const local = idbMeta.get(m.id)
        const needsFetch =
          !local ||
          Number(m.updated || 0) !== Number(local.updated || 0) ||
          (m.category || '') !== (local.category || '') ||
          Boolean(m.uploaded) !== Boolean(local.uploaded) ||
          (m.title || '') !== (local.title || '')
        if (needsFetch) {
          const single = await fetchSingleDocFromBackend(m.id)
          if (single && single.id) {
            await putOneIntoIdb(single)
            lastMirroredStamp.set(single.id, docMirrorSig(single))
          }
        } else {
          lastMirroredStamp.set(m.id, Number(local.updated || 0) + '|' + String(local.category || '') + '|' + (local.uploaded ? '1' : '0') + '|')
        }
      }

      if (activeId) {
        let target = await request(dbStore().get(activeId))
        if (!target) {
          target = await fetchSingleDocFromBackend(activeId)
          if (target) await putOneIntoIdb(target)
        }
        if (target) {
          const wasSame = doc && doc.id === target.id
          const prevIndex = wasSame ? index : -1
          openDoc(target, false)
          if (wasSame && prevIndex >= 0 && prevIndex < doc.blocks.length) {
            select(prevIndex)
          }
        }
      }
      if (!silent) notify('已同步最新文章')
    } catch {
      // ignore
    } finally {
      desktopSyncMuted = false
    }
  }

  function docMirrorSig(d) {
    return (
      Number(d?.updated || 0) +
      '|' +
      String(d?.category || '') +
      '|' +
      (d?.uploaded ? '1' : '0') +
      '|' +
      String(d?.lastMediaId || '')
    )
  }

  let mirrorChain = Promise.resolve()
  async function mirrorDocToDisk(d, setActive = true, force = false) {
    if (desktopSyncMuted || !initialSyncDone || !d || !d.id) return
    const sig = docMirrorSig(d)
    const prev = lastMirroredStamp.get(d.id)
    if (!force && prev && prev === sig && !setActive) return
    lastMirroredStamp.set(d.id, sig)
    mirrorChain = mirrorChain
      .then(() => saveDocToBackend(d, setActive))
      .catch(() => {})
    return mirrorChain
  }
  async function mirrorDeleteToDisk(id) {
    if (desktopSyncMuted || !initialSyncDone || !id) return
    lastMirroredStamp.delete(id)
    mirrorChain = mirrorChain
      .then(() => deleteDocInBackend(id))
      .catch(() => {})
    return mirrorChain
  }
  async function mirrorActiveToDisk(id) {
    if (desktopSyncMuted || !initialSyncDone || !id) return
    mirrorChain = mirrorChain
      .then(() => setActiveInBackend(id))
      .catch(() => {})
    return mirrorChain
  }

  window.onDocMutated = (d) => {
    if (d && d.id) mirrorDocToDisk(d, false, true)
  }
  window.onDocDeleted = (id) => {
    if (id) mirrorDeleteToDisk(id)
  }
  window.onArticleCategoriesChanged = (cats) => {
    if (!Array.isArray(cats)) return
    prefs.articleCategories = cats
    savePrefsToBackend({ articleCategories: cats })
  }

  const origFlush = window.flushDraft || flushDraft
  window.flushDraft = function patchedFlushDraft() {
    origFlush()
    if (doc) mirrorDocToDisk(doc, true)
  }

  const origOpenDoc = window.openDoc || openDoc
  window.openDoc = function patchedOpenDoc(d, create = false) {
    origOpenDoc(d, create)
    if (d && d.id) {
      if (create) mirrorDocToDisk(d, true)
      else mirrorActiveToDisk(d.id)
    }
  }

  // ---- Merged Frameless Header + Window Controls + Live MCP Pill ----
  function formatBarMcpLabel(info) {
    if (!info) return 'MCP'
    const names = info.connectedAgents || []
    if (!names.length) return 'MCP'
    if (names.length === 1) return 'MCP · ' + names[0]
    return 'MCP · ' + names[0] + ' +' + (names.length - 1)
  }

  function updateHeaderMcpButton(info) {
    const btnEl = $('bar')?.querySelector('[data-do="mcpCenter"]')
    if (!btnEl) return
    const labelEl = btnEl.querySelector('.mcpBarLabel')
    const dotEl = btnEl.querySelector('.mcpLiveDot')
    const hasLive = Boolean((info?.liveClients || []).some((c) => c.active))
    const names = info?.connectedAgents || []
    if (labelEl) labelEl.textContent = formatBarMcpLabel(info)
    if (dotEl) dotEl.classList.toggle('is-active', hasLive || names.length > 0)
    btnEl.classList.toggle('is-connected', hasLive || names.length > 0)
    btnEl.title = names.length
      ? 'MCP 服务 · 当前接入：' + names.join('、')
      : 'MCP 服务（点击自动发现本机 Agent 并一键接入）'
  }

  function updateHeaderUpdateBadge(info) {
    const bar = $('bar')
    if (!bar) return
    let badge = bar.querySelector('[data-do="openPendingUpdate"]')
    if (!info || !info.hasUpdate) {
      if (badge) badge.remove()
      return
    }
    if (!badge) {
      const mcpBtn = bar.querySelector('[data-do="mcpCenter"]')
      const html =
        '<button type="button" class="menuBtn updateBarBtn" data-do="openPendingUpdate" role="menuitem" title="发现新版本">' +
        '<span>更新 v' + esc(info.latest) + '</span></button>'
      if (mcpBtn) mcpBtn.insertAdjacentHTML('beforebegin', html)
      else bar.insertAdjacentHTML('beforeend', html)
    } else {
      const sp = badge.querySelector('span')
      if (sp) sp.textContent = '更新 v' + info.latest
    }
  }

  const WIN_ICONS = {
    min: '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><line x1="2" y1="6" x2="10" y2="6"/></svg>',
    max: '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.25"><rect x="2" y="2" width="8" height="8" rx="1.4"/></svg>',
    restore: '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="3.5" width="6.5" height="6.5" rx="1.2"/><path d="M4 3.5V2.7A1.2 1.2 0 0 1 5.2 1.5h4.1a1.2 1.2 0 0 1 1.2 1.2v4.1A1.2 1.2 0 0 1 9.3 8h-.8"/></svg>',
    close: '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><line x1="2.4" y1="2.4" x2="9.6" y2="9.6"/><line x1="9.6" y1="2.4" x2="2.4" y2="9.6"/></svg>',
    sidebarLeft: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><line x1="9" y1="4" x2="9" y2="20"/></svg>',
    sidebarRight: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><line x1="15" y1="4" x2="15" y2="20"/></svg>',
  }

  function syncDesktopPaneButtons() {
    const bar = $('bar')
    if (!bar) return
    const leftHidden = document.body.classList.contains('mac-hide-left')
    const rightHidden = document.body.classList.contains('mac-hide-right')
    const lBtn = bar.querySelector('[data-do="macToggleLeftPane"]')
    const rBtn = bar.querySelector('[data-do="macToggleRightPane"]')
    if (lBtn) {
      lBtn.classList.toggle('is-pane-on', !leftHidden)
      lBtn.setAttribute('aria-pressed', String(!leftHidden))
    }
    if (rBtn) {
      rBtn.classList.toggle('is-pane-on', !rightHidden)
      rBtn.setAttribute('aria-pressed', String(!rightHidden))
    }
  }

  function toggleDesktopPane(side) {
    const cls = side === 'left' ? 'mac-hide-left' : 'mac-hide-right'
    document.body.classList.toggle(cls)
    try {
      localStorage[side === 'left' ? 'yejianHideLeft' : 'yejianHideRight'] = document.body.classList.contains(cls) ? '1' : ''
    } catch {}
    syncDesktopPaneButtons()
    window.dispatchEvent(new Event('resize'))
  }

  try {
    if (localStorage.yejianHideLeft === '1') document.body.classList.add('mac-hide-left')
    if (localStorage.yejianHideRight === '1') document.body.classList.add('mac-hide-right')
  } catch {}

  let isMaximized = false
  function updateMaxButtonIcon() {
    const btnEl = $('bar')?.querySelector('[data-do="winMaximize"]')
    if (!btnEl) return
    btnEl.innerHTML = isMaximized ? WIN_ICONS.restore : WIN_ICONS.max
    btnEl.title = isMaximized ? '还原窗口' : '最大化'
    btnEl.setAttribute('aria-label', isMaximized ? '还原窗口' : '最大化')
  }

  const origDrawHeader = window.drawHeader || drawHeader
  function injectMcpHeaderButton() {
    const bar = $('bar')
    if (!bar) return
    if (isTauri) document.documentElement.classList.add('is-desktop-frameless')
    document.documentElement.classList.add('is-desktop-macos')
    if (!bar.querySelector('[data-do="macToggleLeftPane"]')) {
      const appBtn = bar.querySelector('.appMenu')
      const paneToggleHtml =
        '<button type="button" class="menuBtn iconOnly macPaneBtn" data-do="macToggleLeftPane" title="显示或隐藏左侧组件栏 (Ctrl+Alt+S)" aria-label="切换左侧栏">' +
        WIN_ICONS.sidebarLeft +
        '</button>'
      if (appBtn) appBtn.insertAdjacentHTML('afterend', paneToggleHtml)
    }
    if (!bar.querySelector('[data-do="macToggleRightPane"]')) {
      const syncBtn = bar.querySelector('[data-do="sync"]')
      const inspToggleHtml =
        '<button type="button" class="menuBtn iconAction macPaneBtn" data-do="macToggleRightPane" title="显示或隐藏右侧检查器 (Ctrl+Alt+I)" aria-label="切换右侧检查器">' +
        WIN_ICONS.sidebarRight +
        '</button>'
      if (syncBtn) syncBtn.insertAdjacentHTML('beforebegin', inspToggleHtml)
      else bar.insertAdjacentHTML('beforeend', inspToggleHtml)
    }
    syncDesktopPaneButtons()
    if (!bar.querySelector('[data-do="mcpCenter"]')) {
      const targetAnchor = bar.querySelector('[data-do="docs"]') || bar.querySelector('[data-do="preview"]')
      const btnHtml =
        '<button type="button" class="menuBtn mcpBarBtn" data-do="mcpCenter" role="menuitem" title="MCP 服务">' +
        '<i class="mcpLiveDot" aria-hidden="true"></i><span class="mcpBarLabel">MCP</span></button>'
      if (targetAnchor) targetAnchor.insertAdjacentHTML('beforebegin', btnHtml)
      else bar.insertAdjacentHTML('beforeend', btnHtml)
    }
    if (isTauri && !bar.querySelector('.winControls')) {
      const ctrlHtml =
        '<div class="winControls" role="group" aria-label="窗口控制">' +
        '<em class="winCtrlSep" aria-hidden="true"></em>' +
        '<button type="button" class="winCtrlBtn" data-do="winMinimize" title="最小化" aria-label="最小化">' +
        WIN_ICONS.min +
        '</button>' +
        '<button type="button" class="winCtrlBtn" data-do="winMaximize" title="最大化" aria-label="最大化">' +
        (isMaximized ? WIN_ICONS.restore : WIN_ICONS.max) +
        '</button>' +
        '<button type="button" class="winCtrlBtn is-close" data-do="winClose" title="关闭" aria-label="关闭">' +
        WIN_ICONS.close +
        '</button>' +
        '</div>'
      bar.insertAdjacentHTML('beforeend', ctrlHtml)
    }
    updateHeaderMcpButton(lastMcpInfo)
    if (pendingUpdate?.hasUpdate) updateHeaderUpdateBadge(pendingUpdate)
  }
  window.drawHeader = function patchedDrawHeader() {
    origDrawHeader()
    injectMcpHeaderButton()
  }
  injectMcpHeaderButton()

  if (isTauri) {
    tauriCore.invoke('cmd_win_is_maximized').then((v) => {
      isMaximized = Boolean(v)
      updateMaxButtonIcon()
    }).catch(() => {})

    window.addEventListener('resize', () => {
      tauriCore.invoke('cmd_win_is_maximized').then((v) => {
        const next = Boolean(v)
        if (next !== isMaximized) {
          isMaximized = next
          updateMaxButtonIcon()
        }
      }).catch(() => {})
    })

    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return
      const bar = $('bar')
      if (!bar || !bar.contains(e.target)) return
      if (e.target.closest('button, input, a, select, textarea, [data-do], .winControls')) return
      if (e.detail === 2) {
        tauriCore.invoke('cmd_win_toggle_maximize').then((v) => {
          isMaximized = Boolean(v)
          updateMaxButtonIcon()
        }).catch(() => {})
        return
      }
      tauriCore.invoke('cmd_win_start_drag').catch(() => {})
    })
  }

  async function refreshMcpStatusSilently() {
    try {
      const info = await fetchMcpInfo()
      lastMcpInfo = info
      if (info.appVersion) appVersion = info.appVersion
      updateHeaderMcpButton(info)
    } catch {}
  }

  // ---- Logo Menu (首选项 + MCP + Agent 说明 + 退出) & Insert Menu (自制组件与装饰导入入口) ----
  const origOpenMacMenu = window.openMacMenu || openMacMenu
  window.openMacMenu = function patchedOpenMacMenu(kind, anchor, refresh = false) {
    origOpenMacMenu(kind, anchor, refresh)
    const bodyEl = $('menuLayer')?.querySelector('.menuBody')
    if (!bodyEl) return

    if (kind === 'app' && !bodyEl.querySelector('[data-do="openPreferences"]')) {
      const connectedText = lastMcpInfo?.connectedAgents?.length
        ? lastMcpInfo.connectedAgents[0]
        : '未接入'
      // Clean unified Logo menu: all settings consolidated into two-column Settings window
      bodyEl.querySelector('[data-do="appearance"]')?.remove()
      bodyEl.querySelector('[data-do="helpDoc"]')?.remove()
      bodyEl.querySelector('[data-do="update"]')?.remove()
      bodyEl.querySelector('[data-do="credits"]')?.remove()
      bodyEl.querySelector('.menuSep')?.remove()
      const topHtml =
        macMenuItem('openPreferences', 'style', '设置…', 'Ctrl+,') +
        macMenuItem('mcpCenter', 'device', 'MCP 与 Agent…', connectedText) +
        macMenuItem('helpDoc', 'book', '帮助文档与许可…', 'v' + appVersion) +
        '<div class="menuSep"></div>' +
        macMenuItem('update', 'update', '检查更新…', 'GitHub')
      bodyEl.insertAdjacentHTML('afterbegin', topHtml)
      if (isTauri) {
        bodyEl.insertAdjacentHTML(
          'beforeend',
          '<div class="menuSep"></div>' + macMenuItem('quitDesktopApp', 'close', '退出页间', '', 'danger'),
        )
      }
    }

    if (kind === 'insert' && !bodyEl.querySelector('[data-do="openCustomParts"]')) {
      const countHint = customPartsCache.length ? customPartsCache.length + ' 款' : '组件库'
      const customHtml =
        '<div class="menuSep"></div>' +
        '<div class="menuGroup">自制组件与装饰</div>' +
        macMenuItem('openCustomParts', 'layers', '自制组件 / 装饰库…', countHint) +
        macMenuItem('importCustomFileQuick', 'download', '导入组件 / 装饰文件…', 'JSON / SVG') +
        macMenuItem('openCustomGuideTab', 'wand', 'AI 自制组件引导…', 'MCP Agent')
      bodyEl.insertAdjacentHTML('beforeend', customHtml)
    }
  }

  // ---- Global Click Dispatch ----
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target.closest('[data-do]')
      if (!el) return
      const action = el.dataset.do

      if (action === 'macToggleLeftPane') {
        e.stopImmediatePropagation()
        e.preventDefault()
        toggleDesktopPane('left')
      } else if (action === 'macToggleRightPane') {
        e.stopImmediatePropagation()
        e.preventDefault()
        toggleDesktopPane('right')
      } else if (action === 'winMinimize') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (isTauri) tauriCore.invoke('cmd_win_minimize').catch(() => {})
      } else if (action === 'winMaximize') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (isTauri) {
          tauriCore.invoke('cmd_win_toggle_maximize').then((v) => {
            isMaximized = Boolean(v)
            updateMaxButtonIcon()
          }).catch(() => {})
        }
      } else if (action === 'winClose') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (isTauri) {
          try { if (doc) mirrorDocToDisk(doc, true) } catch {}
          tauriCore.invoke('cmd_win_close').catch(() => {})
        }
      } else if (action === 'quitDesktopApp') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        if (isTauri) {
          try { if (doc) mirrorDocToDisk(doc, true) } catch {}
          tauriCore.invoke('cmd_quit_app').catch(() => {})
        }
      } else if (action === 'openWechatSyncGuide') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        openWechatSyncGuideDialog()
      } else if (action === 'backToSyncConnect') {
        e.stopImmediatePropagation()
        e.preventDefault()
        window.connectionDialog && window.connectionDialog('')
      } else if (action === 'copyDeployCmd') {
        e.stopImmediatePropagation()
        e.preventDefault()
        copyPlainText(DEPLOY_BASH_SNIPPET, '已复制服务器部署命令')
      } else if (action === 'copyNginxSnippet') {
        e.stopImmediatePropagation()
        e.preventDefault()
        copyPlainText(NGINX_PROXY_SNIPPET, '已复制 Nginx 反代片段')
      } else if (action === 'checkDraftDesktop') {
        e.stopImmediatePropagation()
        e.preventDefault()
        const urlVal = ($('syncServerInput')?.value || '').trim().replace(/\/+$/, '')
        const keyVal = ($('pairKey')?.value || '').trim()
        if (!urlVal) return statusDraft('请先填写你自建的同步服务器地址（如 https://sync.example.com）', true)
        if (!/^https:\/\//i.test(urlVal) && !/^http:\/\/(127\.0\.0\.1|localhost)/i.test(urlVal)) {
          return statusDraft('服务器地址请以 https:// 开头', true)
        }
        if (!keyVal && !Yejian.paired()) return statusDraft('请填写客户端连接码', true)
        savePrefsToBackend({ syncServerUrl: urlVal }).then(() => {
          if (typeof connectDraft === 'function') connectDraft('check')
        })
      } else if (action === 'prefPickArticlesDir') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (!isTauri) return notify('请手动输入文件夹路径')
        const cur = ($('prefArticlesDirInput')?.value || '').trim() || articlesDirInfo.articlesDir
        tauriCore.invoke('cmd_pick_folder', { initial: cur }).then((res) => {
          if (res?.ok && res.path) {
            const inp = $('prefArticlesDirInput')
            if (inp) inp.value = res.path
          }
        }).catch(() => notify('无法打开文件夹选择器'))
      } else if (action === 'prefSaveArticlesDir') {
        e.stopImmediatePropagation()
        e.preventDefault()
        const raw = ($('prefArticlesDirInput')?.value || '').trim()
        if (!raw) return notify('请输入或选择一个文件夹路径')
        if (isTauri) {
          tauriCore.invoke('cmd_set_articles_dir', { dir: raw, migrate: true }).then((res) => {
            if (res?.prefs) applyPreferencesToDOM(res.prefs)
            articlesDirInfo = { ...articlesDirInfo, articlesDir: res.articlesDir, isCustom: true }
            notify('文章库已切换至 ' + res.articlesDir + (res.migrated ? '（已迁移 ' + res.migrated + ' 篇文章）' : ''))
            openPreferencesDialog()
          }).catch((err) => notify(typeof err === 'string' ? err : err?.message || '切换目录失败'))
        }
      } else if (action === 'prefResetArticlesDir') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (isTauri) {
          tauriCore.invoke('cmd_set_articles_dir', { dir: '', migrate: true }).then((res) => {
            if (res?.prefs) applyPreferencesToDOM(res.prefs)
            articlesDirInfo = { ...articlesDirInfo, articlesDir: res.articlesDir, isCustom: false }
            notify('已恢复默认文章库目录：' + res.articlesDir)
            openPreferencesDialog()
          }).catch((err) => notify(typeof err === 'string' ? err : err?.message || '恢复默认失败'))
        }
      } else if (action === 'savePrefSyncUrl') {
        e.stopImmediatePropagation()
        e.preventDefault()
        const raw = ($('prefSyncUrlInput')?.value || '').trim().replace(/\/+$/, '')
        if (raw && !/^https:\/\//i.test(raw) && !/^http:\/\/(127\.0\.0\.1|localhost)/i.test(raw)) {
          return notify('服务器地址请以 https:// 开头')
        }
        savePrefsToBackend({ syncServerUrl: raw }).then(() => {
          notify(raw ? '已保存自建同步服务器：' + raw : '已清空同步服务器地址（纯离线模式）')
          openPreferencesDialog()
        })
      } else if (action === 'openSyncFromPrefs') {
        e.stopImmediatePropagation()
        e.preventDefault()
        window.connectionDialog && window.connectionDialog('')
      } else if (action.startsWith('deskSettingsTab:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        openDesktopSettings(action.slice('deskSettingsTab:'.length))
      } else if (action.startsWith('deskAboutTab:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        openDesktopSettings('about', action.slice('deskAboutTab:'.length))
      } else if (action === 'prefSaveAndTestSync') {
        e.stopImmediatePropagation()
        e.preventDefault()
        const raw = ($('prefSyncUrlInput')?.value || '').trim().replace(/\/+$/, '')
        const key = ($('prefSyncKeyInput')?.value || '').trim()
        if (!raw) return notify('请先填写你自建的同步服务器地址（如 https://sync.example.com）')
        if (!/^https:\/\//i.test(raw) && !/^http:\/\/(127\.0\.0\.1|localhost)/i.test(raw)) {
          return notify('服务器地址请以 https:// 开头')
        }
        if (!key && !Yejian.paired()) return notify('请填写服务器生成的连接码')
        savePrefsToBackend({ syncServerUrl: raw }).then(() => {
          const stEl = $('prefSyncStatus')
          if (stEl) { stEl.textContent = '正在测试连接…'; stEl.classList.remove('danger') }
          if (isTauri) {
            tauriCore.invoke('cmd_draft', { action: 'check', input: key }).then((res) => {
              tauriCore.invoke('cmd_paired').then((v) => { pairedCache = Boolean(v) }).catch(() => {})
              if (res?.error) {
                if (stEl) { stEl.textContent = res.error; stEl.classList.add('danger') }
                notify(res.error)
              } else {
                const okTxt = '连接成功 · AppID 尾号 ' + (res?.account || '') + ' · 现有 ' + (res?.count ?? 0) + ' 篇草稿'
                if (stEl) { stEl.textContent = okTxt; stEl.classList.remove('danger') }
                notify(okTxt)
                openDesktopSettings('storage')
              }
            }).catch(() => notify('连接测试失败'))
          }
        })
      } else if (action === 'prefClearSyncKey') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (isTauri) {
          tauriCore.invoke('cmd_draft', { action: 'clear', input: '' }).then(() => {
            pairedCache = false
            notify('已清除本机连接码')
            openDesktopSettings('storage')
          }).catch(() => notify('清除失败'))
        }
      } else if (action === 'openPreferences') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        openDesktopSettings('appearance')
      } else if (action === 'openCustomParts') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        openDesktopSettings('custom', 'library')
      } else if (action === 'importCustomFileQuick') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        triggerCustomFileImport(true)
      } else if (action === 'openCustomGuideTab') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        openDesktopSettings('custom', 'guide')
      } else if (action === 'openAgentGuide') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        openDesktopSettings('about', 'agent')
      } else if (action === 'credits') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        openDesktopSettings('about', 'license')
      } else if (action === 'copyAgentPrompt') {
        e.stopImmediatePropagation()
        e.preventDefault()
        fetchAgentGuide().then((g) => {
          if (g?.userPromptTemplate) copyPlainText(g.userPromptTemplate, '已复制 Agent 自制组件引导词，可直接粘贴给 AI')
        })
      } else if (action === 'copyAgentGuideMd') {
        e.stopImmediatePropagation()
        e.preventDefault()
        fetchAgentGuide().then((g) => {
          if (g?.guideMarkdown) copyPlainText(g.guideMarkdown, '已复制完整 Agent 使用与开发说明')
        })
      } else if (action.startsWith('cpTab:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        openCustomPartsDialog(action.slice(6))
      } else if (action.startsWith('insertCustom:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const cid = action.slice('insertCustom:'.length)
        const comp = customPartsCache.find((c) => c.id === cid)
        if (comp) {
          insertCustomComponentIntoCanvas(comp)
          closeDialog()
        }
      } else if (action.startsWith('exportCustom:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const cid = action.slice('exportCustom:'.length)
        const comp = customPartsCache.find((c) => c.id === cid)
        if (comp) {
          const payload = JSON.stringify(
            {
              name: comp.name,
              category: comp.category,
              label: comp.label,
              accent: comp.accent,
              defaultText: comp.defaultText,
              description: comp.description,
              html: comp.html,
            },
            null,
            2,
          )
          copyPlainText(payload, '已复制组件 JSON，可保存分享或交给 Agent 修改')
        }
      } else if (action.startsWith('delCustom:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const cid = action.slice('delCustom:'.length)
        const comp = customPartsCache.find((c) => c.id === cid)
        const cname = comp?.name || '该自制组件'
        showDialog(
          '删除自制组件？',
          '<p>确定要永久删除「' +
            esc(cname) +
            '」吗？已插入到文章中的内容不受影响，但此组件将从本机组件库中移除且无法恢复。</p>' +
            '<div class="dialogActions">' +
            '<button type="button" class="bubble" data-do="cancelDelCustom">取消</button>' +
            '<button type="button" class="dangerBtn" data-do="confirmDelCustom:' +
            esc(cid) +
            '">' +
            icon('del') +
            '<span>确认删除</span></button></div>',
        )
      } else if (action === 'cancelDelCustom') {
        e.stopImmediatePropagation()
        e.preventDefault()
        openCustomPartsDialog('library')
      } else if (action.startsWith('confirmDelCustom:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const cid = action.slice('confirmDelCustom:'.length)
        deleteCustomPartBackend(cid).then(() => {
          notify('已删除自制组件')
          openCustomPartsDialog('library')
        })
      } else if (action === 'pickCustomFile') {
        e.stopImmediatePropagation()
        e.preventDefault()
        triggerCustomFileImport(false)
      } else if (action === 'saveCustomManual' || action === 'saveCustomAndInsert') {
        e.stopImmediatePropagation()
        e.preventDefault()
        handleManualCustomImport(action === 'saveCustomAndInsert')
      } else if (action.startsWith('prefMode:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const mode = action.slice('prefMode:'.length)
        const nextPatch = { themeMode: mode }
        const curSkin = SKINS.find((s) => s.id === prefs.skin)
        if (mode === 'dark' && curSkin && curSkin.mode !== 'dark') nextPatch.skin = 'midnight'
        if (mode === 'light' && curSkin && curSkin.mode !== 'light') nextPatch.skin = 'glass'
        savePrefsToBackend(nextPatch).then(() => openPreferencesDialog())
      } else if (action.startsWith('prefSkin:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const skinId = action.slice('prefSkin:'.length)
        const meta = SKINS.find((s) => s.id === skinId)
        const nextPatch = { skin: skinId }
        if (meta && prefs.themeMode !== 'system') nextPatch.themeMode = meta.mode
        savePrefsToBackend(nextPatch).then(() => openPreferencesDialog())
      } else if (action.startsWith('prefBgPreset:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const pid = action.slice('prefBgPreset:'.length)
        const preset = BG_PRESETS.find((p) => p.id === pid)
        if (preset) {
          savePrefsToBackend({ customBgType: preset.type, customBgValue: preset.value }).then(() =>
            openPreferencesDialog(),
          )
        }
      } else if (action === 'prefUploadBg') {
        e.stopImmediatePropagation()
        e.preventDefault()
        triggerCustomBgUpload()
      } else if (action === 'prefClearBg') {
        e.stopImmediatePropagation()
        e.preventDefault()
        savePrefsToBackend({ customBgType: 'none', customBgValue: '' }).then(() => {
          notify('已恢复默认背景')
          openPreferencesDialog()
        })
      } else if (action.startsWith('prefClose:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const mode = action.slice('prefClose:'.length)
        savePrefsToBackend({ closeAction: mode }).then(() => {
          notify(mode === 'tray' ? '关闭窗口时将收进系统托盘' : '关闭窗口时将直接退出程序')
          openPreferencesDialog()
        })
      } else if (action === 'prefToggleAutoUpdate') {
        e.stopImmediatePropagation()
        e.preventDefault()
        savePrefsToBackend({ autoCheckUpdate: !prefs.autoCheckUpdate }).then(() => openPreferencesDialog())
      } else if (action === 'prefToggleSoftPaper') {
        e.stopImmediatePropagation()
        e.preventDefault()
        savePrefsToBackend({ darkSoftPaper: !prefs.darkSoftPaper }).then(() => openPreferencesDialog())
      } else if (action === 'mcpCenter') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        openMcpCenter()
      } else if (action === 'openPendingUpdate') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu(true)
        if (pendingUpdate && typeof window.showUpdateDialog === 'function') {
          window.showUpdateDialog({
            version: pendingUpdate.latest,
            current: pendingUpdate.current || appVersion,
            notes: pendingUpdate.notes || '包含桌面端功能改进与稳定性优化。',
          })
        } else {
          checkAppUpdate(true)
        }
      } else if (action.startsWith('connectAgent:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        handleConnectAgent(action.slice('connectAgent:'.length), el)
      } else if (action.startsWith('disconnectAgent:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        handleDisconnectAgent(action.slice('disconnectAgent:'.length), el)
      } else if (action === 'copyMcpStdio') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (lastMcpInfo?.stdioConfigJson) copyPlainText(lastMcpInfo.stdioConfigJson, '已复制 stdio 配置')
      } else if (action === 'copyMcpHttp') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (lastMcpInfo?.httpUrl) copyPlainText(lastMcpInfo.httpUrl, '已复制 HTTP 地址')
      } else if (action === 'copyMcpHttpJson') {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (lastMcpInfo?.httpConfigJson) copyPlainText(lastMcpInfo.httpConfigJson, '已复制 HTTP 配置')
      } else if (action === 'clearMcpLogs') {
        e.stopImmediatePropagation()
        e.preventDefault()
        clearMcpLogsBackend().then(() => openMcpCenter())
      } else if (action === 'refreshMcpCenter') {
        e.stopImmediatePropagation()
        e.preventDefault()
        openMcpCenter(true)
      } else if (action.startsWith('erase:')) {
        const id = action.slice(6)
        setTimeout(() => mirrorDeleteToDisk(id), 120)
      } else if (action === 'saveNow') {
        setTimeout(() => doc && mirrorDocToDisk(doc, true), 50)
      }
    },
    true,
  )

  // Live range/color inputs inside Preferences & Custom Component Editor
  document.addEventListener('input', (e) => {
    const t = e.target
    if (!t) return
    if (t.id === 'prefBgBlur') {
      const val = Number(t.value || 0)
      const lbl = $('prefBgBlurVal')
      if (lbl) lbl.textContent = val + 'px'
      applyPreferencesToDOM({ ...prefs, customBgBlur: val })
    } else if (t.id === 'prefBgDim') {
      const val = Number(t.value || 0)
      const lbl = $('prefBgDimVal')
      if (lbl) lbl.textContent = val + '%'
      applyPreferencesToDOM({ ...prefs, customBgDim: val })
    } else if (t.id === 'prefBgColorPick') {
      applyPreferencesToDOM({ ...prefs, customBgType: 'color', customBgValue: t.value })
    } else if (t.id === 'cpCodeInput' || t.id === 'cpDefaultText' || t.id === 'cpLabel' || t.id === 'cpAccent') {
      updateCustomLivePreview()
    }
  })

  document.addEventListener('change', (e) => {
    const t = e.target
    if (!t) return
    if (t.id === 'prefBgBlur') {
      savePrefsToBackend({ customBgBlur: Number(t.value || 0) })
    } else if (t.id === 'prefBgDim') {
      savePrefsToBackend({ customBgDim: Number(t.value || 0) })
    } else if (t.id === 'prefBgColorPick') {
      savePrefsToBackend({ customBgType: 'color', customBgValue: t.value })
    }
  })

  // ---- Unified Mail-Style Two-Column Settings Center (所有设置收口于此) ----
  function buildAppearancePaneHtml() {
    const curOpacity = Number(localStorage.opacity || 25)
    const curBlur = Number(localStorage.blur || 22)
    const skinCards = SKINS.map(
      (s) =>
        '<button type="button" class="prefSkinCard ' +
        (prefs.skin === s.id ? 'is-active' : '') +
        '" data-do="prefSkin:' +
        s.id +
        '">' +
        '<span class="prefSwatch" style="background:' +
        s.swatch +
        '"></span>' +
        '<span class="prefSkinMeta"><b>' +
        esc(s.name) +
        '</b><small>' +
        esc(s.desc) +
        '</small></span></button>',
    ).join('')

    return (
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>外观与明暗模式</b><small>切换浅色、深色或跟随 Windows 系统</small></div>' +
      '<div class="prefSegRow">' +
      '<button type="button" class="prefSegBtn ' + (prefs.themeMode === 'light' ? 'is-active' : '') + '" data-do="prefMode:light">浅色</button>' +
      '<button type="button" class="prefSegBtn ' + (prefs.themeMode === 'dark' ? 'is-active' : '') + '" data-do="prefMode:dark">深色</button>' +
      '<button type="button" class="prefSegBtn ' + (prefs.themeMode === 'system' ? 'is-active' : '') + '" data-do="prefMode:system">跟随系统</button>' +
      '</div>' +
      '<div class="prefSkinGrid">' + skinCards + '</div>' +
      (resolveEffectiveMode(prefs) === 'dark'
        ? '<div class="prefToggleRow"><div><b>暗色模式柔和画布亮度</b><small>略微降低白色文章纸张刺眼感（不影响公众号导出颜色）</small></div>' +
          '<button type="button" role="switch" aria-checked="' +
          (prefs.darkSoftPaper ? 'true' : 'false') +
          '" class="prefSwitch higSwitch ' +
          (prefs.darkSoftPaper ? 'is-on' : '') +
          '" data-do="prefToggleSoftPaper" aria-label="暗色模式柔和画布亮度">' +
          '<span class="higSwitchThumb" aria-hidden="true"></span>' +
          '</button></div>'
        : '') +
      '</div>' +
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>液态玻璃调节</b><button type="button" class="linkBtn" data-do="reset">恢复默认</button></div>' +
      range('opacity', '面板不透明度', curOpacity, 5, 90, 1, '%') +
      range('blur', '玻璃模糊强度', curBlur, 0, 40, 1, 'px') +
      '</div>'
    )
  }

  function buildBackgroundPaneHtml() {
    const bgPresetsHtml = BG_PRESETS.map((p) => {
      const active =
        (p.type === 'none' && prefs.customBgType === 'none') ||
        (prefs.customBgType === p.type && prefs.customBgValue === p.value)
      return (
        '<button type="button" class="prefChip ' +
        (active ? 'is-active' : '') +
        '" data-do="prefBgPreset:' +
        p.id +
        '">' +
        esc(p.name) +
        '</button>'
      )
    }).join('')

    const bgStatus =
      prefs.customBgType === 'image'
        ? '已使用自定义背景图'
        : prefs.customBgType === 'gradient'
          ? '已使用渐变背景'
          : prefs.customBgType === 'color'
            ? '已使用纯色 ' + prefs.customBgValue
            : '当前使用皮肤默认背景'

    return (
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>自定义窗口背景</b><small>' + esc(bgStatus) + '</small></div>' +
      '<div class="prefChipRow">' +
      bgPresetsHtml +
      '<label class="prefColorWrap" title="选择纯色背景"><input type="color" id="prefBgColorPick" value="' +
      esc(prefs.customBgType === 'color' && /^#[0-9a-f]{6}$/i.test(prefs.customBgValue) ? prefs.customBgValue : '#e9eef6') +
      '"><span>自定义纯色</span></label>' +
      '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="prefUploadBg">选择本地图片…</button>' +
      (prefs.customBgType !== 'none'
        ? '<button type="button" class="mcpMiniBtn mcpDangerBtn" data-do="prefClearBg">恢复默认</button>'
        : '') +
      '</div>' +
      (prefs.customBgType !== 'none'
        ? '<div class="prefSlidersGrid">' +
          '<label class="prefSliderRow"><span>背景模糊 <b id="prefBgBlurVal">' + Number(prefs.customBgBlur || 0) + 'px</b></span>' +
          '<input type="range" id="prefBgBlur" min="0" max="24" step="1" value="' + Number(prefs.customBgBlur || 0) + '"></label>' +
          '<label class="prefSliderRow"><span>背景遮罩 <b id="prefBgDimVal">' + Number(prefs.customBgDim || 0) + '%</b></span>' +
          '<input type="range" id="prefBgDim" min="0" max="70" step="2" value="' + Number(prefs.customBgDim || 0) + '"></label>' +
          '</div>'
        : '<small class="prefSingleHint">选择任意预设、纯色或本地图片作为窗口底图，配合液态玻璃打造个性化工作区。</small>') +
      '</div>'
    )
  }

  function buildStorageSyncPaneHtml() {
    const paired = Yejian.paired()
    return (
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>文章库存放位置</b>' +
      '<div class="prefHeadBtns">' +
      (isTauri ? '<button type="button" class="mcpMiniBtn" data-do="prefPickArticlesDir">选择文件夹…</button>' : '') +
      (prefs.articlesDir ? '<button type="button" class="mcpMiniBtn mcpDangerBtn" data-do="prefResetArticlesDir">恢复默认</button>' : '') +
      '</div></div>' +
      '<div class="prefInlineRow">' +
      '<input id="prefArticlesDirInput" class="cpInput" type="text" autocomplete="off" spellcheck="false" placeholder="' +
      esc(articlesDirInfo.defaultDir || '默认：程序同级 data/articles') +
      '" value="' +
      esc(prefs.articlesDir || articlesDirInfo.articlesDir || '') +
      '">' +
      '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="prefSaveArticlesDir">应用并迁移</button>' +
      '</div>' +
      '<small class="prefSingleHint">切换目录时会自动把现有文章复制到新文件夹，避免丢失稿件。</small>' +
      '</div>' +
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>公众号一键导入 · 自建同步服务器</b>' +
      '<div class="prefHeadBtns">' +
      '<span class="mcpStatusBadge ' + (paired ? 'is-connected' : 'is-none') + '">' + (paired ? '已配对连接码' : '未配对') + '</span>' +
      '<button type="button" class="mcpMiniBtn" data-do="deskAboutTab:sync">配置指引</button>' +
      '</div></div>' +
      '<div class="prefFieldStack">' +
      '<div class="prefInlineRow">' +
      '<input id="prefSyncUrlInput" class="cpInput" type="url" autocomplete="off" spellcheck="false" placeholder="https://your-sync-domain.com（留空则纯离线运行）" value="' +
      esc(prefs.syncServerUrl || '') +
      '">' +
      '<button type="button" class="mcpMiniBtn" data-do="savePrefSyncUrl">仅保存地址</button>' +
      '</div>' +
      '<div class="prefInlineRow">' +
      '<input id="prefSyncKeyInput" class="cpInput" type="password" autocomplete="off" maxlength="128" spellcheck="false" placeholder="' +
      (paired ? '已保存连接码（留空沿用，或输入新连接码覆盖）' : '填写服务器 configure.sh 生成的连接码') +
      '">' +
      '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="prefSaveAndTestSync">测试并保存</button>' +
      (paired ? '<button type="button" class="mcpMiniBtn mcpDangerBtn" data-do="prefClearSyncKey">清除</button>' : '') +
      '</div></div>' +
      '<div id="prefSyncStatus" class="prefSyncStatus"></div>' +
      '<small class="prefSingleHint">配置保存于同级 data/preferences.json，升级自动保留，不连接任何第三方服务器。</small>' +
      '</div>'
    )
  }

  function buildSystemPaneHtml() {
    return (
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>窗口关闭行为与系统托盘</b><small>收进托盘后 MCP 服务保持后台运行，点击托盘图标可随时唤回</small></div>' +
      '<div class="prefSegRow">' +
      '<button type="button" class="prefSegBtn ' + (prefs.closeAction === 'tray' ? 'is-active' : '') + '" data-do="prefClose:tray">关闭窗口时收进系统托盘</button>' +
      '<button type="button" class="prefSegBtn ' + (prefs.closeAction !== 'tray' ? 'is-active' : '') + '" data-do="prefClose:exit">关闭窗口时直接退出</button>' +
      '</div></div>' +
      '<div class="prefSection">' +
      '<div class="prefToggleRow"><div class="prefToggleText"><b>模板与组件热更新（GitHub 仓库）</b><small>已内置全量模板与 14 套专题插画，可随时从 GitHub 拉取新增素材</small></div>' +
      '<button type="button" class="mcpMiniBtn" data-do="refresh">从 GitHub 刷新</button>' +
      '</div></div>' +
      '<div class="prefSection">' +
      '<div class="prefToggleRow"><div class="prefToggleText"><b>打开时自动检查 GitHub 更新</b><small>当前版本：页间 v' + esc(appVersion) + '</small></div>' +
      '<div class="prefHeadBtns">' +
      '<button type="button" role="switch" aria-checked="' +
      (prefs.autoCheckUpdate ? 'true' : 'false') +
      '" class="prefSwitch higSwitch ' +
      (prefs.autoCheckUpdate ? 'is-on' : '') +
      '" data-do="prefToggleAutoUpdate" aria-label="打开时自动检查 GitHub 更新">' +
      '<span class="higSwitchThumb" aria-hidden="true"></span>' +
      '</button>' +
      '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="update">立即检查</button>' +
      '</div></div></div>'
    )
  }

  function buildMcpPaneHtml(info) {
    if (!info) {
      return '<div class="mcpEmptyAgents">正在加载本机 Agent 与 MCP 服务状态…</div>'
    }
    const liveClients = info.liveClients || []
    const activeLive = liveClients.filter((c) => c.active)
    const liveNamesSet = new Set(activeLive.map((c) => String(c.name || '').toLowerCase()))

    const agents = info.agents || []
    const detectedAgents = agents.filter((a) => a.detected || a.status === 'connected' || a.status === 'outdated')
    const otherAgents = agents.filter((a) => !a.detected && a.status !== 'connected' && a.status !== 'outdated')

    const connectedChips = []
    const shownNames = new Set()
    for (const c of activeLive) {
      const key = String(c.name || '').toLowerCase()
      if (!key || shownNames.has(key)) continue
      shownNames.add(key)
      const ver = c.version ? ' ' + c.version : ''
      connectedChips.push(
        '<span class="mcpConnChip is-live"><i class="mcpLiveDot"></i><span class="mcpChipName">' +
          esc(c.name + ver) +
          '</span><span class="mcpChipBadge">' + esc(c.transport === 'http' ? 'HTTP' : 'stdio') + '</span></span>',
      )
    }
    for (const a of agents) {
      if (a.status !== 'connected') continue
      const key = String(a.name || '').toLowerCase()
      if (shownNames.has(key)) continue
      shownNames.add(key)
      connectedChips.push(
        '<span class="mcpConnChip"><i class="mcpLiveDot"></i><span class="mcpChipName">' + esc(a.name) + '</span><span class="mcpChipBadge">已配置</span></span>',
      )
    }

    const connectedSummaryHtml = connectedChips.length
      ? '<div class="mcpConnBar"><span class="mcpConnLabel">当前接入 Agent</span><div class="mcpConnChips">' +
        connectedChips.join('') +
        '</div></div>'
      : '<div class="mcpConnBar is-empty"><span class="mcpConnLabel">当前接入 Agent</span><small>暂未接入，点击下方已发现的 Agent 即可一键配置。</small></div>'

    const detectedHtml = detectedAgents.length
      ? detectedAgents.map((a) => renderAgentRow(a, liveNamesSet)).join('')
      : '<div class="mcpEmptyAgents">未自动检测到常见本机 Agent 配置，可展开下方列表或使用手动接入指引。</div>'

    const otherHtml = otherAgents.length
      ? '<details class="mcpMoreAgents"><summary>其他支持的 Agent（' + otherAgents.length + ' 个未检测到）</summary>' +
        '<div class="mcpAgentList" style="margin-top:8px">' +
        otherAgents.map((a) => renderAgentRow(a, liveNamesSet)).join('') +
        '</div></details>'
      : ''

    const logs = info.logs || []
    const logsHtml = logs.length
      ? logs
          .slice(0, 20)
          .map(
            (l) =>
              '<div class="mcpLogItem ' + (l.ok === false ? 'err' : '') + '">' +
              (l.client ? '<span class="mcpLogClient">' + esc(l.client) + '</span>' : '') +
              '<code>' + esc(l.tool) + '</code><span>' + esc(l.summary) + '</span><time>' + esc(fmtLogTime(l.time)) + '</time></div>',
          )
          .join('')
      : '<small>暂无调用记录。</small>'

    const toolsHtml = (info.tools || []).map((t) => '<span class="mcpToolTag">' + esc(t) + '</span>').join('')

    return (
      '<div class="mcpHero">' +
      '<div class="mcpBadgeIcon">MCP</div>' +
      '<div class="mcpHeroMeta">' +
      '<strong><span class="mcpHeroTitleText">MCP 服务</span><span class="mcpPill"><i class="mcpLiveDot"></i>运行中 · ' +
      (info.tools?.length || 19) +
      ' 项工具</span><span class="mcpVerTag">v' + esc(appVersion) + '</span>' +
      '<button type="button" class="mcpMiniBtn" data-do="deskAboutTab:agent" style="margin-left:auto">Agent 说明</button></strong>' +
      '<small>本机 Agent 自动发现与一键接入，AI 可直接写稿、插图、换肤与自制组件导入画布。</small>' +
      '</div></div>' +
      connectedSummaryHtml +
      '<div class="mcpCard" style="margin-bottom:12px">' +
      '<div class="mcpCardHead"><b>本机 Agent · 已发现 ' + detectedAgents.length + ' 个</b>' +
      '<button type="button" class="mcpMiniBtn" data-do="refreshMcpCenter">重新扫描</button></div>' +
      '<div class="mcpAgentList">' + detectedHtml + '</div>' + otherHtml + '</div>' +
      '<div class="mcpCard" style="margin-bottom:12px">' +
      '<div class="mcpCardHead"><b>手动接入指引</b><small>支持自定义 MCP 客户端或 Cherry Studio 手动粘贴</small></div>' +
      '<div class="mcpGrid" style="margin-bottom:0">' +
      '<div class="mcpSubCard"><div class="mcpCardHead"><b>stdio 模式（推荐）</b>' +
      '<button type="button" class="mcpMiniBtn" data-do="copyMcpStdio">复制配置</button></div>' +
      '<pre class="mcpCode">' + esc(info.stdioConfigJson) + '</pre></div>' +
      '<div class="mcpSubCard"><div class="mcpCardHead"><b>Streamable HTTP</b>' +
      '<div class="prefHeadBtns">' +
      '<button type="button" class="mcpMiniBtn" data-do="copyMcpHttp">复制地址</button>' +
      '<button type="button" class="mcpMiniBtn" data-do="copyMcpHttpJson">复制配置</button>' +
      '</div></div><pre class="mcpCode">' + esc(info.httpConfigJson) + '</pre></div></div></div>' +
      '<div class="mcpCard" style="margin-bottom:12px"><div class="mcpCardHead"><b>可用工具 · ' +
      (info.tools?.length || 0) + '</b><small>数据目录：' + esc(info.dataDir) + '</small></div>' +
      '<div class="mcpToolsWrap">' + toolsHtml + '</div></div>' +
      '<div class="mcpCard"><div class="mcpCardHead"><b>调用记录</b>' +
      '<div class="prefHeadBtns">' +
      '<button type="button" class="mcpMiniBtn" data-do="refreshMcpCenter">刷新</button>' +
      '<button type="button" class="mcpMiniBtn" data-do="clearMcpLogs">清空</button>' +
      '</div></div><div class="mcpLogList">' + logsHtml + '</div></div>'
    )
  }

  function buildCustomPartsPaneHtml(parts, guide, subTab) {
    const curTheme = doc?.theme || '#2d5b94'
    const tabsHtml =
      '<div class="cpTabBar">' +
      '<button type="button" class="cpTabBtn ' + (subTab === 'library' ? 'is-active' : '') + '" data-do="cpTab:library">自制库（' + parts.length + '）</button>' +
      '<button type="button" class="cpTabBtn ' + (subTab === 'import' ? 'is-active' : '') + '" data-do="cpTab:import">导入组件 / 装饰</button>' +
      '<button type="button" class="cpTabBtn ' + (subTab === 'guide' ? 'is-active' : '') + '" data-do="cpTab:guide">AI Agent 自制引导</button>' +
      '</div>'

    let bodyHtml = ''
    if (subTab === 'library') {
      const cardsHtml = parts.length
        ? parts
            .map((c) => {
              const preview = renderCustomTemplateHtml(c.html, {
                theme: curTheme,
                accent: c.accent || curTheme,
                number: '01',
                label: c.label || 'LABEL',
                text: c.defaultText || c.name,
                editable: false,
              })
              return (
                '<div class="cpCard">' +
                '<div class="cpCardTop"><div class="cpCardTitleRow"><strong>' + esc(c.name) + '</strong>' +
                '<span class="mcpCatTag">' + esc(CP_CAT_LABELS[c.category] || c.category) + '</span>' +
                (c.author ? '<span class="mcpCatTag">' + esc(c.author) + '</span>' : '') +
                '</div><div class="cpCardBtns">' +
                '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="insertCustom:' + esc(c.id) + '">插入画布</button>' +
                '<button type="button" class="mcpMiniBtn" data-do="exportCustom:' + esc(c.id) + '">复制 JSON</button>' +
                '<button type="button" class="mcpMiniBtn mcpDangerBtn" data-do="delCustom:' + esc(c.id) + '">删除</button>' +
                '</div></div>' +
                (c.description ? '<small class="cpDesc">' + esc(c.description) + '</small>' : '') +
                '<div class="cpPreviewBox">' + preview + '</div>' +
                '</div>'
              )
            })
            .join('')
        : '<div class="mcpEmptyAgents">暂无自制组件，可点击上方「导入组件 / 装饰」或让已接入的 AI Agent 直接生成并导入。</div>'
      bodyHtml =
        '<div class="cpQuickBar">' +
        '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="pickCustomFile">导入 .json / .svg / .html 文件…</button>' +
        '<button type="button" class="mcpMiniBtn" data-do="copyAgentPrompt">复制给 AI Agent 的制作引导词</button>' +
        '</div><div class="cpList">' + cardsHtml + '</div>'
    } else if (subTab === 'import') {
      bodyHtml =
        '<div class="mcpCard" style="margin-bottom:12px">' +
        '<div class="mcpCardHead"><b>从本地文件导入</b>' +
        '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="pickCustomFile">选择 .json / .svg / .html 文件…</button></div>' +
        '<small class="prefSingleHint">支持单组件 JSON、批量组件包、纯内联 SVG 装饰文件或微信安全 HTML 片段。</small></div>' +
        '<div class="mcpCard">' +
        '<div class="mcpCardHead"><b>手动粘贴或微调代码</b><small>支持 {{text}} {{theme}} {{accent}} {{number}} {{label}}</small></div>' +
        '<div class="cpFormGrid">' +
        '<input id="cpNameInput" class="cpInput" type="text" placeholder="组件名称（粘贴 JSON 时可留空）">' +
        '<select id="cpCatInput" class="cpInput"><option value="decoration">装饰</option><option value="title">标题</option><option value="card">卡片</option><option value="quote">引用</option><option value="line">分割线</option></select>' +
        '<input id="cpDefaultText" class="cpInput" type="text" placeholder="默认文字（对应 {{text}}）">' +
        '<input id="cpLabel" class="cpInput" type="text" placeholder="英文眉标（对应 {{label}}，可选）">' +
        '</div>' +
        '<textarea id="cpCodeInput" class="cpTextarea" rows="5" placeholder="粘贴微信安全内联样式 HTML / SVG 代码，或完整的组件 JSON…"></textarea>' +
        '<div class="cpLiveLabel">实时预览（当前文章主题色）</div>' +
        '<div id="cpLivePreview" class="cpPreviewBox"><small>输入 HTML / SVG 或 JSON 后这里将实时预览效果。</small></div>' +
        '<div class="dialogActions" style="margin-top:10px">' +
        '<button type="button" class="mcpMiniBtn" data-do="saveCustomManual">仅保存到组件库</button>' +
        '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="saveCustomAndInsert">保存并插入画布</button>' +
        '</div></div>'
    } else {
      bodyHtml =
        '<div class="mcpHero" style="margin-bottom:12px">' +
        '<div class="mcpBadgeIcon">AI</div>' +
        '<div class="mcpHeroMeta"><strong>让 MCP Agent 帮你自制组件与装饰</strong>' +
        '<small>复制下方引导词发给已接入的 Agent，即可自动设计并直接导入画布。</small></div></div>' +
        '<div class="mcpCard" style="margin-bottom:12px"><div class="mcpCardHead"><b>一键复制给 Agent 的提示词</b>' +
        '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="copyAgentPrompt">复制提示词</button></div>' +
        '<pre class="mcpCode">' + esc(guide?.userPromptTemplate || '') + '</pre></div>' +
        '<div class="mcpCard"><div class="mcpCardHead"><b>完整 Agent 使用与开发说明</b>' +
        '<button type="button" class="mcpMiniBtn" data-do="copyAgentGuideMd">复制全文说明</button></div>' +
        '<pre class="mcpCode cpGuideBox">' + esc(guide?.guideMarkdown || '') + '</pre></div>'
    }
    return tabsHtml + bodyHtml
  }

  function buildAboutPaneHtml(subTab, guide) {
    const tabs = [
      ['start', '快速上手'],
      ['mcp', 'MCP 与组件'],
      ['sync', '公众号导入'],
      ['data', '数据与更新'],
      ['agent', 'Agent 规范'],
      ['license', '主题许可'],
    ]
    const tabBar =
      '<div class="helpTabBar">' +
      tabs
        .map(
          ([id, label]) =>
            '<button type="button" class="helpTabBtn ' +
            (subTab === id ? 'is-active' : '') +
            '" data-do="deskAboutTab:' +
            id +
            '">' +
            esc(label) +
            '</button>',
        )
        .join('') +
      '</div>'

    if (subTab === 'agent') {
      return (
        tabBar +
        '<div class="mcpCard" style="margin-bottom:10px"><div class="mcpCardHead"><b>Agent 自制组件提示词</b>' +
        '<div class="prefHeadBtns">' +
        '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="copyAgentPrompt">复制引导词</button>' +
        '<button type="button" class="mcpMiniBtn" data-do="copyAgentGuideMd">复制全文</button>' +
        '</div></div><pre class="mcpCode">' + esc(guide?.userPromptTemplate || '') + '</pre></div>' +
        '<div class="helpContent mdView">' +
        (typeof window.renderSafeMarkdown === 'function'
          ? window.renderSafeMarkdown(guide?.guideMarkdown || '')
          : '<pre>' + esc(guide?.guideMarkdown || '') + '</pre>') +
        '</div>'
      )
    }

    if (subTab === 'license') {
      const lic = typeof themeLicense !== 'undefined' ? themeLicense : ''
      return (
        tabBar +
        '<div class="prefSection"><div class="prefSectionHead"><b>页间 v' +
        esc(appVersion) +
        '</b><small>桌面端与移动端双端开源 · 完全本地离线运行</small></div>' +
        '<small class="prefSingleHint">基于 md-wechat 主题库适配 · 28 套主题 + 14 套原创专题插画系列</small></div>' +
        '<pre class="mcpCode cpGuideBox">' + esc(lic) + '</pre>'
      )
    }

    const docsMap = window.HELP_DOCS || {}
    const md = docsMap[subTab] || docsMap.start || ''
    return (
      tabBar +
      '<div class="helpContent mdView">' +
      (typeof window.renderSafeMarkdown === 'function' ? window.renderSafeMarkdown(md) : esc(md)) +
      '</div>'
    )
  }

  async function openDesktopSettings(tabId = activeSettingsTab, subTab = '') {
    const validTabs = ['appearance', 'background', 'storage', 'system', 'mcp', 'custom', 'about']
    activeSettingsTab = validTabs.includes(tabId) ? tabId : 'appearance'
    if (activeSettingsTab === 'custom' && subTab) activeCustomSubTab = subTab
    if (activeSettingsTab === 'about' && subTab) activeAboutSubTab = subTab

    let mcpInfo = lastMcpInfo
    let guide = agentGuideCache
    if (activeSettingsTab === 'mcp') {
      try {
        mcpInfo = await fetchMcpInfo()
        lastMcpInfo = mcpInfo
        if (mcpInfo?.appVersion) appVersion = mcpInfo.appVersion
        updateHeaderMcpButton(mcpInfo)
      } catch {}
    } else if (activeSettingsTab === 'custom') {
      await fetchCustomParts()
      if (activeCustomSubTab === 'guide') guide = await fetchAgentGuide()
    } else if (activeSettingsTab === 'about' && activeAboutSubTab === 'agent') {
      guide = await fetchAgentGuide()
    }

    const connectedCnt = (lastMcpInfo?.connectedAgents || []).length
    const navGroups = [
      {
        title: '偏好设置',
        items: [
          ['appearance', 'style', '外观与皮肤', ''],
          ['background', 'image', '背景与画布', ''],
          ['storage', 'folder', '存储与同步', ''],
          ['system', 'update', '窗口与更新', ''],
        ],
      },
      {
        title: '扩展与服务',
        items: [
          ['mcp', 'device', 'MCP 与 Agent', connectedCnt ? String(connectedCnt) : ''],
          ['custom', 'layers', '自制组件', customPartsCache.length ? String(customPartsCache.length) : ''],
          ['about', 'book', '帮助与关于', ''],
        ],
      },
    ]

    const navHtml =
      '<div class="settingsSidebar">' +
      navGroups
        .map(
          (g) =>
            '<div class="settingsNavGroup">' +
            esc(g.title) +
            '</div>' +
            g.items
              .map(
                ([id, ic, label, badge]) =>
                  '<button type="button" class="settingsNavBtn ' +
                  (activeSettingsTab === id ? 'is-active' : '') +
                  '" data-do="deskSettingsTab:' +
                  id +
                  '">' +
                  icon(ic) +
                  '<span class="settingsNavLabel">' +
                  esc(label) +
                  '</span>' +
                  (badge ? '<span class="settingsNavBadge">' + esc(badge) + '</span>' : '') +
                  '</button>',
              )
              .join(''),
        )
        .join('') +
      '</div>'

    const paneMeta = {
      appearance: ['外观与皮肤', '明暗模式、6 套精选皮肤与液态玻璃调节'],
      background: ['背景与画布', '自定义窗口底图、纯色渐变与模糊遮罩'],
      storage: ['存储与同步', '自定义文章库目录与公众号自建同步服务'],
      system: ['窗口与更新', '系统托盘驻留、GitHub 素材热更新与版本检查'],
      mcp: ['MCP 与 Agent', '本机 AI Agent 一键接入、配置指引与调用日志'],
      custom: ['自制组件与装饰', '管理自制组件库、文件导入与 AI Agent 制作规范'],
      about: ['帮助与关于', '使用指南、自建同步部署说明、Agent 规范与许可'],
    }[activeSettingsTab]

    let paneBody = ''
    if (activeSettingsTab === 'appearance') paneBody = buildAppearancePaneHtml()
    else if (activeSettingsTab === 'background') paneBody = buildBackgroundPaneHtml()
    else if (activeSettingsTab === 'storage') paneBody = buildStorageSyncPaneHtml()
    else if (activeSettingsTab === 'system') paneBody = buildSystemPaneHtml()
    else if (activeSettingsTab === 'mcp') paneBody = buildMcpPaneHtml(mcpInfo)
    else if (activeSettingsTab === 'custom') paneBody = buildCustomPartsPaneHtml(customPartsCache, guide, activeCustomSubTab)
    else paneBody = buildAboutPaneHtml(activeAboutSubTab, guide)

    const overlayOpen = () => {
      const ov = $('overlay')
      return Boolean(ov && !ov.hidden && !ov.classList.contains('is-closing'))
    }
    const prevScroll = $('dialog')?.querySelector('.settingsPaneBody')?.scrollTop || 0
    const wasSameTab =
      $('dialog')?.classList.contains('settingsSplitSheet') &&
      $('dialog')?.dataset.settingsTab === activeSettingsTab &&
      overlayOpen()

    showDialog(
      '设置 <small>' + esc(paneMeta[0]) + '</small>',
      '<div class="settingsLayout">' +
        navHtml +
        '<div class="settingsPane">' +
        '<div class="settingsPaneHead"><strong>' +
        esc(paneMeta[0]) +
        '</strong><small>' +
        esc(paneMeta[1]) +
        '</small></div>' +
        '<div class="settingsPaneBody">' +
        paneBody +
        '</div></div></div>',
      'settingsSplitSheet',
    )
    const dlg = $('dialog')
    if (dlg) {
      dlg.dataset.settingsTab = activeSettingsTab
      if (wasSameTab && prevScroll > 0) {
        const bodyEl = dlg.querySelector('.settingsPaneBody')
        if (bodyEl) bodyEl.scrollTop = prevScroll
      }
    }
  }

  window.openDesktopSettings = openDesktopSettings

  function openPreferencesDialog(tabId) {
    openDesktopSettings(tabId || activeSettingsTab)
  }

  function triggerCustomBgUpload() {
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'
    inp.onchange = () => {
      const f = inp.files?.[0]
      if (!f) return
      const reader = new FileReader()
      reader.onload = async () => {
        const dataUrl = String(reader.result || '')
        if (!dataUrl) return
        try {
          if (isTauri) {
            const saved = await tauriCore.invoke('cmd_save_custom_bg', { dataUrl, fileName: f.name })
            applyPreferencesToDOM(saved)
          } else {
            await savePrefsToBackend({ customBgType: 'image', customBgValue: dataUrl })
          }
          notify('已设置自定义背景图片')
          openPreferencesDialog()
        } catch (err) {
          notify(typeof err === 'string' ? err : err?.message || '设置背景图片失败')
        }
      }
      reader.readAsDataURL(f)
    }
    inp.click()
  }

  // ---- Custom Components & Decorations Studio (插入菜单入口) ----
  const CP_CAT_LABELS = {
    title: '标题',
    card: '卡片',
    quote: '引用',
    decoration: '装饰',
    line: '分割线',
  }

  function updateCustomLivePreview() {
    const box = $('cpLivePreview')
    const code = $('cpCodeInput')?.value || ''
    if (!box) return
    if (!code.trim()) {
      box.innerHTML = '<small>输入微信安全 HTML / SVG 或 JSON 后这里将实时预览效果。</small>'
      return
    }
    let htmlTpl = code.trim()
    let defText = $('cpDefaultText')?.value || '示例文字内容'
    let label = $('cpLabel')?.value || 'LABEL'
    let accent = $('cpAccent')?.value || ''
    if (htmlTpl.startsWith('{') || htmlTpl.startsWith('[')) {
      try {
        const parsed = JSON.parse(htmlTpl)
        const first = Array.isArray(parsed) ? parsed[0] : Array.isArray(parsed.components) ? parsed.components[0] : parsed
        if (first?.html) {
          htmlTpl = first.html
          defText = first.defaultText || first.default_text || defText
          label = first.label || label
          accent = first.accent || accent
        }
      } catch {}
    }
    box.innerHTML = renderCustomTemplateHtml(htmlTpl, {
      theme: doc?.theme || '#2d5b94',
      accent: accent || doc?.theme || '#2d5b94',
      number: '01',
      label,
      text: defText,
      editable: false,
    })
  }

  function triggerCustomFileImport(autoInsert = false) {
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.accept = '.json,.svg,.html,.htm,application/json,image/svg+xml,text/html'
    inp.onchange = async () => {
      const f = inp.files?.[0]
      if (!f) return
      try {
        const raw = await f.text()
        const lower = f.name.toLowerCase()
        const baseName = f.name.replace(/\.[^.]+$/, '')
        let spec
        if (lower.endsWith('.json')) {
          spec = JSON.parse(raw)
        } else if (lower.endsWith('.svg')) {
          spec = {
            name: baseName || '自制 SVG 装饰',
            category: 'decoration',
            html: raw,
            description: '从本地 SVG 导入的装饰组件',
          }
        } else {
          spec = {
            name: baseName || '自制 HTML 组件',
            category: 'card',
            html: raw,
            defaultText: '双击编辑文字',
            description: '从本地 HTML 导入的自制组件',
          }
        }
        const res = await importCustomPartBackend(spec)
        const first = res?.imported?.[0]
        if (first && autoInsert) {
          insertCustomComponentIntoCanvas(first)
        } else {
          notify('已导入 ' + (res?.imported?.length || 1) + ' 款自制组件')
          openCustomPartsDialog('library')
        }
      } catch (err) {
        notify('导入失败：' + (typeof err === 'string' ? err : err?.message || '文件格式不正确'))
      }
    }
    inp.click()
  }

  async function handleManualCustomImport(andInsert = false) {
    const rawCode = ($('cpCodeInput')?.value || '').trim()
    if (!rawCode) return notify('请先粘贴组件 HTML / SVG 或 JSON 代码')
    let spec
    if (rawCode.startsWith('{') || rawCode.startsWith('[')) {
      try {
        spec = JSON.parse(rawCode)
      } catch (e) {
        return notify('JSON 解析失败：' + e.message)
      }
    } else {
      const name = ($('cpNameInput')?.value || '').trim() || '我的自制组件'
      spec = {
        name,
        category: $('cpCatInput')?.value || 'decoration',
        defaultText: $('cpDefaultText')?.value || '',
        label: $('cpLabel')?.value || '',
        accent: ($('cpAccent')?.value || '').trim(),
        html: rawCode,
      }
    }
    try {
      const res = await importCustomPartBackend(spec)
      const first = res?.imported?.[0]
      notify('已保存到自制组件库（共 ' + (res?.imported?.length || 1) + ' 款）')
      if (andInsert && first) {
        insertCustomComponentIntoCanvas(first)
        closeDialog()
      } else {
        openCustomPartsDialog('library')
      }
    } catch (err) {
      notify(typeof err === 'string' ? err : err?.message || '保存失败')
    }
  }

  async function openCustomPartsDialog(activeTab = 'library') {
    await openDesktopSettings('custom', activeTab)
  }

  async function openAgentGuideDialog() {
    await openDesktopSettings('about', 'agent')
  }

  // ---- MCP Center Dialog ----
  async function handleConnectAgent(agentId, btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = '接入中…' }
    try {
      const res = await connectAgentBackend(agentId, false)
      if (res?.info) {
        lastMcpInfo = res.info
        updateHeaderMcpButton(res.info)
      }
      const name = res?.agent?.name || agentId
      notify('已一键接入 ' + name + '（重启对应 Agent 或刷新 MCP 列表即可调用）')
      renderMcpDialog(lastMcpInfo || (await fetchMcpInfo()))
    } catch (err) {
      notify(typeof err === 'string' ? err : err?.message || '接入失败')
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '一键接入' }
    }
  }

  async function handleDisconnectAgent(agentId, btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = '断开中…' }
    try {
      const res = await disconnectAgentBackend(agentId)
      if (res?.info) {
        lastMcpInfo = res.info
        updateHeaderMcpButton(res.info)
      }
      const name = res?.agent?.name || agentId
      notify('已断开 ' + name)
      renderMcpDialog(lastMcpInfo || (await fetchMcpInfo()))
    } catch (err) {
      notify(typeof err === 'string' ? err : err?.message || '断开失败')
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '断开' }
    }
  }

  async function copyPlainText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text)
      notify(okMsg)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.append(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
      notify(okMsg)
    }
  }

  function fmtLogTime(ms) {
    try {
      return new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    } catch {
      return ''
    }
  }

  function renderAgentRow(agent, liveNamesSet) {
    const isLive = liveNamesSet.has(agent.name.toLowerCase())
    let statusBadge = ''
    let actionHtml = ''

    if (isLive) {
      statusBadge = '<span class="mcpStatusBadge is-live"><i class="mcpLiveDot"></i>实时在线</span>'
    } else if (agent.status === 'connected') {
      statusBadge = '<span class="mcpStatusBadge is-connected">已接入</span>'
    } else if (agent.status === 'outdated') {
      statusBadge = '<span class="mcpStatusBadge is-outdated">路径已变更</span>'
    } else if (agent.status === 'manual') {
      statusBadge = '<span class="mcpStatusBadge is-manual">手动导入</span>'
    } else if (agent.detected) {
      statusBadge = '<span class="mcpStatusBadge is-available">未接入</span>'
    } else {
      statusBadge = '<span class="mcpStatusBadge is-none">未检测到</span>'
    }

    if (!agent.canAutoConnect) {
      actionHtml = '<button type="button" class="mcpMiniBtn" data-do="copyMcpStdio">复制配置</button>'
    } else if (agent.status === 'connected') {
      actionHtml =
        '<button type="button" class="mcpMiniBtn mcpDangerBtn" data-do="disconnectAgent:' +
        esc(agent.id) +
        '">断开</button>'
    } else if (agent.status === 'outdated') {
      actionHtml =
        '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="connectAgent:' +
        esc(agent.id) +
        '">更新路径</button>' +
        '<button type="button" class="mcpMiniBtn mcpDangerBtn" data-do="disconnectAgent:' +
        esc(agent.id) +
        '">断开</button>'
    } else {
      actionHtml =
        '<button type="button" class="mcpMiniBtn mcpPrimaryBtn" data-do="connectAgent:' +
        esc(agent.id) +
        '">一键接入</button>'
    }

    return (
      '<div class="mcpAgentRow ' +
      (agent.status === 'connected' || isLive ? 'is-connected' : '') +
      '">' +
      '<div class="mcpAgentInfo">' +
      '<div class="mcpAgentTitle"><strong>' + esc(agent.name) + '</strong>' +
      '<span class="mcpCatTag">' + esc(agent.category) + '</span>' + statusBadge + '</div>' +
      '<div class="mcpAgentPath" title="' + esc(agent.configPath) + '">' +
      esc(agent.canAutoConnect ? agent.configPath : agent.note) +
      '</div></div>' +
      '<div class="mcpAgentActions">' + actionHtml + '</div></div>'
    )
  }

  function renderMcpDialog(info) {
    if (!info) return
    lastMcpInfo = info
    if (info.appVersion) appVersion = info.appVersion
    updateHeaderMcpButton(info)
    openDesktopSettings('mcp')
  }

  async function openMcpCenter(showToast = false) {
    try {
      await openDesktopSettings('mcp')
      if (showToast) notify('已刷新本机 Agent 与 MCP 状态')
    } catch {
      notify('无法获取 MCP 服务状态')
    }
  }

  function handleSyncMessage(msg) {
    if (!msg) return
    if (msg.type === 'article_updated' || msg.type === 'active_changed' || msg.type === 'article_deleted') {
      if (msg.source === 'desktop-ui') return
      const who = msg.client ? 'MCP (' + msg.client + ')' : 'MCP'
      const toastMsg = msg.summary ? who + ' · ' + msg.summary : ''
      if (msg.type === 'article_deleted' && msg.articleId) {
        scheduleSyncFromDisk({ deletedId: msg.articleId, silent: true, toastMsg })
      } else if (msg.articleId && msg.source !== 'prefs') {
        scheduleSyncFromDisk({
          changedId: msg.articleId,
          openTargetId: msg.setActive || msg.type === 'active_changed' ? msg.articleId : '',
          silent: true,
          toastMsg,
        })
      } else {
        scheduleSyncFromDisk({
          full: true,
          openTargetId: msg.setActive ? msg.articleId : '',
          silent: true,
          toastMsg,
        })
      }
      refreshMcpStatusSilently()
    }
    const isModalLive = () => {
      const ov = $('overlay')
      return Boolean(ov && !ov.hidden && !ov.classList.contains('is-closing'))
    }
    if (msg.type === 'custom_parts_updated') {
      fetchCustomParts().then(() => {
        if (msg.summary) notify('自制组件 · ' + msg.summary)
        if ($('dialog')?.dataset.settingsTab === 'custom' && isModalLive()) {
          openDesktopSettings('custom')
        }
      })
    }
    if (msg.type === 'mcp_client_connected' || msg.type === 'mcp_client_disconnected') {
      refreshMcpStatusSilently().then(() => {
        if ($('dialog')?.dataset.settingsTab === 'mcp' && isModalLive()) {
          openDesktopSettings('mcp')
        }
      })
      if (msg.type === 'mcp_client_connected' && msg.client?.name) {
        notify('Agent 已连接：' + msg.client.name)
      }
    }
    if (msg.type === 'mcp_log' && $('dialog')?.dataset.settingsTab === 'mcp' && isModalLive()) {
      openDesktopSettings('mcp')
    }
  }

  function connectEvents() {
    if (isTauri && tauriEvent?.listen) {
      tauriEvent.listen('yejian-sync', (ev) => handleSyncMessage(ev.payload))
      tauriEvent.listen('yejian-eval', (ev) => {
        if (typeof ev.payload === 'string') {
          try { new Function(ev.payload)() } catch {}
        }
      })
      tauriEvent.listen('yejian-update-progress', (ev) => {
        const p = ev.payload || {}
        if (typeof window.updateProgress === 'function') {
          window.updateProgress(Number(p.pct || 0), String(p.text || ''), Boolean(p.failed))
        }
      })
      tauriEvent.listen('yejian-ui-action', (ev) => {
        if (ev.payload === 'open_mcp') openMcpCenter(false)
        else if (ev.payload === 'open_prefs') openPreferencesDialog()
      })
      return
    }
    if (sse) return
    try {
      sse = new EventSource('/api/events')
      sse.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data)
          handleSyncMessage(msg)
          if (msg.type === 'eval_js' && typeof msg.code === 'string') {
            try { new Function(msg.code)() } catch {}
          }
        } catch {}
      }
    } catch {}
  }

  // ---- Desktop Three-Column Direct-Manipulation Resizers ----
  function initPaneResizers() {
    const mainEl = document.querySelector('main')
    const leftAside = $('library')
    const rightAside = $('panel')
    if (!mainEl || !leftAside || !rightAside || mainEl.querySelector('.paneResizer')) return

    const clampWidth = (v) => Math.max(216, Math.min(420, Math.round(v)))
    const applySavedWidths = () => {
      const mainW = mainEl.clientWidth || window.innerWidth
      if (mainW < 1100) {
        mainEl.style.removeProperty('--left-col')
        mainEl.style.removeProperty('--right-col')
        return
      }
      const lw = Number(localStorage.yejianLeftCol || 0)
      const rw = Number(localStorage.yejianRightCol || 0)
      const maxPerSide = Math.max(216, Math.min(420, Math.floor((mainW - 440) / 2)))
      if (lw >= 216 && lw <= 420) {
        mainEl.style.setProperty('--left-col', Math.min(lw, maxPerSide) + 'px')
      } else {
        mainEl.style.removeProperty('--left-col')
      }
      if (rw >= 216 && rw <= 420) {
        mainEl.style.setProperty('--right-col', Math.min(rw, maxPerSide) + 'px')
      } else {
        mainEl.style.removeProperty('--right-col')
      }
    }
    applySavedWidths()

    const leftHandle = document.createElement('div')
    leftHandle.className = 'paneResizer'
    leftHandle.dataset.side = 'left'
    leftHandle.title = '拖动调节左侧栏宽度（双击恢复默认）'
    leftHandle.setAttribute('role', 'separator')
    leftHandle.setAttribute('aria-orientation', 'vertical')
    leftHandle.setAttribute('aria-label', '调节左侧栏宽度')

    const rightHandle = document.createElement('div')
    rightHandle.className = 'paneResizer'
    rightHandle.dataset.side = 'right'
    rightHandle.title = '拖动调节右侧栏宽度（双击恢复默认）'
    rightHandle.setAttribute('role', 'separator')
    rightHandle.setAttribute('aria-orientation', 'vertical')
    rightHandle.setAttribute('aria-label', '调节右侧栏宽度')

    mainEl.appendChild(leftHandle)
    mainEl.appendChild(rightHandle)

    const positionHandles = () => {
      const mr = mainEl.getBoundingClientRect()
      const lr = leftAside.getBoundingClientRect()
      const rr = rightAside.getBoundingClientRect()
      const stageEl = $('stageWrap')
      const sr = stageEl ? stageEl.getBoundingClientRect() : null
      if (lr.width > 0 && sr && sr.width > 0) {
        leftHandle.style.left = Math.round((lr.right + sr.left) / 2 - mr.left) + 'px'
      }
      if (rr.width > 0 && sr && sr.width > 0) {
        rightHandle.style.left = Math.round((sr.right + rr.left) / 2 - mr.left) + 'px'
      }
    }

    const bindHandle = (handle, side) => {
      handle.addEventListener('dblclick', () => {
        if (side === 'left') {
          localStorage.removeItem('yejianLeftCol')
          mainEl.style.removeProperty('--left-col')
        } else {
          localStorage.removeItem('yejianRightCol')
          mainEl.style.removeProperty('--right-col')
        }
        requestAnimationFrame(positionHandles)
      })
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return
        e.preventDefault()
        handle.setPointerCapture(e.pointerId)
        handle.classList.add('is-dragging')
        document.body.classList.add('is-resizing-panes')
        const startX = e.clientX
        const startW = (side === 'left' ? leftAside : rightAside).getBoundingClientRect().width

        const onMove = (ev) => {
          const dx = ev.clientX - startX
          const otherW = (side === 'left' ? rightAside : leftAside).getBoundingClientRect().width
          const maxByStage = Math.max(216, mainEl.clientWidth - otherW - 440)
          const maxAllowed = Math.min(420, Math.floor(mainEl.clientWidth * 0.34), maxByStage)
          const nextW = Math.max(216, Math.min(maxAllowed, Math.round(side === 'left' ? startW + dx : startW - dx)))
          mainEl.style.setProperty(side === 'left' ? '--left-col' : '--right-col', nextW + 'px')
          positionHandles()
        }
        const onUp = (ev) => {
          try { handle.releasePointerCapture(ev.pointerId) } catch {}
          handle.classList.remove('is-dragging')
          document.body.classList.remove('is-resizing-panes')
          handle.removeEventListener('pointermove', onMove)
          handle.removeEventListener('pointerup', onUp)
          handle.removeEventListener('pointercancel', onUp)
          const finalW = clampWidth((side === 'left' ? leftAside : rightAside).getBoundingClientRect().width)
          localStorage[side === 'left' ? 'yejianLeftCol' : 'yejianRightCol'] = String(finalW)
          positionHandles()
        }
        handle.addEventListener('pointermove', onMove)
        handle.addEventListener('pointerup', onUp)
        handle.addEventListener('pointercancel', onUp)
      })
    }

    bindHandle(leftHandle, 'left')
    bindHandle(rightHandle, 'right')
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => positionHandles())
      ro.observe(mainEl)
      ro.observe(leftAside)
      ro.observe(rightAside)
    }
    window.addEventListener('resize', () => {
      applySavedWidths()
      positionHandles()
    })
    requestAnimationFrame(positionHandles)
  }

  // Load preferences immediately to avoid theme flash
  loadPrefsFromBackend()
  initPaneResizers()

  const waitReady = setInterval(async () => {
    if (typeof db !== 'undefined' && db && typeof doc !== 'undefined' && doc) {
      clearInterval(waitReady)
      await Promise.all([scheduleSyncFromDisk({ full: true, silent: true }), fetchCustomParts()])
      initialSyncDone = true
      connectEvents()
      refreshMcpStatusSilently()
      setTimeout(() => {
        if (prefs.autoCheckUpdate !== false) checkAppUpdate(false)
      }, 1800)

      let lastObservedSig = docMirrorSig(doc)
      let lastObservedId = doc.id || ''
      setInterval(() => {
        if (!doc || desktopSyncMuted || !initialSyncDone) return
        const curSig = docMirrorSig(doc)
        if (doc.id !== lastObservedId) {
          lastObservedId = doc.id
          lastObservedSig = curSig
          if (lastMirroredStamp.get(doc.id) !== curSig) mirrorDocToDisk(doc, true)
        } else if (curSig !== lastObservedSig && !dirty) {
          lastObservedSig = curSig
          if (lastMirroredStamp.get(doc.id) !== curSig) mirrorDocToDisk(doc, true)
        }
      }, 1500)
    }
  }, 80)

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey) {
      const k = e.key.toLowerCase()
      if (k === 's') {
        e.preventDefault()
        toggleDesktopPane('left')
      } else if (k === 'i') {
        e.preventDefault()
        toggleDesktopPane('right')
      }
    }
  })

  document.title = '页间'
})()
