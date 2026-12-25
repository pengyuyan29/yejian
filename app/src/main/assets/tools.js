'use strict'
// 写作与排版效率工具：字数统计、大纲目录、一键排版洗版、查找替换、格式刷、复制富文本与导出 Markdown。
let styleBrush = null
let findState = { query: '', cursor: -1 }

function articleStats(d = doc) {
  if (!d) return { chars: 0, words: 0, images: 0, titles: 0, minutes: 1, titleLen: 0 }
  const texts = [d.title, ...d.blocks.flatMap((b) => [b.text, b.other])].join('\n')
  const cjk = (texts.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) || []).length
  const latin = (texts.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length
  const words = cjk + latin
  const chars = texts.replace(/\s+/g, '').length
  let images = 0
  let titles = 0
  for (const b of d.blocks) {
    if (b.kind === 'title') titles++
    if (hasPhoto(b)) images += b.kind === 'grid' && b.variant === 3 ? 2 : 1
  }
  const minutes = Math.max(1, Math.round(words / 360))
  const titleLen = [...(d.title || '').trim()].length
  return { chars, words, images, titles, minutes, titleLen }
}

function statsLabel() {
  const s = articleStats()
  return s.words + '字'
}

function panguText(text) {
  if (!text) return text
  return text
    .replace(/([\u4e00-\u9fff\u3400-\u4dbf])([A-Za-z0-9])/g, '$1 $2')
    .replace(/([A-Za-z0-9])([\u4e00-\u9fff\u3400-\u4dbf])/g, '$1 $2')
}

function cleanText(text) {
  if (!text) return ''
  return text
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function openToolsMenu(anchor) {
  const s = articleStats()
  const body =
    '<div class="menuGroup">排版效率</div>' +
    '<button type="button" class="menuItem" data-do="formatTool">' +
    icon('wand') +
    '<span>一键排版与洗版</span></button>' +
    '<button type="button" class="menuItem" data-do="findTool">' +
    icon('search') +
    '<span>查找与替换</span><small class="menuHint">Ctrl+F</small></button>' +
    '<button type="button" class="menuItem" data-do="outlineTool">' +
    icon('list') +
    '<span>大纲与字数统计</span><small class="menuHint">' +
    s.words +
    '字</small></button>' +
    '<div class="menuGroup">导出与复制</div>' +
    '<button type="button" class="menuItem" data-do="copyRich">' +
    icon('clipboard') +
    '<span>一键复制排版（富文本）</span></button>' +
    '<button type="button" class="menuItem" data-do="exportMd">' +
    icon('download') +
    '<span>导出为 Markdown</span></button>'
  openMenu(anchor, { body, minWidth: 236 })
}

function showFormatTool() {
  closeMenu()
  const presets = [
    ['standard', '标准阅读', '15px · 行距 1.85 · 字距 1px · 段距 18px'],
    ['magazine', '舒朗杂志', '16px · 行距 2.0 · 字距 1.5px · 段距 22px'],
    ['compact', '紧凑干货', '14px · 行距 1.7 · 字距 0.5px · 段距 14px'],
  ]
  showDialog(
    '一键排版与洗版',
    '<div class="settingsCard">' +
      '<div class="cardTop"><div><strong>正文版式预设</strong><small>统一全文普通正文的字号、行距与间距</small></div></div>' +
      '<div class="presetList">' +
      presets
        .map(
          ([id, name, desc], i) =>
            '<label class="presetOpt"><input type="radio" name="fmtPreset" value="' +
            id +
            '"' +
            (i === 0 ? ' checked' : '') +
            '><span><strong>' +
            name +
            '</strong><small>' +
            desc +
            '</small></span></label>',
        )
        .join('') +
      '</div></div>' +
      '<div class="settingsCard checkList">' +
      '<label class="checkRow"><input type="checkbox" id="fmtPangu" checked><span><strong>中英文自动加空格</strong><small>在汉字与英文/数字之间补标准间距</small></span></label>' +
      '<label class="checkRow"><input type="checkbox" id="fmtClean" checked><span><strong>清理多余空行与首尾空格</strong><small>移除空白段落并规整换行</small></span></label>' +
      '<label class="checkRow"><input type="checkbox" id="fmtRenumber" checked><span><strong>自动重排小节序号</strong><small>按顺序重编 01、02、03…</small></span></label>' +
      '<label class="checkRow"><input type="checkbox" id="fmtIndent"><span><strong>正文统一首行缩进</strong><small>将普通正文切换为首行缩进两字</small></span></label>' +
      '</div>' +
      '<div class="dialogActions">' +
      btn('close', '', '取消', 'bubble') +
      btn('runFormat', 'wand', '一键执行排版', 'primary') +
      '</div>',
    'toolSheet',
  )
}

function runAutoFormat() {
  const preset = $('dialog').querySelector('input[name="fmtPreset"]:checked')?.value || 'standard'
  const usePangu = !!$('fmtPangu')?.checked
  const useClean = !!$('fmtClean')?.checked
  const useRenumber = !!$('fmtRenumber')?.checked
  const useIndent = !!$('fmtIndent')?.checked
  const cfg = {
    standard: { size: 15, leading: 1.85, spacing: 1, space: 18 },
    magazine: { size: 16, leading: 2, spacing: 1.5, space: 22 },
    compact: { size: 14, leading: 1.7, spacing: 0.5, space: 14 },
  }[preset]
  closeDialog()
  change(() => {
    if (usePangu) doc.title = panguText(doc.title)
    if (useClean) doc.title = doc.title.replace(/\s+/g, ' ').trim()
    let seq = 0
    const nextBlocks = []
    for (const b of doc.blocks) {
      if (useClean) {
        if (b.text) reviseText(b, cleanText(b.text))
        if (b.other) b.other = cleanText(b.other)
        if (b.kind === 'text' && !b.text && !b.art && !b.skin) continue
      }
      if (usePangu) {
        if (b.text) reviseText(b, panguText(b.text))
        if (b.other) b.other = panguText(b.other)
      }
      if (b.kind === 'title' && useRenumber) {
        b.number = String(++seq).padStart(2, '0')
      }
      if (b.kind === 'text') {
        b.size = cfg.size
        b.leading = cfg.leading
        b.spacing = cfg.spacing
        b.space = cfg.space
        if (!b.art && !b.skin && (b.variant === 0 || b.variant === 1)) {
          b.variant = useIndent ? 1 : 0
        }
      }
      nextBlocks.push(b)
    }
    doc.blocks = nextBlocks.length ? nextBlocks : [block('text', 0, '')]
    index = Math.min(index, doc.blocks.length - 1)
  })
  notify('已完成一键排版，可随时撤销')
}

function collectMatches(query) {
  if (!query) return []
  const q = query.toLowerCase()
  const hits = []
  if ((doc.title || '').toLowerCase().includes(q)) hits.push({ type: 'title', index: -1, key: 'title' })
  doc.blocks.forEach((b, i) => {
    if ((b.text || '').toLowerCase().includes(q)) hits.push({ type: 'block', index: i, key: 'text' })
    if ((b.other || '').toLowerCase().includes(q)) hits.push({ type: 'block', index: i, key: 'other' })
  })
  return hits
}

function updateFindStatus() {
  const q = $('findQuery')?.value || ''
  findState.query = q
  const hits = collectMatches(q)
  const info = $('findCount')
  if (!info) return hits
  if (!q) {
    info.textContent = '输入关键词检索全文'
  } else if (!hits.length) {
    info.textContent = '未找到匹配内容'
  } else {
    const pos = findState.cursor >= 0 && findState.cursor < hits.length ? findState.cursor + 1 : 0
    info.textContent = pos ? `第 ${pos} / ${hits.length} 处` : `找到 ${hits.length} 处`
  }
  return hits
}

function showFindReplace() {
  closeMenu()
  findState.cursor = -1
  showDialog(
    '查找与替换',
    '<div class="draft">' +
      '<label>查找内容<input id="findQuery" type="search" placeholder="输入要查找的词句" value="' +
      esc(findState.query) +
      '"></label>' +
      '<label>替换为<input id="replaceQuery" type="text" placeholder="留空表示删除匹配词"></label>' +
      '<div class="hint" id="findCount" role="status">输入关键词检索全文</div>' +
      '<div class="dialogActions">' +
      btn('findNext', 'search', '定位下一处', 'bubble') +
      btn('replaceOne', '', '替换当前', 'bubble') +
      btn('replaceAll', 'check', '全部替换', 'primary') +
      '</div></div>',
    'toolSheet',
  )
  $('findQuery').oninput = () => {
    findState.cursor = -1
    updateFindStatus()
  }
  $('findQuery').focus()
  updateFindStatus()
}

function focusHit(hit) {
  if (!hit) return
  if (hit.type === 'title') {
    selectTitle()
    $('paper').firstChild?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  } else {
    select(hit.index)
    document.querySelector('.block.selected')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

function findNext() {
  const hits = updateFindStatus()
  if (!hits.length) return notify('未找到匹配内容')
  findState.cursor = (findState.cursor + 1) % hits.length
  focusHit(hits[findState.cursor])
  updateFindStatus()
}

function replaceOnce() {
  const q = $('findQuery')?.value || ''
  const rep = $('replaceQuery')?.value ?? ''
  if (!q) return notify('请先输入查找内容')
  const hits = collectMatches(q)
  if (!hits.length) return notify('未找到可替换的内容')
  if (findState.cursor < 0 || findState.cursor >= hits.length) findState.cursor = 0
  const hit = hits[findState.cursor]
  const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  change(() => {
    if (hit.type === 'title') doc.title = doc.title.replace(rx, rep)
    else {
      const b = doc.blocks[hit.index]
      if (hit.key === 'text') reviseText(b, b.text.replace(rx, rep))
      else b.other = b.other.replace(rx, rep)
    }
  })
  const remain = updateFindStatus()
  if (remain.length) {
    findState.cursor = Math.min(findState.cursor, remain.length - 1)
    focusHit(remain[findState.cursor])
    updateFindStatus()
  }
  notify('已替换 1 处，可撤销')
}

function replaceAllMatches() {
  const q = $('findQuery')?.value || ''
  const rep = $('replaceQuery')?.value ?? ''
  if (!q) return notify('请先输入查找内容')
  const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  let count = 0
  const apply = (s) => {
    const m = s.match(rx)
    if (!m) return s
    count += m.length
    return s.replace(rx, rep)
  }
  const previewCount =
    ((doc.title || '').match(rx) || []).length +
    doc.blocks.reduce((sum, b) => sum + ((b.text || '').match(rx) || []).length + ((b.other || '').match(rx) || []).length, 0)
  if (!previewCount) return notify('未找到可替换的内容')
  change(() => {
    doc.title = apply(doc.title || '')
    for (const b of doc.blocks) {
      if (b.text) reviseText(b, apply(b.text))
      if (b.other) b.other = apply(b.other)
    }
  })
  findState.cursor = -1
  updateFindStatus()
  notify('已全部替换 ' + count + ' 处，可撤销')
}

function showOutline() {
  closeMenu()
  const s = articleStats()
  const titleWarn = s.titleLen > 64 ? ' danger' : ''
  const items = doc.blocks
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.kind === 'title')
  const tocHtml = items.length
    ? items
        .map(
          ({ b, i }, idx) =>
            '<button type="button" class="outlineItem ' +
            (i === index ? 'active' : '') +
            '" data-do="jump:' +
            i +
            '"><span class="outlineNum">' +
            esc(b.number || String(idx + 1).padStart(2, '0')) +
            '</span><span class="outlineText">' +
            esc((b.text || '未命名小节').trim()) +
            '</span></button>',
        )
        .join('')
    : '<p class="emptyOutline">本文暂未添加小节标题，可在左侧「标题」分类中插入。</p>'
  showDialog(
    '大纲与字数统计',
    '<div class="statsGrid">' +
      '<div class="statBox"><strong>' +
      s.words +
      '</strong><small>统计字数</small></div>' +
      '<div class="statBox"><strong>约 ' +
      s.minutes +
      ' 分钟</strong><small>预计阅读</small></div>' +
      '<div class="statBox"><strong>' +
      s.images +
      ' 张</strong><small>配图数量</small></div>' +
      '<div class="statBox"><strong class="' +
      titleWarn +
      '">' +
      s.titleLen +
      ' / 64</strong><small>标题字数</small></div>' +
      '</div>' +
      '<div class="settingsCard"><div class="cardTop"><div><strong>文章目录</strong><small>点击小节快速定位到画布对应位置</small></div></div>' +
      '<button type="button" class="outlineItem outlineTop" data-do="jump:-1"><span class="outlineNum">H1</span><span class="outlineText">' +
      esc(doc.title || '未命名文章') +
      '</span></button>' +
      '<div class="outlineList">' +
      tocHtml +
      '</div></div>',
    'toolSheet',
  )
}

function jumpBlock(targetIndex) {
  closeDialog()
  if (targetIndex < 0) {
    selectTitle()
    $('stage').scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  if (doc.blocks[targetIndex]) {
    select(targetIndex)
    document.querySelector('.block.selected')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

function copyBlockStyle() {
  const b = current()
  styleBrush = {
    size: b.size,
    leading: b.leading,
    spacing: b.spacing,
    align: b.align,
    bold: b.bold,
    italic: b.italic,
    under: b.under,
    space: b.space,
    color: b.color || '',
    kind: b.kind,
    variant: b.variant,
    skin: b.skin || '',
    ownAccent: !!b.ownAccent,
  }
  drawPanel()
  notify('已复制样式，选中其他组件点「刷样式」即可套用')
}

function applyBlockStyle() {
  if (!styleBrush) return copyBlockStyle()
  const brush = styleBrush
  change(() => {
    const b = current()
    for (const k of ['size', 'leading', 'spacing', 'align', 'bold', 'italic', 'under', 'space', 'color']) {
      b[k] = brush[k]
    }
    if (b.kind === brush.kind && !(b.kind === 'grid' && [2, 3].includes(b.variant))) {
      delete b.art
      b.variant = brush.variant
      if (brush.skin && bySkin.has(brush.skin)) {
        b.skin = brush.skin
        b.ownAccent = brush.ownAccent
      } else {
        delete b.skin
      }
    }
  })
  styleBrush = null
  drawPanel()
  notify('已套用样式，可撤销')
}

function docToMarkdown(d = doc) {
  const lines = []
  if (d.title?.trim()) lines.push('# ' + d.title.trim(), '')
  for (const b of d.blocks) {
    if (b.kind === 'title') {
      lines.push('## ' + (b.text || '').trim(), '')
    } else if (b.kind === 'quote') {
      const q = (b.text || '')
        .split('\n')
        .map((l) => '> ' + l)
        .join('\n')
      lines.push(q, '')
    } else if (b.kind === 'line') {
      lines.push('---', '')
    } else if (b.kind === 'image') {
      const cap = b.variant === 3 && b.text?.trim() ? b.text.trim() : '图片'
      lines.push('![' + cap + '](' + (b.src?.startsWith('data:') ? 'local-image.jpg' : b.src || '') + ')', '')
    } else if (b.kind === 'grid') {
      const parts = [b.text, b.other].map((s) => (s || '').trim()).filter(Boolean)
      if (parts.length) lines.push(parts.join('\n\n'), '')
    } else {
      let text = b.text || ''
      if (b.runs?.length) {
        let out = ''
        let pos = 0
        for (const [a, z, marks] of b.runs) {
          out += text.slice(pos, a)
          let seg = text.slice(a, z)
          if (marks.includes('codespan')) seg = '`' + seg + '`'
          if (marks.includes('strong')) seg = '**' + seg + '**'
          if (marks.includes('em')) seg = '*' + seg + '*'
          if (marks.includes('del')) seg = '~~' + seg + '~~'
          out += seg
          pos = z
        }
        text = out + text.slice(pos)
      }
      if (text.trim()) lines.push(text.trim(), '')
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

async function copyRichHtml() {
  closeMenu()
  const html = output(doc)
  const plain = docToMarkdown(doc)
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ])
      return notify('已复制排版内容，可直接粘贴到公众号后台')
    }
  } catch {
    // fallback below
  }
  try {
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;user-select:text'
    box.innerHTML = html
    document.body.append(box)
    const range = document.createRange()
    range.selectNodeContents(box)
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
    const ok = document.execCommand('copy')
    sel.removeAllRanges()
    box.remove()
    if (ok) return notify('已复制排版内容，可直接粘贴到公众号后台')
  } catch {
    // ignore
  }
  notify('当前环境不支持剪贴板写入，请使用同步公众号功能')
}

async function exportMarkdown() {
  closeMenu()
  const md = docToMarkdown(doc)
  const safeName = (doc.title || '未命名文章').replace(/[\\/:*?"<>|]/g, '').slice(0, 32) || 'yejian'
  let copied = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(md)
      copied = true
    }
  } catch {
    // ignore
  }
  showDialog(
    '导出 Markdown',
    '<div class="hint">' +
      (copied ? '已自动复制到剪贴板，也可直接下载或选中复制下方内容。' : '可下载 .md 文件或选中复制下方 Markdown 原文。') +
      '</div><textarea id="mdExportBox" readonly rows="12">' +
      esc(md) +
      '</textarea><div class="dialogActions">' +
      btn('copyExportMd', 'clipboard', '复制原文', 'bubble') +
      btn('downloadExportMd:' + encodeURIComponent(safeName), 'download', '下载 .md 文件', 'primary') +
      '</div>',
    'toolSheet',
  )
}

async function copyExportMd() {
  const text = $('mdExportBox')?.value || docToMarkdown(doc)
  try {
    await navigator.clipboard.writeText(text)
    notify('已复制 Markdown 原文')
  } catch {
    $('mdExportBox')?.select()
    document.execCommand('copy')
    notify('已复制 Markdown 原文')
  }
}

function downloadExportMd(encodedName) {
  const md = $('mdExportBox')?.value || docToMarkdown(doc)
  const name = decodeURIComponent(encodedName || 'yejian') + '.md'
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  notify('已导出 ' + name)
}

async function duplicateDoc(id) {
  if (dirty) flushDraft()
  const src = await request(dbStore().get(id))
  if (!src) return
  const copy = clone(src)
  copy.id = uid()
  copy.title = (src.title || '未命名文章') + '（副本）'
  copy.updated = Date.now()
  copy.blocks = copy.blocks.map((b) => ({ ...b, id: uid() }))
  await request(dbStore('readwrite').put(copy))
  await docs()
  notify('已复制文章副本')
}
