'use strict'
// 资源包只包含声明式数据。每次发布的样式 ID 独立，旧文章保存所用定义。
let packVersion = 0
const builtInMotifs = [
  'bloom',
  'ink',
  'tide',
  'school',
  'lantern',
  'winter',
  'space',
  'orange',
  'party',
  'national',
  'midautumn',
  'dragonboat',
  'teacher',
  'mother',
]
const safeSvgTags = new Set([
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'g',
  'defs',
  'linearGradient',
  'radialGradient',
  'stop',
])
function checkSvgFragment(s) {
  if (typeof s !== 'string' || !s.length || s.length > 16384) throw Error()
  if (/(?:\bon[a-z]+\s*=|javascript:|data:|https?:|xlink:|href\s*=|expression\s*\(|<!|<\?)/i.test(s)) throw Error()
  const urls = s.match(/url\s*\([^)]*\)/gi) || []
  for (const u of urls) if (!/^url\(\s*#[a-z0-9_-]+\s*\)$/i.test(u)) throw Error()
  const tags = s.match(/<\/?[a-zA-Z][a-zA-Z0-9:-]*\b/g)
  if (!tags || !tags.length) throw Error()
  for (const rawTag of tags) {
    const name = rawTag.replace(/^<\/?/, '')
    if (!safeSvgTags.has(name)) throw Error()
  }
}
const assetNamePattern = /^[a-z0-9_-]{3,80}\.(svg|webp|png)$/
function checkEditionItem(t, unique, assetFiles) {
  if (typeof t?.motif !== 'string' || !/^[a-z0-9-]{2,32}$/.test(t.motif) || unique.has(t.motif)) throw Error()
  unique.add(t.motif)
  if (!['hill.svg', 'coast.svg', 'dusk.svg'].includes(t.photo)) throw Error()
  if (![t.ink, t.accent].every((v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v))) throw Error()
  if (
    ![t.name, t.title, t.label, t.subject, t.body, t.quote].every(
      (v) => typeof v === 'string' && v.length > 0 && v.length < 300 && !/[<>&"']/.test(v),
    )
  )
    throw Error()
  if (t.art !== undefined) {
    if (!t.art || typeof t.art !== 'object') throw Error()
    const hasFiles =
      t.art.emblemFile !== undefined || t.art.sceneFile !== undefined || t.art.coverFile !== undefined
    if (hasFiles) {
      for (const part of ['emblemFile', 'sceneFile', 'coverFile']) {
        const f = t.art[part]
        if (typeof f !== 'string' || !assetNamePattern.test(f) || !assetFiles.has(f)) throw Error()
      }
    } else {
      for (const part of ['emblem', 'scene', 'cover']) checkSvgFragment(t.art[part])
    }
    if (t.art.style !== undefined && !['ceremony', 'classic', 'festive', 'gentle', 'card', 'modern'].includes(t.art.style))
      throw Error()
    if (t.art.heroWide !== undefined && typeof t.art.heroWide !== 'boolean') throw Error()
  } else if (!builtInMotifs.includes(t.motif)) {
    throw Error()
  }
}
function rememberSkins(d) {
  const refs = new Set([d.skin, ...d.blocks.map((b) => b.skin)].filter(Boolean))
  d.savedSkins = [...refs].map((id) => bySkin.get(id)).filter(Boolean)
  const artRefs = new Set(d.blocks.map((b) => b.art?.motif).filter((m) => m && customArt.has(m)))
  d.savedArt = [...artRefs].map((motif) => ({ motif, art: customArt.get(motif) }))
}
function checkPack(pack) {
  if (
    !Number.isSafeInteger(pack.version) ||
    pack.version < 1 ||
    !Array.isArray(pack.themes) ||
    !pack.themes.length ||
    pack.themes.length > 180
  )
    throw Error()
  const assetFiles = new Set()
  if (pack.assets !== undefined) {
    if (!Array.isArray(pack.assets) || pack.assets.length > 256) throw Error()
    for (const item of pack.assets) {
      if (
        !item ||
        typeof item.file !== 'string' ||
        !assetNamePattern.test(item.file) ||
        assetFiles.has(item.file) ||
        typeof item.sha256 !== 'string' ||
        !/^[0-9a-f]{64}$/.test(item.sha256)
      )
        throw Error()
      assetFiles.add(item.file)
    }
  }
  const uniqueEditions = new Set()
  for (const field of ['editions', 'extraEditions']) {
    const list = pack[field]
    if (list === undefined) continue
    if (!Array.isArray(list) || list.length > 48) throw Error()
    if (field === 'editions' && !list.length) throw Error()
    for (const t of list) checkEditionItem(t, uniqueEditions, assetFiles)
  }
  if (uniqueEditions.size > 48) throw Error()
  const seen = new Set()
  return pack.themes.map((t) => {
    if (
      typeof t.id !== 'string' ||
      typeof t.primary !== 'string' ||
      !/^[a-z0-9-]{1,64}$/.test(t.id) ||
      seen.has(t.id) ||
      !/^#[0-9a-f]{6}$/i.test(t.primary)
    )
      throw Error()
    seen.add(t.id)
    if (
      !Array.isArray(t.sample) ||
      t.sample.length !== 5 ||
      !t.sample.every((s) => typeof s === 'string' && s.length < 1500)
    )
      throw Error()
    if (
      !['简约', '杂志', '书卷', '商务', '科技', '活力', '原创'].includes(t.group) ||
      ![t.name, t.tag].every((s) => typeof s === 'string' && s.length < 40 && !/[<>&"']/.test(s))
    )
      throw Error()
    if (
      !Number.isInteger(t.layout) ||
      t.layout < 0 ||
      t.layout > 4 ||
      !['coast.svg', 'hill.svg', 'dusk.svg'].includes(t.photo)
    )
      throw Error()
    function css(s) {
      if (
        typeof s !== 'string' ||
        s.length > 4096 ||
        /[<>"\\@{}]|url\s*\(|expression\s*\(|javascript:|position\s*:|behavior\s*:/i.test(s)
      )
        throw Error()
    }
    for (const key of ['h2', 'p', 'hr', 'blockquote', 'container']) css(t[key])
    let level = 0
    for (const key of ['h2WrapOpen', 'h2WrapClose']) {
      if (typeof t[key] !== 'string' || t[key].length > 4096) throw Error()
      const rest = t[key].replace(/<span style="([^"]*)">|<\/span>/g, (whole, s) => {
        if (s !== undefined) {
          css(s)
          level++
        } else if (--level < 0) throw Error()
        return ''
      })
      if (/[<>]/.test(rest)) throw Error()
    }
    if (level) throw Error()
    return { ...t, id: t.id + '-' + pack.version }
  })
}
function loadPack(raw, manual = false) {
  try {
    const pack = JSON.parse(raw)
    if (pack.version <= packVersion) {
      if (manual) notify('模板和组件已是最新版本')
      return
    }
    const next = checkPack(pack)
    if (localStorage.resourcePack !== raw) localStorage.resourcePack = raw
    packVersion = pack.version
    catalog.splice(0, catalog.length, ...next)
    samples.splice(0, samples.length, ...next.map((t) => t.sample))
    for (const t of catalog) bySkin.set(t.id, t)
    const incoming = [...(pack.editions || []), ...(pack.extraEditions || [])]
    if (incoming.length) {
      const merged = new Map(builtInEditions.map((e) => [e.motif, e]))
      for (const e of incoming) {
        if (e.art) registerCustomArt(e.motif, e.art)
        merged.set(e.motif, e)
      }
      editions = [...merged.values()]
    } else {
      editions = builtInEditions
    }
    rebuildSkins()
    if (doc && $('dialog').classList.contains('market') && (typeof isLayerOpen === 'function' ? isLayerOpen($('overlay')) : !$('overlay').hidden)) {
      shopSeries = 'all'
      market()
    }
    if (doc) {
      drawLibrary()
      if (!$('paper').querySelector('.articleTitle.selected')) drawPanel()
    }
    if (manual)
      notify(
        '已加载 ' +
          (catalog.length + themes.length + editions.length) +
          ' 套模板和 ' +
          componentTotal +
          ' 种样式',
      )
  } catch {
    if (manual) notify('资源包无效，继续使用本地版本')
  }
}
if (localStorage.resourcePack) loadPack(localStorage.resourcePack)
