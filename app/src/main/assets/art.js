'use strict'
let editions = builtInEditions
const artKinds = {
  hero: 'title',
  badge: 'title',
  body: 'text',
  quote: 'quote',
  frame: 'image',
  story: 'grid',
  scene: 'line',
  end: 'line',
}
const artLabels = {
  hero: '主题标题',
  badge: '编号标题',
  body: '正文框',
  quote: '金句',
  frame: '相框',
  story: '图文',
  scene: '插画分隔',
  end: '结尾',
}
const artCount = () => editions.length * Object.keys(artKinds).length
function artBlock(t, type, old = null) {
  const kind = artKinds[type],
    b = old || block(kind)
  const content = { hero: t.title, badge: t.subject, body: t.body, quote: t.quote, story: t.body }
  if (!old) {
    b.text = content[type] || ''
    if (hasPhoto(b)) b.src = artwork(t.motif, t.ink, t.accent, 'cover')
    if (type === 'story') b.other = t.subject
    b.size = kind === 'title' ? (type === 'hero' ? 23 : 19) : kind === 'grid' ? 15 : 16
  }
  if (kind === 'grid' && !b.other) b.other = t.subject
  delete b.skin
  b.variant = 0
  const prior = b.art
  b.art = {
    defaultLabel: t.label,
    motif: t.motif,
    ink: t.ink,
    accent: t.accent,
    name: t.name,
    type,
    ...(t.art?.style ? { style: t.art.style } : {}),
    ...(t.art?.heroWide !== undefined ? { heroWide: t.art.heroWide } : {}),
  }
  b.label =
    old?.label && prior?.type === type && prior.defaultLabel !== old.label
      ? old.label
      : type === 'end'
        ? 'END'
        : t.label
  b.align = ['hero', 'quote', 'end'].includes(type) ? 'center' : 'left'
  b.ownAccent = true
  return b
}
function illustration(b, theme) {
  const { motif, type, ink, accent, heroWide } = b.art
  return artwork(
    motif,
    b.ownAccent ? ink : theme,
    accent,
    type === 'scene' ||
      (type === 'hero' &&
        (heroWide === true || ['ink', 'winter', 'tide', 'party', 'national', 'midautumn', 'dragonboat'].includes(motif))),
  )
}
async function prepareArt(data, convert) {
  const flows = computeFlowPositions(data.blocks)
  for (let i = 0; i < data.blocks.length; i++) {
    const b = data.blocks[i]
    if (!b.art) continue
    if (b.art.type === 'body' && (flows[i] === 'middle' || flows[i] === 'last')) continue
    b.decoration = await convert(illustration(b, data.theme))
  }
}
function artRender(b, theme, edit, flow = 'single') {
  const { motif: m, type, ink, accent: g, style: customStyle } = b.art,
    c = b.ownAccent ? ink : theme
  const look =
    {
      party: 'ceremony',
      national: 'ceremony',
      midautumn: 'classic',
      dragonboat: 'festive',
      teacher: 'card',
      mother: 'gentle',
    }[m] ||
    customStyle ||
    ''
  const s = (css, content = '') => `<section style="box-sizing:border-box;${css}">${content}</section>`
  const row = (width, content, css = '') =>
    s(`display:inline-block;vertical-align:middle;width:${width};${css}`, content)
  const art = (width = '100%') =>
    `<img style="display:block;width:${width};height:auto;margin:0 auto" alt="" src="${b.decoration || illustration(b, theme)}">`
  const photo = `<img ${edit ? 'data-image="src" ' : ''}style="display:block;width:100%;height:auto;border-radius:${b.radius}px" alt="" src="${esc(b.src)}">`
  const Txt = (key) => field(b, key, edit)
  const t = Txt('text')
  const tag = s(
    `font:600 10px/1.5 Arial,sans-serif;color:${c};letter-spacing:2px;text-align:center`,
    Txt('label'),
  )
  const band = `border:1px solid ${c}52;`
  const radius = ['bloom', 'orange', 'tide', 'mother'].includes(m) || look === 'gentle' ? '18px' : '2px'
  const soft = c + '0c'
  const textStyle = `font-size:${b.size}px;line-height:${b.leading};letter-spacing:${b.spacing}px;text-align:${b.align};font-weight:${b.bold ? 700 : 400};font-style:${b.italic ? 'italic' : 'normal'};text-decoration:${b.under ? 'underline' : 'none'};`
  const format = (v, color = c, extra = '') => s(textStyle + `color:${color};` + extra, v)
  const heading = format(
    t,
    c,
    ['ink', 'lantern', 'party', 'national', 'midautumn'].includes(m) || ['ceremony', 'classic'].includes(look)
      ? 'font-family:serif;letter-spacing:' + (b.spacing + 2) + 'px'
      : '',
  )
  const rule = s(`border-top:1px solid ${c}66;`)
  const cap = s(`font:italic bold 22px/1.35 Georgia;color:${c};text-align:center;`, Txt('number'))
  let html
  if (type === 'hero') {
    const title = s('padding:4px 0', heading)
    if (m === 'bloom' || m === 'mother' || look === 'gentle')
      html =
        art('47px') +
        s(
          `display:inline-block;padding:0 13px;background:linear-gradient(transparent 66%,${g}56 66%,${g}56 91%,transparent 91%);`,
          heading,
        ) +
        s('margin-top:5px', tag)
    else if (m === 'ink' || m === 'midautumn' || look === 'classic') html = tag + title + art()
    else if (m === 'school' || m === 'teacher' || look === 'card')
      html =
        row('21%', art('92%')) +
        row(
          '77%',
          s(`padding:4px 5px;border:2px solid ${c};box-shadow:4px 4px 0 ${g};border-radius:6px;`, heading) +
            s('margin-top:9px', tag),
        )
    else if (m === 'tide' || m === 'dragonboat' || look === 'festive') html = title + tag + art()
    else if (m === 'lantern')
      html = s(`border:3px double ${g};padding:5px 4px`, row('24%', art()) + row('76%', title + tag))
    else if (m === 'party' || m === 'national' || look === 'ceremony')
      html =
        art() +
        s(`border-top:3px double ${g};border-bottom:3px double ${g};background:${soft};padding:7px 8px;margin-top:4px`, title + tag)
    else if (m === 'space')
      html =
        tag +
        row('22%', art()) +
        row('78%', s(`border-bottom:3px solid ${g};color:${c};padding:3px`, heading))
    else if (m === 'orange')
      html =
        art('54px') +
        s(`display:inline-block;background:${g}66;padding:4px 14px;border-radius:25px 3px`, heading) +
        s('margin-top:6px', tag)
    else if (m === 'winter') html = art() + s(`border-bottom:1px dashed ${c}66;padding:4px 0 7px`, title + tag)
    else
      html =
        tag +
        row('22%', art()) +
        row('78%', s(`border-bottom:3px solid ${g};color:${c};padding:3px`, heading))
  } else if (type === 'badge') {
    const num = s(
      `background:${soft};border-radius:${radius};border-bottom:3px solid ${g};padding:2px;`,
      cap,
    )

    const center = s('padding:0 7px', heading)
    const solid = s(
      `background:${c};border-radius:${radius};font:italic 700 21px/1.6 Georgia;color:white;`,
      Txt('number'),
    )
    if (['bloom', 'orange', 'mother'].includes(m) || look === 'gentle')
      html = row('17%', art()) + row('67%', s(`border-bottom:3px dashed ${g};`, center)) + row('16%', cap)
    else if (['ink', 'lantern', 'party', 'national', 'midautumn'].includes(m) || ['ceremony', 'classic'].includes(look))
      html = s(
        `border-bottom:3px double ${g};padding:4px;`,
        row('16%', solid) + row('66%', center) + row('18%', art()),
      )
    else if (['school', 'winter', 'teacher'].includes(m) || look === 'card')
      html = row('16%', num) + row('67%', center) + row('17%', art())
    else
      html = s(
        `border-bottom:2px solid ${c};padding-bottom:3px`,
        row('16%', solid) + row('63%', center) + row('19%', art()),
      )
  } else if (type === 'scene') html = art()
  else if (type === 'end') html = row('32%', rule) + row('26%', art('70%') + tag) + row('32%', rule)
  else if (type === 'body') {
    const top = row('17%', art('90%')) + row('66%', tag) + row('17%', rule)
    const styles = {
      school: `border:1px dashed ${c};box-shadow:4px 4px 0 ${g}88;`,
      teacher: `border:1px dashed ${c};box-shadow:4px 4px 0 ${g}88;`,
      card: `border:1px dashed ${c};box-shadow:4px 4px 0 ${g}88;`,
      ink: `border-left:3px double ${c};border-right:3px double ${c};`,
      midautumn: `border-left:3px double ${c};border-right:3px double ${c};`,
      classic: `border-left:3px double ${c};border-right:3px double ${c};`,
      lantern: `border:4px double ${g};`,
      party: `border:4px double ${g};`,
      national: `border:4px double ${g};`,
      ceremony: `border:4px double ${g};`,
      space: `border-top:3px solid ${c};border-bottom:3px solid ${g};`,
      dragonboat: `border-top:3px solid ${c};border-bottom:3px solid ${g};`,
      festive: `border-top:3px solid ${c};border-bottom:3px solid ${g};`,
      winter: `border:2px dashed ${c}88;`,
    }
    const baseFrame = styles[m] || styles[look] || band
    const indentCss = b.indent === true ? 'text-indent:2em;' : b.indent === false ? 'text-indent:0;' : ''
    if (flow === 'first') {
      html = s(
        `border-radius:${radius} ${radius} 0 0;padding:8px 8px 0;${baseFrame}border-bottom:none;box-shadow:none;`,
        top +
          format(
            t,
            b.color || '#303a45',
            `background:${soft};padding:12px 14px 8px;border-radius:${radius} ${radius} 0 0;margin-top:6px;${indentCss}`,
          ),
      )
    } else if (flow === 'middle') {
      html = s(
        `border-radius:0;padding:0 8px;${baseFrame}border-top:none;border-bottom:none;box-shadow:none;`,
        format(
          t,
          b.color || '#303a45',
          `background:${soft};padding:6px 14px 8px;border-radius:0;${indentCss}`,
        ),
      )
    } else if (flow === 'last') {
      html = s(
        `border-radius:0 0 ${radius} ${radius};padding:0 8px 8px;${baseFrame}border-top:none;box-shadow:none;`,
        format(
          t,
          b.color || '#303a45',
          `background:${soft};padding:6px 14px 12px;border-radius:0 0 ${radius} ${radius};${indentCss}`,
        ),
      )
    } else {
      html = s(
        `border-radius:${radius};padding:8px;${baseFrame}`,
        top +
          format(
            t,
            b.color || '#303a45',
            `background:${soft};padding:12px 14px;border-radius:${radius};margin-top:6px;${indentCss}`,
          ),
      )
    }
  } else if (type === 'quote') {
    const mark = (a) => s(`font:700 36px/25px Georgia;color:${g};text-align:center;`, a)
    html = s(
      `border-radius:${radius};padding:6px 0;`,
      row('12%', mark('“')) +
        row(
          '76%',
          format(t, c, `padding:12px 3px;border-top:1px solid ${c}55;border-bottom:1px solid ${c}55;`),
        ) +
        row('12%', mark('”')) +
        s('padding-top:6px', art('38px')),
    )

    if (['ink', 'lantern', 'party', 'national', 'midautumn'].includes(m) || ['ceremony', 'classic'].includes(look))
      html =
        art('48px') +
        format(t, c, `font-family:serif;border:3px double ${g};background:${soft};padding:14px 10px;margin-top:5px;`)
    if (['school', 'space', 'teacher'].includes(m) || look === 'card')
      html =
        row('20%', art()) +
        row(
          '79%',
          format(
            t,
            c,
            `padding:14px 10px;border-radius:16px 16px 16px 0;background-color:${soft};border-bottom:3px solid ${g}`,
          ),
        )
    if (['bloom', 'orange', 'mother'].includes(m) || look === 'gentle')
      html =
        art('46px') +
        s(
          'padding:4px 0 10px;',
          row('9%', mark('“')) +
            row('82%', format(t, c, `padding:4px;background:linear-gradient(transparent 75%,${g}38 75%)`)) +
            row('9%', mark('”')),
        )
  } else if (type === 'frame') {
    const rim = {
      ink: `border:4px double ${c}`,
      midautumn: `border:4px double ${c}`,
      classic: `border:4px double ${c}`,
      school: `border:2px solid ${c};box-shadow:4px 4px 0 ${g}`,
      teacher: `border:2px solid ${c};box-shadow:4px 4px 0 ${g}`,
      card: `border:2px solid ${c};box-shadow:4px 4px 0 ${g}`,
      winter: `border:2px dashed ${c}99`,
      dragonboat: `border:2px dashed ${c}99`,
      festive: `border:2px dashed ${c}99`,
      lantern: `border:4px double ${g}`,
      party: `border:4px double ${g}`,
      national: `border:4px double ${g}`,
      ceremony: `border:4px double ${g}`,
      space: `border-left:4px solid ${g};border-bottom:5px solid ${c}`,
    }
    html = s(
      `margin:auto;width:${b.width}%;padding:7px;border-radius:${radius};${rim[m] || rim[look] || band}`,
      photo + s('padding-top:6px', row('20%', art('72%')) + row('57%', tag) + row('23%', rule)),
    )
  } else if (type === 'story') {
    const title = s(
      `color:${c};font-size:${b.size + 2}px;font-weight:bold;letter-spacing:1px;text-align:left`,
      Txt('other'),
    )
    const head = row('18%', art('90%')) + row('82%', title)
    const body = format(t, '#303a45', 'padding:6px 0')
    const vertical =
      ['bloom', 'tide', 'winter', 'space', 'midautumn', 'dragonboat', 'mother'].includes(m) ||
      ['classic', 'festive', 'gentle'].includes(look)
    const content = vertical
      ? photo + head + body
      : head + s('margin-top:6px', row('41%', photo) + row('59%', body, 'padding-left:12px;'))
    html = s(`padding:10px;border-radius:${radius};${band}border-bottom:4px solid ${g};`, content)
  }
  const outerPad =
    type === 'body' && flow === 'first'
      ? 'padding:4px 4px 0;'
      : type === 'body' && flow === 'middle'
        ? 'padding:0 4px;'
        : type === 'body' && flow === 'last'
          ? 'padding:0 4px 4px;'
          : 'padding:4px;'
  return s(
    'background-color:#fff;letter-spacing:0;font-size:0;text-align:center;' + outerPad + 'overflow-wrap:anywhere;',
    html,
  )
}

let shopKind = 'title',
  shopSeries = 'all',
  shopQuery = ''
function artList(kind) {
  const list = []
  for (const [type, k] of Object.entries(artKinds)) {
    if (kind !== 'all' && k !== kind) continue
    editions.forEach((t, i) => list.push({ t, type, k, id: i + '-' + type }))
  }
  return list
}
function artThumb(item, compact) {
  const { t, type, id } = item
  const b = artBlock(t, type)
  if (compact) b.size = b.kind === 'title' ? 15 : 13
  const title = esc(t.name) + ' · ' + artLabels[type]
  return `<button class="sample illustrated ${compact ? 'narrow' : ''}" data-do="piece:${id}" aria-label="插入${title}">${artRender(b, t.ink, false)}</button>`
}
function artShelf() {
  return artList(category)
    .map((item) => artThumb(item, true))
    .join('')
}
function getFilteredMarketCards() {
  const kw = shopQuery.trim().toLowerCase()
  return artList(shopKind).filter(({ t, type, k }) => {
    if (shopSeries !== 'all' && t.motif !== shopSeries) return false
    if (!kw) return true
    return (t.name + ' ' + t.subject + ' ' + (artLabels[type] || '') + ' ' + (categories[k] || '') + ' ' + t.motif)
      .toLowerCase()
      .includes(kw)
  })
}
function buildMarketGridHtml(cards) {
  if (!cards.length) {
    return (
      '<div class="higEmptyState" style="grid-column:1/-1">' +
      '<div class="higEmptyIcon">' +
      icon('search') +
      '</div><strong>没有找到匹配的插画组件</strong>' +
      '<p>可尝试清空关键词或切换「全部类型 / 全部系列」。</p>' +
      '<div class="higEmptyOps"><button type="button" class="bubble" data-do="artMarketReset">重置筛选</button></div></div>'
    )
  }
  return cards
    .map((item) => {
      const { t, type, id, k } = item
      const swap = current().kind === k && !(k === 'grid' && [2, 3].includes(current().variant))
      return `<div class="item">${artThumb(item, false)}<div class="itemBar"><span>${esc(t.name)} · ${artLabels[type]}</span>${swap ? btn('swapPiece:' + id, '', '替换', 'swap') : ''}${btn('piece:' + id, '', '插入', 'insert')}</div></div>`
    })
    .join('')
}
function updateArtMarketGrid() {
  const cards = getFilteredMarketCards()
  const grid = $('artMarketGrid')
  if (grid) grid.innerHTML = buildMarketGridHtml(cards)
  const headingSmall = $('dialog')?.querySelector('.heading small')
  if (headingSmall) headingSmall.textContent = cards.length + ' 款'
  const badge = $('artMarketBadge')
  if (badge) {
    const active = Boolean(shopQuery.trim())
    badge.textContent = active ? cards.length + ' 款' : ''
    badge.hidden = !active
  }
}
function market() {
  const filters = (vals, key, current) =>
    Object.entries(vals)
      .map(([val, name]) => btn(key + ':' + val, '', name, val === current ? 'active' : ''))
      .join('')
  const series = Object.fromEntries(editions.map((t, i) => [t.motif, t.name]))
  const cards = getFilteredMarketCards()
  const searchHtml = higSearchFieldHtml({
    id: 'artMarketSearch',
    wrapId: 'artMarketSearchWrap',
    value: shopQuery,
    placeholder:
      shopKind === 'all' && shopSeries === 'all'
        ? '搜索插画系列、主题或组件类型'
        : '在当前筛选插画中搜索',
    badge: shopQuery.trim() ? cards.length + ' 款' : '',
    badgeId: 'artMarketBadge',
    active: Boolean(shopQuery.trim()),
    compact: true,
    className: 'marketSearch',
  })
  const head = `${searchHtml}<div class="artFilters">${filters({ all: '全部类型', ...categories }, 'artKind', shopKind)}</div><div class="artFilters">${filters({ all: '全部系列', ...series }, 'artSeries', shopSeries)}</div>`
  showDialog(
    '插画组件馆 <small>' + cards.length + ' 款</small>',
    head + '<div class="artGrid" id="artMarketGrid">' + buildMarketGridHtml(cards) + '</div>',
    'market',
  )
  bindHigSearch({
    wrap: 'artMarketSearchWrap',
    domain: 'market',
    onQuery(val) {
      shopQuery = val
      updateArtMarketGrid()
    },
    onClear() {
      shopQuery = ''
      updateArtMarketGrid()
    },
    onCancel() {
      shopQuery = ''
      updateArtMarketGrid()
    },
    getSuggestions() {
      return {
        quickTitle: '热门专题',
        quick: editions.slice(0, 6).map((t) => ({ type: 'query', value: t.name, label: t.name, color: t.ink })),
      }
    },
  })
}
function usePiece(id, swap) {
  const [i, type] = id.split('-'),
    t = editions[i],
    cur = current()
  if (!t || !artKinds[type]) return
  if (swap && (cur.kind !== artKinds[type] || (cur.kind === 'grid' && [2, 3].includes(cur.variant)))) return
  closeDialog()
  hideTools()
  change(() => {
    if (swap) artBlock(t, type, cur)
    else {
      const b = artBlock(t, type)
      b.number = String(1 + doc.blocks.slice(0, index + 1).filter((v) => v.kind === 'title')).padStart(
        2,
        '0',
      )
      doc.blocks.splice(++index, 0, b)
    }
  }, true)
}
function collectionDoc(i) {
  const t = editions[i],
    d = makeDoc(-1)
  d.title = t.subject
  d.theme = t.ink
  d.blocks = ['hero', 'frame', 'badge', 'body', 'quote', 'scene'].map((type) => artBlock(t, type))
  return d
}
function collectionGallery() {
  return editions
    .map(
      (t, i) =>
        `<button class="theme illustrated" data-do="inspect:art${i}">${artRender({ ...artBlock(t, 'hero'), size: 15 }, t.ink, false)}<strong style="color:${t.ink}">${esc(t.name)}</strong><small>插画套系 · ${esc(t.subject)}</small></button>`,
    )
    .join('')
}
