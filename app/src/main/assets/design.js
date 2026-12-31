'use strict'
const $ = (id) => document.getElementById(id)
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const paths = {
  update: 'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
  logo: 'M12 6.8C9.8 5.2 6.5 4.8 3.6 5.8a1 1 0 0 0-.7.95v10.6a1 1 0 0 0 1.3.95c2.7-.8 5.8-.5 7.8 1.1 2-1.6 5.1-1.9 7.8-1.1a1 1 0 0 0 1.3-.95V6.75a1 1 0 0 0-.7-.95c-2.9-1-6.2-.6-8.4 1zM12 6.8v12.6M14.7 10.2h3.5M14.7 13.4h3.2',
  folder: 'M2 6a2 2 0 012-2h5l3 3h8a2 2 0 012 2v9a2 2 0 01-2 2H4a2 2 0 01-2-2z',
  add: 'M12 5v14M5 12h14',
  undo: 'M9 5 3 11l6 6M3 11h11q7 0 7 8',
  redo: 'm15 5 6 6-6 6m6-6H10q-7 0-7 8',
  eye: 'M2 12Q12-4 22 12 12 28 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  send: 'm3 10 18-7-7 18-3-8zM11 13 21 3',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  glass: 'M12 3C10 6 5 10 5 15a7 7 0 0014 0C19 10 14 6 12 3zM9 15q0 3 3 3',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm4 12 5 5 11-11',
  title: 'M4 8V5h16v3M12 5v14m-4 0h8',
  text: 'M4 5h16M4 10h16M4 15h16M4 20h10',
  image: 'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M17 9a1.5 1.5 0 11-3 0 1.5 1.5 0 113 0',
  quote: 'M5 13h5v6H3v-6q0-6 6-8M16 13h5v6h-7v-6q0-6 6-8',
  line: 'M2 12h5m10 0h5M12 8l4 4-4 4-4-4z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  style: 'M4 7h3m4 0h9M4 17h9m4 0h3M11 7a2 2 0 11-4 0 2 2 0 114 0M17 17a2 2 0 11-4 0 2 2 0 114 0',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  del: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  left: 'M3 5h18M3 10h12M3 15h18M3 20h9',
  center: 'M3 5h18M6 10h12M3 15h18M7 20h10',
  right: 'M3 5h18M9 10h12M3 15h18M12 20h9',
  bold: 'M7 4h7a4 4 0 010 8H7zm0 8h8a4 4 0 010 8H7z',
  italic: 'M10 4h9M5 20h9M15 4 9 20',
  under: 'M6 4v7a6 6 0 0012 0V4M4 21h16',
  save: 'M6 17a5 5 0 010-10 7 7 0 0113 2 4 4 0 01-1 8M8 15l3 3 5-6',
  minus: 'M5 12h14',
  layers: 'M2 7l10-5 10 5-10 5zm0 5 10 5 10-5M2 17l10 5 10-5',
  book: 'M3 4h7l2 2 2-2h7v16h-7l-2 1-2-1H3zM12 6v15',
  refresh: 'M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5',
  arrowLeft: 'M19 12H5m5-5-5 5 5 5',
  arrowRight: 'M5 12h14m-5-5 5 5-5 5',
  wand: 'M15 4V2m0 14v-2M8 9h2m10 0h2m-4.2-3.8L19 4m-8 8-7 7m12.8-6.2L19 14m-7.2-8.8L10 4',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm10 2-4.35-4.35',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  clipboard: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2m1-1h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 17v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  brush: 'M18.37 2.63 14 7l-1.59-1.59a2 2 0 0 0-2.82 0L8 7l9 9 1.59-1.59a2 2 0 0 0 0-2.82L17 10l4.37-4.37a2.12 2.12 0 1 0-3-3zM9 8c-2 3-4 3.5-7 4l8 10c2-1 6-5 6-7',
  palette: 'M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4.5A4.5 4.5 0 0 0 12 3zm-4.5 7.5h.01M9.5 7h.01M14.5 7h.01M17 10.5h.01',
  table: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5zm0 5h18M3 15h18M9 3v18M15 3v18',
  clock: 'M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  docFile: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm0 0v6h6M8 13h8M8 17h5',
  device: 'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5zm4 16h8M12 17v4',
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2',
  indent: 'M3 5h18M9 10h12M9 15h12M3 20h18M3 10l3 2.5L3 15',
  rotateLeft: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  rotateRight: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  flipH: 'M12 3v18M8 7l-5 5 5 5V7zM16 7l5 5-5 5V7z',
  flipV: 'M3 12h18M7 8l5-5 5 5H7zM7 16l5 5 5-5H7z',
  tag: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01',
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z',
  checkSquare: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  square: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  folderPlus: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2zM12 11v6M9 14h6',
  keyboardHide: 'M4 5h16a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm4 4h.01M12 9h.01M16 9h.01M8 12h8M9 19l3 3 3-3',
  more: 'M5 12a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0m5.8 0a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0m5.8 0a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0',
}
const icon = (name) =>
  name === 'logo'
    ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<path d="M12 6.8C9.8 5.2 6.5 4.8 3.6 5.8a1 1 0 0 0-.7.95v10.6a1 1 0 0 0 1.3.95c2.7-.8 5.8-.5 7.8 1.1 2-1.6 5.1-1.9 7.8-1.1a1 1 0 0 0 1.3-.95V6.75a1 1 0 0 0-.7-.95c-2.9-1-6.2-.6-8.4 1z" fill="#FFFFFF" stroke="#1A202C" stroke-width="1.75" stroke-linejoin="round"/>' +
      '<path d="M12 6.8v12.6" stroke="#1A202C" stroke-width="1.35" stroke-linecap="round"/>' +
      '<path d="M6.4 5.5v6.4l1.5-1.1 1.5 1.1V5.3" fill="#EE4424"/>' +
      '<path d="M14.7 10.2h3.5M14.7 13.4h3.2" stroke="#1A202C" stroke-width="1.4" stroke-linecap="round"/>' +
      '</svg>'
    : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
      paths[name] +
      '"/></svg>'
const btn = (action, name, label, cls = '', hide = false) =>
  '<button type="button" data-do="' +
  action +
  '" class="' +
  cls +
  '" aria-label="' +
  esc(label) +
  '" title="' +
  esc(label) +
  '">' +
  (name ? icon(name) : '') +
  (hide ? '' : '<span>' + esc(label) + '</span>') +
  '</button>'
const mini = (a, i, l, c = '') => btn(a, i, l, c + ' square', true)
const colorSchemes = [
  {
    id: 'classic',
    name: '经典精选',
    colors: ['#2d5b94', '#278477', '#bc6948', '#946097', '#c24f69', '#263140'],
    names: ['海蓝', '松石', '陶土', '丁香', '蔷薇', '墨黑'],
  },
  {
    id: 'macaron',
    name: '马卡龙',
    colors: ['#f29cb8', '#f4b97c', '#e5c85c', '#6ec9a8', '#77b4e8', '#b39ddb'],
    names: ['樱花粉', '奶油杏', '柠檬黄', '薄荷绿', '冰川蓝', '香芋紫'],
  },
  {
    id: 'morandi',
    name: '莫兰迪',
    colors: ['#6b849e', '#b8868b', '#7c9687', '#b59e85', '#8b7e96', '#5c646d'],
    names: ['雾霾蓝', '豆沙粉', '鼠尾草', '燕麦驼', '烟灰紫', '暖炭灰'],
  },
  {
    id: 'oriental',
    name: '东方国风',
    colors: ['#2c4c70', '#2f6f68', '#b63a3a', '#b87a28', '#734263', '#353b42'],
    names: ['黛蓝', '石青', '朱砂', '琥珀', '绛紫', '松烟'],
  },
  {
    id: 'vivid',
    name: '清新活力',
    colors: ['#1976d2', '#2e9e68', '#e86a33', '#d83c66', '#6b49bc', '#0097a7'],
    names: ['晴空蓝', '青柠绿', '落日橘', '莓果红', '藤紫', '青碧'],
  },
]
const defaultFavColors = ['#2d5b94', '#f29cb8', '#6ec9a8', '#6b849e', '#b63a3a', '#6b49bc']
function getFavColors() {
  try {
    const parsed = JSON.parse(localStorage.favColors || '[]')
    if (Array.isArray(parsed) && parsed.length) {
      const valid = parsed.filter((x) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x))
      if (valid.length) return valid.slice(0, 6)
    }
  } catch {
    // ignore
  }
  return defaultFavColors.slice()
}
function getColorSchemeId() {
  const id = localStorage.colorScheme || 'classic'
  return id === 'custom' || colorSchemes.some((s) => s.id === id) ? id : 'classic'
}
function getActiveScheme() {
  const id = getColorSchemeId()
  if (id === 'custom') {
    const fav = getFavColors()
    return { id: 'custom', name: '常用色', colors: fav, names: fav.map(() => '常用色') }
  }
  return colorSchemes.find((s) => s.id === id) || colorSchemes[0]
}
const colors = colorSchemes[0].colors
const colorNames = colorSchemes[0].names
const categories = { title: '标题', text: '正文', image: '图片', quote: '引用', line: '分隔', grid: '布局' }
const variants = {
  title: ['序号标题', '左侧色条', '胶囊标题', '居中短线', '双线标题', '章节标记'],
  text: ['普通正文', '首行缩进', '柔色底纹', '边框正文', '重点提示', '小字注释'],
  image: ['通栏图片', '圆角图片', '相框图片', '带图注卡片'],
  quote: ['引言卡片', '左线引用', '居中金句', '杂志双线'],
  line: ['菱形分隔', '渐隐横线', '圆点分隔', '结束标记'],
  grid: ['左图右文', '左文右图', '双栏文字', '双图并排'],
  table: ['主题表头', '斑马条纹', '全框表格', '极简三线'],
}
const kindLabel = (k) => categories[k] || (k === 'table' ? '表格' : k === 'custom' ? '自制组件' : k)
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
// 单元格会被原地编辑，复制组件和保存历史记录时需要独立的行数组。
const cloneBlock = (b) => ({
  ...b,
  ...(b.rows ? { rows: b.rows.map((r) => [...r]) } : {}),
})
const clone = (d) => ({ ...d, blocks: d.blocks.map(cloneBlock) })
function makeTableRows(r = 3, c = 3) {
  return Array.from({ length: r }, (_, ri) =>
    Array.from({ length: c }, (_, ci) => (ri === 0 ? '表头 ' + (ci + 1) : '内容 ' + ri + '-' + (ci + 1))),
  )
}
function block(kind, variant = 0, text) {
  const title = kind === 'title',
    grid = kind === 'grid',
    table = kind === 'table'
  return {
    id: uid(),
    kind,
    variant,
    text:
      text ??
      ({
        title: '小节标题',
        text: '在这里输入正文',
        quote: '在这里写下一句话',
        grid: '双击编辑文字或替换图片。',
      }[kind] ||
        ''),
    other: grid && variant === 2 ? '右栏文字' : '',
    ...(table ? { rows: makeTableRows(3, 3) } : {}),
    src: 'coast.svg',
    src2: 'coast.svg',
    size: title ? 20 : grid || table ? 14 : 16,
    space: 18,
    leading: title ? 1.5 : table ? 1.6 : 1.85,
    spacing: table ? 0 : 1,
    align: (title && variant >= 2) || (kind === 'quote' && variant === 2) ? 'center' : 'left',
    bold: title,
    italic: false,
    under: false,
    number: '01',
    color: '',
    radius: kind === 'image' && variant === 1 ? 16 : 0,
    width: 100,
  }
}
const themes = [
  [
    '海岸来信',
    '沿着海岸，走进蓝色夏天',
    '#2d658a',
    'coast.svg',
    '去海边，等一阵风',
    '清晨的海岸还没有醒来。沿着小径一直往前走，白色的灯塔从树梢后探出头，风穿过草坡，把海浪的声音送到脚边。',
    '把时间交给潮汐，把脚步留给自己。',
  ],
  [
    '山野手记',
    '去山里，听一场清晨的雨',
    '#387c68',
    'hill.svg',
    '薄雾翻过山脊',
    '窗外的山色慢慢浮出来。背上行囊，穿过沾着水珠的草木，沿着溪水向林间深处走去。',
    '山色有无中，日子缓缓过。',
  ],
  [
    '暮色诗集',
    '写在黄昏的信',
    '#a45345',
    'dusk.svg',
    '在日落之前',
    '橙红色的光映在水面上，一艘小船驶向远处。我们坐在岸边，等着第一盏灯亮起。',
    '落日将余温留给了晚归的人。',
  ],
  [
    '简白刊物',
    '每周一读 · 留白的力量',
    '#353d4c',
    '',
    '从一页纸开始',
    '把这一周读过的几页书、走过的街道和想留下的句子，写进同一篇小小的周刊。',
    '留出空白，才看得清生活的纹理。',
  ],
]
function makeDoc(i, category = '') {
  const d = { id: uid(), title: '', theme: colors[0], category: String(category || '').trim(), blocks: [], updated: Date.now() }
  if (i === -1) {
    d.blocks = [block('text', 0, '')]
    return d
  }
  const [, title, c, src, h, p, q] = themes[i]
  d.title = title
  d.theme = c
  const photo = block('image', i === 1 ? 1 : 0)
  photo.src = src
  d.blocks = [
    ...(src ? [photo] : []),
    block('title', [0, 1, 3, 4][i], h),
    block('text', i === 3 ? 1 : 0, p),
    block('quote', i % 3, q),
    block('line', i),
    Object.assign(block('title', i % 2, '留住这一刻'), { number: '02' }),
    block('text', 0, '翻开相册，选一张喜欢的照片，为这一天留下自己的注脚。'),
  ]
  return d
}
function effectiveTextIndent(b) {
  if (!b || b.kind !== 'text') return null
  if (b.indent === true) return true
  if (b.indent === false) return false
  if (!b.art && !b.skin && b.variant === 1) return true
  return null
}
function field(b, key, edit, unwrap = false) {
  const indentState = key === 'text' ? effectiveTextIndent(b) : null
  const indentStyle = indentState === true ? ';text-indent:2em' : indentState === false ? ';text-indent:0' : ''
  if (!edit && indentState === true && key === 'text' && !b.runs?.length && String(b[key] ?? '').includes('\n')) {
    const lines = String(b[key]).split('\n')
    return lines
      .map((line) =>
        line.trim()
          ? '<section style="margin:0;padding:0;text-indent:2em;overflow-wrap:anywhere">' + esc(line) + '</section>'
          : '<section style="margin:0;padding:0;height:0.6em"></section>',
      )
      .join('')
  }
  const s = key === 'text' && b.runs?.length ? richText(b) : esc(b[key]).replace(/\n/g, '<br>')
  if (unwrap) return s
  return (
    '<span style="display:block;min-width:0;overflow-wrap:anywhere' +
    indentStyle +
    '"' +
    (edit ? ' data-key="' + key + '" contenteditable="false" spellcheck="false"' : '') +
    '>' +
    s +
    '</span>'
  )
}
const hasPhoto = (b) => b.kind === 'image' || (b.kind === 'grid' && b.variant !== 2)
function textFlowKey(b) {
  if (!b || b.kind !== 'text') return ''
  if (b.art && b.art.type === 'body') {
    return 'art:' + b.art.motif + ':' + (b.ownAccent ? b.art.ink : '')
  }
  if (!b.art && !b.skin && [2, 3, 4].includes(b.variant)) {
    return 'base:' + b.variant
  }
  if (!b.art && b.skin && bySkin.has(b.skin)) {
    return 'skin:' + b.skin + ':' + (b.ownAccent ? '1' : '0')
  }
  return ''
}
function computeFlowPositions(blocks) {
  return blocks.map((b, i) => {
    const k = textFlowKey(b)
    if (!k) return 'single'
    const prev = i > 0 && textFlowKey(blocks[i - 1]) === k
    const next = i < blocks.length - 1 && textFlowKey(blocks[i + 1]) === k
    if (!prev && !next) return 'single'
    if (!prev && next) return 'first'
    if (prev && next) return 'middle'
    return 'last'
  })
}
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
function render(b, c, edit = false, flow = 'single') {
  if (b && (b.kind === 'custom' || b.customHtml)) {
    const inner = renderCustomTemplateHtml(b.customHtml || '', {
      theme: c || '#2d5b94',
      accent: b.color || c || '#2d5b94',
      number: b.number || '01',
      label: b.label || '',
      text: b.text || '',
      indent: typeof b.indent === 'boolean' ? b.indent : undefined,
      editable: Boolean(edit),
    })
    const wrapIndent = b.indent === true ? ';text-indent:2em' : b.indent === false ? ';text-indent:0' : ''
    return '<section style="box-sizing:border-box;width:100%' + wrapIndent + '">' + inner + '</section>'
  }
  if (b.art) return artRender(b, c, edit, flow)
  if (b.skin && bySkin.has(b.skin))
    return skinRender(b, b.ownAccent ? bySkin.get(b.skin).primary : c, edit, bySkin.get(b.skin), flow)
  const v = b.variant,
    k = b.kind,
    a = b.color || (k === 'title' || k === 'quote' ? c : '#313944')
  const t = field(b, 'text', edit),
    soft = c + '12'
  const img = (key) =>
    '<img ' +
    (edit ? 'data-image="' + key + '" decoding="async" ' : 'decoding="async" ') +
    'style="display:block;width:100%;height:auto;border-radius:' +
    b.radius +
    'px" alt="" src="' +
    esc(b[key]) +
    '">'
  let content = t,
    extra = ''
  if (k === 'title') {
    if (!v)
      content =
        '<section style="display:inline-block;vertical-align:middle;font:italic bold 1.45em Georgia;color:' +
        c +
        ';margin-right:12px;border-bottom:3px solid ' +
        c +
        '55">' +
        field(b, 'number', edit) +
        '</section><section style="display:inline-block;vertical-align:middle;max-width:76%">' +
        t +
        '</section>'
    if (v === 1) extra = 'border-left:5px solid ' + c + ';padding-left:13px'
    if (v === 2)
      content =
        '<section style="display:inline-block;background:' +
        c +
        ';border-radius:40px;color:white;padding:5px 20px">' +
        t +
        '</section>'
    if (v === 3)
      content =
        t + '<section style="width:38px;height:3px;background:' + c + ';margin:8px auto 0"></section>'
    if (v === 4)
      extra =
        'border-block:1px solid ' +
        c +
        ';border-top:1px solid ' +
        c +
        ';border-bottom:1px solid ' +
        c +
        ';padding:7px 0'
    if (v === 5)
      content =
        '<section style="font:italic 14px Georgia;letter-spacing:3px;color:' +
        c +
        '">CHAPTER ' +
        esc(b.number) +
        '</section>' +
        t
  }
  if (k === 'text') {
    const indentState = effectiveTextIndent(b)
    const indentCss = indentState === true ? 'text-indent:2em' : indentState === false ? 'text-indent:0' : ''
    extra = [
      '',
      'text-indent:2em',
      'background:' + soft + ';padding:16px;border-radius:10px',
      'border:1px solid ' + c + '77;padding:16px',
      'background:' + soft + ';border-left:4px solid ' + c + ';padding:14px 16px;border-radius:0 12px 12px 0',
      'color:' + (b.color || '#7a869a') + ';font-size:' + Math.min(b.size, 13) + 'px',
    ][v] || ''
    if (flow === 'first') {
      if (v === 2) extra = 'background:' + soft + ';padding:16px 16px 8px;border-radius:10px 10px 0 0'
      if (v === 3) extra = 'border:1px solid ' + c + '77;border-bottom:none;padding:16px 16px 8px'
      if (v === 4) extra = 'background:' + soft + ';border-left:4px solid ' + c + ';padding:14px 16px 8px;border-radius:0 12px 0 0'
    } else if (flow === 'middle') {
      if (v === 2) extra = 'background:' + soft + ';padding:6px 16px 8px;border-radius:0'
      if (v === 3) extra = 'border-left:1px solid ' + c + '77;border-right:1px solid ' + c + '77;padding:6px 16px 8px'
      if (v === 4) extra = 'background:' + soft + ';border-left:4px solid ' + c + ';padding:6px 16px 8px;border-radius:0'
    } else if (flow === 'last') {
      if (v === 2) extra = 'background:' + soft + ';padding:6px 16px 16px;border-radius:0 0 10px 10px'
      if (v === 3) extra = 'border:1px solid ' + c + '77;border-top:none;padding:6px 16px 16px'
      if (v === 4) extra = 'background:' + soft + ';border-left:4px solid ' + c + ';padding:6px 16px 14px;border-radius:0 0 12px 0'
    }
    if (indentCss) {
      extra = extra.replace(/;?text-indent\s*:[^;]+/gi, '')
      extra = extra ? extra + ';' + indentCss : indentCss
    }
    if (v === 4 && (flow === 'single' || flow === 'first')) {
      content =
        '<section style="font-size:12px;font-weight:700;letter-spacing:1px;color:' +
        c +
        ';margin-bottom:6px;text-indent:0">重点提示</section>' +
        t
    }
  }
  if (k === 'quote') {
    extra = [
      'background:' + soft + ';border-radius:12px;padding:16px 20px',
      'border-left:3px solid ' + c + ';padding:6px 15px',
      'padding:6px 12px',
      'border-top:2px solid ' + c + ';border-bottom:1px solid ' + c + '66;padding:14px 10px',
    ][v] || ''
    if (!v) content = '<section style="font:bold 40px/30px Georgia;color:' + c + '">“</section>' + t
    if (v === 2) content = '「' + t + '」'
  }
  if (k === 'image') {
    extra =
      'width:' +
      b.width +
      '%;margin:auto;' +
      (v === 2 ? 'border:1px solid #cbd5de;padding:8px' : v === 3 ? 'background:#f7f9fc;padding:8px 8px 12px;border-radius:14px' : '')
    content =
      v === 3
        ? img('src') +
          '<section style="margin-top:8px;font-size:13px;line-height:1.6;color:#6e7a8a;text-align:center">' +
          t +
          '</section>'
        : img('src')
  }
  if (k === 'grid') {
    const items = [
      [img('src'), t],
      [t, img('src')],
      [t, field(b, 'other', edit)],
      [img('src'), img('src2')],
    ][v]
    content = items
      .map(
        (item, i) =>
          '<section style="display:inline-block;vertical-align:middle;width:48%;margin-right:' +
          (i ? 0 : 4) +
          '%">' +
          item +
          '</section>',
      )
      .join('')
    extra = 'letter-spacing:0'
  }
  if (k === 'table') {
    const rows = Array.isArray(b.rows) && b.rows.length ? b.rows : makeTableRows(3, 3)
    const borderCol = c + '38'
    const softRow = c + '0d'
    const cellSpan = (val, ri, ci) =>
      '<span style="display:block;min-width:0;overflow-wrap:anywhere"' +
      (edit ? ' data-key="cell-' + ri + '-' + ci + '" contenteditable="false" spellcheck="false"' : '') +
      '>' +
      esc(val).replace(/\n/g, '<br>') +
      '</span>'
    const trs = rows
      .map((row, ri) => {
        const isHead = ri === 0
        const rowBg = isHead
          ? v === 0
            ? c
            : v === 3
              ? 'transparent'
              : c + '16'
          : v === 1 && ri % 2 === 0
            ? softRow
            : '#ffffff'
        const cellColor = isHead ? (v === 0 ? '#ffffff' : c) : b.color || '#313944'
        const cellBorder =
          v === 2
            ? 'border:1px solid ' + borderCol + ';'
            : v === 3
              ? isHead
                ? 'border-top:2px solid ' + c + ';border-bottom:1.5px solid ' + c + ';'
                : ri === rows.length - 1
                  ? 'border-bottom:2px solid ' + c + ';'
                  : 'border-bottom:1px solid ' + c + '1f;'
              : 'border-bottom:1px solid ' + borderCol + ';'
        const tds = row
          .map(
            (val, ci) =>
              '<section style="display:table-cell;padding:9px 10px;vertical-align:middle;background:' +
              rowBg +
              ';color:' +
              cellColor +
              ';font-weight:' +
              (isHead ? 700 : b.bold ? 700 : 400) +
              ';text-align:' +
              b.align +
              ';' +
              cellBorder +
              '">' +
              cellSpan(val, ri, ci) +
              '</section>',
          )
          .join('')
        return '<section style="display:table-row">' + tds + '</section>'
      })
      .join('')
    const tableBorder =
      v === 3
        ? 'border-collapse:collapse;'
        : 'border-collapse:collapse;border:1px solid ' + borderCol + ';border-radius:8px;overflow:hidden;'
    content =
      '<section style="display:table;width:100%;table-layout:fixed;' +
      tableBorder +
      'font-size:inherit;line-height:inherit;letter-spacing:inherit">' +
      trs +
      '</section>'
    extra = 'overflow-x:auto'
  }
  if (k === 'line') {
    extra = 'color:' + c + ';text-align:center;letter-spacing:4px;font:14px Georgia'
    const line =
      '<span style="display:inline-block;vertical-align:middle;width:27%;height:1px;background:' +
      c +
      '66"></span>'
    content = [
      line + '　✦　' + line,
      '<section style="height:1px;background:linear-gradient(90deg,transparent,' +
        c +
        ',transparent)"></section>',
      '●　●　●',
      line + '　END　' + line,
    ][v]
  }
  return '<section style="' + blockTextStyle(b, a) + extra + '">' + content + '</section>'
}
function blockTextStyle(b, a) {
  return (
    'box-sizing:border-box;font-size:' +
    b.size +
    'px;line-height:' +
    b.leading +
    ';letter-spacing:' +
    b.spacing +
    'px;color:' +
    a +
    ';text-align:' +
    b.align +
    ';font-weight:' +
    (b.bold ? 700 : 400) +
    ';font-style:' +
    (b.italic ? 'italic' : 'normal') +
    ';text-decoration:' +
    (b.under ? 'underline' : 'none') +
    ';'
  )
}

// 相邻正文共用文字样式，段距留在各段，保留编辑器里的组件 ID 和富文本标记。
function paragraphStyle(b) {
  if (b.kind !== 'text' || b.art || b.skin || b.customHtml || ![0, 1].includes(b.variant)) return ''
  const indent = effectiveTextIndent(b)
  const indentCss = indent === true ? 'text-indent:2em;' : indent === false ? 'text-indent:0;' : ''
  return blockTextStyle(b, b.color || '#313944') + indentCss + 'overflow-wrap:anywhere'
}

function output(doc, review) {
  const flows = computeFlowPositions(doc.blocks)
  let html = ''
  let shared = ''
  let merged = 0
  doc.blocks.forEach((b, i) => {
    const style = paragraphStyle(b)
    if (shared && shared !== style) html += '</section>'
    if (style) {
      if (shared === style) merged++
      else html += '<section style="' + style + '">'
      const content = field(b, 'text', false, true)
      html += '<section style="padding:0 0 ' + b.space + 'px">' + content + '</section>'
    } else {
      const flow = flows[i]
      const pad = flow === 'first' || flow === 'middle' ? '0' : '0 0 ' + b.space + 'px'
      html += '<section style="padding:' + pad + '">' + render(b, doc.theme, false, flow) + '</section>'
    }
    shared = style
  })
  if (shared) html += '</section>'
  if (review) review.merged = merged
  const t = bySkin.get(doc.skin)
  return t ? '<section style="' + paperSkin(t) + 'padding:12px">' + html + '</section>' : html
}
