'use strict'
// 页间桌面端桥接（Tauri 2 原生 IPC + 本地 MCP 服务 + Agent 一键接入 + GitHub 自动更新）
;(function initYejianDesktop() {
  const tauriCore = window.__TAURI__?.core
  const tauriEvent = window.__TAURI__?.event
  const isTauri = Boolean(tauriCore?.invoke)

  let bridgePort = 28491
  let pairedCache = false
  let appVersion = '1.1.0'
  let pendingUpdate = null
  let lastMcpInfo = null
  let desktopSyncMuted = false
  let initialSyncDone = false
  let sse = null

  if (isTauri) {
    tauriCore.invoke('cmd_bridge_port').then((p) => { if (p) bridgePort = p }).catch(() => {})
    tauriCore.invoke('cmd_paired').then((v) => { pairedCache = Boolean(v) }).catch(() => {})
    tauriCore.invoke('cmd_app_version').then((v) => { if (v) appVersion = v }).catch(() => {})
  }

  const syncGetText = (pathWithQuery) => {
    try {
      const base = isTauri ? `http://127.0.0.1:${bridgePort}` : ''
      const xhr = new XMLHttpRequest()
      xhr.open('GET', base + pathWithQuery, false)
      xhr.send(null)
      return xhr.status === 200 ? xhr.responseText : '{}'
    } catch {
      return '{}'
    }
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
      listMedia: (bucket, query) =>
        syncGetText(
          '/api/bridge/listMedia?bucket=' +
            encodeURIComponent(bucket || 'all') +
            '&q=' +
            encodeURIComponent(query || ''),
        ),
      hasStoragePermission: () => true,
      requestStoragePermission: () => window.onFinderStoragePermission && onFinderStoragePermission(true),
      listLocalDir: (relPath, mode, query) =>
        syncGetText(
          '/api/bridge/listLocalDir?rel=' +
            encodeURIComponent(relPath || '') +
            '&mode=' +
            encodeURIComponent(mode || 'image') +
            '&q=' +
            encodeURIComponent(query || ''),
        ),
      readLocalText: (relPath) =>
        syncGetText('/api/bridge/readLocalText?rel=' + encodeURIComponent(relPath || '')),
      paired: () => {
        if (isTauri) return pairedCache
        try {
          return Boolean(JSON.parse(syncGetText('/api/bridge/paired')).paired)
        } catch {
          return false
        }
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
            .then((res) => window.draftResult && draftResult(action, res))
            .catch(() => window.draftResult && draftResult(action, { error: '无法连接同步服务' }))
        }
      },
      prepare: () => notify('请使用官方草稿箱直连同步公众号'),
    }
  }
  if (!window.Yejian?.isDesktop) return

  async function fetchDocsFromBackend() {
    if (isTauri) return tauriCore.invoke('cmd_get_docs')
    return apiJson('/api/docs')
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
    return apiJson('/api/agents/connect', {
      method: 'POST',
      body: JSON.stringify({ agentId, useHttp }),
    })
  }

  async function disconnectAgentBackend(agentId) {
    if (isTauri) return tauriCore.invoke('cmd_disconnect_agent', { agentId })
    return apiJson('/api/agents/disconnect', {
      method: 'POST',
      body: JSON.stringify({ agentId }),
    })
  }

  async function clearMcpLogsBackend() {
    if (isTauri) return tauriCore.invoke('cmd_clear_mcp_logs')
    return apiJson('/api/mcp-logs', { method: 'DELETE' })
  }

  async function putAllIntoIdb(docs) {
    if (!db || !Array.isArray(docs)) return
    const existing = await request(dbStore().getAll())
    const diskIds = new Set(docs.map((d) => d.id))
    const tx = db.transaction('docs', 'readwrite')
    const store = tx.objectStore('docs')
    for (const d of docs) store.put(d)
    for (const old of existing) {
      if (!diskIds.has(old.id)) store.delete(old.id)
    }
    await new Promise((ok, no) => {
      tx.oncomplete = () => ok()
      tx.onerror = () => no(tx.error)
    })
  }

  async function syncFromDisk({ openTargetId = '', silent = true } = {}) {
    if (!db) return
    try {
      const data = await fetchDocsFromBackend()
      const docs = data.docs || []
      const activeId = openTargetId || data.activeDocId || docs[0]?.id || ''
      if (!docs.length) return
      desktopSyncMuted = true
      await putAllIntoIdb(docs)
      const target = docs.find((d) => d.id === activeId) || docs[0]
      if (target) {
        const wasSame = doc && doc.id === target.id
        const prevIndex = wasSame ? index : -1
        openDoc(target, false)
        if (wasSame && prevIndex >= 0 && prevIndex < doc.blocks.length) {
          select(prevIndex)
        }
      }
      if (!silent) notify('已同步最新文章')
    } catch {
      // ignore
    } finally {
      desktopSyncMuted = false
    }
  }

  async function mirrorDocToDisk(d, setActive = true) {
    if (desktopSyncMuted || !initialSyncDone || !d || !d.id) return
    try {
      await saveDocToBackend(d, setActive)
    } catch {}
  }

  async function mirrorDeleteToDisk(id) {
    if (desktopSyncMuted || !initialSyncDone || !id) return
    try {
      await deleteDocInBackend(id)
    } catch {}
  }

  async function mirrorActiveToDisk(id) {
    if (desktopSyncMuted || !initialSyncDone || !id) return
    try {
      await setActiveInBackend(id)
    } catch {}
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
  }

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
    if (isTauri) {
      document.documentElement.classList.add('is-desktop-frameless')
    }
    if (!bar.querySelector('[data-do="mcpCenter"]')) {
      const previewBtn = bar.querySelector('[data-do="preview"]')
      const btnHtml =
        '<button type="button" class="menuBtn mcpBarBtn" data-do="mcpCenter" role="menuitem" title="MCP 服务">' +
        '<i class="mcpLiveDot" aria-hidden="true"></i><span class="mcpBarLabel">MCP</span></button>'
      if (previewBtn) previewBtn.insertAdjacentHTML('beforebegin', btnHtml)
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

    // Native window drag & double-click maximize on merged top bar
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

  const origOpenMacMenu = window.openMacMenu || openMacMenu
  window.openMacMenu = function patchedOpenMacMenu(kind, anchor, refresh = false) {
    origOpenMacMenu(kind, anchor, refresh)
    if (kind === 'app') {
      const bodyEl = $('menuLayer')?.querySelector('.menuBody')
      if (bodyEl && !bodyEl.querySelector('[data-do="mcpCenter"]')) {
        const firstSep = bodyEl.querySelector('.menuSep')
        const connectedText = lastMcpInfo?.connectedAgents?.length
          ? lastMcpInfo.connectedAgents[0]
          : '未接入'
        const mcpItem = macMenuItem('mcpCenter', 'device', 'MCP 服务…', connectedText)
        const verItem = macMenuItem('update', 'update', '检查更新…', 'v' + appVersion)
        if (firstSep) firstSep.insertAdjacentHTML('beforebegin', mcpItem + verItem)
        else bodyEl.insertAdjacentHTML('beforeend', mcpItem + verItem)
      }
    }
  }

  document.addEventListener(
    'click',
    (e) => {
      const el = e.target.closest('[data-do]')
      if (!el) return
      const action = el.dataset.do
      if (action === 'winMinimize') {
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
      } else if (action === 'mcpCenter') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu()
        openMcpCenter()
      } else if (action === 'openPendingUpdate') {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeMenu()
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
        const agentId = action.slice('connectAgent:'.length)
        handleConnectAgent(agentId, el)
      } else if (action.startsWith('disconnectAgent:')) {
        e.stopImmediatePropagation()
        e.preventDefault()
        const agentId = action.slice('disconnectAgent:'.length)
        handleDisconnectAgent(agentId, el)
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

  async function handleConnectAgent(agentId, btnEl) {
    if (btnEl) {
      btnEl.disabled = true
      btnEl.textContent = '接入中…'
    }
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
      if (btnEl) {
        btnEl.disabled = false
        btnEl.textContent = '一键接入'
      }
    }
  }

  async function handleDisconnectAgent(agentId, btnEl) {
    if (btnEl) {
      btnEl.disabled = true
      btnEl.textContent = '断开中…'
    }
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
      if (btnEl) {
        btnEl.disabled = false
        btnEl.textContent = '断开'
      }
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
      '<div class="mcpAgentTitle"><strong>' +
      esc(agent.name) +
      '</strong><span class="mcpCatTag">' +
      esc(agent.category) +
      '</span>' +
      statusBadge +
      '</div>' +
      '<div class="mcpAgentPath" title="' +
      esc(agent.configPath) +
      '">' +
      esc(agent.canAutoConnect ? agent.configPath : agent.note) +
      '</div></div>' +
      '<div class="mcpAgentActions">' +
      actionHtml +
      '</div></div>'
    )
  }

  function renderMcpDialog(info) {
    if (!info) return
    lastMcpInfo = info
    if (info.appVersion) appVersion = info.appVersion
    updateHeaderMcpButton(info)

    const liveClients = info.liveClients || []
    const activeLive = liveClients.filter((c) => c.active)
    const liveNamesSet = new Set(activeLive.map((c) => String(c.name || '').toLowerCase()))

    const agents = info.agents || []
    const detectedAgents = agents.filter((a) => a.detected || a.status === 'connected' || a.status === 'outdated')
    const otherAgents = agents.filter((a) => !a.detected && a.status !== 'connected' && a.status !== 'outdated')

    // Build currently connected agent chips
    const connectedChips = []
    const shownNames = new Set()
    for (const c of activeLive) {
      const key = String(c.name || '').toLowerCase()
      if (!key || shownNames.has(key)) continue
      shownNames.add(key)
      const ver = c.version ? ' ' + c.version : ''
      connectedChips.push(
        '<span class="mcpConnChip is-live"><i class="mcpLiveDot"></i>' +
          esc(c.name + ver) +
          '<em>' +
          esc(c.transport === 'http' ? 'HTTP' : 'stdio') +
          '</em></span>',
      )
    }
    for (const a of agents) {
      if (a.status !== 'connected') continue
      const key = String(a.name || '').toLowerCase()
      if (shownNames.has(key)) continue
      shownNames.add(key)
      connectedChips.push(
        '<span class="mcpConnChip"><i class="mcpLiveDot"></i>' + esc(a.name) + '<em>已配置</em></span>',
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
      ? '<details class="mcpMoreAgents"><summary>其他支持的 Agent（' +
        otherAgents.length +
        ' 个未检测到）</summary><div class="mcpAgentList" style="margin-top:8px">' +
        otherAgents.map((a) => renderAgentRow(a, liveNamesSet)).join('') +
        '</div></details>'
      : ''

    const logs = info.logs || []
    const logsHtml = logs.length
      ? logs
          .slice(0, 20)
          .map(
            (l) =>
              '<div class="mcpLogItem ' +
              (l.ok === false ? 'err' : '') +
              '">' +
              (l.client ? '<em class="mcpLogClient">' + esc(l.client) + '</em>' : '') +
              '<code>' +
              esc(l.tool) +
              '</code><span>' +
              esc(l.summary) +
              '</span><time>' +
              esc(fmtLogTime(l.time)) +
              '</time></div>',
          )
          .join('')
      : '<small>暂无调用记录。</small>'

    const toolsHtml = (info.tools || []).map((t) => '<span class="mcpToolTag">' + esc(t) + '</span>').join('')

    showDialog(
      'MCP 服务',
      '<div class="mcpHero">' +
        '<div class="mcpBadgeIcon">MCP</div>' +
        '<div class="mcpHeroMeta">' +
        '<strong>MCP 服务 <span class="mcpPill"><i class="mcpLiveDot"></i>运行中 · ' +
        (info.tools?.length || 15) +
        ' 项工具</span><span class="mcpVerTag">v' +
        esc(appVersion) +
        '</span></strong>' +
        '<small>自动发现本机 AI Agent 一键接入，接入后 AI 可直接创建推文、插图、套用模板并实时同步画布。</small>' +
        '</div></div>' +
        connectedSummaryHtml +
        '<div class="mcpCard" style="margin-bottom:12px">' +
        '<div class="mcpCardHead"><b>本机 Agent · 已发现 ' +
        detectedAgents.length +
        ' 个</b><button type="button" class="mcpMiniBtn" data-do="refreshMcpCenter">重新扫描</button></div>' +
        '<div class="mcpAgentList">' +
        detectedHtml +
        '</div>' +
        otherHtml +
        '</div>' +
        '<div class="mcpCard" style="margin-bottom:12px">' +
        '<div class="mcpCardHead"><b>手动接入指引</b><small>支持自定义 MCP 客户端或 Cherry Studio 手动粘贴</small></div>' +
        '<div class="mcpGrid" style="margin-bottom:0">' +
        '<div class="mcpSubCard"><div class="mcpCardHead"><b>stdio 模式（推荐）</b>' +
        '<button type="button" class="mcpMiniBtn" data-do="copyMcpStdio">复制配置</button></div>' +
        '<pre class="mcpCode">' +
        esc(info.stdioConfigJson) +
        '</pre></div>' +
        '<div class="mcpSubCard"><div class="mcpCardHead"><b>Streamable HTTP</b>' +
        '<div style="display:flex;gap:6px">' +
        '<button type="button" class="mcpMiniBtn" data-do="copyMcpHttp">复制地址</button>' +
        '<button type="button" class="mcpMiniBtn" data-do="copyMcpHttpJson">复制配置</button>' +
        '</div></div>' +
        '<pre class="mcpCode">' +
        esc(info.httpConfigJson) +
        '</pre></div></div></div>' +
        '<div class="mcpCard" style="margin-bottom:12px"><div class="mcpCardHead"><b>可用工具 · ' +
        (info.tools?.length || 0) +
        '</b><small>数据目录：' +
        esc(info.dataDir) +
        '</small></div><div class="mcpToolsWrap">' +
        toolsHtml +
        '</div></div>' +
        '<div class="mcpCard" style="margin-bottom:14px"><div class="mcpCardHead"><b>调用记录</b>' +
        '<div style="display:flex;gap:6px">' +
        '<button type="button" class="mcpMiniBtn" data-do="refreshMcpCenter">刷新</button>' +
        '<button type="button" class="mcpMiniBtn" data-do="clearMcpLogs">清空</button>' +
        '</div></div><div class="mcpLogList">' +
        logsHtml +
        '</div></div>' +
        btn('close', '', '完成', 'primary wide'),
      'mcpSheet',
    )
  }

  async function openMcpCenter(showToast = false) {
    try {
      const info = await fetchMcpInfo()
      renderMcpDialog(info)
      if (showToast) notify('已刷新本机 Agent 与 MCP 状态')
    } catch {
      notify('无法获取 MCP 服务状态')
    }
  }

  function handleSyncMessage(msg) {
    if (!msg) return
    if (msg.type === 'article_updated' || msg.type === 'active_changed' || msg.type === 'article_deleted') {
      if (msg.source === 'desktop-ui') return
      syncFromDisk({ openTargetId: msg.setActive ? msg.articleId : '', silent: true }).then(() => {
        const who = msg.client ? 'MCP (' + msg.client + ')' : 'MCP'
        if (msg.summary) notify(who + ' · ' + msg.summary)
      })
      refreshMcpStatusSilently()
    }
    if (msg.type === 'mcp_client_connected' || msg.type === 'mcp_client_disconnected') {
      refreshMcpStatusSilently().then(() => {
        if ($('dialog')?.classList.contains('mcpSheet') && !$('overlay').hidden) {
          openMcpCenter(false)
        }
      })
      if (msg.type === 'mcp_client_connected' && msg.client?.name) {
        notify('Agent 已连接：' + msg.client.name)
      }
    }
    if (msg.type === 'mcp_log' && $('dialog')?.classList.contains('mcpSheet') && !$('overlay').hidden) {
      openMcpCenter(false)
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

  const waitReady = setInterval(async () => {
    if (typeof db !== 'undefined' && db && typeof doc !== 'undefined' && doc) {
      clearInterval(waitReady)
      await syncFromDisk({ silent: true })
      initialSyncDone = true
      connectEvents()
      refreshMcpStatusSilently()
      // Open-time automatic GitHub update check (non-blocking)
      setTimeout(() => checkAppUpdate(false), 1800)

      let lastObservedUpdated = doc.updated || 0
      let lastObservedId = doc.id || ''
      setInterval(() => {
        if (!doc || desktopSyncMuted || !initialSyncDone) return
        if (doc.id !== lastObservedId) {
          lastObservedId = doc.id
          lastObservedUpdated = doc.updated || 0
          mirrorDocToDisk(doc, true)
        } else if ((doc.updated || 0) > lastObservedUpdated && !dirty) {
          lastObservedUpdated = doc.updated || 0
          mirrorDocToDisk(doc, true)
        }
      }, 900)
    }
  }, 80)

  document.title = '页间'
})()
