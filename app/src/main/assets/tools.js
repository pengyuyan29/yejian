'use strict'
// 写作与排版效率工具：字数统计、大纲目录、一键排版洗版、查找替换、格式刷、复制富文本与导出 Markdown。
let styleBrush = null
let findState = { query: '', cursor: -1 }

function articleStats(d = doc) {
  if (!d) return { chars: 0, words: 0, images: 0, titles: 0, minutes: 1, titleLen: 0 }
  const texts = [
    d.title,
    ...d.blocks.flatMap((b) => (b.rows ? b.rows.flat() : [b.text, b.other])),
  ].join('\n')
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

let quickFmt = null

function defaultQuickFmt() {
  return {
    scheme: '',
    titleStyle: 'keep',
    titleAlign: 'keep',
    imageStyle: 'keep',
    imageWidth: 'keep',
    imageRadius: 'keep',
    textStyle: 'keep',
    textPreset: 'standard',
    textAlign: 'keep',
    quoteStyle: 'keep',
    lineStyle: 'keep',
    tableStyle: 'keep',
    pangu: true,
    clean: true,
    renumber: true,
    unifyColor: false,
  }
}

const quickFmtSchemes = {
  minimal: {
    name: '简约公众号',
    desc: '左侧色条标题 · 圆角图片 · 标准阅读',
    patch: {
      scheme: 'minimal',
      titleStyle: '1',
      titleAlign: 'left',
      imageStyle: '1',
      imageWidth: '100',
      imageRadius: '16',
      textStyle: '0',
      textPreset: 'standard',
      textAlign: 'left',
      quoteStyle: '1',
      lineStyle: '1',
      tableStyle: '0',
      pangu: true,
      clean: true,
      renumber: true,
    },
  },
  editorial: {
    name: '书卷首行缩进',
    desc: '居中短线标题 · 相框图片 · 舒朗缩进正文',
    patch: {
      scheme: 'editorial',
      titleStyle: '3',
      titleAlign: 'center',
      imageStyle: '2',
      imageWidth: '92',
      imageRadius: '0',
      textStyle: '1',
      textPreset: 'magazine',
      textAlign: 'left',
      quoteStyle: '2',
      lineStyle: '0',
      tableStyle: '3',
      pangu: true,
      clean: true,
      renumber: true,
    },
  },
  compact: {
    name: '干货清单风',
    desc: '序号标题 · 圆角图片 · 紧凑正文',
    patch: {
      scheme: 'compact',
      titleStyle: '0',
      titleAlign: 'left',
      imageStyle: '1',
      imageWidth: '100',
      imageRadius: '10',
      textStyle: '0',
      textPreset: 'compact',
      textAlign: 'left',
      quoteStyle: '0',
      lineStyle: '2',
      tableStyle: '1',
      pangu: true,
      clean: true,
      renumber: true,
    },
  },
  keepAll: {
    name: '全部保持不变',
    desc: '仅按需单项勾选',
    patch: {
      scheme: 'keepAll',
      titleStyle: 'keep',
      titleAlign: 'keep',
      imageStyle: 'keep',
      imageWidth: 'keep',
      imageRadius: 'keep',
      textStyle: 'keep',
      textPreset: 'keep',
      textAlign: 'keep',
      quoteStyle: 'keep',
      lineStyle: 'keep',
      tableStyle: 'keep',
      pangu: false,
      clean: false,
      renumber: false,
      unifyColor: false,
    },
  },
}

function setQuickFmtScheme(id) {
  if (!quickFmt) quickFmt = defaultQuickFmt()
  const s = quickFmtSchemes[id]
  if (!s) return
  Object.assign(quickFmt, s.patch)
  renderFormatTool()
}

function setQuickFmtField(field, value) {
  if (!quickFmt) quickFmt = defaultQuickFmt()
  quickFmt[field] = value
  quickFmt.scheme = ''
  renderFormatTool()
}

function toggleQuickFmtFlag(field) {
  if (!quickFmt) quickFmt = defaultQuickFmt()
  quickFmt[field] = !quickFmt[field]
  quickFmt.scheme = ''
  renderFormatTool()
}

function qfChips(field, options, currentVal) {
  return (
    '<div class="qfChipRow">' +
    options
      .map(
        ([val, label]) =>
          '<button type="button" class="qfChip ' +
          (String(currentVal) === String(val) ? 'active' : '') +
          '" data-do="qfSet:' +
          field +
          ':' +
          esc(val) +
          '">' +
          esc(label) +
          '</button>',
      )
      .join('') +
    '</div>'
  )
}

function showFormatTool() {
  closeMenu()
  quickFmt = defaultQuickFmt()
  renderFormatTool()
}

function renderFormatTool() {
  const st = quickFmt || (quickFmt = defaultQuickFmt())
  const cnt = {
    title: doc.blocks.filter((b) => b.kind === 'title').length,
    image: doc.blocks.filter((b) => b.kind === 'image').length,
    text: doc.blocks.filter((b) => b.kind === 'text').length,
    quote: doc.blocks.filter((b) => b.kind === 'quote').length,
    line: doc.blocks.filter((b) => b.kind === 'line').length,
    table: doc.blocks.filter((b) => b.kind === 'table').length,
  }
  const schemeBtns = Object.entries(quickFmtSchemes)
    .map(
      ([id, s]) =>
        '<button type="button" class="qfSchemeBtn ' +
        (st.scheme === id ? 'active' : '') +
        '" data-do="qfPreset:' +
        id +
        '"><strong>' +
        esc(s.name) +
        '</strong><small>' +
        esc(s.desc) +
        '</small></button>',
    )
    .join('')

  const summaryParts = []
  if (st.titleStyle !== 'keep' || st.titleAlign !== 'keep') summaryParts.push('标题样式')
  if (st.imageStyle !== 'keep' || st.imageWidth !== 'keep' || st.imageRadius !== 'keep') summaryParts.push('图片样式')
  if (st.textStyle !== 'keep' || st.textPreset !== 'keep' || st.textAlign !== 'keep') summaryParts.push('正文与缩进')
  if (st.quoteStyle !== 'keep') summaryParts.push('引用样式')
  if (st.lineStyle !== 'keep') summaryParts.push('分隔线')
  if (st.tableStyle !== 'keep') summaryParts.push('表格样式')
  if (st.pangu || st.clean || st.renumber || st.unifyColor) summaryParts.push('文本洗版')
  const summaryText = summaryParts.length
    ? '即将刷入：' + summaryParts.join(' · ')
    : '尚未选择要调整的项，请先点选上方样式或方案'

  showDialog(
    '快速排版 <small>一键刷全文格式</small>',
    '<div class="qfSchemeGrid">' +
      schemeBtns +
      '</div>' +
      '<div class="qfGrid">' +
      // 1. 标题样式
      '<div class="qfCard">' +
      '<div class="qfCardHead"><strong>标题样式</strong><small>全文 ' +
      cnt.title +
      ' 处</small></div>' +
      qfChips(
        'titleStyle',
        [['keep', '保持不变'], ...variants.title.map((n, i) => [String(i), n])],
        st.titleStyle,
      ) +
      '<div class="qfSubRow"><span>对齐</span>' +
      qfChips(
        'titleAlign',
        [
          ['keep', '保持'],
          ['left', '左对齐'],
          ['center', '居中'],
        ],
        st.titleAlign,
      ) +
      '</div></div>' +
      // 2. 图片样式
      '<div class="qfCard">' +
      '<div class="qfCardHead"><strong>图片样式</strong><small>全文 ' +
      cnt.image +
      ' 张</small></div>' +
      qfChips(
        'imageStyle',
        [['keep', '保持不变'], ...variants.image.map((n, i) => [String(i), n])],
        st.imageStyle,
      ) +
      '<div class="qfSubRow"><span>宽度</span>' +
      qfChips(
        'imageWidth',
        [
          ['keep', '保持'],
          ['100', '100%'],
          ['92', '92%'],
          ['85', '85%'],
        ],
        st.imageWidth,
      ) +
      '</div>' +
      '<div class="qfSubRow"><span>圆角</span>' +
      qfChips(
        'imageRadius',
        [
          ['keep', '保持'],
          ['0', '直角'],
          ['10', '10px'],
          ['16', '16px'],
        ],
        st.imageRadius,
      ) +
      '</div></div>' +
      // 3. 正文版式与缩进
      '<div class="qfCard qfSpan2">' +
      '<div class="qfCardHead"><strong>正文版式与首行缩进</strong><small>全文 ' +
      cnt.text +
      ' 段</small></div>' +
      '<div class="qfSubRow"><span>段落样式</span>' +
      qfChips(
        'textStyle',
        [
          ['keep', '保持不变'],
          ['0', '普通正文（不缩进）'],
          ['1', '首行缩进两字'],
          ['2', '柔色底纹'],
          ['3', '边框正文'],
        ],
        st.textStyle,
      ) +
      '</div>' +
      '<div class="qfSubRow"><span>字号行距</span>' +
      qfChips(
        'textPreset',
        [
          ['keep', '保持不变'],
          ['standard', '标准阅读 15px'],
          ['magazine', '舒朗杂志 16px'],
          ['compact', '紧凑干货 14px'],
        ],
        st.textPreset,
      ) +
      '</div>' +
      '<div class="qfSubRow"><span>对齐</span>' +
      qfChips(
        'textAlign',
        [
          ['keep', '保持'],
          ['left', '左对齐'],
          ['center', '居中'],
        ],
        st.textAlign,
      ) +
      '</div></div>' +
      // 4. 引用、分隔线与表格
      '<div class="qfCard qfSpan2">' +
      '<div class="qfCardHead"><strong>引用 · 分隔线' +
      (cnt.table ? ' · 表格' : '') +
      '</strong><small>全文 ' +
      (cnt.quote + cnt.line + cnt.table) +
      ' 处</small></div>' +
      '<div class="qfSubRow"><span>引用</span>' +
      qfChips(
        'quoteStyle',
        [['keep', '保持不变'], ...variants.quote.map((n, i) => [String(i), n])],
        st.quoteStyle,
      ) +
      '</div>' +
      '<div class="qfSubRow"><span>分隔</span>' +
      qfChips(
        'lineStyle',
        [['keep', '保持不变'], ...variants.line.map((n, i) => [String(i), n])],
        st.lineStyle,
      ) +
      '</div>' +
      (cnt.table
        ? '<div class="qfSubRow"><span>表格</span>' +
          qfChips(
            'tableStyle',
            [['keep', '保持不变'], ...variants.table.map((n, i) => [String(i), n])],
            st.tableStyle,
          ) +
          '</div>'
        : '') +
      '</div>' +
      // 5. 洗版选项
      '<div class="qfCard qfSpan2">' +
      '<div class="qfCardHead"><strong>智能洗版与统一</strong><small>可叠加勾选</small></div>' +
      '<div class="qfToggleGrid">' +
      [
        ['pangu', '中英文自动加空格'],
        ['clean', '清理多余空行与首尾空格'],
        ['renumber', '自动重排小节序号 (01, 02…)'],
        ['unifyColor', '清除单块文字色，统一跟随全文配色'],
      ]
        .map(
          ([k, label]) =>
            '<button type="button" class="qfToggle ' +
            (st[k] ? 'on' : '') +
            '" data-do="qfToggle:' +
            k +
            '"><i>' +
            (st[k] ? icon('check') : '') +
            '</i><span>' +
            label +
            '</span></button>',
        )
        .join('') +
      '</div></div>' +
      '</div>',
    'quickFmtSheet',
  )
  $('dialog').insertAdjacentHTML(
    'beforeend',
    '<div class="qfFooter">' +
      '<div class="qfSummary">' +
      esc(summaryText) +
      '</div><div class="qfFooterBtns">' +
      btn('close', '', '取消', 'bubble') +
      btn('runFormat', 'wand', '一键应用到全文', 'primary') +
      '</div></div>',
  )
}

function runAutoFormat() {
  const st = quickFmt || defaultQuickFmt()
  const presetMap = {
    standard: { size: 15, leading: 1.85, spacing: 1, space: 18 },
    magazine: { size: 16, leading: 2, spacing: 1.5, space: 22 },
    compact: { size: 14, leading: 1.7, spacing: 0.5, space: 14 },
  }
  const cfg = presetMap[st.textPreset] || null
  closeDialog()
  let touched = { title: 0, image: 0, text: 0, other: 0 }
  change(() => {
    if (st.pangu) doc.title = panguText(doc.title)
    if (st.clean) doc.title = doc.title.replace(/\s+/g, ' ').trim()
    let seq = 0
    const nextBlocks = []
    for (const b of doc.blocks) {
      if (st.clean) {
        if (b.text) reviseText(b, cleanText(b.text))
        if (b.other) b.other = cleanText(b.other)
        if (b.kind === 'text' && !b.text && !b.art && !b.skin) continue
      }
      if (st.pangu) {
        if (b.text) reviseText(b, panguText(b.text))
        if (b.other) b.other = panguText(b.other)
        if (b.rows) b.rows = b.rows.map((r) => r.map((cell) => panguText(cell)))
      }
      if (st.unifyColor) {
        b.color = ''
        b.ownAccent = false
      }
      if (b.kind === 'title') {
        if (st.renumber) b.number = String(++seq).padStart(2, '0')
        if (st.titleStyle !== 'keep') {
          const v = Number(st.titleStyle)
          delete b.art
          delete b.skin
          b.variant = v
          b.align = block('title', v).align
          touched.title++
        }
        if (st.titleAlign !== 'keep') {
          b.align = st.titleAlign
          if (st.titleStyle === 'keep') touched.title++
        }
      } else if (b.kind === 'image') {
        let changedImg = false
        if (st.imageStyle !== 'keep') {
          const v = Number(st.imageStyle)
          delete b.art
          b.variant = v
          b.radius = v === 1 ? 16 : v === 3 ? 10 : 0
          if (v === 3 && !b.text) b.text = '双击添加图片说明'
          changedImg = true
        }
        if (st.imageWidth !== 'keep') {
          b.width = Number(st.imageWidth)
          changedImg = true
        }
        if (st.imageRadius !== 'keep') {
          b.radius = Number(st.imageRadius)
          changedImg = true
        }
        if (changedImg) touched.image++
      } else if (b.kind === 'text') {
        let changedText = false
        if (cfg) {
          b.size = cfg.size
          b.leading = cfg.leading
          b.spacing = cfg.spacing
          b.space = cfg.space
          changedText = true
        }
        if (st.textStyle !== 'keep') {
          delete b.art
          delete b.skin
          b.variant = Number(st.textStyle)
          changedText = true
        }
        if (st.textAlign !== 'keep') {
          b.align = st.textAlign
          changedText = true
        }
        if (changedText) touched.text++
      } else if (b.kind === 'quote' && st.quoteStyle !== 'keep') {
        const v = Number(st.quoteStyle)
        delete b.art
        delete b.skin
        b.variant = v
        b.align = block('quote', v).align
        touched.other++
      } else if (b.kind === 'line' && st.lineStyle !== 'keep') {
        delete b.art
        delete b.skin
        b.variant = Number(st.lineStyle)
        touched.other++
      } else if (b.kind === 'table' && st.tableStyle !== 'keep') {
        b.variant = Number(st.tableStyle)
        touched.other++
      }
      nextBlocks.push(b)
    }
    doc.blocks = nextBlocks.length ? nextBlocks : [block('text', 0, '')]
    index = Math.min(index, doc.blocks.length - 1)
  })
  const bits = []
  if (touched.title) bits.push(touched.title + ' 个标题')
  if (touched.image) bits.push(touched.image + ' 张图片')
  if (touched.text) bits.push(touched.text + ' 段正文')
  if (touched.other) bits.push(touched.other + ' 处其他组件')
  notify(bits.length ? '已刷全文格式（' + bits.join('、') + '），可随时撤销' : '已完成一键排版，可随时撤销')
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
    } else if (b.kind === 'table' && Array.isArray(b.rows) && b.rows.length) {
      const clean = (s) => String(s || '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|')
      const head = '| ' + b.rows[0].map(clean).join(' | ') + ' |'
      const sep = '| ' + b.rows[0].map(() => '---').join(' | ') + ' |'
      const bodyRows = b.rows.slice(1).map((r) => '| ' + r.map(clean).join(' | ') + ' |')
      lines.push(head, sep, ...bodyRows, '')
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

// 自由调色盘与色系管理（零原生 <input type="color"> 系统白框）
let studioHsv = { h: 213, s: 0.7, v: 0.58 }
function hexToRgb(hex) {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i)
  if (!m) return null
  const n = parseInt(m[1], 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}
function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0'))
      .join('')
  )
}
function rgbToHsv(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h = h * 60
    if (h < 0) h += 360
  }
  return { h, s: max ? d / max : 0, v: max }
}
function hsvToRgb(h, s, v) {
  const c = v * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = v - c
  let r = 0,
    g = 0,
    b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) }
}
function studioHex() {
  const { r, g, b } = hsvToRgb(studioHsv.h, studioHsv.s, studioHsv.v)
  return rgbToHex(r, g, b)
}
function setColorScheme(id) {
  localStorage.colorScheme = id
  if ($('paper').querySelector('.articleTitle.selected')) selectTitle()
  else drawPanel()
}
function pinFavoriteColor(hex) {
  const clean = String(hex || '').toLowerCase()
  if (!/^#[0-9a-f]{6}$/.test(clean)) return
  const next = [clean, ...getFavColors().filter((x) => x.toLowerCase() !== clean)].slice(0, 6)
  localStorage.favColors = JSON.stringify(next)
  localStorage.colorScheme = 'custom'
  if ($('paper').querySelector('.articleTitle.selected')) selectTitle()
  else drawPanel()
  notify('已加入我的常用色，并同步到右侧配色栏')
}
function syncStudioVisual() {
  const pad = $('svPad')
  if (!pad) return
  const hex = studioHex()
  const { r, g, b } = hsvToRgb(studioHsv.h, studioHsv.s, studioHsv.v)
  pad.style.background = `hsl(${studioHsv.h} 100% 50%)`
  const knob = $('svKnob')
  knob.style.left = Math.round(studioHsv.s * 1000) / 10 + '%'
  knob.style.top = Math.round((1 - studioHsv.v) * 1000) / 10 + '%'
  knob.style.background = hex
  const hueSlider = $('hueSlider')
  if (hueSlider) hueSlider.value = String(Math.round(studioHsv.h))
  const preview = $('studioSwatch')
  if (preview) preview.style.background = hex
  const hexInput = $('studioHexInput')
  if (hexInput && document.activeElement !== hexInput) hexInput.value = hex.toUpperCase()
  const rgbEl = $('studioRgb')
  if (rgbEl) rgbEl.textContent = `RGB ${r}, ${g}, ${b}`
}
function pickStudioColor(hex) {
  const rgb = hexToRgb(hex)
  if (!rgb) return
  studioHsv = rgbToHsv(rgb.r, rgb.g, rgb.b)
  syncStudioVisual()
}
function showColorStudio(initialHex = '') {
  closeMenu()
  const start = initialHex || doc.theme || '#2d5b94'
  const rgb = hexToRgb(start) || { r: 45, g: 91, b: 148 }
  studioHsv = rgbToHsv(rgb.r, rgb.g, rgb.b)
  const allGroups = [
    ...colorSchemes,
    { id: 'custom', name: '常用色', colors: getFavColors(), names: getFavColors().map(() => '常用色') },
  ]
  const activeId = getColorSchemeId()
  showDialog(
    '调色盘与色系',
    '<div class="studioTop">' +
      '<div id="svPad" class="svPad"><div class="svWhite"></div><div class="svBlack"></div><span id="svKnob" class="svKnob"></span></div>' +
      '<div class="hueWrap"><span>色相</span><input type="range" id="hueSlider" class="hueSlider" min="0" max="359" value="' +
      Math.round(studioHsv.h) +
      '"></div>' +
      '<div class="studioReadout">' +
      '<span id="studioSwatch" class="studioSwatch"></span>' +
      '<input id="studioHexInput" class="studioHex" maxlength="7" spellcheck="false" aria-label="HEX 色值" value="' +
      esc(start.toUpperCase()) +
      '">' +
      '<small id="studioRgb"></small>' +
      btn('pinStudioColor', 'add', '存为常用色', 'bubble studioPin') +
      '</div></div>' +
      '<div class="settingsCard studioSchemes">' +
      '<div class="cardTop"><div><strong>精选色系</strong><small>点击色系名称同步到右侧栏，点色块载入调色盘</small></div></div>' +
      allGroups
        .map(
          (g) =>
            '<div class="schemeRow ' +
            (g.id === activeId ? 'active' : '') +
            '"><button type="button" class="schemePick" data-do="setScheme:' +
            g.id +
            '"><span>' +
            esc(g.name) +
            '</span>' +
            (g.id === activeId ? icon('check') : '') +
            '</button><div class="schemeDots">' +
            g.colors
              .map(
                (c, i) =>
                  '<button type="button" class="schemeDot" title="' +
                  esc(g.names[i] || c) +
                  '" data-do="studioPick:' +
                  c +
                  '" style="background:' +
                  c +
                  '"></button>',
              )
              .join('') +
            '</div></div>',
        )
        .join('') +
      '</div>' +
      '<div class="dialogActions">' +
      btn('applyStudioBlock', '', '设为当前块文字色', 'bubble') +
      btn('applyStudioTheme', 'check', '设为全文配色', 'primary') +
      '</div>',
    'colorStudio',
  )
  const pad = $('svPad')
  const moveAt = (e) => {
    const rect = pad.getBoundingClientRect()
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    studioHsv.s = x
    studioHsv.v = 1 - y
    syncStudioVisual()
  }
  pad.addEventListener('pointerdown', (e) => {
    pad.setPointerCapture(e.pointerId)
    moveAt(e)
  })
  pad.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType !== 'mouse') {
      if (pad.hasPointerCapture(e.pointerId)) moveAt(e)
    }
  })
  $('hueSlider').addEventListener('input', (e) => {
    studioHsv.h = Number(e.target.value)
    syncStudioVisual()
  })
  $('studioHexInput').addEventListener('input', (e) => {
    const rgbVal = hexToRgb(e.target.value)
    if (rgbVal) {
      studioHsv = rgbToHsv(rgbVal.r, rgbVal.g, rgbVal.b)
      syncStudioVisual()
    }
  })
  syncStudioVisual()
}

