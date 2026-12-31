'use strict'
// 全局统一 macOS Finder 风格文件选择器 + 原生表格插入器。
// 所有选图、换图、选封面、导入 Markdown/文本及后续文件选择入口均通过 openFilePicker() 复用。
// 在安卓平板内直接申请权限并在窗口内浏览本机文件夹与相册，无需跳转系统文件管理器。

let finderState = null
let lastFinderTrigger = null
const recentPickedImages = []
const recentPickedDocs = []
const localTextCache = new Map()
const finderDirCache = new Map()
const finderMediaCache = new Map()
const finderPendingAsync = new Set()
const finderAsyncWaiters = new Map()
let finderSearchTimer = null

window.__yjAsyncResolve = (reqId, payload) => {
  const fn = finderAsyncWaiters.get(reqId)
  if (!fn) return
  finderAsyncWaiters.delete(reqId)
  fn(payload)
}

function invokeAndroidAsync(bridgeMethod, ...args) {
  return new Promise((resolve, reject) => {
    if (!window.Yejian || typeof window.Yejian[bridgeMethod] !== 'function') {
      reject(new Error('bridge unavailable'))
      return
    }
    const reqId = 'yj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
    const timer = setTimeout(() => {
      if (finderAsyncWaiters.delete(reqId)) reject(new Error('timeout'))
    }, 15000)
    finderAsyncWaiters.set(reqId, (raw) => {
      clearTimeout(timer)
      resolve(raw)
    })
    try {
      window.Yejian[bridgeMethod](reqId, ...args)
    } catch (e) {
      clearTimeout(timer)
      finderAsyncWaiters.delete(reqId)
      reject(e)
    }
  })
}

function callListMediaAsync(b, q) {
  if (window.Yejian?.listMediaAsync) return window.Yejian.listMediaAsync(b, q)
  if (window.Yejian?.listMediaAsyncBridge) return invokeAndroidAsync('listMediaAsyncBridge', b, q)
  return null
}

function callListLocalDirAsync(r, m, q) {
  if (window.Yejian?.listLocalDirAsync) return window.Yejian.listLocalDirAsync(r, m, q)
  if (window.Yejian?.listLocalDirAsyncBridge) return invokeAndroidAsync('listLocalDirAsyncBridge', r, m, q)
  return null
}

function callReadLocalTextAsync(r) {
  if (window.Yejian?.readLocalTextAsync) return window.Yejian.readLocalTextAsync(r)
  if (window.Yejian?.readLocalTextAsyncBridge) return invokeAndroidAsync('readLocalTextAsyncBridge', r)
  return null
}

const builtInSampleDocs = [
  {
    id: 'sample-spring',
    name: '春日观察手记.md',
    source: '内置示例',
    size: 268,
    date: Date.now(),
    text: '# 校园里的春天\n\n## 去操场寻找春色\n\n今天的自然课从一张 **观察清单** 开始。\n\n- 记录一种新芽\n- 画下叶子的形状\n\n> 从一片叶子开始，认识整个春天。\n\n---\n\n## 分享观察笔记\n\n周五下午，我们在图书馆见。',
  },
  {
    id: 'sample-meeting',
    name: '部门周会纪要.md',
    source: '内置示例',
    size: 312,
    date: Date.now() - 86400000,
    text: '# 本周工作复盘与下周计划\n\n## 一、核心进展\n\n本周已完成 **新版本界面优化** 与线上发布核验，整体反馈良好。\n\n- 完成顶部菜单栏重构\n- 上线写实专题插画热加载\n\n> 先把高频路径做顺，再扩展长尾能力。\n\n## 二、下周安排\n\n重点推进排版组件库与多端协同体验。',
  },
  {
    id: 'sample-notice',
    name: '活动通知模板.md',
    source: '内置示例',
    size: 245,
    date: Date.now() - 172800000,
    text: '# 周末读书分享会通知\n\n## 活动信息\n\n- 时间：本周六下午 14:30\n- 地点：图书馆二楼阅读厅\n- 主题：在日常里发现好文字\n\n> 欢迎带上一本最近读完的书与一段喜欢的摘录。\n\n## 报名方式\n\n请在周五前回复确认人数。',
  },
]

function capMapSize(map, limit) {
  while (map.size > limit) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

function rememberPickedImage(item) {
  if (!item?.src) return
  const idx = recentPickedImages.findIndex((x) => x.src === item.src)
  if (idx >= 0) recentPickedImages.splice(idx, 1)
  recentPickedImages.unshift({
    id: 'recent-img-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name: item.name || '最近图片.jpg',
    source: '最近使用',
    size: item.size || 0,
    date: Date.now(),
    width: item.width || 0,
    height: item.height || 0,
    thumb: item.thumb || item.src,
    src: item.src,
  })
  if (recentPickedImages.length > 12) recentPickedImages.length = 12
}

function rememberPickedDoc(item) {
  if (!item?.text) return
  const idx = recentPickedDocs.findIndex((x) => x.name === item.name)
  if (idx >= 0) recentPickedDocs.splice(idx, 1)
  recentPickedDocs.unshift({
    id: 'recent-doc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name: item.name || '未命名文档.md',
    source: '最近打开',
    size: item.text.length,
    date: Date.now(),
    text: item.text,
  })
  if (recentPickedDocs.length > 12) recentPickedDocs.length = 12
}

function formatBytes(n) {
  if (!n || n <= 0) return ''
  if (n < 1024) return n + ' B'
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1048576).toFixed(1) + ' MB'
}

function formatShortDate(ms) {
  if (!ms) return ''
  try {
    return new Date(ms).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
  } catch {
    return ''
  }
}

function collectArticleImages() {
  const seen = new Set()
  const out = []
  if (!doc) return out
  doc.blocks.forEach((b, i) => {
    for (const k of ['src', 'src2']) {
      const s = b[k]
      if (!s || seen.has(s) || !hasPhoto(b)) continue
      seen.add(s)
      out.push({
        id: 'doc-img-' + i + '-' + k,
        name: b.art ? b.art.name + '封面' : '本文图片 ' + (out.length + 1),
        source: '本文图片',
        size: s.startsWith('data:') ? Math.round((s.length * 3) / 4) : 0,
        date: doc.updated || Date.now(),
        thumb: s,
        src: s,
      })
    }
  })
  return out
}

function collectBuiltInImages() {
  const base = [
    { id: 'builtin-coast', name: '海岸灯塔.svg', source: '内置插画', thumb: 'coast.svg', src: 'coast.svg' },
    { id: 'builtin-hill', name: '青山晨雾.svg', source: '内置插画', thumb: 'hill.svg', src: 'hill.svg' },
    { id: 'builtin-dusk', name: '暮色远帆.svg', source: '内置插画', thumb: 'dusk.svg', src: 'dusk.svg' },
  ]
  const artCovers = (editions || []).map((t) => {
    const uri = artwork(t.motif, t.ink, t.accent, 'cover')
    return {
      id: 'builtin-art-' + t.motif,
      name: t.name + ' · 专题封面',
      source: '内置插画',
      thumb: uri,
      src: uri,
    }
  })
  return base.concat(artCovers)
}

function loadDeviceMedia(bucket = 'all', query = '') {
  const b = bucket || 'all'
  const q = query || ''
  if (window.Yejian?.listMediaAsync || window.Yejian?.listMediaAsyncBridge) {
    const key = b + '\0' + q
    if (finderMediaCache.has(key)) return finderMediaCache.get(key)
    if (!finderPendingAsync.has('media:' + key)) {
      finderPendingAsync.add('media:' + key)
      Promise.resolve(callListMediaAsync(b, q))
        .then((res) => {
          const data = typeof res === 'string' ? JSON.parse(res) : res
          finderMediaCache.set(key, { supported: true, ...(data || {}) })
          capMapSize(finderMediaCache, 16)
          if (finderState) {
            if (finderState.mode === 'image' && finderState.loc === 'fs:' && finderState.autoDefaultLoc) {
              const cached = finderMediaCache.get(key)
              if (cached.granted && cached.items?.length) finderState.loc = 'device:all'
              finderState.autoDefaultLoc = false
            }
            if (document.activeElement === $('finderSearchInput')) updateFinderContentOnly()
            else renderFinder()
          }
        })
        .catch(() => {
          finderMediaCache.set(key, { supported: true, granted: false, buckets: [], items: [] })
        })
        .finally(() => finderPendingAsync.delete('media:' + key))
    }
    return { supported: true, granted: true, loading: true, buckets: [], items: [] }
  }
  if (!window.Yejian?.listMedia) return { supported: false, granted: false, buckets: [], items: [] }
  try {
    const res = JSON.parse(window.Yejian.listMedia(b, q))
    return { supported: true, ...res }
  } catch {
    return { supported: true, granted: false, buckets: [], items: [] }
  }
}

function loadLocalDir(relPath = '', mode = 'image', query = '') {
  const r = relPath || ''
  const m = mode || 'image'
  const q = query || ''
  if (window.Yejian?.listLocalDirAsync || window.Yejian?.listLocalDirAsyncBridge) {
    const key = r + '\0' + m + '\0' + q
    if (finderDirCache.has(key)) return finderDirCache.get(key)
    if (!finderPendingAsync.has('dir:' + key)) {
      finderPendingAsync.add('dir:' + key)
      Promise.resolve(callListLocalDirAsync(r, m, q))
        .then((res) => {
          const data = typeof res === 'string' ? JSON.parse(res) : res
          finderDirCache.set(key, { supported: true, ...(data || {}) })
          capMapSize(finderDirCache, 24)
          if (finderState) {
            if (document.activeElement === $('finderSearchInput')) updateFinderContentOnly()
            else renderFinder()
          }
        })
        .catch(() => {
          finderDirCache.set(key, { supported: true, granted: false, path: r, parent: '', shortcuts: [], dirs: [], files: [] })
        })
        .finally(() => finderPendingAsync.delete('dir:' + key))
    }
    return { supported: true, granted: true, loading: true, path: r, parent: '', shortcuts: [], dirs: [], files: [] }
  }
  if (!window.Yejian?.listLocalDir) {
    return { supported: false, granted: false, path: '', parent: '', shortcuts: [], dirs: [], files: [] }
  }
  try {
    const res = JSON.parse(window.Yejian.listLocalDir(r, m, q))
    return { supported: true, ...res }
  } catch {
    return { supported: true, granted: false, path: '', parent: '', shortcuts: [], dirs: [], files: [] }
  }
}

function readLocalDocText(relPath) {
  if (!relPath) return { ok: false, error: '当前环境不支持直接读取本机文本' }
  if (localTextCache.has(relPath)) return localTextCache.get(relPath)
  if (window.Yejian?.readLocalTextAsync || window.Yejian?.readLocalTextAsyncBridge) {
    if (!finderPendingAsync.has('text:' + relPath)) {
      finderPendingAsync.add('text:' + relPath)
      Promise.resolve(callReadLocalTextAsync(relPath))
        .then((res) => {
          const data = typeof res === 'string' ? JSON.parse(res) : res
          if (data?.ok) localTextCache.set(relPath, data)
          else localTextCache.set(relPath, { ok: false, error: data?.error || '读取本机文件失败' })
          capMapSize(localTextCache, 24)
          if (finderState) {
            if (document.activeElement === $('finderSearchInput')) updateFinderContentOnly()
            else renderFinder()
          }
        })
        .catch(() => {
          localTextCache.set(relPath, { ok: false, error: '读取本机文件失败' })
        })
        .finally(() => finderPendingAsync.delete('text:' + relPath))
    }
    return { ok: true, text: '正在读取文档预览…', loading: true }
  }
  if (!window.Yejian?.readLocalText) return { ok: false, error: '当前环境不支持直接读取本机文本' }
  try {
    const res = JSON.parse(window.Yejian.readLocalText(relPath))
    if (res.ok) localTextCache.set(relPath, res)
    return res
  } catch {
    return { ok: false, error: '读取本机文件失败' }
  }
}

async function readLocalDocTextAsync(relPath) {
  if (!relPath) return { ok: false, error: '当前环境不支持直接读取本机文本' }
  const cached = localTextCache.get(relPath)
  if (cached && !cached.loading) return cached
  if (window.Yejian?.readLocalTextAsync || window.Yejian?.readLocalTextAsyncBridge) {
    try {
      const res = await callReadLocalTextAsync(relPath)
      const data = typeof res === 'string' ? JSON.parse(res) : res
      if (data?.ok) localTextCache.set(relPath, data)
      return data || { ok: false, error: '读取本机文件失败' }
    } catch {
      return { ok: false, error: '读取本机文件失败' }
    }
  }
  return readLocalDocText(relPath)
}

function openFilePicker(opts) {
  lastFinderTrigger = (typeof menuAnchor !== 'undefined' && menuAnchor) || document.activeElement
  closeMenu(true)
  if (typeof cancelLayerClose === 'function') cancelLayerClose('finder', $('finderOverlay'))
  localTextCache.clear()
  finderDirCache.clear()
  finderMediaCache.clear()
  const mode = opts.mode === 'document' ? 'document' : 'image'
  const device = mode === 'image' ? loadDeviceMedia('all', '') : { supported: false, granted: false, buckets: [], items: [] }
  const fs = loadLocalDir('', mode, '')
  let defaultLoc
  let autoDefaultLoc = false
  if (mode === 'image') {
    if (device.supported && device.granted && device.items.length) defaultLoc = 'device:all'
    else if (fs.supported && fs.granted) {
      defaultLoc = 'fs:'
      autoDefaultLoc = Boolean(device.loading)
    } else if (recentPickedImages.length) defaultLoc = 'recent'
    else defaultLoc = 'builtin'
  } else {
    if (fs.supported && fs.granted) {
      const hasDl = (fs.shortcuts || []).some((s) => s.path === 'Download')
      defaultLoc = hasDl ? 'fs:Download' : 'fs:'
    } else if (recentPickedDocs.length) defaultLoc = 'recent'
    else defaultLoc = 'samples'
  }
  finderState = {
    mode,
    title: opts.title || (mode === 'image' ? '选择图片' : '选择文件'),
    confirmLabel: opts.confirmLabel || (mode === 'image' ? '使用所选图片' : '打开文档'),
    variant: opts.variant ?? -1,
    showVariantBar: !!opts.showVariantBar,
    onSelect: opts.onSelect,
    view: localStorage.finderView === 'list' ? 'list' : 'grid',
    loc: defaultLoc,
    autoDefaultLoc,
    query: '',
    searchScope: defaultLoc.startsWith('fs:') ? 'all' : 'current',
    searchTokens: [],
    selectedId: '',
    device,
    fs,
    dirs: [],
    items: [],
  }
  const ov = $('finderOverlay')
  const dlg = $('finderDialog')
  ov.hidden = false
  dlg.setAttribute('role', 'dialog')
  dlg.setAttribute('aria-modal', 'true')
  dlg.setAttribute('tabindex', '-1')
  renderFinder()
  requestAnimationFrame(() => {
    if ((typeof isLayerOpen === 'function' ? isLayerOpen(ov) : !ov.hidden) && !dlg.contains(document.activeElement)) {
      dlg.focus({ preventScroll: true })
    }
  })
}

function closeFilePicker(immediate = false, restoreFocus = true) {
  const ov = $('finderOverlay')
  if (!ov || ov.hidden) return
  if (ov.classList.contains('is-closing') && !immediate) return
  finderState = null
  const trigger = lastFinderTrigger
  lastFinderTrigger = null
  if (typeof finishLayerClose === 'function') {
    finishLayerClose(
      'finder',
      ov,
      () => {
        $('finderDialog').innerHTML = ''
      },
      115,
      immediate,
    )
  } else {
    ov.hidden = true
    $('finderDialog').innerHTML = ''
  }
  if (restoreFocus && trigger && typeof restoreFocusSafely === 'function') {
    restoreFocusSafely(trigger)
  }
}

function finderLocationLabel(st) {
  if (!st) return ''
  if (st.loc.startsWith('fs:')) {
    const p = st.fs?.path || st.loc.slice(3)
    if (!p) return '本机存储'
    const parts = p.split('/').filter(Boolean)
    return parts[parts.length - 1] || '本机存储'
  }
  if (st.mode === 'document') {
    return st.loc === 'recent' ? '最近打开' : '内置示例'
  }
  if (st.loc.startsWith('device:')) {
    const b = st.loc.slice(7)
    return b === 'all' ? '全部照片' : b
  }
  return { recent: '最近使用', article: '本文图片', builtin: '内置插画' }[st.loc] || '图片'
}

function finderSearchScopes(st) {
  if (!st) return []
  if (st.loc.startsWith('fs:')) {
    return [
      { id: 'all', label: '全部' },
      { id: 'dirs', label: '仅文件夹' },
      { id: 'files', label: st.mode === 'image' ? '仅图片' : '仅文档' },
    ]
  }
  return [
    { id: 'current', label: finderLocationLabel(st) },
    { id: 'allSources', label: st.mode === 'image' ? '全部图片来源' : '全部文档' },
  ]
}

function finderSearchPlaceholder(st) {
  if (!st) return '搜索文件名'
  if (st.searchScope === 'allSources') {
    return st.mode === 'image' ? '搜索全部图片来源' : '搜索全部文档'
  }
  const loc = finderLocationLabel(st)
  if (st.loc.startsWith('fs:')) {
    if (st.searchScope === 'dirs') return '在「' + loc + '」中搜索文件夹'
    if (st.searchScope === 'files') return '在「' + loc + '」中搜索' + (st.mode === 'image' ? '图片' : '文档')
  }
  return '在「' + loc + '」中搜索'
}

function toggleFinderToken(key) {
  const st = finderState
  if (!st) return
  const map = {
    png: { key: 'png', label: 'PNG', icon: 'image' },
    jpg: { key: 'jpg', label: 'JPG', icon: 'image' },
    svg: { key: 'svg', label: 'SVG', icon: 'image' },
    md: { key: 'md', label: 'Markdown', icon: 'docFile' },
    txt: { key: 'txt', label: 'TXT', icon: 'docFile' },
  }
  const def = map[key]
  if (!def) return
  const exists = st.searchTokens.some((t) => t.key === key)
  if (exists) st.searchTokens = st.searchTokens.filter((t) => t.key !== key)
  else st.searchTokens = [def]
}

function matchesFinderExtToken(item, tokens) {
  if (!tokens || !tokens.length) return true
  const ext = String(item.ext || item.name?.split('.').pop() || '').toLowerCase()
  const src = String(item.src || '').toLowerCase()
  return tokens.some((t) => {
    if (t.key === 'jpg') return ext === 'jpg' || ext === 'jpeg' || src.includes('image/jpeg')
    if (t.key === 'png') return ext === 'png' || src.includes('image/png')
    if (t.key === 'svg') return ext === 'svg' || src.includes('image/svg')
    if (t.key === 'md') return ext === 'md' || ext === 'markdown'
    if (t.key === 'txt') return ext === 'txt' || ext === 'text'
    return true
  })
}

function finderResolveItems() {
  const st = finderState
  if (!st) return { dirs: [], files: [] }
  const q = st.query.trim().toLowerCase()
  const tokens = st.searchTokens || []
  let dirs = []
  let files = []

  if (st.loc.startsWith('fs:')) {
    const rel = st.loc.slice(3)
    st.fs = loadLocalDir(rel, st.mode, st.query)
    dirs = st.fs.dirs || []
    files = st.fs.files || []
    if (st.searchScope === 'dirs') files = []
    else if (st.searchScope === 'files') dirs = []
    if (tokens.length) {
      dirs = []
      files = files.filter((it) => matchesFinderExtToken(it, tokens))
    }
  } else if (st.searchScope === 'allSources') {
    const seen = new Set()
    const pushAll = (arr) => {
      for (const it of arr || []) {
        if (!it?.id || seen.has(it.id)) continue
        seen.add(it.id)
        files.push(it)
      }
    }
    if (st.mode === 'image') {
      pushAll(recentPickedImages)
      pushAll(collectArticleImages())
      pushAll(collectBuiltInImages())
      if (st.device?.supported && st.device?.granted) {
        const dev = loadDeviceMedia('all', st.query)
        st.device = dev
        pushAll((dev.items || []).map((it) => ({ ...it, source: it.bucket || '本机相册' })))
      }
    } else {
      pushAll(recentPickedDocs)
      pushAll(builtInSampleDocs)
    }
    if (q) {
      files = files.filter((it) => (it.name + ' ' + (it.source || '')).toLowerCase().includes(q))
    }
    if (tokens.length) {
      files = files.filter((it) => matchesFinderExtToken(it, tokens))
    }
  } else if (st.mode === 'image') {
    if (st.loc.startsWith('device:')) {
      const bucket = st.loc.slice(7)
      st.device = loadDeviceMedia(bucket, st.query)
      files = (st.device.items || []).map((it) => ({ ...it, source: it.bucket || '本机相册' }))
    } else if (st.loc === 'recent') {
      files = recentPickedImages.slice()
    } else if (st.loc === 'article') {
      files = collectArticleImages()
    } else {
      files = collectBuiltInImages()
    }
    if (q && !st.loc.startsWith('device:')) {
      files = files.filter((it) => (it.name + ' ' + (it.source || '')).toLowerCase().includes(q))
    }
    if (tokens.length) {
      files = files.filter((it) => matchesFinderExtToken(it, tokens))
    }
  } else {
    if (st.loc === 'recent') files = recentPickedDocs.slice()
    else files = builtInSampleDocs.slice()
    if (q) {
      files = files.filter((it) => (it.name + ' ' + (it.source || '')).toLowerCase().includes(q))
    }
    if (tokens.length) {
      files = files.filter((it) => matchesFinderExtToken(it, tokens))
    }
  }

  st.dirs = dirs
  st.items = files
  if (!files.some((x) => x.id === st.selectedId)) {
    st.selectedId = files[0]?.id || ''
  }
  return { dirs, files }
}

function finderBreadcrumb() {
  const st = finderState
  if (!st) return ''
  if (st.loc.startsWith('fs:')) {
    const p = st.fs?.path || st.loc.slice(3)
    return p ? '本机存储 › ' + p.split('/').join(' › ') : '本机存储'
  }
  if (st.mode === 'document') {
    return st.loc === 'recent' ? '文稿 › 最近打开' : '文稿 › 内置示例'
  }
  if (st.loc.startsWith('device:')) {
    const b = st.loc.slice(7)
    return '本地相册 › ' + (b === 'all' ? '全部照片' : b)
  }
  return { recent: '收藏夹 › 最近使用', article: '收藏夹 › 本文图片', builtin: '收藏夹 › 内置插画' }[st.loc] || '图片'
}

function finderPathBarHtml(st) {
  const curPath = st.fs?.path || ''
  const segs = curPath ? curPath.split('/').filter(Boolean) : []
  let acc = ''
  const crumbs = [
    '<button type="button" class="finderCrumb ' +
      (segs.length === 0 ? 'current' : '') +
      '" data-do="finder:loc:fs:">本机存储</button>',
  ]
  segs.forEach((seg, idx) => {
    acc = acc ? acc + '/' + seg : seg
    crumbs.push(
      '<span class="finderCrumbSep">›</span><button type="button" class="finderCrumb ' +
        (idx === segs.length - 1 ? 'current' : '') +
        '" data-do="finder:loc:fs:' +
        esc(acc) +
        '">' +
        esc(seg) +
        '</button>',
    )
  })
  return (
    '<div class="finderPathBar">' +
    '<button type="button" class="finderPathBtn" data-do="finder:up" title="返回上一级" aria-label="返回上一级"' +
    (curPath ? '' : ' disabled') +
    '>' +
    icon('arrowLeft') +
    '</button>' +
    '<div class="finderCrumbs">' +
    crumbs.join('') +
    '</div>' +
    '<button type="button" class="finderPathBtn" data-do="finder:refreshFs" title="刷新当前目录" aria-label="刷新">' +
    icon('refresh') +
    '</button>' +
    '</div>'
  )
}

function buildFinderPanes(st) {
  const { dirs, files } = finderResolveItems()
  const sel = files.find((x) => x.id === st.selectedId) || null
  const isImage = st.mode === 'image'
  const isFs = st.loc.startsWith('fs:')
  const hasSearch = Boolean(st.query.trim() || st.searchTokens?.length)

  // Main file pane
  let mainHtml = ''
  if (isFs && st.fs.supported && !st.fs.granted) {
    mainHtml =
      '<div class="finderEmpty">' +
      '<div class="finderEmptyIcon">' +
      icon('device') +
      '</div>' +
      '<strong>需要本机文件访问权限</strong>' +
      '<p>授权后可直接在页间窗口内浏览内部存储、下载、微信文件与文档目录，无需跳转系统文件管理器。</p>' +
      '<div class="finderEmptyOps">' +
      btn('finder:grantStorage', 'check', '允许访问本机文件', 'primary') +
      (isImage && st.device.supported ? btn('finder:loc:device:all', 'image', '改用本地相册', 'bubble') : '') +
      '</div></div>'
  } else if (isImage && st.loc.startsWith('device:') && st.device.supported && !st.device.granted) {
    mainHtml =
      '<div class="finderEmpty">' +
      '<div class="finderEmptyIcon">' +
      icon('image') +
      '</div>' +
      '<strong>需要相册读取权限</strong>' +
      '<p>授权后可直接在页间窗口内按相册浏览本机照片，无需跳转外部应用。</p>' +
      '<div class="finderEmptyOps">' +
      btn('finder:grant', 'check', '允许访问本地相册', 'primary') +
      (st.fs.supported ? btn('finder:loc:fs:', 'folder', '浏览本机存储', 'bubble') : '') +
      '</div></div>'
  } else {
    const pathBar = isFs && st.fs.granted ? finderPathBarHtml(st) : ''
    if (!dirs.length && !files.length) {
      const canBroaden = !isFs && st.searchScope !== 'allSources' && hasSearch
      mainHtml =
        pathBar +
        '<div class="finderEmpty">' +
        '<div class="finderEmptyIcon">' +
        icon(hasSearch ? 'search' : isImage ? 'image' : 'docFile') +
        '</div>' +
        '<strong>' +
        (hasSearch ? '未找到匹配文件' : '此文件夹暂无' + (isImage ? '图片' : '文档')) +
        '</strong>' +
        '<p>' +
        (hasSearch
          ? canBroaden
            ? '当前位置无匹配项，可切换到「全部来源」或清除筛选条件。'
            : '可尝试更换关键词或清除筛选条件。'
          : st.fs.supported
            ? isFs
              ? '可返回上一级或切换左侧「位置 / 收藏夹」继续浏览本机文件夹。'
              : '点击左侧「本机存储」即可在窗口内直接浏览设备文件夹。'
            : isImage
              ? '可点击下方「从电脑选择…」挑选照片，或将图片直接拖入此窗口。'
              : '可点击下方「从电脑选择…」打开 .md / .txt 文件，或拖入此窗口。') +
        '</p>' +
        '<div class="finderEmptyOps">' +
        (hasSearch
          ? (canBroaden ? btn('finder:broadenScope', 'search', '在全部来源中查找', 'primary') : '') +
            btn('finder:clearSearch', '', '清除搜索', 'bubble')
          : st.fs.supported
            ? isFs && st.fs.path
              ? btn('finder:up', 'arrowLeft', '返回上一级', 'bubble')
              : btn('finder:loc:fs:', 'device', '浏览本机存储', 'primary')
            : btn('finder:system', 'folder', '从电脑选择…', 'primary')) +
        '</div></div>'
    } else if (st.view === 'grid') {
      const dirTiles = dirs
        .map(
          (d) =>
            '<button type="button" class="finderTile finderFolderTile" data-do="finder:openDir:' +
            esc(d.relPath) +
            '">' +
            '<div class="finderFolderThumb">' +
            icon('folder') +
            '</div>' +
            '<span class="finderTileName">' +
            esc(d.name) +
            '</span>' +
            '<small class="finderTileMeta">' +
            (d.count !== undefined ? d.count + ' 项' : '文件夹') +
            '</small></button>',
        )
        .join('')
      const maxRender = Math.min(files.length, st.renderLimit || 48)
      const visibleFiles = files.slice(0, maxRender)
      const fileTiles = visibleFiles
        .map((it) => {
          const on = it.id === st.selectedId
          const visual = isImage
            ? '<div class="finderThumb"><img loading="lazy" decoding="async" src="' + esc(it.thumb || it.src) + '" alt=""></div>'
            : '<div class="finderDocThumb">' +
              icon('docFile') +
              '<small>' +
              esc((it.ext || it.name.split('.').pop() || 'MD').toUpperCase()) +
              '</small></div>'
          return (
            '<button type="button" class="finderTile ' +
            (on ? 'selected' : '') +
            '" data-do="finder:pick:' +
            esc(it.id) +
            '" data-finder-id="' +
            esc(it.id) +
            '">' +
            visual +
            '<span class="finderTileName">' +
            esc(it.name) +
            '</span>' +
            '<small class="finderTileMeta">' +
            esc(it.width && it.height ? it.width + '×' + it.height : formatBytes(it.size) || it.source || '') +
            '</small></button>'
          )
        })
        .join('')
      const moreBtn =
        files.length > maxRender
          ? '<div class="finderMoreWrap"><button type="button" class="bubble" data-do="finder:more">加载更多（剩余 ' +
            (files.length - maxRender) +
            ' 项）</button></div>'
          : ''
      mainHtml = pathBar + '<div class="finderGrid">' + dirTiles + fileTiles + '</div>' + moreBtn
    } else {
      const dirRows = dirs
        .map(
          (d) =>
            '<button type="button" class="finderRow finderFolderRow" data-do="finder:openDir:' +
            esc(d.relPath) +
            '">' +
            '<span class="finderRowName">' +
            icon('folder') +
            '<b>' +
            esc(d.name) +
            '</b></span><span class="finderRowSrc">文件夹</span><span class="finderRowMeta">' +
            (d.count !== undefined ? d.count + ' 项' : formatShortDate(d.date) || '—') +
            '</span></button>',
        )
        .join('')
      const fileRows = files
        .map((it) => {
          const on = it.id === st.selectedId
          const meta =
            it.width && it.height
              ? it.width + '×' + it.height
              : formatBytes(it.size) || formatShortDate(it.date) || '—'
          return (
            '<button type="button" class="finderRow ' +
            (on ? 'selected' : '') +
            '" data-do="finder:pick:' +
            esc(it.id) +
            '" data-finder-id="' +
            esc(it.id) +
            '">' +
            '<span class="finderRowName">' +
            (isImage
              ? '<img class="finderMiniImg" loading="lazy" decoding="async" src="' + esc(it.thumb || it.src) + '" alt="">'
              : icon('docFile')) +
            '<b>' +
            esc(it.name) +
            '</b></span><span class="finderRowSrc">' +
            esc(it.source || '') +
            '</span><span class="finderRowMeta">' +
            esc(meta) +
            '</span></button>'
          )
        })
        .join('')
      mainHtml =
        pathBar +
        '<div class="finderList"><div class="finderListHead"><span>名称</span><span>位置</span><span>规格</span></div>' +
        dirRows +
        fileRows +
        '</div>'
    }
  }

  // Right Quick Look inspector column
  let previewHtml = '<div class="finderInspectEmpty"><small>选择文件查看详情</small></div>'
  if (sel) {
    if (isImage) {
      previewHtml =
        '<div class="finderPreviewImg"><img src="' +
        esc(sel.thumb || sel.src) +
        '" alt=""></div>' +
        '<div class="finderMetaTitle">' +
        esc(sel.name) +
        '</div><dl class="finderMetaList">' +
        '<div><dt>来源</dt><dd>' +
        esc(sel.source || '图片') +
        '</dd></div>' +
        (sel.width && sel.height ? '<div><dt>尺寸</dt><dd>' + sel.width + ' × ' + sel.height + '</dd></div>' : '') +
        (sel.size ? '<div><dt>大小</dt><dd>' + formatBytes(sel.size) + '</dd></div>' : '') +
        (sel.date ? '<div><dt>日期</dt><dd>' + formatShortDate(sel.date) + '</dd></div>' : '') +
        '</dl>'
    } else {
      let docText = sel.text
      let docErr = ''
      if (docText === undefined && sel.relPath) {
        const loaded = readLocalDocText(sel.relPath)
        if (loaded.ok) docText = loaded.text
        else docErr = loaded.error || '无法预览该文件'
      }
      previewHtml =
        '<div class="finderPreviewDoc"><pre>' +
        esc(docErr || (docText || '').slice(0, 360)) +
        '</pre></div>' +
        '<div class="finderMetaTitle">' +
        esc(sel.name) +
        '</div><dl class="finderMetaList">' +
        '<div><dt>来源</dt><dd>' +
        esc(sel.source || '文档') +
        '</dd></div>' +
        (sel.size ? '<div><dt>大小</dt><dd>' + formatBytes(sel.size) + '</dd></div>' : '') +
        (docText ? '<div><dt>字数</dt><dd>' + docText.length + ' 字符</dd></div>' : '') +
        (sel.date ? '<div><dt>日期</dt><dd>' + formatShortDate(sel.date) + '</dd></div>' : '') +
        '</dl>'
    }
  }

  // Optional image-style selector in footer when inserting a new image block
  const variantBar =
    isImage && st.showVariantBar
      ? '<div class="finderVariantSeg">' +
        variants.image
          .map(
            (l, i) =>
              '<button type="button" class="finderSegBtn ' +
              (st.variant === i ? 'active' : '') +
              '" data-do="finder:variant:' +
              i +
              '">' +
              esc(l.replace('图片', '').replace('卡片', '') || l) +
              '</button>',
          )
          .join('') +
        '</div>'
      : ''

  const footerLead = st.fs.supported
    ? isFs
      ? '<span class="finderStatusText">' +
        (dirs.length ? dirs.length + ' 个文件夹 · ' : '') +
        files.length +
        ' 个' +
        (isImage ? '图片' : '文档') +
        '</span>'
      : '<button type="button" class="bubble finderSysBtn" data-do="finder:loc:fs:">' +
        icon('device') +
        '<span>本机存储</span></button>'
    : '<button type="button" class="bubble finderSysBtn" data-do="finder:system">' +
      icon('folder') +
      '<span>从电脑选择…</span></button>'

  const footerHtml =
    footerLead +
    variantBar +
    '<div class="spacer"></div>' +
    btn('finder:close', '', '取消', 'bubble') +
    '<button type="button" class="primary" data-do="finder:confirm"' +
    (sel ? '' : ' disabled') +
    '>' +
    icon('check') +
    '<span>' +
    esc(st.confirmLabel) +
    '</span></button>'

  const totalCount = dirs.length + files.length
  return { mainHtml, previewHtml, footerHtml, totalCount, hasSearch }
}

function bindFinderPaneEvents() {
  const zone = $('finderDropZone')
  if (zone) {
    zone.ondragover = (e) => {
      e.preventDefault()
      zone.classList.add('dragOver')
    }
    zone.ondragleave = () => zone.classList.remove('dragOver')
    zone.ondrop = async (e) => {
      e.preventDefault()
      zone.classList.remove('dragOver')
      const f = e.dataTransfer?.files?.[0]
      if (f) await finderHandleNativeFile(f)
    }
  }
  $('finderDialog')?.querySelectorAll('[data-finder-id]').forEach((el) => {
    el.ondblclick = () => finderConfirmSelection()
  })
}

function updateFinderContentOnly() {
  const st = finderState
  if (!st) return
  const { mainHtml, previewHtml, footerHtml, totalCount, hasSearch } = buildFinderPanes(st)
  const mainEl = $('finderDropZone')
  const inspEl = $('finderDialog')?.querySelector('.finderInspector')
  const footEl = $('finderDialog')?.querySelector('.finderFooter')
  if (mainEl) mainEl.innerHTML = mainHtml
  if (inspEl) inspEl.innerHTML = previewHtml
  if (footEl) footEl.innerHTML = footerHtml
  const badge = $('finderSearchBadge')
  if (badge) {
    badge.textContent = hasSearch ? totalCount + ' 项' : ''
    badge.hidden = !hasSearch
  }
  bindFinderPaneEvents()
}

function renderFinder() {
  const st = finderState
  if (!st) return
  const isImage = st.mode === 'image'
  const scopes = finderSearchScopes(st)
  if (!scopes.some((s) => s.id === st.searchScope)) {
    st.searchScope = scopes[0]?.id || 'all'
  }
  const { mainHtml, previewHtml, footerHtml, totalCount, hasSearch } = buildFinderPanes(st)

  // Left macOS Finder sidebar
  let side = '<div class="finderSideGroup">收藏夹</div>'
  if (isImage) {
    side +=
      finderSideBtn('recent', 'clock', '最近使用', recentPickedImages.length) +
      finderSideBtn('article', 'image', '本文图片', collectArticleImages().length) +
      finderSideBtn('builtin', 'grid', '内置插画', collectBuiltInImages().length)
    if (st.device.supported) {
      side += '<div class="finderSideGroup">本地相册</div>'
      if (st.device.granted && st.device.buckets?.length) {
        side += st.device.buckets.map((b) => finderSideBtn('device:' + b.id, 'folder', b.name, b.count)).join('')
      } else {
        side += finderSideBtn('device:all', 'folder', '全部照片', '需授权')
      }
    }
  } else {
    side +=
      finderSideBtn('recent', 'clock', '最近打开', recentPickedDocs.length) +
      finderSideBtn('samples', 'docFile', '内置示例', builtInSampleDocs.length)
  }

  side += '<div class="finderSideGroup">位置</div>'
  if (st.fs.supported) {
    if (st.fs.granted && st.fs.shortcuts?.length) {
      side += st.fs.shortcuts
        .map((s) => finderSideBtn('fs:' + s.path, s.path ? 'folder' : 'device', s.name, ''))
        .join('')
    } else {
      side += finderSideBtn('fs:', 'device', '本机存储', st.fs.granted ? '' : '需授权')
    }
  } else {
    side +=
      '<button type="button" class="finderSideItem" data-do="finder:system">' +
      icon('device') +
      '<span>从电脑选择…</span></button>'
  }

  const defaultScopeId = scopes[0]?.id || 'all'
  const searchHtml = higSearchFieldHtml({
    id: 'finderSearchInput',
    wrapId: 'finderSearchWrap',
    value: st.query,
    placeholder: finderSearchPlaceholder(st),
    tokens: st.searchTokens || [],
    badge: hasSearch ? totalCount + ' 项' : '',
    badgeId: 'finderSearchBadge',
    active: hasSearch || st.searchScope !== defaultScopeId,
    compact: true,
    scopes,
    activeScope: st.searchScope,
    showScopes: hasSearch || st.searchScope !== defaultScopeId,
    className: 'finderHigSearch',
  })

  $('finderDialog').innerHTML =
    '<div class="higSheetGrabber" aria-hidden="true"></div>' +
    '<div class="finderChrome">' +
    '<div class="trafficLights"><button type="button" class="tl tlRed" data-do="finder:close" title="关闭" aria-label="关闭"></button><i class="tl tlYellow"></i><i class="tl tlGreen"></i></div>' +
    '<div class="finderTitleWrap"><strong>' +
    esc(st.title) +
    '</strong><small>' +
    esc(finderBreadcrumb()) +
    '</small></div>' +
    '<div class="finderViewSeg">' +
    '<button type="button" class="' +
    (st.view === 'grid' ? 'active' : '') +
    '" data-do="finder:view:grid" title="图标视图" aria-label="图标视图">' +
    icon('grid') +
    '</button>' +
    '<button type="button" class="' +
    (st.view === 'list' ? 'active' : '') +
    '" data-do="finder:view:list" title="列表视图" aria-label="列表视图">' +
    icon('list') +
    '</button></div>' +
    '</div>' +
    '<div class="finderSearchBar">' +
    searchHtml +
    '</div>' +
    '<div class="finderBody">' +
    '<aside class="finderSidebar">' +
    side +
    '</aside>' +
    '<section class="finderMain" id="finderDropZone">' +
    mainHtml +
    '</section>' +
    '<aside class="finderInspector">' +
    previewHtml +
    '</aside>' +
    '</div>' +
    '<div class="finderFooter">' +
    footerHtml +
    '</div>'

  const finderSearchCtrl = bindHigSearch({
    wrap: 'finderSearchWrap',
    domain: 'finder_' + st.mode,
    debounceMs: st.loc.startsWith('fs:') || st.loc.startsWith('device:') ? 120 : 0,
    waitComposition: true,
    getTokens: () => finderState?.searchTokens || [],
    isScopeActive: () => {
      const sc = finderSearchScopes(finderState)
      return Boolean(finderState && sc.length && finderState.searchScope !== sc[0].id)
    },
    onQuery(val) {
      if (!finderState) return
      finderState.query = val
      updateFinderContentOnly()
    },
    onClear() {
      if (!finderState) return
      finderState.query = ''
      finderState.searchTokens = []
      updateFinderContentOnly()
    },
    onCancel() {
      if (!finderState) return
      finderState.query = ''
      finderState.searchTokens = []
      const sc = finderSearchScopes(finderState)
      finderState.searchScope = sc[0]?.id || 'all'
      finderSearchCtrl?.renderScopes(sc, finderState.searchScope)
      finderSearchCtrl?.setPlaceholder(finderSearchPlaceholder(finderState))
      updateFinderContentOnly()
    },
    onScope(nextScope) {
      if (!finderState) return
      finderState.searchScope = nextScope
      finderSearchCtrl?.setPlaceholder(finderSearchPlaceholder(finderState))
      updateFinderContentOnly()
    },
    onRemoveToken(key) {
      if (!finderState) return
      finderState.searchTokens = (finderState.searchTokens || []).filter((t) => t.key !== key)
      updateFinderContentOnly()
    },
    onPickSuggestion(item) {
      if (!finderState) return
      if (item.type === 'token') {
        toggleFinderToken(item.value)
        updateFinderContentOnly()
      }
    },
    getSuggestions() {
      if (!finderState) return { quick: [] }
      const activeKeys = new Set((finderState.searchTokens || []).map((t) => t.key))
      const quick =
        finderState.mode === 'image'
          ? [
              { type: 'token', value: 'jpg', label: 'JPG 照片', icon: 'image', active: activeKeys.has('jpg') },
              { type: 'token', value: 'png', label: 'PNG 图片', icon: 'image', active: activeKeys.has('png') },
              { type: 'token', value: 'svg', label: 'SVG 插画', icon: 'image', active: activeKeys.has('svg') },
            ]
          : [
              { type: 'token', value: 'md', label: 'Markdown', icon: 'docFile', active: activeKeys.has('md') },
              { type: 'token', value: 'txt', label: 'TXT 文本', icon: 'docFile', active: activeKeys.has('txt') },
            ]
      return { quickTitle: '按格式筛选', quick }
    },
  })

  bindFinderPaneEvents()
}

function finderSideBtn(loc, ic, label, count) {
  const active =
    finderState?.loc === loc ||
    (loc !== 'fs:' && loc.startsWith('fs:') && finderState?.loc?.startsWith(loc + '/'))
  return (
    '<button type="button" class="finderSideItem ' +
    (active ? 'active' : '') +
    '" data-do="finder:loc:' +
    esc(loc) +
    '">' +
    icon(ic) +
    '<span>' +
    esc(label) +
    '</span>' +
    (count !== '' && count !== undefined ? '<small>' + esc(count) + '</small>' : '') +
    '</button>'
  )
}

async function finderHandleNativeFile(file) {
  const st = finderState
  if (!st || !file) return
  if (st.mode === 'image') {
    if (!/^image\/(jpeg|png|webp|avif|heic|heif|svg\+xml)$/i.test(file.type)) {
      return notify('请选择照片或 PNG、JPEG、WebP、SVG 图片')
    }
    const obj = URL.createObjectURL(file)
    try {
      const data = await jpeg(obj)
      const picked = { name: file.name, size: file.size, src: data, thumb: data, variant: st.variant }
      rememberPickedImage(picked)
      const cb = st.onSelect
      closeFilePicker()
      await cb?.(picked)
    } catch {
      notify('无法读取此图片，请换一张照片')
    } finally {
      URL.revokeObjectURL(obj)
    }
  } else {
    if (file.size > 400000) return notify('文件过大，请控制在 400 KB 以内')
    try {
      const text = await file.text()
      const picked = { name: file.name, size: file.size, text }
      rememberPickedDoc(picked)
      const cb = st.onSelect
      closeFilePicker()
      await cb?.(picked)
    } catch {
      notify('无法读取该文本文件')
    }
  }
}

async function finderConfirmSelection() {
  const st = finderState
  if (!st) return
  const sel = st.items.find((x) => x.id === st.selectedId)
  if (!sel) return
  const cb = st.onSelect
  const variant = st.variant
  if (st.mode === 'image') {
    let finalSrc = sel.src
    if (finalSrc.startsWith('media/full/') || finalSrc.startsWith('fs/raw')) {
      try {
        finalSrc = await jpeg(finalSrc)
      } catch {
        return notify('无法读取此图片，请换一张照片')
      }
    }
    const picked = { ...sel, src: finalSrc, thumb: finalSrc, variant }
    rememberPickedImage(picked)
    closeFilePicker()
    await cb?.(picked)
  } else {
    let text = sel.text
    if (text === undefined && sel.relPath) {
      const loaded = await readLocalDocTextAsync(sel.relPath)
      if (!loaded.ok) return notify(loaded.error || '无法读取该文档')
      text = loaded.text
    }
    const picked = { ...sel, text: text || '' }
    rememberPickedDoc(picked)
    closeFilePicker()
    await cb?.(picked)
  }
}

function handleFinderAction(parts) {
  const [, sub, ...rest] = parts
  const val = rest.join(':')
  if (!finderState) return
  if (sub === 'close') return closeFilePicker()
  if (sub === 'more') {
    finderState.renderLimit = (finderState.renderLimit || 48) + 48
    return renderFinder()
  }
  if (sub === 'loc') {
    finderState.loc = val
    finderState.searchScope = val.startsWith('fs:') ? 'all' : 'current'
    finderState.selectedId = ''
    finderState.renderLimit = 48
    return renderFinder()
  }
  if (sub === 'broadenScope') {
    finderState.searchScope = 'allSources'
    return renderFinder()
  }
  if (sub === 'clearSearch') {
    finderState.query = ''
    finderState.searchTokens = []
    finderState.searchScope = finderState.loc.startsWith('fs:') ? 'all' : 'current'
    return renderFinder()
  }
  if (sub === 'openDir') {
    finderState.loc = 'fs:' + val
    finderState.query = ''
    finderState.selectedId = ''
    return renderFinder()
  }
  if (sub === 'up') {
    if (!finderState.loc.startsWith('fs:')) return
    const cur = finderState.fs?.path || finderState.loc.slice(3)
    const parent = cur.includes('/') ? cur.slice(0, cur.lastIndexOf('/')) : ''
    finderState.loc = 'fs:' + parent
    finderState.query = ''
    finderState.selectedId = ''
    return renderFinder()
  }
  if (sub === 'refreshFs') {
    localTextCache.clear()
    return renderFinder()
  }
  if (sub === 'view') {
    finderState.view = val === 'list' ? 'list' : 'grid'
    localStorage.finderView = finderState.view
    return renderFinder()
  }
  if (sub === 'pick') {
    finderState.selectedId = val
    return renderFinder()
  }
  if (sub === 'variant') {
    finderState.variant = Number(val)
    return renderFinder()
  }
  if (sub === 'grant') {
    if (window.Yejian?.requestMediaPermission) window.Yejian.requestMediaPermission()
    else notify('请先授予本地相册访问权限')
    return
  }
  if (sub === 'grantStorage') {
    if (window.Yejian?.requestStoragePermission) window.Yejian.requestStoragePermission()
    else notify('请先授予本地文件访问权限')
    return
  }
  if (sub === 'system') {
    if (finderState.fs?.supported) {
      finderState.loc = 'fs:'
      finderState.selectedId = ''
      return renderFinder()
    }
    if (finderState.mode === 'image') {
      $('file').value = ''
      $('file').click()
    } else {
      $('markdownFile').value = ''
      $('markdownFile').click()
    }
    return
  }
  if (sub === 'confirm') {
    if (finderState.query?.trim()) pushSearchHistory('finder_' + finderState.mode, finderState.query.trim())
    return finderConfirmSelection()
  }
}

window.onFinderPermission = (granted) => {
  if (!finderState || finderState.mode !== 'image') return
  if (granted) {
    finderState.loc = 'device:all'
    finderState.device = loadDeviceMedia('all', finderState.query)
    notify('已连接本地相册')
  } else {
    notify('未授予相册权限，可在窗口内切换「本机存储」或内置插画')
  }
  renderFinder()
}

window.onFinderStoragePermission = (granted) => {
  if (!finderState) return
  if (granted) {
    const curRel = finderState.loc.startsWith('fs:') ? finderState.loc.slice(3) : ''
    finderState.fs = loadLocalDir(curRel, finderState.mode, finderState.query)
    if (finderState.mode === 'image') {
      finderState.device = loadDeviceMedia('all', '')
    }
    if (!finderState.loc.startsWith('fs:')) finderState.loc = 'fs:'
    notify('已连接本机存储，可直接在窗口内浏览文件夹')
  } else {
    notify('尚未授予本机文件访问权限，可在权限开启后直接浏览')
  }
  renderFinder()
}

// =========================================================================
// 原生表格插入器（顶部「插入 → 插入表格…」）
// =========================================================================
let tableBuilder = { rows: 3, cols: 3, variant: 0, preset: '' }

const tablePresets = {
  standard: {
    name: '标准表 3×3',
    rows: [
      ['项目', '说明', '状态'],
      ['排版规范', '统一字号与行距', '已完成'],
      ['配图核对', '替换高清封面图', '进行中'],
    ],
  },
  compare: {
    name: '对比表 4×3',
    rows: [
      ['维度', '方案 A', '方案 B'],
      ['视觉风格', '简约留白', '专题插画'],
      ['适用场景', '深度长文', '活动推文'],
      ['制作耗时', '约 5 分钟', '约 8 分钟'],
    ],
  },
  schedule: {
    name: '日程表 4×3',
    rows: [
      ['时间', '环节', '地点'],
      ['09:00', '签到入场', '一楼大厅'],
      ['09:30', '主题分享', '主报告厅'],
      ['11:00', '互动交流', '茶歇区'],
    ],
  },
}

function showTableDialog() {
  closeMenu()
  tableBuilder = { rows: 3, cols: 3, variant: 0, preset: 'standard' }
  renderTableDialog()
}

function buildTableDialogRows() {
  if (tableBuilder.preset && tablePresets[tableBuilder.preset]) {
    return tablePresets[tableBuilder.preset].rows.map((r) => [...r])
  }
  return makeTableRows(tableBuilder.rows, tableBuilder.cols)
}

function renderTableDialog() {
  const previewBlock = { ...block('table', tableBuilder.variant), rows: buildTableDialogRows() }
  const cells = []
  for (let r = 1; r <= 6; r++) {
    for (let c = 1; c <= 6; c++) {
      const lit = r <= tableBuilder.rows && c <= tableBuilder.cols
      cells.push(
        '<button type="button" class="tbCell ' +
          (lit ? 'lit' : '') +
          '" data-do="tableGrid:' +
          r +
          ':' +
          c +
          '" aria-label="' +
          r +
          '行' +
          c +
          '列"></button>',
      )
    }
  }
  const presetsHtml = Object.entries(tablePresets)
    .map(
      ([id, p]) =>
        '<button type="button" class="toneChip ' +
        (tableBuilder.preset === id ? 'active' : '') +
        '" data-do="tablePreset:' +
        id +
        '">' +
        esc(p.name) +
        '</button>',
    )
    .join('')
  const styleHtml = variants.table
    .map(
      (name, i) =>
        '<button type="button" class="toneChip ' +
        (tableBuilder.variant === i ? 'active' : '') +
        '" data-do="tableVariant:' +
        i +
        '">' +
        esc(name) +
        '</button>',
    )
    .join('')
  showDialog(
    '插入表格 <small>' + tableBuilder.rows + ' 行 × ' + tableBuilder.cols + ' 列</small>',
    '<div class="tableBuilderTop">' +
      '<div class="tbGridBox"><div class="tbLabel">点击选择行列</div><div class="tbGrid">' +
      cells.join('') +
      '</div></div>' +
      '<div class="tbOptions">' +
      '<div class="tbSection"><b>快捷预设</b><div class="toneRow">' +
      presetsHtml +
      '</div></div>' +
      '<div class="tbSection"><b>表格样式</b><div class="toneRow">' +
      styleHtml +
      '</div></div>' +
      '</div></div>' +
      '<div class="tbPreviewWrap"><div class="tbLabel">实时预览（插入后双击任意单元格即可编辑）</div><div class="tbPreview">' +
      render(previewBlock, doc.theme, false) +
      '</div></div>' +
      '<div class="dialogActions">' +
      btn('close', '', '取消', 'bubble') +
      btn('confirmTable', 'table', '插入表格', 'primary') +
      '</div>',
    'tableSheet',
  )
}
