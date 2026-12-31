'use strict'
let db,
  doc,
  index = 1,
  category = 'title',
  tab = 'parts',
  historyStack = [],
  future = [],
  typing = '',
  timer,
  photoTarget,
  toastId,
  menuAnchor = null,
  menuHoverAt = 0
const current = () => doc.blocks[index]
const range = (key, l, v, min, max, step = 1, unit = '') => {
  const span = Number(max) - Number(min)
  const pct = span > 0 ? Math.max(0, Math.min(100, ((Number(v) - Number(min)) / span) * 100)) : 0
  return (
    '<label class="row"><span>' +
    l +
    '</span><input type="range" data-range="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    v +
    '" style="--pct:' +
    pct.toFixed(1) +
    '%"><output>' +
    v +
    unit +
    '</output></label>'
  )
}
function notify(s) {
  $('toast').textContent = s
  $('toast').classList.add('show')
  clearTimeout(toastId)
  toastId = setTimeout(() => $('toast').classList.remove('show'), 2600)
}
function request(r) {
  return new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
}
function dbStore(mode = 'readonly') {
  return db.transaction('docs', mode).objectStore('docs')
}
function dbFirstDoc() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('docs', 'readonly')
    const req = tx.objectStore('docs').openCursor()
    req.onsuccess = (ev) => {
      const c = ev.target.result
      resolve(c ? c.value : null)
    }
    req.onerror = () => reject(req.error)
  })
}
function dbForEachDoc(visitor) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('docs', 'readonly')
    const req = tx.objectStore('docs').openCursor()
    req.onsuccess = (ev) => {
      const c = ev.target.result
      if (c) {
        visitor(c.value)
        c.continue()
      } else {
        resolve()
      }
    }
    req.onerror = () => reject(req.error)
  })
}
function status(s) {
  const el = $('status')
  if (el) {
    el.dataset.state = s === '保存中' ? 'saving' : s === '未保存' ? 'error' : 'saved'
    el.innerHTML =
      '<i class="statusDot" aria-hidden="true"></i><span><span class="saveLabel">' +
      s + (doc ? ' · ' : '') + '</span>' +
      (doc ? statsLabel() : '') +
      '</span>'
  }
  const undoBtn = $('undo')
  const redoBtn = $('redo')
  if (undoBtn) undoBtn.disabled = !historyStack.length
  if (redoBtn) redoBtn.disabled = !future.length
}
function flushDraft() {
  if (!doc || !db) return
  clearTimeout(timer)
  doc.updated = Date.now()
  const tx = dbStore('readwrite')
  tx.transaction.oncomplete = () => {
    if (!dirty) status('已保存')
  }
  tx.transaction.onabort = () => {
    status('未保存')
    notify('本地保存失败，请检查剩余空间')
  }
  dirty = false
  rememberSkins(doc)
  tx.put(doc)
}
let dirty = false
function save() {
  dirty = true
  status('保存中')
  clearTimeout(timer)
  timer = setTimeout(flushDraft, 320)
}
const HISTORY_MAX_COUNT = 30
const HISTORY_MAX_EXTRA_BYTES = 48 * 1024 * 1024
function trimHistoryStack(stack, activeDoc) {
  while (stack.length > HISTORY_MAX_COUNT) stack.shift()
  if (stack.length <= 2) return
  const liveImages = new Set()
  for (const b of activeDoc?.blocks || []) {
    if (typeof b.src === 'string' && b.src.startsWith('data:')) liveImages.add(b.src)
    if (typeof b.src2 === 'string' && b.src2.startsWith('data:')) liveImages.add(b.src2)
  }
  const seen = new Set()
  let extraBytes = 0
  let keepFrom = 0
  for (let i = stack.length - 1; i >= 0; i--) {
    let snapBytes = 0
    for (const b of stack[i]?.d?.blocks || []) {
      for (const s of [b.src, b.src2]) {
        if (typeof s === 'string' && s.startsWith('data:') && !liveImages.has(s) && !seen.has(s)) {
          seen.add(s)
          snapBytes += s.length
        }
      }
    }
    if (i < stack.length - 1 && extraBytes + snapBytes > HISTORY_MAX_EXTRA_BYTES) {
      keepFrom = i + 1
      break
    }
    extraBytes += snapBytes
  }
  if (keepFrom > 0) stack.splice(0, keepFrom)
}
function remember() {
  historyStack.push({ d: clone(doc), i: index })
  trimHistoryStack(historyStack, doc)
  future = []
  typing = ''
}
function step(from, to) {
  if (!from.length) return
  to.push({ d: clone(doc), i: index })
  trimHistoryStack(to, doc)
  const state = from.pop()
  doc = state.d
  index = state.i
  typing = ''
  renderAll()
  save()
}
function openDoc(d, create = false) {
  if (doc && dirty) flushDraft()
  doc = d
  for (const skin of d.savedSkins || []) bySkin.set(skin.id, skin)
  for (const item of d.savedArt || []) if (item?.motif && item?.art) registerCustomArt(item.motif, item.art)
  index = doc.blocks.findIndex((b) => b.kind === 'title')
  if (index < 0) index = 0
  historyStack = []
  future = []
  typing = ''
  tab = 'parts'
  category = 'title'
  closeDialog()
  hideTools()
  renderAll()
  $('stage').scrollTop = 0
  if (create) flushDraft()
  else status('已保存')
  localStorage.active = doc.id
}
function drawHeader() {
  $('bar').innerHTML =
    '<button type="button" class="menuBtn appMenu" data-do="macMenu:app" role="menuitem" aria-haspopup="menu" aria-expanded="false"><i>' +
    icon('logo') +
    '</i><strong>页间</strong></button>' +
    '<button type="button" class="menuBtn desktopMenuWord" data-do="macMenu:file" role="menuitem" aria-haspopup="menu" aria-expanded="false">文件</button>' +
    '<button type="button" class="menuBtn desktopMenuWord" data-do="macMenu:edit" role="menuitem" aria-haspopup="menu" aria-expanded="false">编辑</button>' +
    '<button type="button" class="menuBtn desktopMenuWord" data-do="macMenu:insert" role="menuitem" aria-haspopup="menu" aria-expanded="false">插入</button>' +
    '<button type="button" class="menuBtn desktopMenuWord" data-do="macMenu:parts" role="menuitem" aria-haspopup="menu" aria-expanded="false">组件</button>' +
    '<button type="button" class="menuBtn desktopMenuWord" data-do="macMenu:themes" role="menuitem" aria-haspopup="menu" aria-expanded="false">模板</button>' +
    '<button type="button" class="menuBtn desktopMenuWord" data-do="macMenu:style" role="menuitem" aria-haspopup="menu" aria-expanded="false">样式</button>' +
    '<button type="button" class="menuBtn desktopMenuWord" data-do="macMenu:color" role="menuitem" aria-haspopup="menu" aria-expanded="false">配色</button>' +
    '<button type="button" class="menuBtn quickFmtBtn" data-do="formatTool" role="menuitem" title="快速排版（一键刷全文格式）">一键排版</button>' +
    '<em class="barSep" aria-hidden="true"></em>' +
    '<button type="button" id="undo" class="menuBtn iconOnly" data-do="undo" title="撤销 (Ctrl+Z)" aria-label="撤销">' +
    icon('undo') +
    '</button>' +
    '<button type="button" id="redo" class="menuBtn iconOnly" data-do="redo" title="重做 (Ctrl+Y)" aria-label="重做">' +
    icon('redo') +
    '</button>' +
    '<div class="barSpacer"></div>' +
    '<button type="button" class="menuBtn imeDoneBtn" data-do="hideIme" role="menuitem" title="完成输入并收起键盘" aria-label="收起键盘">' +
    icon('keyboardHide') +
    '<span>完成</span></button>' +
    '<button type="button" class="menuBtn iconAction phoneMoreBtn" data-do="macMenu:more" role="menuitem" aria-haspopup="menu" aria-expanded="false" title="更多操作" aria-label="更多操作">' +
    icon('more') +
    '</button>' +
    '<button type="button" class="menuBtn iconAction phoneHideDocs" data-do="docs" role="menuitem" title="文章库与分类 (Ctrl+Shift+O)" aria-label="文章库">' +
    icon('folder') +
    '</button>' +
    '<button type="button" class="menuBtn iconAction" data-do="preview" role="menuitem" title="手机预览" aria-label="预览">' +
    icon('eye') +
    '</button>' +
    '<button type="button" class="menuBtn syncIcon" data-do="sync" role="menuitem" title="同步公众号" aria-label="同步公众号">' +
    icon('send') +
    '</button>'
}
function macMenuItem(action, ic, label, hint = '', extra = '') {
  const showHint = hint && !(document.body.classList.contains('touchEditor') && /^Ctrl\+/i.test(hint))
  return (
    '<button type="button" role="menuitem" class="menuItem ' +
    extra +
    '" data-do="' +
    action +
    '">' +
    (ic ? icon(ic) : '') +
    '<span>' +
    esc(label) +
    '</span>' +
    (showHint ? '<small class="menuHint">' + esc(hint) + '</small>' : '') +
    '</button>'
  )
}
function buildPartsMenuContent() {
  const catTabs =
    '<div class="menuCatGrid">' +
    Object.entries(categories)
      .map(
        ([k, l]) =>
          '<button type="button" class="menuCatBtn ' +
          (category === k ? 'active' : '') +
          '" data-do="menuCat:' +
          k +
          '">' +
          icon(k) +
          '<span>' +
          esc(l) +
          '</span></button>',
      )
      .join('') +
    '</div>'
  const baseItems =
    '<div class="menuGroup">基础' +
    categories[category] +
    ' · ' +
    variants[category].length +
    '</div>' +
    variants[category]
      .map((label, v) =>
        macMenuItem(
          'addKind:' + category + ':' + v,
          category,
          label,
          category === 'image' ? '选图' : '插入',
        ),
      )
      .join('')
  const arts = artList(category)
  const artItems = arts.length
    ? '<div class="menuGroup">专题插画 · ' +
      arts.length +
      '</div>' +
      arts
        .map(
          ({ t, type, id }) =>
            '<button type="button" role="menuitem" class="menuItem" data-do="piece:' +
            id +
            '"><i class="menuDot" style="background:' +
            t.ink +
            '"></i><span>' +
            esc(t.name) +
            ' · ' +
            esc(artLabels[type]) +
            '</span><small class="menuHint">插入</small></button>',
        )
        .join('')
    : ''
  const skinList = skins[category] || []
  const skinItems = skinList.length
    ? '<div class="menuGroup">主题皮肤 · ' +
      skinList.length +
      '</div>' +
      skinList
        .map(
          (t) =>
            '<button type="button" role="menuitem" class="menuItem" data-do="insertSkinKind:' +
            category +
            ':' +
            esc(t.id) +
            '"><i class="menuDot" style="background:' +
            t.primary +
            '"></i><span>' +
            esc(t.name) +
            '</span><small class="menuHint">' +
            esc(t.group) +
            '</small></button>',
        )
        .join('')
    : ''
  const footer =
    '<button type="button" class="menuAction" data-do="market">' +
    icon('grid') +
    '<span>打开插画组件馆（' +
    artCount() +
    ' 款）</span>' +
    icon('arrowRight') +
    '</button>'
  return { body: catTabs + baseItems + artItems + skinItems, footer }
}
function buildThemesMenuContent() {
  const filters = ['全部', '插画', '原创', '简约', '书卷', '杂志', '商务', '科技', '活力']
  const filterRow =
    '<div class="menuFilterRow">' +
    filters
      .map(
        (g) =>
          '<button type="button" class="menuFilterChip ' +
          (group === g ? 'active' : '') +
          '" data-do="menuFilter:' +
          g +
          '">' +
          esc(g) +
          '</button>',
      )
      .join('') +
    '</div>'
  let items = ''
  if (group === '全部' || group === '插画') {
    items +=
      '<div class="menuGroup">专题插画套系 · ' +
      editions.length +
      '</div>' +
      editions
        .map(
          (t, i) =>
            '<button type="button" role="menuitem" class="menuItem" data-do="inspect:art' +
            i +
            '"><i class="menuDot" style="background:' +
            t.ink +
            '"></i><span>' +
            esc(t.name) +
            '</span><small class="menuHint">' +
            esc(t.subject) +
            '</small></button>',
        )
        .join('')
  }
  if (group === '全部' || group === '原创') {
    items +=
      '<div class="menuGroup">经典原创 · ' +
      themes.length +
      '</div>' +
      themes
        .map(
          ([n, title, c], i) =>
            '<button type="button" role="menuitem" class="menuItem" data-do="inspect:base' +
            i +
            '"><i class="menuDot" style="background:' +
            c +
            '"></i><span>' +
            esc(n) +
            '</span><small class="menuHint">' +
            esc(title.slice(0, 10)) +
            '</small></button>',
        )
        .join('')
  }
  const matched = catalog
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => group === '全部' || group === t.group)
  if (matched.length) {
    items +=
      '<div class="menuGroup">主题模板 · ' +
      matched.length +
      '</div>' +
      matched
        .map(
          ({ t, i }) =>
            '<button type="button" role="menuitem" class="menuItem" data-do="inspect:' +
            i +
            '"><i class="menuDot" style="background:' +
            t.primary +
            '"></i><span>' +
            esc(t.name) +
            '</span><small class="menuHint">' +
            esc(t.tag) +
            '</small></button>',
        )
        .join('')
  }
  const footer =
    '<div class="menuFooterRow">' +
    '<button type="button" class="menuAction" data-do="openTemplates">' +
    icon('book') +
    '<span>左侧展开（' +
    (catalog.length + themes.length + editions.length) +
    ' 套）</span>' +
    icon('arrowRight') +
    '</button>' +
    '<button type="button" class="menuActionIcon" data-do="refresh" title="刷新模板与组件" aria-label="刷新模板与组件">' +
    icon('refresh') +
    '</button></div>'
  return { body: filterRow + items, footer }
}
function openMacMenu(kind, anchor, refresh = false) {
  const s = articleStats()
  const b = current()
  if (kind === 'parts') {
    const { body, footer } = buildPartsMenuContent()
    openMenu(anchor, { body, footer, minWidth: 316, offsetY: 5, refresh })
    return
  }
  if (kind === 'themes') {
    const { body, footer } = buildThemesMenuContent()
    openMenu(anchor, { body, footer, minWidth: 320, offsetY: 5, refresh })
    return
  }
  if (kind === 'color') {
    const activeScheme = getActiveScheme()
    const allGroups = [
      ...colorSchemes,
      { id: 'custom', name: '我的常用色', colors: getFavColors(), names: getFavColors().map(() => '常用色') },
    ]
    const body =
      '<div class="menuGroup">当前色系 · ' +
      esc(activeScheme.name) +
      '</div><div class="colorQuickBar">' +
      activeScheme.colors
        .map(
          (x, i) =>
            '<button type="button" class="quickDot ' +
            (x.toLowerCase() === (doc.theme || '').toLowerCase() ? 'chosen' : '') +
            '" title="' +
            esc(activeScheme.names[i] || x) +
            '" data-do="themeColor:' +
            x +
            '" style="background:' +
            x +
            '">' +
            (x.toLowerCase() === (doc.theme || '').toLowerCase() ? icon('check') : '') +
            '</button>',
        )
        .join('') +
      '</div><div class="menuGroup">切换色系（同步右侧栏）</div>' +
      allGroups
        .map((g) => {
          const on = g.id === activeScheme.id
          return (
            '<button type="button" class="menuItem colorMenuRow ' +
            (on ? 'active' : '') +
            '" data-do="setScheme:' +
            g.id +
            '"><span>' +
            esc(g.name) +
            '</span><span class="miniDots">' +
            g.colors.map((c) => '<i style="background:' + c + '"></i>').join('') +
            '</span>' +
            (on ? icon('check') : '') +
            '</button>'
          )
        })
        .join('') +
      '<div class="menuGroup">当前块文字色</div><div class="toneRow menuTones">' +
      [
        ['', '默认', ''],
        ['#1c1c1e', '墨黑', '#1c1c1e'],
        [doc.theme, '主题', doc.theme],
        ['#c93b47', '强调', '#c93b47'],
        ['#6e7a8a', '柔灰', '#6e7a8a'],
      ]
        .map(
          ([val, label, dot]) =>
            '<button type="button" class="toneChip ' +
            ((b.color || '') === val ? 'active' : '') +
            '" data-do="blockColor:' +
            val +
            '">' +
            (dot ? '<i class="menuDot" style="background:' + dot + '"></i>' : '') +
            '<span>' +
            label +
            '</span></button>',
        )
        .join('') +
      '</div>'
    const footer =
      '<button type="button" class="menuAction" data-do="colorStudio">' +
      icon('palette') +
      '<span>打开自由调色盘与自定义色…</span>' +
      icon('arrowRight') +
      '</button>'
    openMenu(anchor, { body, footer, minWidth: 280, offsetY: 5 })
    return
  }
  const menus = {
    app:
      macMenuItem('appearance', 'glass', '外观与设置…') +
      macMenuItem('helpDoc', 'book', '帮助文档…') +
      macMenuItem('update', 'update', '检查应用更新…') +
      macMenuItem('refresh', 'refresh', '刷新模板与组件') +
      '<div class="menuSep"></div>' +
      macMenuItem('credits', 'book', '主题来源与许可'),
    file:
      macMenuItem('new', 'add', '新建文章') +
      macMenuItem('docs', 'folder', '文章库…') +
      '<div class="menuSep"></div>' +
      macMenuItem('markdown', 'text', 'Markdown 自动排版…') +
      macMenuItem('exportMd', 'download', '导出为 Markdown…') +
      '<div class="menuSep"></div>' +
      macMenuItem('draftReview', 'check', '上传自检…') +
      macMenuItem('saveNow', 'save', '立即保存', 'Ctrl+S'),
    edit:
      macMenuItem('paragraph', 'add', '插入正文段落') +
      macMenuItem('findTool', 'search', '查找与替换…', 'Ctrl+F') +
      macMenuItem('brush', 'brush', styleBrush ? '应用格式刷（刷样式）' : '复制当前样式（格式刷）', '', styleBrush ? 'active' : '') +
      '<div class="menuSep"></div>' +
      macMenuItem('up', 'up', '上移当前组件') +
      macMenuItem('down', 'down', '下移当前组件') +
      macMenuItem('copy', 'copy', '复制当前组件') +
      macMenuItem('del', 'del', '删除当前组件', '', 'danger'),
    insert:
      '<div class="menuGroup">媒体与结构</div>' +
      macMenuItem('quickAdd:image', 'image', '插入图片…', '文件选择器') +
      macMenuItem('insertTable', 'table', '插入表格…', '可编辑') +
      macMenuItem('quickAdd:grid', 'grid', '插入图文双栏') +
      '<div class="menuGroup">内容元素</div>' +
      macMenuItem('quickAdd:title', 'title', '插入小节标题') +
      macMenuItem('quickAdd:text', 'text', '插入正文段落') +
      macMenuItem('quickAdd:quote', 'quote', '插入引用卡片') +
      macMenuItem('quickAdd:line', 'line', '插入分隔线') +
      '<div class="menuSep"></div>' +
      macMenuItem('insertDoc', 'docFile', '导入 Markdown / 文本…', '文件选择器'),
    style:
      macMenuItem('toggle:bold', 'bold', '文字加粗', b.bold ? '已开启' : '', b.bold ? 'active' : '') +
      macMenuItem('toggle:italic', 'italic', '文字斜体', b.italic ? '已开启' : '', b.italic ? 'active' : '') +
      macMenuItem('toggle:under', 'under', '文字下划线', b.under ? '已开启' : '', b.under ? 'active' : '') +
      '<div class="menuSep"></div>' +
      macMenuItem('align:left', 'left', '左对齐', '', b.align === 'left' ? 'active' : '') +
      macMenuItem('align:center', 'center', '居中对齐', '', b.align === 'center' ? 'active' : '') +
      macMenuItem('align:right', 'right', '右对齐', '', b.align === 'right' ? 'active' : '') +
      macMenuItem('fontSize:+1', 'add', '字号加大', b.size + 'px') +
      macMenuItem('fontSize:-1', 'minus', '字号减小') +
      '<div class="menuSep"></div>' +
      macMenuItem('formatTool', 'wand', '快速排版（一键刷全文格式）…') +
      macMenuItem('outlineTool', 'list', '大纲与字数统计…', s.words + '字') +
      macMenuItem('copyRich', 'clipboard', '一键复制排版（富文本）'),
    more:
      '<div class="menuGroup">查找与排版</div>' +
      macMenuItem('findTool', 'search', '查找与替换…') +
      macMenuItem('outlineTool', 'list', '大纲与字数统计…', s.words + '字') +
      macMenuItem('colorStudio', 'palette', '全文配色与调色盘…') +
      macMenuItem('copyRich', 'clipboard', '复制富文本排版') +
      '<div class="menuGroup">插入内容</div>' +
      macMenuItem('quickAdd:image', 'image', '插入图片…') +
      macMenuItem('insertTable', 'table', '插入表格…') +
      macMenuItem('markdown', 'text', 'Markdown 自动排版…') +
      macMenuItem('insertDoc', 'docFile', '导入 Markdown / 文本…') +
      '<div class="menuGroup">文档与设置</div>' +
      macMenuItem('new', 'add', '新建文章') +
      macMenuItem('exportMd', 'download', '导出为 Markdown…') +
      macMenuItem('draftReview', 'check', '上传自检…') +
      macMenuItem('appearance', 'glass', '外观与设置…'),
  }
  const body = menus[kind]
  if (!body) return
  openMenu(anchor, { body, minWidth: 232, offsetY: 5 })
}
const librarySearchState = {
  query: '',
  scope: 'all',
}

function librarySearchPlaceholder() {
  if (tab === 'parts') {
    return librarySearchState.scope === 'current'
      ? '在「' + categories[category] + '」中搜索样式'
      : '搜索全部组件样式'
  }
  return librarySearchState.scope === 'current' && group !== '全部'
    ? '在「' + group + '」模板中搜索'
    : '搜索全部模板'
}

function librarySearchScopes() {
  if (tab === 'parts') {
    return [
      { id: 'all', label: '全部组件' },
      { id: 'current', label: categories[category] },
    ]
  }
  return [
    { id: 'all', label: '全部模板' },
    { id: 'current', label: group === '全部' ? '当前分组' : group },
  ]
}

function buildPartsSearchResults(rawQuery) {
  const kw = rawQuery.trim().toLowerCase()
  const catsToScan = librarySearchState.scope === 'current' ? [category] : Object.keys(categories)
  let total = 0
  let html = ''
  for (const k of catsToScan) {
    const catName = categories[k] || k
    const baseMatches = []
    variants[k].forEach((label, v) => {
      if ((label + ' ' + catName).toLowerCase().includes(kw)) {
        const b = block(
          k,
          v,
          k === 'title' ? label : k === 'text' ? '在这里写下你的故事。' : k === 'quote' ? '向着光，慢慢走。' : '记录此刻的风景',
        )
        b.size = k === 'title' ? 16 : 13
        baseMatches.push(
          '<button class="sample" data-do="addKind:' +
            k +
            ':' +
            v +
            '" aria-label="插入' +
            esc(label) +
            '">' +
            render(b, doc.theme) +
            '<small>' +
            esc(catName + ' · ' + label) +
            '</small></button>',
        )
      }
    })
    const artMatches = artList(k)
      .filter(({ t, type }) => (t.name + ' ' + t.subject + ' ' + artLabels[type] + ' ' + catName).toLowerCase().includes(kw))
      .map((item) => artThumb(item, true))
    const skinMatches = (skins[k] || [])
      .filter((t) => (t.name + ' ' + (t.group || '') + ' ' + (t.tag || '') + ' ' + catName).toLowerCase().includes(kw))
      .map((t) => {
        const b = skinBlock(block(k, 0, k === 'title' ? t.name : k === 'quote' ? '风从远山来。' : '记录生活里的小事。'), t)
        b.size = k === 'title' ? 16 : 13
        return (
          '<button data-do="insertSkinKind:' +
          k +
          ':' +
          esc(t.id) +
          '" class="sample skinSample" aria-label="插入' +
          esc(t.name + catName) +
          '">' +
          skinRender(b, t.primary, false, t) +
          '<small>' +
          esc(t.name + ' · ' + catName) +
          '</small></button>'
        )
      })
    const items = [...artMatches, ...baseMatches, ...skinMatches]
    if (items.length) {
      total += items.length
      html += '<div class="sub">' + esc(catName) + ' · ' + items.length + ' 款</div>' + items.join('')
    }
  }
  if (!total) {
    const canBroaden = librarySearchState.scope === 'current'
    return (
      '<div class="list"><div class="higEmptyState is-compact">' +
      '<div class="higEmptyIcon">' +
      icon('search') +
      '</div><strong>未找到匹配组件</strong>' +
      '<p>' +
      (canBroaden ? '可切换至「全部组件」扩大范围搜索。' : '尝试搜索「标题」「插画」「引用」或「简约」。') +
      '</p><div class="higEmptyOps">' +
      (canBroaden ? '<button type="button" class="primary" data-do="libSearchBroaden">搜全部组件</button>' : '') +
      '<button type="button" class="bubble" data-do="libSearchClear">清除搜索</button>' +
      '</div></div></div>'
    )
  }
  return '<div class="sub">找到 ' + total + ' 款匹配组件</div><div class="list">' + html + '</div>'
}

function buildThemesSearchResults(rawQuery) {
  const kw = rawQuery.trim().toLowerCase()
  const activeGroup = librarySearchState.scope === 'current' ? group : '全部'
  let total = 0
  let html = ''
  if (activeGroup === '全部' || activeGroup === '插画') {
    const artMatched = editions
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => (t.name + ' ' + t.subject + ' 插画').toLowerCase().includes(kw))
    if (artMatched.length) {
      total += artMatched.length
      html += artMatched
        .map(
          ({ t, i }) =>
            '<button class="theme illustrated" data-do="inspect:art' +
            i +
            '">' +
            artRender({ ...artBlock(t, 'hero'), size: 15 }, t.ink, false) +
            '<strong style="color:' +
            t.ink +
            '">' +
            esc(t.name) +
            '</strong><small>插画套系 · ' +
            esc(t.subject) +
            '</small></button>',
        )
        .join('')
    }
  }
  if (activeGroup === '全部' || activeGroup === '原创') {
    themes.forEach(([n, title, c, src], i) => {
      if (!(n + ' ' + title + ' 原创').toLowerCase().includes(kw)) return
      total++
      html +=
        '<button class="theme" data-do="inspect:base' +
        i +
        '">' +
        (src ? '<img src="' + src + '">' : '<div class="mono">WEEKLY</div>') +
        '<strong style="color:' +
        c +
        '">' +
        esc(n) +
        '</strong><small>' +
        esc(title) +
        '</small></button>'
    })
  }
  catalog.forEach((t, i) => {
    if (activeGroup !== '全部' && activeGroup !== t.group) return
    if (!(t.name + ' ' + (t.tag || '') + ' ' + (t.group || '')).toLowerCase().includes(kw)) return
    total++
    const title = skinBlock(block('title', 0, t.name), t)
    title.size = Math.min(title.size, 18)
    html +=
      '<button class="theme" data-do="inspect:' +
      i +
      '"><div class="swatch" style="' +
      paperSkin(t) +
      '">' +
      skinRender(title, t.primary, false, t) +
      '</div><strong>' +
      esc(t.name) +
      '</strong><small>' +
      esc(t.tag) +
      '</small></button>'
  })
  if (!total) {
    const canBroaden = librarySearchState.scope === 'current' && group !== '全部'
    return (
      '<div class="list"><div class="higEmptyState is-compact">' +
      '<div class="higEmptyIcon">' +
      icon('search') +
      '</div><strong>未找到匹配模板</strong>' +
      '<p>' +
      (canBroaden ? '当前分组下无匹配，可切换到「全部模板」查看。' : '尝试搜索「简约」「书卷」「商务」或「插画」。') +
      '</p><div class="higEmptyOps">' +
      (canBroaden ? '<button type="button" class="primary" data-do="libSearchBroaden">搜全部模板</button>' : '') +
      '<button type="button" class="bubble" data-do="libSearchClear">清除搜索</button>' +
      '</div></div></div>'
    )
  }
  return '<div class="sub">找到 ' + total + ' 套匹配模板</div><div class="list">' + html + '</div>'
}

function buildLibraryBodyHtml() {
  const q = librarySearchState.query.trim()
  if (q) {
    return tab === 'parts' ? buildPartsSearchResults(q) : buildThemesSearchResults(q)
  }
  if (tab === 'parts') {
    let html =
      '<div class="cats">' +
      Object.entries(categories)
        .map(([k, l]) => btn('cat:' + k, k, l, category === k ? 'active' : ''))
        .join('') +
      '</div>'
    html +=
      '<div class="sub">' +
      categories[category] +
      '样式 · ' +
      (variants[category].length + (skins[category]?.length || 0) + artList(category).length) +
      '</div><div class="list">'
    html += btn('market', 'grid', '插画组件馆 · ' + artCount() + ' 款', 'browse') + artShelf()
    variants[category].forEach((label, v) => {
      const b = block(
        category,
        v,
        category === 'title'
          ? label
          : category === 'text'
            ? '在这里写下你的故事。'
            : category === 'quote'
              ? '向着光，慢慢走。'
              : '记录此刻的风景',
      )
      b.size = category === 'title' ? 16 : 13
      html +=
        '<button class="sample" data-do="add:' +
        v +
        '" aria-label="插入' +
        label +
        '">' +
        render(b, doc.theme) +
        '</button>'
    })
    html += extraSamples(category) + '</div>'
    return html
  }
  return gallery()
}

function updateLibraryBodyOnly() {
  const host = $('libraryBody')
  if (host) host.innerHTML = buildLibraryBodyHtml()
}

function drawLibrary() {
  const q = librarySearchState.query
  const hasQ = Boolean(q.trim())
  const searchHtml = higSearchFieldHtml({
    id: 'libSearchInput',
    wrapId: 'libSearchWrap',
    value: q,
    placeholder: librarySearchPlaceholder(),
    active: hasQ,
    compact: true,
    scopes: librarySearchScopes(),
    activeScope: librarySearchState.scope,
    showScopes: hasQ,
    className: 'librarySearch',
  })
  $('library').innerHTML =
    '<div class="tabBar"><div class="tabs">' +
    btn('tab:parts', 'layers', '组件', tab === 'parts' ? 'on' : '') +
    btn('tab:themes', 'book', '模板', tab === 'themes' ? 'on' : '') +
    '</div>' +
    mini('refresh', 'refresh', '刷新模板与组件', 'tabRefresh') +
    '<button type="button" class="drawerDoneBtn" data-do="hideTools" aria-label="完成">完成</button>' +
    '</div>' +
    searchHtml +
    '<div id="libraryBody" class="libraryBody">' +
    buildLibraryBodyHtml() +
    '</div>'

  const libSearchCtrl = bindHigSearch({
    wrap: 'libSearchWrap',
    domain: 'library_' + tab,
    onQuery(val) {
      librarySearchState.query = val
      updateLibraryBodyOnly()
    },
    onClear() {
      librarySearchState.query = ''
      updateLibraryBodyOnly()
    },
    onCancel() {
      librarySearchState.query = ''
      librarySearchState.scope = 'all'
      libSearchCtrl?.renderScopes(librarySearchScopes(), 'all')
      libSearchCtrl?.setPlaceholder(librarySearchPlaceholder())
      updateLibraryBodyOnly()
    },
    onScope(nextScope) {
      librarySearchState.scope = nextScope
      libSearchCtrl?.setPlaceholder(librarySearchPlaceholder())
      updateLibraryBodyOnly()
    },
    getSuggestions() {
      const quick =
        tab === 'parts'
          ? [
              { type: 'query', value: '标题', label: '标题' },
              { type: 'query', value: '引用', label: '引用' },
              { type: 'query', value: '端午', label: '端午插画' },
              { type: 'query', value: '简约', label: '简约' },
            ]
          : [
              { type: 'query', value: '简约', label: '简约' },
              { type: 'query', value: '书卷', label: '书卷' },
              { type: 'query', value: '商务', label: '商务' },
              { type: 'query', value: '插画', label: '插画套系' },
            ]
      return { quickTitle: '热门关键词', quick }
    },
  })
}
function isTouchToolbarEnv() {
  return window.Yejian ? !window.Yejian.isDesktop : matchMedia('(pointer: coarse)').matches
}
function primaryField(host) {
  if (!host) return null
  if (host.matches('.articleTitle')) return host
  return host.querySelector('[data-key="text"]') || host.querySelector('[data-key]') || host.querySelector('[data-image]')
}
function blockActions(compact = false) {
  const labels = ['上移', '下移', '复制', styleBrush ? '刷样式' : '格式刷', '删除']
  return ['up', 'down', 'copy', 'brush', 'del']
    .map((k, i) => btn(k, k, labels[i], k === 'del' ? 'danger' : k === 'brush' && styleBrush ? 'active' : '', compact))
    .join('')
}
let selectionObserver
function syncBlockQuickBar() {
  if (!document.body.classList.contains('touchEditor')) return
  const bar = $('blockQuickBar')
  const host = $('paper').querySelector('.selected')
  const field = primaryField(host)
  const title = host?.matches('.articleTitle')
  const photo = Boolean(field?.dataset.image)
  const label = photo ? '更换图片' : title ? '编辑标题' : current()?.kind === 'text' ? '编辑正文' : '编辑'
  bar.innerHTML = (field ? btn('quickEditBlock', photo ? 'image' : 'edit', label, 'bqbPrimary') : '') +
    (host && !title ? blockActions(true) : '')
  if (host && !title) {
    bar.querySelector('[data-do="up"]').disabled = index === 0
    bar.querySelector('[data-do="down"]').disabled = index === doc.blocks.length - 1
  }
  // 滚出视口的组件不接受底栏操作，底栏高度保持不变。
  if (window.IntersectionObserver) {
    selectionObserver ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target.isConnected && entry.target.matches('.selected')) {
          bar.classList.toggle('offscreen', !entry.isIntersecting)
        }
      }
    }, { root: $('stage') })
    selectionObserver.disconnect()
    if (host) selectionObserver.observe(host)
  }
}
function updateBlockDom(i = index) {
  const host = $('blocks')?.children?.[i]
  const b = doc?.blocks?.[i]
  if (!host || !b) {
    drawPaper()
    return
  }
  const flows = computeFlowPositions(doc.blocks)
  const flow = flows[i]
  const mb = flow === 'first' || flow === 'middle' ? 0 : b.space
  host.style.marginBottom = mb + 'px'
  host.className = 'block ' + (i === index ? 'selected' : '') + (flow !== 'single' ? ' flow-' + flow : '')
  host.innerHTML = render(b, doc.theme, true, flow)
  syncBlockQuickBar()
}
function drawPaper() {
  const skin = bySkin.get(doc.skin)
  const flows = computeFlowPositions(doc.blocks)
  $('paper').style.cssText = skin ? paperSkin(skin) : ''
  $('paper').innerHTML =
    '<div class="articleTitle" contenteditable="false" data-key="title" spellcheck="false">' +
    esc(doc.title) +
    '</div><div id="blocks">' +
    doc.blocks
      .map((b, i) => {
        const flow = flows[i]
        const mb = flow === 'first' || flow === 'middle' ? 0 : b.space
        return (
          '<div class="block ' +
          (i === index ? 'selected' : '') +
          (flow !== 'single' ? ' flow-' + flow : '') +
          '" data-index="' +
          i +
          '" style="margin-bottom:' +
          mb +
          'px">' +
          render(b, doc.theme, true, flow) +
          '</div>'
        )
      })
      .join('') +
    '</div>' +
    '<div class="end">' +
    btn('appendText', 'add', '添加正文', 'appendText') +
    btn('more', 'layers', '添加组件', 'mobileOnly') +
    '</div>'
  syncBlockQuickBar()
}
function palette(c, act) {
  const scheme = getActiveScheme()
  const cur = (c || '').toLowerCase()
  return (
    '<div class="swatches oneRow">' +
    scheme.colors
      .map((x, i) => {
        const on = x.toLowerCase() === cur
        return (
          '<button type="button" title="' +
          esc(scheme.names[i] || x) +
          '" aria-label="颜色 ' +
          x +
          '" data-do="' +
          act +
          ':' +
          x +
          '" style="background:' +
          x +
          '" class="' +
          (on ? 'chosen' : '') +
          '">' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('') +
    '</div>'
  )
}
function currentStyleSummary(b) {
  if (b.kind === 'custom' || b.customHtml) {
    return {
      badge: '自制',
      name: b.customName || '自制组件',
      dot: b.color || doc.theme,
    }
  }
  if (b.art) {
    return {
      badge: '插画',
      name: b.art.name + ' · ' + (artLabels[b.art.type] || '插画'),
      dot: b.ownAccent ? b.art.ink : doc.theme,
    }
  }
  if (b.skin && bySkin.has(b.skin)) {
    const t = bySkin.get(b.skin)
    return { badge: '皮肤', name: t.name, dot: b.ownAccent ? t.primary : doc.theme }
  }
  return { badge: '基础', name: variants[b.kind]?.[b.variant] || '默认样式', dot: '' }
}
function drawPanel() {
  const b = current(),
    isText =
      (!['image', 'line'].includes(b.kind) || (b.kind === 'image' && b.variant === 3)) &&
      !(b.kind === 'grid' && b.variant === 3),
    styleInfo = currentStyleSummary(b),
    styleTotal = (variants[b.kind]?.length || 0) + (skins[b.kind]?.length || 0)
  let h =
    '<div class="heading">' +
    icon('style') +
    '样式调整<small>' +
    kindLabel(b.kind) +
    '</small><button type="button" class="drawerDoneBtn" data-do="hideTools" aria-label="完成">完成</button></div>'
  h +=
    '<div class="group"><b>当前样式</b>' +
    '<button type="button" id="stylePickerBtn" class="pickerBtn" data-do="openStyleMenu" aria-haspopup="listbox" aria-expanded="false">' +
    '<span class="pickerMain">' +
    (styleInfo.dot ? '<i class="menuDot" style="background:' + styleInfo.dot + '"></i>' : '') +
    '<span class="pickerBadge">' +
    styleInfo.badge +
    '</span><span class="pickerLabel">' +
    esc(styleInfo.name) +
    '</span></span><span class="pickerMeta"><small>' +
    styleTotal +
    ' 款</small>' +
    icon('down') +
    '</span></button></div>'
  h +=
    '<div class="group"><div class="groupHead"><b>全文配色</b><button type="button" class="schemeLink" data-do="colorStudio">' +
    esc(getActiveScheme().name) +
    ' ▾</button></div>' +
    palette(doc.theme, 'themeColor') +
    '</div>'
  if (isText) {
    const blockTones = [
      ['', '默认', ''],
      ['#1c1c1e', '墨黑', '#1c1c1e'],
      [doc.theme, '主题', doc.theme],
      ['#c93b47', '强调', '#c93b47'],
      ['#6e7a8a', '柔灰', '#6e7a8a'],
    ]
    h +=
      '<div class="group"><b>文字样式</b><div class="tools">' +
      ['bold', 'italic', 'under']
        .map((k, i) => mini('toggle:' + k, k, ['加粗', '斜体', '下划线'][i], b[k] ? 'active' : ''))
        .join('') +
      (b.kind === 'text'
        ? mini(
            'toggleIndent',
            'indent',
            '首行缩进两字',
            effectiveTextIndent(b) === true ? 'active' : '',
          )
        : '') +
      '<em></em>' +
      ['left', 'center', 'right']
        .map((k, i) =>
          mini('align:' + k, k, ['左对齐', '居中', '右对齐'][i], b.align === k ? 'active' : ''),
        )
        .join('') +
      '</div><div class="toneRow">' +
      blockTones
        .map(([val, label, dot]) => {
          const on = (b.color || '') === val
          return (
            '<button type="button" class="toneChip ' +
            (on ? 'active' : '') +
            '" data-do="blockColor:' +
            val +
            '">' +
            (dot ? '<i class="menuDot" style="background:' + dot + '"></i>' : '') +
            '<span>' +
            label +
            '</span></button>'
          )
        })
        .join('') +
      '</div>' +
      range('size', '字号', b.size, 12, 36) +
      range('leading', '行距', b.leading, 1, 3, 0.05) +
      range('spacing', '字距', b.spacing, 0, 8, 0.5) +
      '</div>'
  }
  if (b.kind === 'table') {
    const rCnt = b.rows?.length || 0,
      cCnt = b.rows?.[0]?.length || 0
    h +=
      '<div class="group"><b>表格结构 <small>' +
      rCnt +
      ' 行 × ' +
      cCnt +
      ' 列</small></b><div class="tableOpsGrid">' +
      btn('tableOp:addRow', 'add', '加一行', 'bubble') +
      btn('tableOp:delRow', 'minus', '删末行', 'bubble') +
      btn('tableOp:addCol', 'add', '加一列', 'bubble') +
      btn('tableOp:delCol', 'minus', '删末列', 'bubble') +
      '</div></div>'
  }
  if (hasPhoto(b)) {
    const dual = b.kind === 'grid' && b.variant === 3
    h +=
      '<div class="group"><b>图片</b><div class="imgOpsRow">' +
      btn('replace:src', 'image', dual ? '替换左图' : '替换图片', 'bubble') +
      btn('crop:src', 'crop', dual ? '裁剪左图' : '裁剪编辑', 'bubble') +
      '</div>'
    if (dual) {
      h +=
        '<div class="imgOpsRow">' +
        btn('replace:src2', 'image', '替换右图', 'bubble') +
        btn('crop:src2', 'crop', '裁剪右图', 'bubble') +
        '</div>'
    }
    if (b.kind === 'image') h += range('width', '宽度', b.width, 30, 100)
    h += range('radius', '圆角', b.radius, 0, 60) + '</div>'
  }
  h +=
    '<div class="group"><b>组件布局</b>' +
    range('space', '段后距', b.space, 0, 56) +
    '<div class="actions">' + blockActions() + '</div></div>'
  $('panel').innerHTML = h
}
function openStyleMenu(anchor) {
  const b = current()
  const baseList = variants[b.kind] || []
  let body = ''
  if (baseList.length) {
    body += '<div class="menuGroup">基础样式</div>'
    body += baseList
      .map((l, v) => {
        const on = !b.art && !b.skin && v === b.variant
        return (
          '<button type="button" role="option" aria-selected="' +
          on +
          '" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="variant:' +
          v +
          '"><span>' +
          esc(l) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }
  if (b.kind === 'custom' && Array.isArray(window.YejianCustomParts) && window.YejianCustomParts.length) {
    body += '<div class="menuGroup">自制组件库 · ' + window.YejianCustomParts.length + '</div>'
    body += window.YejianCustomParts
      .map((c) => {
        const on = b.customId === c.id
        return (
          '<button type="button" role="option" aria-selected="' +
          on +
          '" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="ctxSwapCustom:' +
          esc(c.id) +
          '"><span>' +
          esc(c.name) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }
  if (!body) {
    body = '<div class="menuGroup">可右键点击正文块进行样式替换</div>'
  }
  if (skins[b.kind]?.length) {
    body += '<div class="menuGroup">主题皮肤 · ' + skins[b.kind].length + '</div>'
    body += skins[b.kind]
      .map((t) => {
        const on = b.skin === t.id
        return (
          '<button type="button" role="option" aria-selected="' +
          on +
          '" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="skin:' +
          esc(t.id) +
          '"><i class="menuDot" style="background:' +
          t.primary +
          '"></i><span>' +
          esc(t.name) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }
  const canArt = b.kind !== 'table' && !(b.kind === 'grid' && [2, 3].includes(b.variant))
  const footer = canArt
    ? '<button type="button" class="menuAction" data-do="market">' +
      icon('grid') +
      '<span>' +
      (b.art ? '更换插画样式（' + esc(b.art.name) + '）' : '前往插画组件馆挑选…') +
      '</span>' +
      icon('arrowRight') +
      '</button>'
    : ''
  openMenu(anchor, { body, footer, minWidth: Math.max(248, Math.round(anchor.getBoundingClientRect().width)) })
}
let lastDialogTrigger = null
const closeTimers = new Map()
function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}
function isLayerOpen(el) {
  return Boolean(el && !el.hidden && !el.classList.contains('is-closing'))
}
function cancelLayerClose(kind, el) {
  const timer = closeTimers.get(kind)
  if (timer) {
    clearTimeout(timer)
    closeTimers.delete(kind)
  }
  el?.classList.remove('is-closing')
}
function finishLayerClose(kind, el, onFinalize, duration = 115, immediate = false) {
  cancelLayerClose(kind, el)
  if (!el || el.hidden) {
    onFinalize?.()
    return
  }
  if (immediate || prefersReducedMotion()) {
    el.hidden = true
    onFinalize?.()
    return
  }
  el.classList.add('is-closing')
  const timer = setTimeout(() => {
    closeTimers.delete(kind)
    el.classList.remove('is-closing')
    el.hidden = true
    onFinalize?.()
  }, duration)
  closeTimers.set(kind, timer)
}
function restoreFocusSafely(el) {
  if (!el || !el.isConnected || el === document.body) return
  try {
    if (el.offsetParent !== null || el.getClientRects().length > 0) {
      el.focus({ preventScroll: true })
    }
  } catch {}
}
function openMenu(anchor, { body, footer = '', minWidth = 220, offsetY = 8, refresh = false }) {
  const layer = $('menuLayer')
  if (refresh && menuAnchor === anchor && isLayerOpen(layer)) {
    const menu = layer.firstElementChild
    if (menu) {
      menu.querySelector('.menuBody').innerHTML = body
      let foot = menu.querySelector('.menuFooter')
      if (footer) {
        if (!foot) {
          foot = document.createElement('div')
          foot.className = 'menuFooter'
          menu.appendChild(foot)
        }
        foot.innerHTML = footer
      } else if (foot) {
        foot.remove()
      }
      menu.querySelector('.menuBody').scrollTop = 0
      return
    }
  }
  if (menuAnchor === anchor && isLayerOpen(layer)) {
    if (Date.now() - menuHoverAt < 400) return
    closeMenu()
    return
  }
  closeMenu(true)
  cancelLayerClose('menu', layer)
  menuAnchor = anchor
  anchor.classList.add('open')
  anchor.setAttribute('aria-expanded', 'true')
  layer.hidden = false
  layer.classList.toggle('fromBar', !!anchor.closest('#bar'))
  layer.innerHTML =
    '<div class="popoverMenu" role="listbox"><div class="menuBody">' +
    body +
    '</div>' +
    (footer ? '<div class="menuFooter">' + footer + '</div>' : '') +
    '</div>'
  const menu = layer.firstElementChild
  const rect = anchor.getBoundingClientRect()
  const pad = 10
  const maxW = Math.min(340, innerWidth - pad * 2)
  const w = Math.min(maxW, Math.max(minWidth, Math.round(rect.width)))
  menu.style.width = w + 'px'
  const left = Math.max(pad, Math.min(rect.left, innerWidth - w - pad))
  menu.style.left = Math.round(left) + 'px'
  const spaceBelow = innerHeight - rect.bottom - 14
  const spaceAbove = rect.top - 14
  const naturalH = menu.scrollHeight
  const openUp = spaceBelow < Math.min(naturalH, 320) && spaceAbove > spaceBelow
  const avail = Math.max(150, Math.min(390, openUp ? spaceAbove : spaceBelow))
  menu.style.maxHeight = Math.round(avail) + 'px'
  const originX = Math.max(14, Math.min(w - 14, rect.left + rect.width / 2 - left))
  menu.style.transformOrigin = Math.round(originX) + 'px ' + (openUp ? '100%' : '0%')
  if (openUp) {
    menu.style.bottom = Math.round(innerHeight - rect.top + offsetY) + 'px'
    menu.style.top = 'auto'
    menu.classList.add('open-up')
    anchor.classList.add('opened-up')
  } else {
    menu.style.top = Math.round(rect.bottom + offsetY) + 'px'
    menu.style.bottom = 'auto'
    menu.classList.add('open-down')
  }
  menu.querySelector('.menuItem.active')?.scrollIntoView({ block: 'nearest' })
}
function closeMenu(immediate = false, restoreFocus = false) {
  const layer = $('menuLayer')
  if (!layer || layer.hidden) return
  if (layer.classList.contains('is-closing') && !immediate) return
  const prevAnchor = menuAnchor
  if (menuAnchor) {
    menuAnchor.classList.remove('open', 'opened-up')
    menuAnchor.setAttribute('aria-expanded', 'false')
    menuAnchor = null
  }
  finishLayerClose(
    'menu',
    layer,
    () => {
      layer.classList.remove('fromBar')
      layer.innerHTML = ''
    },
    115,
    immediate,
  )
  if (restoreFocus && prevAnchor) restoreFocusSafely(prevAnchor)
}
function renderAll() {
  drawLibrary()
  drawPaper()
  drawPanel()
  if (!$('mobile')) {
    const n = document.createElement('nav')
    n.id = 'mobile'
    const touch = document.body.classList.contains('touchEditor')
    if (!touch) n.className = 'glass'
    n.innerHTML =
      btn('docs', 'folder', '文章') +
      btn('paragraph', 'add', '正文', 'mobilePara') +
      btn('left', 'layers', '组件') +
      btn('right', 'style', '样式')
    const parent = touch ? $('stageFooter') : document.body
    parent.append(n)
  }
}
function select(i) {
  if (i === index && !$('paper').querySelector('.articleTitle.selected')) return
  $('paper').querySelector('.articleTitle').classList.remove('selected')
  index = i
  typing = ''
  $('blocks').querySelector('.block.selected')?.classList.remove('selected')
  $('blocks').children[i]?.classList.add('selected')
  syncBlockQuickBar()
  drawPanel()
  $('panel').scrollTop = 0
}
function reveal() {
  if ($('paper').contains(document.activeElement) && document.activeElement.isContentEditable) {
    revealCaret()
    return
  }
  $('paper').querySelector('.selected')?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'nearest',
  })
}
function change(fn, follow = false) {
  remember()
  fn()
  renderAll()
  save()
  if (follow) requestAnimationFrame(reveal)
}
function showDialog(title, body, cls = '') {
  const ov = $('overlay')
  const wasHidden = !isLayerOpen(ov)
  if (wasHidden) {
    lastDialogTrigger = menuAnchor || document.activeElement
  }
  cancelLayerClose('dialog', ov)
  closeMenu(true)
  ov.hidden = false
  const dlg = $('dialog')
  const isAlert = !cls && /<div class="dialogActions"/.test(body)
  dlg.className = 'glass macWindow ' + (cls || '') + (isAlert ? ' higAlert' : '')
  dlg.setAttribute('role', isAlert ? 'alertdialog' : 'dialog')
  dlg.setAttribute('aria-modal', 'true')
  dlg.setAttribute('tabindex', '-1')
  dlg.innerHTML =
    '<div class="higSheetGrabber" aria-hidden="true"></div>' +
    '<div class="heading macChrome">' +
    '<div class="trafficLights">' +
    '<button type="button" class="tl tlRed" data-do="close" title="关闭" aria-label="关闭"></button>' +
    '<i class="tl tlYellow"></i><i class="tl tlGreen"></i>' +
    '</div>' +
    '<div class="macWinTitle">' +
    title +
    '</div>' +
    '<div class="macChromeTrail" aria-hidden="true"></div>' +
    '</div><div class="inside">' +
    body +
    '</div>'
  const inside = dlg.querySelector('.inside')
  if (inside) {
    inside.addEventListener(
      'scroll',
      () => dlg.classList.toggle('is-body-scrolled', inside.scrollTop > 4),
      { passive: true },
    )
  }
  if (wasHidden) {
    requestAnimationFrame(() => {
      if (!isLayerOpen(ov)) return
      const autoEl = dlg.querySelector('[autofocus]')
      if (autoEl && typeof autoEl.focus === 'function') {
        autoEl.focus({ preventScroll: true })
      } else if (!dlg.contains(document.activeElement)) {
        dlg.focus({ preventScroll: true })
      }
    })
  }
}
function closeDialog(immediate = false) {
  if (sending) return
  const ov = $('overlay')
  if (!ov || ov.hidden) return
  if (ov.classList.contains('is-closing') && !immediate) return
  closeMenu(true)
  mdSession = null
  clearTimeout(mdTimer)
  if (typeof releaseCropState === 'function') releaseCropState()
  if (typeof releaseArticleLibraryCache === 'function') releaseArticleLibraryCache()
  if (typeof releaseBatchSyncState === 'function') releaseBatchSyncState()
  const trigger = lastDialogTrigger
  lastDialogTrigger = null
  finishLayerClose(
    'dialog',
    ov,
    () => {
      $('dialog').innerHTML = ''
    },
    115,
    immediate,
  )
  restoreFocusSafely(trigger)
}
function hideTools() {
  closeMenu(true)
  document.body.classList.remove('left', 'right')
}
function goBack() {
  if (isLayerOpen($('ctxLayer'))) {
    closeContextMenu(false, true)
    return true
  }
  if (isLayerOpen($('menuLayer'))) {
    closeMenu(false, true)
    return true
  }
  if (isLayerOpen($('finderOverlay'))) {
    closeFilePicker(false, true)
    return true
  }
  if (isLayerOpen($('overlay'))) {
    if ($('dialog')?.classList.contains('articles') && typeof articleLibState !== 'undefined') {
      if (articleLibState.addingCat || articleLibState.editingCat) {
        articleLibState.addingCat = false
        articleLibState.editingCat = ''
        renderArticlesDialogBody()
        return true
      }
      if (articleLibState.selectMode || articleLibState.selectedIds.size > 0) {
        if (typeof exitArticleSelectMode === 'function') exitArticleSelectMode()
        else {
          articleLibState.selectMode = false
          articleLibState.selectedIds.clear()
          renderArticlesDialogBody()
        }
        return true
      }
    }
    closeDialog()
    return true
  }
  if (document.body.matches('.left,.right')) {
    hideTools()
    return true
  }
  return false
}
let activeSharedSettingsTab = 'appearance'
let activeHelpDocTab = 'start'
function appearance(tabId = activeSharedSettingsTab) {
  if (typeof window.openDesktopSettings === 'function') {
    window.openDesktopSettings(tabId)
    return
  }
  activeSharedSettingsTab = ['appearance', 'background', 'sync', 'updates', 'about'].includes(tabId)
    ? tabId
    : 'appearance'
  const navItems = [
    ['appearance', 'style', '外观与皮肤'],
    ['background', 'image', '背景与画布'],
    ['sync', 'send', '公众号同步'],
    ['updates', 'update', '素材与更新'],
    ['about', 'book', '帮助与许可'],
  ]
  const navHtml =
    '<div class="settingsSidebar">' +
    '<div class="settingsNavGroup">偏好设置</div>' +
    navItems
      .map(
        ([id, ic, label]) =>
          '<button type="button" class="settingsNavBtn ' +
          (activeSharedSettingsTab === id ? 'is-active' : '') +
          '" data-do="settingsTab:' +
          id +
          '">' +
          icon(ic) +
          '<span>' +
          esc(label) +
          '</span></button>',
      )
      .join('') +
    '</div>'

  let paneTitle = '外观与皮肤'
  let paneSub = '明暗模式、6 套精选皮肤与液态玻璃调节'
  let paneBody = ''

  if (activeSharedSettingsTab === 'appearance') {
    const skinCards = YEJIAN_SKINS.map(
      (s) =>
        '<button type="button" class="prefSkinCard ' +
        (sharedAppearance.skin === s.id ? 'is-active' : '') +
        '" data-do="sharedSkin:' +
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
    paneBody =
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>外观与明暗模式</b><small>切换浅色、深色或跟随系统</small></div>' +
      '<div class="prefSegRow">' +
      '<button type="button" class="prefSegBtn ' + (sharedAppearance.themeMode === 'light' ? 'is-active' : '') + '" data-do="sharedMode:light">浅色</button>' +
      '<button type="button" class="prefSegBtn ' + (sharedAppearance.themeMode === 'dark' ? 'is-active' : '') + '" data-do="sharedMode:dark">深色</button>' +
      '<button type="button" class="prefSegBtn ' + (sharedAppearance.themeMode === 'system' ? 'is-active' : '') + '" data-do="sharedMode:system">跟随系统</button>' +
      '</div>' +
      '<div class="prefSkinGrid">' +
      skinCards +
      '</div>' +
      (resolveSharedMode(sharedAppearance) === 'dark'
        ? '<div class="prefToggleRow"><div><b>暗色模式柔和画布亮度</b><small>略微降低白色文章纸张刺眼感（不影响公众号导出颜色）</small></div>' +
          '<button type="button" role="switch" aria-checked="' +
          (sharedAppearance.darkSoftPaper ? 'true' : 'false') +
          '" class="prefSwitch higSwitch ' +
          (sharedAppearance.darkSoftPaper ? 'is-on' : '') +
          '" data-do="sharedToggleSoftPaper" aria-label="暗色模式柔和画布亮度">' +
          '<span class="higSwitchThumb" aria-hidden="true"></span>' +
          '</button></div>'
        : '') +
      '</div>' +
      '<div class="settingsCard">' +
      '<div class="cardTop"><div><strong>液态玻璃调节</strong><small>拖动滑块实时调节顶栏与侧栏的通透度</small></div>' +
      '<button type="button" class="linkBtn" data-do="reset">恢复默认</button></div>' +
      range('opacity', '不透明度', Number(localStorage.opacity || 25), 5, 90, 1, '%') +
      range('blur', '模糊强度', Number(localStorage.blur || 22), 0, 40, 1, 'px') +
      '</div>'
  } else if (activeSharedSettingsTab === 'background') {
    paneTitle = '背景与画布'
    paneSub = '自定义窗口底图、纯色渐变与模糊遮罩'
    const bgPresetsHtml = YEJIAN_BG_PRESETS.map((p) => {
      const active =
        (p.type === 'none' && sharedAppearance.customBgType === 'none') ||
        (sharedAppearance.customBgType === p.type && sharedAppearance.customBgValue === p.value)
      return (
        '<button type="button" class="prefChip ' +
        (active ? 'is-active' : '') +
        '" data-do="sharedBgPreset:' +
        p.id +
        '">' +
        esc(p.name) +
        '</button>'
      )
    }).join('')
    const bgStatus =
      sharedAppearance.customBgType === 'image'
        ? '已使用自定义背景图'
        : sharedAppearance.customBgType === 'gradient'
          ? '已使用渐变背景'
          : sharedAppearance.customBgType === 'color'
            ? '已使用纯色 ' + sharedAppearance.customBgValue
            : '当前使用皮肤默认背景'
    paneBody =
      '<div class="prefSection">' +
      '<div class="prefSectionHead"><b>自定义窗口背景</b><small>' +
      esc(bgStatus) +
      '</small></div>' +
      '<div class="prefChipRow">' +
      bgPresetsHtml +
      '<label class="prefColorWrap" title="选择纯色背景"><input type="color" id="sharedBgColorPick" value="' +
      esc(sharedAppearance.customBgType === 'color' && /^#[0-9a-f]{6}$/i.test(sharedAppearance.customBgValue) ? sharedAppearance.customBgValue : '#e9eef6') +
      '"><span>自定义纯色</span></label>' +
      '<button type="button" class="bubble" data-do="sharedBgPick">从相册选图…</button>' +
      (sharedAppearance.customBgType !== 'none'
        ? '<button type="button" class="bubble danger" data-do="sharedBgClear">恢复默认</button>'
        : '') +
      '</div>' +
      (sharedAppearance.customBgType !== 'none'
        ? '<div class="prefSlidersGrid">' +
          '<label class="prefSliderRow"><span>背景模糊 <b id="sharedBgBlurVal">' + Number(sharedAppearance.customBgBlur || 0) + 'px</b></span>' +
          '<input type="range" id="sharedBgBlur" min="0" max="24" step="1" value="' + Number(sharedAppearance.customBgBlur || 0) + '"></label>' +
          '<label class="prefSliderRow"><span>背景遮罩 <b id="sharedBgDimVal">' + Number(sharedAppearance.customBgDim || 0) + '%</b></span>' +
          '<input type="range" id="sharedBgDim" min="0" max="70" step="2" value="' + Number(sharedAppearance.customBgDim || 0) + '"></label>' +
          '</div>'
        : '<small class="prefSingleHint">选择任意预设、纯色或本地照片作为底图，配合液态玻璃打造个性化工作台。</small>') +
      '</div>'
  } else if (activeSharedSettingsTab === 'sync') {
    paneTitle = '公众号同步'
    paneSub = '配置自建同步服务器地址与连接码'
    const paired = Boolean(window.Yejian?.paired?.())
    const savedHost = window.Yejian?.getSyncServer ? String(window.Yejian.getSyncServer() || '') : ''
    paneBody =
      '<div class="settingsCard">' +
      '<div class="cardTop"><div><strong>自建同步服务器</strong><small>' +
      (paired ? '已保存连接设置，可直接推送至公众号草稿箱' : '完全离线运行，可按需填写你的自建同步服务') +
      '</small></div>' +
      '<button type="button" class="linkBtn" data-do="connect">连接码与测试</button></div>' +
      '<div class="prefInlineRow">' +
      '<input id="sharedSyncUrlInput" class="cpInput" type="url" autocomplete="off" spellcheck="false" placeholder="https://sync.example.com" value="' +
      esc(savedHost) +
      '">' +
      '<button type="button" class="linkBtn" data-do="saveSharedSyncUrl">保存地址</button>' +
      '</div></div>' +
      '<div class="settingsCard">' +
      '<div class="cardTop"><div><strong>配置与部署指引</strong><small>3 分钟在自有 Linux 服务器部署开源同步后端</small></div>' +
      '<button type="button" class="linkBtn" data-do="helpTab:sync">查看指引</button></div></div>'
  } else if (activeSharedSettingsTab === 'updates') {
    paneTitle = '素材与更新'
    paneSub = '从 GitHub 检查应用更新与模板组件热更新'
    paneBody =
      '<div class="settingsCard actionList">' +
      btn('update', 'update', '检查应用更新（GitHub Releases）', 'settingRow') +
      '<div class="divider"></div>' +
      btn('refresh', 'refresh', '从 GitHub 刷新模板与组件', 'settingRow') +
      '</div>'
  } else {
    paneTitle = '帮助与许可'
    paneSub = '内置使用说明与开源主题许可'
    const tabs = [
      ['start', '快速上手'],
      ['mcp', 'MCP 与组件'],
      ['sync', '公众号导入'],
      ['data', '数据与更新'],
    ]
    paneBody =
      '<div class="helpTabBar">' +
      tabs
        .map(
          ([id, label]) =>
            '<button type="button" class="helpTabBtn ' +
            (activeHelpDocTab === id ? 'is-active' : '') +
            '" data-do="helpTab:' +
            id +
            '">' +
            esc(label) +
            '</button>',
        )
        .join('') +
      '</div>' +
      '<div class="helpContent mdView">' +
      renderSafeMarkdown(HELP_DOCS[activeHelpDocTab] || HELP_DOCS.start) +
      '</div>' +
      '<div class="settingsCard actionList">' +
      btn('credits', 'book', '主题来源与许可（28 套 md-wechat 主题）', 'settingRow') +
      '</div>'
  }

  showDialog(
    '设置 <small>' + esc(paneTitle) + '</small>',
    '<div class="settingsLayout">' +
      navHtml +
      '<div class="settingsPane">' +
      '<div class="settingsPaneHead"><strong>' +
      esc(paneTitle) +
      '</strong><small>' +
      esc(paneSub) +
      '</small></div>' +
      '<div class="settingsPaneBody">' +
      paneBody +
      '</div></div></div>',
    'settingsSplitSheet',
  )
}
function renderSafeMarkdown(raw) {
  const src = String(raw || '').trim()
  if (!src) return ''
  let html = ''
  if (typeof window.marked?.parse === 'function') {
    try {
      html = window.marked.parse(src, { gfm: true, breaks: true })
    } catch {
      html = ''
    }
  }
  if (!html) {
    const lines = src.split(/\r?\n/)
    let inList = false
    const out = []
    for (const line of lines) {
      const t = line.trim()
      if (!t) {
        if (inList) { out.push('</ul>'); inList = false }
        continue
      }
      const fmt = (s) =>
        esc(s)
          .replace(/`([^`]+)`/g, '<code>$1</code>')
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      if (/^#{1,4}\s+/.test(t)) {
        if (inList) { out.push('</ul>'); inList = false }
        const lvl = Math.min(4, Math.max(3, t.match(/^#+/)[0].length))
        out.push('<h' + lvl + '>' + fmt(t.replace(/^#+\s+/, '')) + '</h' + lvl + '>')
      } else if (/^[-*•·]\s+/.test(t)) {
        if (!inList) { out.push('<ul>'); inList = true }
        out.push('<li>' + fmt(t.replace(/^[-*•·]\s+/, '')) + '</li>')
      } else {
        if (inList) { out.push('</ul>'); inList = false }
        out.push('<p>' + fmt(t) + '</p>')
      }
    }
    if (inList) out.push('</ul>')
    html = out.join('')
  }
  return html
    .replace(/<(script|iframe|object|embed|form|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|form|style)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
}

const HELP_DOCS = {
  start: `# 快速上手与排版

## 1. 三栏画布编辑
- **左侧栏**：切换「组件」与「模板」，点击样式即可在当前选中块下方插入；内置 14 套原创与专题插画系列（共 112 款插画组件）。
- **中间画布**：单击选中组件，双击文字直接原地编辑，双击图片打开内置文件选择器换图。
- **右侧栏**可调整当前样式、全文配色、文字颜色、字号、行距、字距和段后距。
- **平板操作**中，左侧蓝线标记选中的组件。轻点底栏可编辑、移动、复制、刷样式或删除。窄屏时点「组件」或「样式」展开侧栏，也可以长按组件打开菜单。

## 2. Markdown、表格与一键排版
- **Markdown 自动排版**：在「文件 → Markdown 自动排版」或「插入 → 导入 Markdown / 文本」中粘贴或打开 \`.md\` 文件，一键拆解为独立可编辑组件。
- **原生表格**：通过「插入 → 插入表格」选择行列数，支持 4 套微信兼容表格样式，双击编辑任意单元格，右键可增删行列。
- **一键排版**：顶栏点击「一键排版」可自动补齐中英文空格、清理多余空行并重新整理小节编号。

## 3. 常用快捷键
- \`Ctrl+Z\` / \`Ctrl+Y\`：撤销 / 重做
- \`Ctrl+S\`：立即保存当前文章
- \`Ctrl+F\`：查找与替换
- 编辑器画布支持右键菜单快速操作组件`,

  mcp: `# MCP 接入与自制组件

## 1. 本机 AI Agent 一键接入（桌面端）
1. 点击顶栏右侧 **\`● MCP\`** 按钮，程序会自动扫描本机已安装的 Antigravity、Claude Code、Codex、Claude Desktop、Cursor、Windsurf、VS Code、Cline、Roo Code、Trae、Kiro、OpenCode、Gemini CLI 等客户端。
2. 点击对应 Agent 旁的 **「一键接入」** 即可自动无损写入配置，顶栏会实时显示当前接入的 Agent 名称。
3. 如使用其他 MCP 客户端，可直接复制面板中的 \`stdio\` 或 \`Streamable HTTP\` 配置手动接入。

## 2. 自制组件与装饰导入
- 在顶栏 **「插入」菜单** 中打开 **「自制组件 / 装饰库…」** 或 **「导入组件 / 装饰文件…」**，支持导入 \`.json\` 组件包、\`.svg\` 装饰与 \`.html\` 片段。
- 支持动态模板变量：\`{{text}}\`（画布支持双击改字）、\`{{theme}}\`（跟随文章主色）、\`{{accent}}\`（点缀色）、\`{{number}}\`（编号）、\`{{label}}\`（英文眉标）。
- 已接入的 AI Agent 可直接调用 \`get_agent_guide\` 阅读规范，并调用 \`import_custom_component\` 将新设计的微信安全组件直接导入你的组件库并插入画布。`,

  sync: `# 公众号一键导入与自建同步服务

页间完全离线运行，不连接任何第三方或作者私有服务器。如需一键推送文章到微信公众号草稿箱，可在你自己的 Linux 服务器上 3 分钟部署开源同步服务。

## 五步完成配置
1. **公众号后台配置**：登录微信公众平台 → **设置与开发 → 开发接口管理 → 基本配置**，记下 \`AppID\` 与 \`AppSecret\`，并将服务器公网出口 IP 加入 **IP 白名单**。
2. **准备域名与环境**：将域名（如 \`sync.example.com\`）A 记录解析到服务器 IP，放行 \`80 / 443\` 端口，确保安装 Node.js 20+、Nginx 与 Certbot。
3. **部署开源服务端**：在服务器执行以下命令（零 npm 依赖）：

\`\`\`bash
git clone https://github.com/pengyuyan29/yejian.git
cd yejian/server
sudo bash install.sh
sudo bash https.sh sync.example.com
sudo /opt/yejian/configure.sh
curl -fsS https://sync.example.com/healthz
\`\`\`

4. **获取连接码**：\`configure.sh\` 会交互录入 \`AppID\` / \`AppSecret\`（仅存于服务器 \`/etc/yejian/sync.env\`），并生成客户端连接码。
5. **填入页间**：在 **「首选项…」** 或 **「公众号连接」** 中填写 \`https://你的域名\` 与连接码，测试通过后即可一键创建微信草稿（仅存草稿箱，不会自动发布）。

## 常见错误码
- \`401\`：连接码不匹配，在服务器运行 \`sudo /opt/yejian/configure.sh show\` 核对。
- \`40164\`：服务器出口 IP 未加入微信公众平台 IP 白名单。
- \`48001\`：当前公众号缺少草稿箱或素材接口权限。`,

  data: `# 数据目录、皮肤与更新说明

## 1. 本地存储与自定义文章库
- 所有文章、偏好设置与素材缓存默认保存在程序本地目录（桌面端位于程序同级 \`data/\`，不写入 C 盘）。
- 在桌面端 **「首选项… → 文章库存放位置」** 中，可自由选择任意磁盘目录存放文章库，并支持一键迁移已有文章。

## 2. 外观皮肤与托盘（桌面端）
- 支持浅色 / 深色 / 跟随系统切换，内置 **海雾琉璃、极简白、暖纸米白、午夜黑、深空曜石、松烟墨绿** 6 套皮肤。
- 支持上传本地图片或纯色/渐变作为自定义背景，并可设置点击关闭按钮时收进系统托盘以保持 MCP 后台常驻。

## 3. GitHub 自动更新与素材热更新
- **应用更新**：打开应用时自动从 GitHub Releases 检查新版，支持核验 SHA-256 后覆盖升级，保留原有文章与配置。
- **模板与组件热更新**：内置全量模板与 14 套插画，点击「刷新模板与组件」可从 GitHub 仓库拉取最新扩展素材。`,
}

function openHelpDialog(activeTab = 'start') {
  activeHelpDocTab = HELP_DOCS[activeTab] ? activeTab : 'start'
  if (typeof window.openDesktopSettings === 'function') {
    window.openDesktopSettings('about', activeHelpDocTab)
    return
  }
  appearance('about')
}

function showUpdateDialog(raw) {
  const info = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (!info || !info.version) return
  const notesRaw = String(info.notes || '').trim() || '- 包含界面体验优化与稳定性提升，建议升级至最新版本。'
  const currentVer = info.current ? 'v' + esc(info.current) : ''
  showDialog(
    '发现新版本',
    '<div class="updateHero">' +
      '<div class="iconTile">' +
      icon('update') +
      '</div><div class="updateMeta"><strong>页间 v' +
      esc(info.version) +
      '</strong><div class="versionFlow">' +
      (currentVer ? '<span>' + currentVer + '</span>' + icon('arrowRight') : '') +
      '<span class="accentVer">v' +
      esc(info.version) +
      '</span></div></div></div>' +
      '<div class="updateNotes"><b>更新内容</b><div class="mdView">' +
      renderSafeMarkdown(notesRaw) +
      '</div><small>安装后保留本机文章和连接设置。</small></div>' +
      '<div id="updateProgressBox" class="updateProgress" hidden>' +
      '<div class="progressTop"><span id="updateProgressText">正在准备下载…</span><strong id="updateProgressPct">0%</strong></div>' +
      '<div class="progressTrack"><i id="updateProgressBar" style="width:0%"></i></div></div>' +
      '<div id="updateErrorBox" class="updateError" hidden></div>' +
      '<div class="dialogActions">' +
      btn('close', '', '稍后', 'bubble') +
      btn('installUpdate', 'update', '下载并安装', 'primary') +
      '</div>',
    'updateSheet',
  )
}
function updateProgress(pct, text, failed = false) {
  const box = $('updateProgressBox')
  const errBox = $('updateErrorBox')
  const btnEl = $('dialog')?.querySelector('[data-do="installUpdate"]')
  if (!box) {
    if (text) notify(text)
    return
  }
  if (failed) {
    box.hidden = true
    if (errBox) {
      errBox.hidden = false
      errBox.textContent = text || '下载或校验失败，请稍后重试。'
    }
    if (btnEl) {
      btnEl.disabled = false
      const span = btnEl.querySelector('span')
      if (span) span.textContent = '重试下载'
    }
    return
  }
  if (errBox) errBox.hidden = true
  box.hidden = false
  const clamped = Math.max(0, Math.min(100, Math.round(pct)))
  $('updateProgressText').textContent = text || '正在下载安装包…'
  $('updateProgressPct').textContent = clamped + '%'
  $('updateProgressBar').style.width = clamped + '%'
  if (btnEl) {
    btnEl.disabled = clamped < 100
    const span = btnEl.querySelector('span')
    if (span) span.textContent = clamped >= 100 ? '正在打开安装器…' : '下载中 ' + clamped + '%'
  }
}
window.notify = notify
window.showUpdateDialog = showUpdateDialog
window.updateProgress = updateProgress
window.renderSafeMarkdown = renderSafeMarkdown
window.openHelpDialog = openHelpDialog
window.HELP_DOCS = HELP_DOCS
window.onAndroidImeChange = (visible) => {
  document.body.classList.toggle('ime-open', Boolean(visible))
  requestAnimationFrame(revealCaret)
}
function applyGlass() {
  document.documentElement.style.setProperty('--alpha', Number(localStorage.opacity || 25) / 100)
  document.documentElement.style.setProperty('--blur', (localStorage.blur || 22) + 'px')
}
function pick(key, insert = -1) {
  photoTarget = { key, id: current().id, insert, doc: doc.id }
  if (typeof openFilePicker === 'function') {
    const isInsert = insert >= 0
    openFilePicker({
      mode: 'image',
      title: isInsert ? '插入图片' : '选择图片',
      confirmLabel: isInsert ? '插入图片' : '替换图片',
      variant: isInsert ? insert : -1,
      showVariantBar: isInsert,
      onSelect: async (picked) => {
        const target = photoTarget
        const i = doc.blocks.findIndex((b) => b.id === target.id)
        if (i < 0 || doc.id !== target.doc) return
        const useVariant = picked.variant >= 0 ? picked.variant : target.insert
        change(() => {
          index = i
          if (target.insert >= 0) doc.blocks.splice(++index, 0, block('image', useVariant))
          current()[target.key] = picked.src
        }, true)
        hideTools()
      },
    })
    return
  }
  $('file').value = ''
  $('file').click()
}
async function jpeg(src) {
  const image = new Image()
  const canvas = document.createElement('canvas')
  try {
    image.src = src
    await image.decode()
    const maxDim = Math.max(image.naturalWidth || 1, image.naturalHeight || 1)
    const ratio = Math.min(1, 1600 / maxDim)
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 1) * ratio))
    canvas.height = Math.max(1, Math.round((image.naturalHeight || 1) * ratio))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const q of [0.88, 0.78, 0.66, 0.5, 0.36]) {
      const result = canvas.toDataURL('image/jpeg', q)
      if (result.length < 1333300) return result
    }
    throw Error('请缩小图片后再试。')
  } finally {
    canvas.width = 0
    canvas.height = 0
    image.src = ''
  }
}
async function makeThumbDataUrl(src, maxSide = 360) {
  if (!src || !src.startsWith('data:image/') || src.length <= 24000) return src
  const image = new Image()
  const canvas = document.createElement('canvas')
  try {
    image.src = src
    await image.decode()
    const nw = Math.max(1, image.naturalWidth || 1)
    const nh = Math.max(1, image.naturalHeight || 1)
    const ratio = Math.min(1, maxSide / Math.max(nw, nh))
    canvas.width = Math.max(1, Math.round(nw * ratio))
    canvas.height = Math.max(1, Math.round(nh * ratio))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.72)
  } catch {
    return src
  } finally {
    canvas.width = 0
    canvas.height = 0
    image.src = ''
  }
}
$('file').onchange = async (e) => {
  const file = e.target.files[0],
    target = photoTarget
  if (!file) return
  if (typeof finderState !== 'undefined' && finderState && finderState.mode === 'image') {
    return finderHandleNativeFile(file)
  }
  if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type))
    return notify('请选择手机照片或 PNG、JPEG、WebP 图片')
  const src = URL.createObjectURL(file)
  try {
    const data = await jpeg(src),
      i = doc.blocks.findIndex((b) => b.id === target.id)
    if (i < 0 || doc.id !== target.doc) return
    change(() => {
      index = i
      if (target.insert >= 0) doc.blocks.splice(++index, 0, block('image', target.insert))
      current()[target.key] = data
    }, true)
    hideTools()
  } catch {
    notify('无法读取此图片，请换一张照片')
  } finally {
    URL.revokeObjectURL(src)
  }
}
async function sync() {
  if (!doc.title.trim()) return notify('请先填写文章标题')
  if (!doc.blocks.some((b) => b.text.trim() || b.other.trim() || hasPhoto(b) || b.kind === 'table'))
    return notify('请添加正文或图片')
  if (!window.Yejian) return notify('当前环境暂不支持打开网页同步')
  flushDraft()
  const send = clone(doc)
  showDialog('同步公众号', '<p>正在整理图片…</p>')
  try {
    for (const b of send.blocks)
      if (hasPhoto(b)) {
        if (!b.src.startsWith('data:image/jpeg;')) b.src = await jpeg(b.src)
        if (b.kind === 'grid' && b.variant === 3 && !b.src2.startsWith('data:')) b.src2 = await jpeg(b.src2)
      }
    await prepareArt(send, jpeg)
    const payload = JSON.stringify({ title: send.title.trim(), html: output(send) })
    if (payload.length > 16000000) throw Error('图文超过传输上限，请减少图片后重试')
    if ($('overlay').hidden) return
    closeDialog()
    window.Yejian.prepare(payload)
  } catch (e) {
    closeDialog()
    notify(e.message || '准备图片失败')
  }
}
