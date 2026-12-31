'use strict'
// 写作与排版效率工具：字数统计、大纲目录、一键排版洗版、查找替换、格式刷、复制富文本与导出 Markdown。
let styleBrush = null
let findState = { query: '', cursor: -1, scope: 'all' }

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
    paperStyle: 'keep',
    titleStyle: 'keep',
    titleAlign: 'keep',
    textStyle: 'keep',
    textPreset: 'standard',
    textIndent: 'keep',
    textAlign: 'keep',
    imageStyle: 'keep',
    imageWidth: 'keep',
    imageRadius: 'keep',
    quoteStyle: 'keep',
    lineStyle: 'keep',
    tableStyle: 'keep',
    pangu: true,
    clean: true,
    renumber: true,
    unifyColor: false,
  }
}

function findEditionIndex(motif) {
  return editions.findIndex((e) => e.motif === motif)
}

function getQuickFmtSchemes() {
  const partyIdx = findEditionIndex('party')
  const inkIdx = findEditionIndex('ink')
  const mixTitle = partyIdx >= 0 ? 'art:' + partyIdx + '-badge' : inkIdx >= 0 ? 'art:' + inkIdx + '-badge' : 'base:0'
  const mixImg = partyIdx >= 0 ? 'art:' + partyIdx + '-frame' : inkIdx >= 0 ? 'art:' + inkIdx + '-frame' : 'base:1'
  const mixQuote = partyIdx >= 0 ? 'art:' + partyIdx + '-quote' : 'base:1'
  const mixLine = partyIdx >= 0 ? 'art:' + partyIdx + '-scene' : 'base:0'
  return {
    minimal: {
      name: '简约公众号',
      desc: '色条标题 · 圆角图 · 标准正文',
      patch: {
        scheme: 'minimal',
        paperStyle: 'clear',
        titleStyle: 'base:1',
        titleAlign: 'left',
        textStyle: 'base:0',
        textPreset: 'standard',
        textIndent: 'off',
        textAlign: 'left',
        imageStyle: 'base:1',
        imageWidth: '100',
        imageRadius: '16',
        quoteStyle: 'base:1',
        lineStyle: 'base:1',
        tableStyle: 'base:0',
        pangu: true,
        clean: true,
        renumber: true,
      },
    },
    editorial: {
      name: '书卷首行缩进',
      desc: '纸上散文皮肤 · 相框图 · 缩进',
      patch: {
        scheme: 'editorial',
        paperStyle: bySkin.has('literary') ? 'tplSkin:literary' : 'keep',
        titleStyle: bySkin.has('literary') ? 'skin:literary' : 'base:3',
        titleAlign: 'center',
        textStyle: bySkin.has('literary') ? 'skin:literary' : 'base:1',
        textPreset: 'magazine',
        textIndent: 'on',
        textAlign: 'left',
        imageStyle: 'base:2',
        imageWidth: '92',
        imageRadius: '0',
        quoteStyle: bySkin.has('literary') ? 'skin:literary' : 'base:2',
        lineStyle: 'base:0',
        tableStyle: 'base:3',
        pangu: true,
        clean: true,
        renumber: true,
      },
    },
    ceremonyMix: {
      name: '插画混搭风',
      desc: (partyIdx >= 0 ? '红心向党' : '专题插画') + '标题/相框 + 清爽正文',
      patch: {
        scheme: 'ceremonyMix',
        paperStyle: partyIdx >= 0 ? 'artColor:party' : 'keep',
        titleStyle: mixTitle,
        titleAlign: 'keep',
        textStyle: 'base:0',
        textPreset: 'standard',
        textIndent: 'on',
        textAlign: 'left',
        imageStyle: mixImg,
        imageWidth: '100',
        imageRadius: 'keep',
        quoteStyle: mixQuote,
        lineStyle: mixLine,
        tableStyle: 'base:0',
        pangu: true,
        clean: true,
        renumber: true,
      },
    },
    keepAll: {
      name: '全部保持不变',
      desc: '仅按需单项下拉混搭',
      patch: {
        scheme: 'keepAll',
        paperStyle: 'keep',
        titleStyle: 'keep',
        titleAlign: 'keep',
        textStyle: 'keep',
        textPreset: 'keep',
        textIndent: 'keep',
        textAlign: 'keep',
        imageStyle: 'keep',
        imageWidth: 'keep',
        imageRadius: 'keep',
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
}

function qfOptionsFor(field) {
  if (field === 'paperStyle') {
    return [
      {
        group: '通用',
        items: [
          { value: 'keep', label: '保持不变', badge: '', dot: '' },
          { value: 'clear', label: '纯白清爽底色', badge: '默认', dot: '#ffffff' },
        ],
      },
      {
        group: '专题插画配色 · ' + editions.length,
        items: editions.map((t) => ({ value: 'artColor:' + t.motif, label: t.name + ' 配色', badge: '插画', dot: t.ink })),
      },
      {
        group: '经典原创配色 · ' + themes.length,
        items: themes.map(([name, , color], i) => ({
          value: 'baseTheme:' + i,
          label: name,
          badge: '原创',
          dot: color,
        })),
      },
      {
        group: '主题模板底色与配色 · ' + catalog.length,
        items: catalog.map((t) => ({ value: 'tplSkin:' + t.id, label: t.name, badge: t.group, dot: t.primary })),
      },
    ]
  }
  const kindMap = {
    titleStyle: { kind: 'title', artTypes: ['badge', 'hero'] },
    textStyle: { kind: 'text', artTypes: ['body'] },
    imageStyle: { kind: 'image', artTypes: ['frame'] },
    quoteStyle: { kind: 'quote', artTypes: ['quote'] },
    lineStyle: { kind: 'line', artTypes: ['scene', 'end'] },
    tableStyle: { kind: 'table', artTypes: [] },
  }
  if (kindMap[field]) {
    const { kind, artTypes } = kindMap[field]
    const groups = [
      { group: '默认', items: [{ value: 'keep', label: '保持不变', badge: '', dot: '' }] },
      {
        group: '基础' + kindLabel(kind) + ' · ' + (variants[kind]?.length || 0),
        items: (variants[kind] || []).map((name, i) => ({ value: 'base:' + i, label: name, badge: '基础', dot: '' })),
      },
    ]
    if (skins[kind]?.length) {
      groups.push({
        group: '主题模板皮肤 · ' + skins[kind].length,
        items: skins[kind].map((t) => ({ value: 'skin:' + t.id, label: t.name, badge: '皮肤', dot: t.primary })),
      })
    }
    if (artTypes.length) {
      const artItems = []
      for (const type of artTypes) {
        editions.forEach((t, i) => {
          artItems.push({
            value: 'art:' + i + '-' + type,
            label: t.name + ' · ' + artLabels[type],
            badge: '插画',
            dot: t.ink,
          })
        })
      }
      groups.push({ group: '专题插画组件 · ' + artItems.length, items: artItems })
    }
    return groups
  }
  const simple = {
    titleAlign: [
      ['keep', '保持不变'],
      ['left', '左对齐'],
      ['center', '居中对齐'],
    ],
    textPreset: [
      ['keep', '保持不变'],
      ['standard', '标准阅读 (15px · 1.85)'],
      ['magazine', '舒朗杂志 (16px · 2.0)'],
      ['compact', '紧凑干货 (14px · 1.7)'],
    ],
    textIndent: [
      ['keep', '随样式默认'],
      ['on', '首行缩进两字'],
      ['off', '取消首行缩进'],
    ],
    textAlign: [
      ['keep', '保持不变'],
      ['left', '左对齐'],
      ['center', '居中对齐'],
    ],
    imageWidth: [
      ['keep', '保持不变'],
      ['100', '100% 通栏'],
      ['92', '92% 留边'],
      ['85', '85% 居中'],
    ],
    imageRadius: [
      ['keep', '保持不变'],
      ['0', '直角 0px'],
      ['10', '微圆角 10px'],
      ['16', '大圆角 16px'],
    ],
  }[field]
  return [
    {
      group: '',
      items: (simple || []).map(([value, label]) => ({ value, label, badge: '', dot: '' })),
    },
  ]
}

function qfDescribeValue(field, val) {
  for (const g of qfOptionsFor(field)) {
    const found = g.items.find((it) => String(it.value) === String(val))
    if (found) return found
  }
  return { value: 'keep', label: '保持不变', badge: '', dot: '' }
}

function qfTotalCount(field) {
  return qfOptionsFor(field).reduce((n, g) => n + g.items.length, 0) - 1
}

function openQuickFmtMenu(field, anchor) {
  const st = quickFmt || (quickFmt = defaultQuickFmt())
  const cur = String(st[field] ?? 'keep')
  const groups = qfOptionsFor(field)
  const body = groups
    .map(
      (g) =>
        (g.group ? '<div class="menuGroup">' + esc(g.group) + '</div>' : '') +
        g.items
          .map((it) => {
            const on = String(it.value) === cur
            return (
              '<button type="button" role="option" aria-selected="' +
              on +
              '" class="menuItem ' +
              (on ? 'active' : '') +
              '" data-do="qfPick:' +
              field +
              ':' +
              esc(it.value) +
              '">' +
              (it.dot ? '<i class="menuDot" style="background:' + esc(it.dot) + '"></i>' : '') +
              '<span>' +
              esc(it.label) +
              '</span>' +
              (it.badge ? '<small class="menuHint">' + esc(it.badge) + '</small>' : '') +
              (on ? icon('check') : '') +
              '</button>'
            )
          })
          .join(''),
    )
    .join('')
  openMenu(anchor, {
    body,
    minWidth: Math.max(220, Math.round(anchor.getBoundingClientRect().width)),
    offsetY: 6,
  })
}

function qfDropButton(field, val, compact = false, showCount = false) {
  const info = qfDescribeValue(field, val)
  const changed = String(val) !== 'keep'
  const total = showCount ? qfTotalCount(field) : 0
  return (
    '<button type="button" class="pickerBtn qfDropBtn ' +
    (compact ? 'compact ' : '') +
    (changed ? 'qfPicked' : '') +
    '" data-do="openQfMenu:' +
    field +
    '" aria-haspopup="listbox" aria-expanded="false">' +
    '<span class="pickerMain">' +
    (info.dot ? '<i class="menuDot" style="background:' + esc(info.dot) + '"></i>' : '') +
    (info.badge ? '<span class="pickerBadge">' + esc(info.badge) + '</span>' : '') +
    '<span class="pickerLabel">' +
    esc(info.label) +
    '</span></span><span class="pickerMeta">' +
    (total > 0 ? '<small>' + total + ' 款</small>' : '') +
    icon('down') +
    '</span></button>'
  )
}

function setQuickFmtScheme(id) {
  if (!quickFmt) quickFmt = defaultQuickFmt()
  const s = getQuickFmtSchemes()[id]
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

function showFormatTool() {
  closeMenu()
  quickFmt = defaultQuickFmt()
  renderFormatTool()
}

function renderFormatTool() {
  const st = quickFmt || (quickFmt = defaultQuickFmt())
  const schemes = getQuickFmtSchemes()
  const cnt = {
    title: doc.blocks.filter((b) => b.kind === 'title').length,
    image: doc.blocks.filter((b) => b.kind === 'image').length,
    text: doc.blocks.filter((b) => b.kind === 'text').length,
    quote: doc.blocks.filter((b) => b.kind === 'quote').length,
    line: doc.blocks.filter((b) => b.kind === 'line').length,
    table: doc.blocks.filter((b) => b.kind === 'table').length,
  }
  const schemeBtns = Object.entries(schemes)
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
  if (st.paperStyle !== 'keep') summaryParts.push('模板底色')
  if (st.titleStyle !== 'keep' || st.titleAlign !== 'keep') summaryParts.push('标题')
  if (st.textStyle !== 'keep' || st.textPreset !== 'keep' || st.textIndent !== 'keep' || st.textAlign !== 'keep')
    summaryParts.push('正文与缩进')
  if (st.imageStyle !== 'keep' || st.imageWidth !== 'keep' || st.imageRadius !== 'keep') summaryParts.push('图片')
  if (st.quoteStyle !== 'keep') summaryParts.push('引用')
  if (st.lineStyle !== 'keep') summaryParts.push('分隔线')
  if (st.tableStyle !== 'keep') summaryParts.push('表格')
  if (st.pangu || st.clean || st.renumber || st.unifyColor) summaryParts.push('智能洗版')
  const summaryText = summaryParts.length
    ? '即将混搭刷入：' + summaryParts.join(' · ')
    : '尚未选择要修改的样式，请从上方下拉选择'

  showDialog(
    '快速排版 <small>自由混搭 · 一键刷全文</small>',
    '<div class="qfSchemeGrid">' +
      schemeBtns +
      '</div>' +
      '<div class="qfForm">' +
      // 1. 模板底色与全文配色
      '<div class="qfCard">' +
      '<div class="qfRow"><div class="qfFieldLabel"><strong>全文底色与配色</strong><small>模板基底</small></div>' +
      '<div class="qfFieldCtrl">' +
      qfDropButton('paperStyle', st.paperStyle, false, true) +
      '</div></div>' +
      '</div>' +
      // 2. 标题样式混搭
      '<div class="qfCard">' +
      '<div class="qfRow"><div class="qfFieldLabel"><strong>小节标题样式</strong><small>全文 ' +
      cnt.title +
      ' 处</small></div>' +
      '<div class="qfFieldCtrl qfSplitMain">' +
      qfDropButton('titleStyle', st.titleStyle, false, true) +
      qfDropButton('titleAlign', st.titleAlign, true, false) +
      '</div></div>' +
      '</div>' +
      // 3. 正文样式、字号行距与缩进混搭
      '<div class="qfCard">' +
      '<div class="qfRow"><div class="qfFieldLabel"><strong>正文段落样式</strong><small>全文 ' +
      cnt.text +
      ' 段</small></div>' +
      '<div class="qfFieldCtrl">' +
      qfDropButton('textStyle', st.textStyle, false, true) +
      '</div></div>' +
      '<div class="qfMiniRow">' +
      '<div class="qfMiniItem"><span>字号行距</span>' +
      qfDropButton('textPreset', st.textPreset, true, false) +
      '</div>' +
      '<div class="qfMiniItem"><span>首行缩进</span>' +
      qfDropButton('textIndent', st.textIndent, true, false) +
      '</div>' +
      '<div class="qfMiniItem"><span>正文对齐</span>' +
      qfDropButton('textAlign', st.textAlign, true, false) +
      '</div>' +
      '</div></div>' +
      // 4. 图片样式、宽度与圆角混搭
      '<div class="qfCard">' +
      '<div class="qfRow"><div class="qfFieldLabel"><strong>全文图片样式</strong><small>全文 ' +
      cnt.image +
      ' 张</small></div>' +
      '<div class="qfFieldCtrl">' +
      qfDropButton('imageStyle', st.imageStyle, false, true) +
      '</div></div>' +
      '<div class="qfMiniRow qfMini2">' +
      '<div class="qfMiniItem"><span>图片宽度</span>' +
      qfDropButton('imageWidth', st.imageWidth, true, false) +
      '</div>' +
      '<div class="qfMiniItem"><span>图片圆角</span>' +
      qfDropButton('imageRadius', st.imageRadius, true, false) +
      '</div>' +
      '</div></div>' +
      // 5. 引用、分隔线、表格混搭
      '<div class="qfCard">' +
      '<div class="qfMiniRow ' +
      (cnt.table ? '' : 'qfMini2') +
      '">' +
      '<div class="qfMiniItem"><span>引用样式 · ' +
      cnt.quote +
      '</span>' +
      qfDropButton('quoteStyle', st.quoteStyle, true, false) +
      '</div>' +
      '<div class="qfMiniItem"><span>分隔线 · ' +
      cnt.line +
      '</span>' +
      qfDropButton('lineStyle', st.lineStyle, true, false) +
      '</div>' +
      (cnt.table
        ? '<div class="qfMiniItem"><span>表格 · ' +
          cnt.table +
          '</span>' +
          qfDropButton('tableStyle', st.tableStyle, true, false) +
          '</div>'
        : '') +
      '</div></div>' +
      // 6. 智能洗版开关
      '<div class="qfCard">' +
      '<div class="qfToggleGrid">' +
      [
        ['pangu', '中英文自动加空格'],
        ['clean', '清理多余空行与首尾空格'],
        ['renumber', '自动重排小节序号 (01, 02…)'],
        ['unifyColor', '清除单块文字色，跟随全文配色'],
      ]
        .map(
          ([k, label]) =>
            '<button type="button" role="switch" aria-checked="' +
            (st[k] ? 'true' : 'false') +
            '" class="qfToggle ' +
            (st[k] ? 'on' : '') +
            '" data-do="qfToggle:' +
            k +
            '"><i>' +
            (st[k] ? icon('check') : '') +
            '</i><span>' +
            label +
            '</span><span class="qfSwitch" aria-hidden="true"><span class="qfSwitchThumb"></span></span></button>',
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

function applyQuickStyleValue(b, val) {
  if (!val || val === 'keep') return false
  if (val.startsWith('base:')) {
    const v = Number(val.slice(5))
    delete b.art
    delete b.skin
    b.variant = v
    if (b.kind === 'title' || b.kind === 'quote') b.align = block(b.kind, v).align
    if (b.kind === 'image') {
      b.radius = v === 1 ? 16 : v === 3 ? 10 : 0
      if (v === 3 && !b.text) b.text = '双击添加图片说明'
    }
    return true
  }
  if (val.startsWith('skin:')) {
    const t = bySkin.get(val.slice(5))
    if (!t || !slot[b.kind]) return false
    skinBlock(b, t)
    b.ownAccent = true
    return true
  }
  if (val.startsWith('art:')) {
    const [iStr, type] = val.slice(4).split('-')
    const t = editions[Number(iStr)]
    if (!t || !artKinds[type] || b.kind !== artKinds[type]) return false
    artBlock(t, type, b)
    return true
  }
  return false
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
    if (st.paperStyle === 'clear') {
      delete doc.skin
    } else if (st.paperStyle.startsWith('artColor:')) {
      const ed = editions.find((e) => e.motif === st.paperStyle.slice(9))
      if (ed) {
        delete doc.skin
        doc.theme = ed.ink
      }
    } else if (st.paperStyle.startsWith('baseTheme:')) {
      const th = themes[Number(st.paperStyle.slice(10))]
      if (th) {
        delete doc.skin
        doc.theme = th[2]
      }
    } else if (st.paperStyle.startsWith('tplSkin:')) {
      const sk = bySkin.get(st.paperStyle.slice(8))
      if (sk) {
        doc.skin = sk.id
        doc.theme = sk.primary
      }
    }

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
        let ch = applyQuickStyleValue(b, st.titleStyle)
        if (st.titleAlign !== 'keep') {
          b.align = st.titleAlign
          ch = true
        }
        if (ch) touched.title++
      } else if (b.kind === 'image') {
        let ch = applyQuickStyleValue(b, st.imageStyle)
        if (st.imageWidth !== 'keep') {
          b.width = Number(st.imageWidth)
          ch = true
        }
        if (st.imageRadius !== 'keep') {
          b.radius = Number(st.imageRadius)
          ch = true
        }
        if (ch) touched.image++
      } else if (b.kind === 'text') {
        let ch = applyQuickStyleValue(b, st.textStyle)
        if (cfg) {
          b.size = cfg.size
          b.leading = cfg.leading
          b.spacing = cfg.spacing
          b.space = cfg.space
          ch = true
        }
        if (st.textIndent === 'on') {
          b.indent = true
          if (!b.art && !b.skin && b.variant === 0) b.variant = 1
          ch = true
        } else if (st.textIndent === 'off') {
          b.indent = false
          if (!b.art && !b.skin && b.variant === 1) b.variant = 0
          ch = true
        } else if (st.textStyle !== 'keep') {
          if (st.textStyle === 'base:1') b.indent = true
          else delete b.indent
        }
        if (st.textAlign !== 'keep') {
          b.align = st.textAlign
          ch = true
        }
        if (ch) touched.text++
      } else if (
        b.kind === 'custom' &&
        b.customCategory === 'card' &&
        b.customHtml &&
        b.customHtml.includes('{{text}}') &&
        !b.customHtml.includes('{{label}}') &&
        !/border-left|<table/i.test(b.customHtml)
      ) {
        let ch = false
        if (cfg) {
          b.size = cfg.size
          b.leading = cfg.leading
          b.spacing = cfg.spacing
          b.space = cfg.space
          ch = true
        }
        if (st.textIndent === 'on') {
          b.indent = true
          ch = true
        } else if (st.textIndent === 'off') {
          b.indent = false
          ch = true
        }
        if (st.textAlign !== 'keep') {
          b.align = st.textAlign
          ch = true
        }
        if (ch) touched.text++
      } else if (b.kind === 'quote' && applyQuickStyleValue(b, st.quoteStyle)) {
        touched.other++
      } else if (b.kind === 'line' && applyQuickStyleValue(b, st.lineStyle)) {
        touched.other++
      } else if (b.kind === 'table' && applyQuickStyleValue(b, st.tableStyle)) {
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
  notify(bits.length ? '已混搭刷入全文（' + bits.join('、') + '），可随时撤销' : '已完成一键排版，可随时撤销')
}

function findScopePlaceholder() {
  if (findState.scope === 'title') return '在文章标题与小节标题中查找'
  if (findState.scope === 'body') return '在正文与引用中查找'
  return '在全文中查找词句'
}

function collectMatches(query, scope = findState.scope || 'all') {
  if (!query) return []
  const q = query.toLowerCase()
  const hits = []
  if ((scope === 'all' || scope === 'title') && (doc.title || '').toLowerCase().includes(q)) {
    hits.push({ type: 'title', index: -1, key: 'title' })
  }
  doc.blocks.forEach((b, i) => {
    const isTitle = b.kind === 'title'
    if (scope === 'title' && !isTitle) return
    if (scope === 'body' && isTitle) return
    if ((b.text || '').toLowerCase().includes(q)) hits.push({ type: 'block', index: i, key: 'text' })
    if ((b.other || '').toLowerCase().includes(q)) hits.push({ type: 'block', index: i, key: 'other' })
  })
  return hits
}

function updateFindStatus() {
  const q = $('findQuery')?.value || ''
  findState.query = q
  const hits = collectMatches(q, findState.scope)
  const info = $('findCount')
  const badge = $('findBadge')
  let badgeText = ''
  if (!q) {
    if (info) info.textContent = '输入关键词即时检索，按回车定位下一处'
  } else if (!hits.length) {
    if (info) info.textContent = '未找到匹配内容'
    badgeText = '0 处'
  } else {
    const pos = findState.cursor >= 0 && findState.cursor < hits.length ? findState.cursor + 1 : 0
    if (info) info.textContent = pos ? `第 ${pos} / ${hits.length} 处` : `找到 ${hits.length} 处匹配`
    badgeText = pos ? `${pos}/${hits.length}` : `${hits.length} 处`
  }
  if (badge) {
    badge.textContent = badgeText
    badge.hidden = !badgeText
  }
  return hits
}

function showFindReplace() {
  closeMenu()
  findState.cursor = -1
  const searchHtml = higSearchFieldHtml({
    id: 'findQuery',
    wrapId: 'findSearchWrap',
    value: findState.query,
    placeholder: findScopePlaceholder(),
    badgeId: 'findBadge',
    active: Boolean(findState.query),
    scopes: [
      { id: 'all', label: '全文' },
      { id: 'title', label: '仅标题' },
      { id: 'body', label: '正文与引用' },
    ],
    activeScope: findState.scope || 'all',
    showScopes: true,
    className: 'findDialogSearch',
  })
  showDialog(
    '查找与替换',
    '<div class="draft">' +
      '<div class="findFieldGroup"><span class="findFieldLabel">查找内容</span>' +
      searchHtml +
      '</div>' +
      '<label>替换为<input id="replaceQuery" type="text" placeholder="留空表示删除匹配词"></label>' +
      '<div class="hint" id="findCount" role="status">输入关键词即时检索，按回车定位下一处</div>' +
      '<div class="dialogActions findDialogActions">' +
      btn('findPrev', 'up', '上一处', 'bubble') +
      btn('findNext', 'down', '下一处', 'bubble') +
      btn('replaceOne', '', '替换当前', 'bubble') +
      btn('replaceAll', 'check', '全部替换', 'primary') +
      '</div></div>',
    'toolSheet',
  )
  const ctrl = bindHigSearch({
    wrap: 'findSearchWrap',
    domain: 'find',
    keepScopesVisible: true,
    onQuery() {
      findState.cursor = -1
      updateFindStatus()
    },
    onClear() {
      findState.cursor = -1
      updateFindStatus()
    },
    onCancel() {
      findState.query = ''
      findState.cursor = -1
      updateFindStatus()
    },
    onScope(nextScope) {
      findState.scope = nextScope
      findState.cursor = -1
      ctrl?.setPlaceholder(findScopePlaceholder())
      updateFindStatus()
    },
    onSubmit(val, e) {
      if (e?.shiftKey) findPrev()
      else findNext()
    },
  })
  $('findQuery')?.focus()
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

function findPrev() {
  const hits = updateFindStatus()
  if (!hits.length) return notify('未找到匹配内容')
  if (findState.query.trim()) pushSearchHistory('find', findState.query.trim())
  findState.cursor = findState.cursor <= 0 ? hits.length - 1 : findState.cursor - 1
  focusHit(hits[findState.cursor])
  updateFindStatus()
}

function findNext() {
  const hits = updateFindStatus()
  if (!hits.length) return notify('未找到匹配内容')
  if (findState.query.trim()) pushSearchHistory('find', findState.query.trim())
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
  syncBlockQuickBar()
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
  syncBlockQuickBar()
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
  if (copy.category === (typeof UPLOADED_CATEGORY !== 'undefined' ? UPLOADED_CATEGORY : '已上传')) {
    copy.category = ''
  }
  delete copy.uploaded
  delete copy.uploadedAt
  delete copy.lastMediaId
  copy.blocks = copy.blocks.map((b) => ({ ...b, id: uid() }))
  await request(dbStore('readwrite').put(copy))
  if (typeof window.onDocMutated === 'function') window.onDocMutated(copy)
  await docs(true)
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

