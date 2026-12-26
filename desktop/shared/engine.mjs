import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
export const ASSETS_DIR = path.join(REPO_ROOT, 'app', 'src', 'main', 'assets')
export const DIST_ART_DIR = path.join(REPO_ROOT, 'dist', 'releases', 'art')
export const RESOURCES_ART_DIR = path.join(REPO_ROOT, 'resources', 'art')

let cachedCtx = null

function createEngineContext() {
  const storage = new Map()
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    TypeError,
    RangeError,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
    atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
    unescape: (str) =>
      str.replace(/%u([0-9A-Fa-f]{4})|%([0-9A-Fa-f]{2})/g, (_, u, h) =>
        String.fromCharCode(parseInt(u || h, 16)),
      ),
    escape: (str) => encodeURIComponent(str),
    localStorage: new Proxy(
      {},
      {
        get(_, prop) {
          if (prop === 'getItem') return (k) => storage.get(String(k)) ?? null
          if (prop === 'setItem') return (k, v) => storage.set(String(k), String(v))
          if (prop === 'removeItem') return (k) => storage.delete(String(k))
          return storage.get(String(prop))
        },
        set(_, prop, val) {
          storage.set(String(prop), String(val))
          return true
        },
      },
    ),
    document: {
      getElementById: () => ({ onchange: null, value: '', hidden: true, classList: { contains: () => false } }),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({}),
      documentElement: { style: { setProperty: () => {} } },
    },
    window: {},
    navigator: {},
    doc: null,
    index: 0,
    category: 'title',
    notify: () => {},
    drawLibrary: () => {},
    drawPanel: () => {},
    showDialog: () => {},
    closeDialog: () => {},
    openMenu: () => {},
    closeMenu: () => {},
    hideTools: () => {},
    change: (fn) => fn(),
    openDoc: () => {},
    current: () => null,
    enterField: () => {},
    setTimeout,
    clearTimeout,
  }
  sandbox.window = sandbox
  sandbox.globalThis = sandbox

  const ctx = vm.createContext(sandbox)
  const files = [
    'marked.js',
    'design.js',
    'catalog.js',
    'editions.js',
    'illustrations.js',
    'art.js',
    'library.js',
    'hot.js',
    'markdown.js',
  ]

  for (const name of files) {
    const filePath = path.join(ASSETS_DIR, name)
    const code = fs.readFileSync(filePath, 'utf8')
    vm.runInContext(code, ctx, { filename: name })
  }

  // Export lexical const/let bindings onto the sandbox globalThis so Node can read them directly
  vm.runInContext(
    `Object.assign(globalThis, {
      colorSchemes,
      variants,
      themes,
      catalog,
      bySkin,
      slot,
      artKinds,
      artLabels,
      hasPhoto,
      kindLabel,
      uid,
      clone,
      block,
      makeDoc,
      render,
      output,
      artBlock,
      skinBlock,
      parseMarkdown,
      collectionDoc,
      themedDoc,
      rememberSkins,
      registerCustomArt,
      loadPack,
      artwork,
      getEditions: () => editions,
    })`,
    ctx,
  )
  Object.defineProperty(ctx, 'editions', {
    get: () => ctx.getEditions(),
    configurable: true,
  })

  // Also load the latest built-in/dist resource pack if present so realistic art assets are registered
  const releasesDir = path.join(REPO_ROOT, 'dist', 'releases')
  try {
    const metaPath = path.join(releasesDir, 'resources.json')
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
      const packPath = path.join(releasesDir, `library-${meta.version}.json`)
      if (fs.existsSync(packPath)) {
        const raw = fs.readFileSync(packPath, 'utf8')
        ctx.loadPack(raw, false)
      }
    }
  } catch {
    // ignore if dist resource pack is absent
  }

  // Ensure sandbox.doc is initialized to a default doc so parseMarkdown can reference doc.theme
  ctx.doc = ctx.makeDoc(0)
  return ctx
}

export function getEngine() {
  if (!cachedCtx) cachedCtx = createEngineContext()
  return cachedCtx
}

export function panguText(text) {
  if (!text) return text
  return String(text)
    .replace(/([\u4e00-\u9fff\u3400-\u4dbf])([A-Za-z0-9])/g, '$1 $2')
    .replace(/([A-Za-z0-9])([\u4e00-\u9fff\u3400-\u4dbf])/g, '$1 $2')
}

export function cleanText(text) {
  if (!text) return ''
  return String(text)
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function articleStats(d) {
  const engine = getEngine()
  if (!d) return { chars: 0, words: 0, images: 0, titles: 0, minutes: 1, titleLen: 0, blocks: 0 }
  const blocks = Array.isArray(d.blocks) ? d.blocks : []
  const texts = [
    d.title || '',
    ...blocks.flatMap((b) => (Array.isArray(b.rows) ? b.rows.flat() : [b.text || '', b.other || ''])),
  ].join('\n')
  const cjk = (texts.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) || []).length
  const latin = (texts.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length
  const words = cjk + latin
  const chars = texts.replace(/\s+/g, '').length
  let images = 0
  let titles = 0
  for (const b of blocks) {
    if (b.kind === 'title') titles++
    if (engine.hasPhoto(b)) images += b.kind === 'grid' && b.variant === 3 ? 2 : 1
  }
  const minutes = Math.max(1, Math.round(words / 360))
  const titleLen = [...(d.title || '').trim()].length
  return { chars, words, images, titles, minutes, titleLen, blocks: blocks.length }
}

export function docToMarkdown(d) {
  const lines = []
  if (d.title) lines.push('# ' + d.title, '')
  for (const b of d.blocks || []) {
    if (b.kind === 'title') {
      lines.push('## ' + (b.text || ''), '')
    } else if (b.kind === 'quote') {
      const q = (b.text || '')
        .split('\n')
        .map((l) => '> ' + l)
        .join('\n')
      lines.push(q, '')
    } else if (b.kind === 'line') {
      lines.push('---', '')
    } else if (b.kind === 'image') {
      const alt = b.text || '图片'
      lines.push(`![${alt}](${b.src || ''})`, '')
    } else if (b.kind === 'table' && Array.isArray(b.rows) && b.rows.length) {
      const head = b.rows[0]
      lines.push('| ' + head.map((c) => String(c || '').replace(/\|/g, '\\|')).join(' | ') + ' |')
      lines.push('| ' + head.map(() => '---').join(' | ') + ' |')
      for (const row of b.rows.slice(1)) {
        lines.push('| ' + row.map((c) => String(c || '').replace(/\|/g, '\\|')).join(' | ') + ' |')
      }
      lines.push('')
    } else if (b.kind === 'grid') {
      if (b.other) lines.push(`### ${b.other}`, '')
      if (b.text) lines.push(b.text, '')
    } else {
      lines.push(b.text || '', '')
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

export function imageFileToDataUrl(filePath) {
  const abs = path.isAbsolute(filePath) ? filePath : path.resolve(REPO_ROOT, filePath)
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    throw new Error(`图片文件不存在: ${filePath}`)
  }
  const ext = path.extname(abs).toLowerCase()
  const mimeMap = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
  }
  const mime = mimeMap[ext]
  if (!mime) throw new Error(`不支持的图片格式 (${ext}): ${filePath}`)
  const buf = fs.readFileSync(abs)
  return `data:${mime};base64,${buf.toString('base64')}`
}

export function resolveImageSource(srcOrPath) {
  if (!srcOrPath) return 'coast.svg'
  const s = String(srcOrPath).trim()
  if (
    s.startsWith('data:image/') ||
    ['coast.svg', 'hill.svg', 'dusk.svg'].includes(s) ||
    s.startsWith('art/')
  ) {
    return s
  }
  return imageFileToDataUrl(s)
}

export function applyStyleSpec(engine, b, specStr) {
  if (!specStr || specStr === 'keep') return
  if (specStr.startsWith('base:')) {
    const v = Number(specStr.slice(5))
    delete b.skin
    delete b.art
    b.variant = Number.isFinite(v) ? v : 0
    const model = engine.block(b.kind, b.variant)
    if (b.kind === 'title' || b.kind === 'quote') b.align = model.align
    if (b.kind === 'image') b.radius = b.variant === 1 ? 16 : b.variant === 3 ? 10 : 0
    return
  }
  if (specStr.startsWith('skin:')) {
    const skinId = specStr.slice(5)
    const t = engine.bySkin.get(skinId) || engine.catalog.find((x) => x.id === skinId || x.id.startsWith(skinId + '-'))
    if (t) {
      engine.skinBlock(b, t)
      b.ownAccent = true
    }
    return
  }
  if (specStr.startsWith('art:')) {
    const rest = specStr.slice(4)
    const dash = rest.lastIndexOf('-')
    if (dash > 0) {
      const key = rest.slice(0, dash)
      const type = rest.slice(dash + 1)
      const t = /^\d+$/.test(key) ? engine.editions[Number(key)] : engine.editions.find((e) => e.motif === key)
      if (t && engine.artKinds[type] === b.kind) {
        engine.artBlock(t, type, b)
      }
    }
  }
}

export function buildBlockFromSpec(spec) {
  const engine = getEngine()
  const kind = spec.kind || 'text'
  const variant = Number.isInteger(spec.variant) ? spec.variant : 0
  let b

  if (spec.art_motif && spec.art_type) {
    const ed = engine.editions.find((e) => e.motif === spec.art_motif || e.name === spec.art_motif)
    if (!ed) throw new Error(`未找到插画系列: ${spec.art_motif}`)
    if (!engine.artKinds[spec.art_type]) throw new Error(`不支持的插画组件类型: ${spec.art_type}`)
    b = engine.artBlock(ed, spec.art_type)
  } else {
    b = engine.block(kind, variant, spec.text !== undefined ? spec.text : undefined)
    if (spec.skin) {
      const t =
        engine.bySkin.get(spec.skin) ||
        engine.catalog.find((x) => x.id === spec.skin || x.id.startsWith(spec.skin + '-') || x.name === spec.skin)
      if (t) {
        engine.skinBlock(b, t)
        b.ownAccent = spec.own_accent !== undefined ? !!spec.own_accent : true
      }
    }
  }

  if (spec.text !== undefined) b.text = String(spec.text)
  if (spec.other !== undefined) b.other = String(spec.other)
  if (spec.label !== undefined) b.label = String(spec.label)
  if (spec.number !== undefined) b.number = String(spec.number)
  if (Array.isArray(spec.rows) && b.kind === 'table') {
    b.rows = spec.rows.map((r) => r.map((c) => String(c ?? '')))
  }
  if (spec.image_path) b.src = resolveImageSource(spec.image_path)
  else if (spec.src) b.src = resolveImageSource(spec.src)
  if (spec.image_path_2) b.src2 = resolveImageSource(spec.image_path_2)
  else if (spec.src2) b.src2 = resolveImageSource(spec.src2)

  for (const [k, target] of [
    ['size', 'size'],
    ['leading', 'leading'],
    ['spacing', 'spacing'],
    ['align', 'align'],
    ['bold', 'bold'],
    ['italic', 'italic'],
    ['under', 'under'],
    ['color', 'color'],
    ['indent', 'indent'],
    ['radius', 'radius'],
    ['width', 'width'],
    ['space', 'space'],
    ['own_accent', 'ownAccent'],
  ]) {
    if (spec[k] !== undefined) b[target] = spec[k]
  }
  if (Array.isArray(spec.runs)) b.runs = spec.runs
  return b
}

export function applyTemplateToDoc(d, templateId) {
  const engine = getEngine()
  let mode = 'catalog'
  let idx = -1

  if (templateId.startsWith('base')) {
    mode = 'base'
    idx = Number(templateId.slice(4))
  } else if (templateId.startsWith('art:')) {
    mode = 'art'
    const motif = templateId.slice(4)
    idx = engine.editions.findIndex((e) => e.motif === motif || e.name === motif)
  } else if (templateId.startsWith('art')) {
    mode = 'art'
    idx = Number(templateId.slice(3))
  } else if (/^\d+$/.test(templateId)) {
    mode = 'catalog'
    idx = Number(templateId)
  } else {
    idx = engine.catalog.findIndex(
      (t) => t.id === templateId || t.id.startsWith(templateId + '-') || t.name === templateId,
    )
    if (idx < 0) {
      const edIdx = engine.editions.findIndex((e) => e.motif === templateId || e.name === templateId)
      if (edIdx >= 0) {
        mode = 'art'
        idx = edIdx
      }
    }
  }

  if (idx < 0) throw new Error(`未找到模板: ${templateId}`)
  const sampleDoc =
    mode === 'art'
      ? engine.collectionDoc(idx)
      : mode === 'base'
        ? engine.makeDoc(idx)
        : engine.themedDoc(idx)

  d.theme = sampleDoc.theme
  if (sampleDoc.skin) d.skin = sampleDoc.skin
  else delete d.skin

  let firstTitle = true
  for (const b of d.blocks) {
    if (mode === 'art') {
      if (b.kind !== 'grid' || b.variant < 2) {
        const type = {
          title: firstTitle ? 'hero' : 'badge',
          image: 'frame',
          text: 'body',
          grid: 'story',
          quote: 'quote',
          line: 'scene',
        }[b.kind]
        if (b.kind === 'title') firstTitle = false
        if (type) engine.artBlock(engine.editions[idx], type, b)
      }
      continue
    }
    if (!engine.slot[b.kind]) continue
    delete b.art
    if (mode === 'catalog') {
      engine.skinBlock(b, engine.catalog[idx])
    } else {
      delete b.skin
      const model = sampleDoc.blocks.find((x) => x.kind === b.kind) || engine.block(b.kind)
      for (const key of ['variant', 'align', 'leading', 'size', 'spacing']) b[key] = model[key]
    }
  }
  engine.rememberSkins(d)
  return {
    mode,
    name:
      mode === 'art'
        ? engine.editions[idx].name
        : mode === 'base'
          ? engine.themes[idx][0]
          : engine.catalog[idx].name,
  }
}

export function runQuickFormatOnDoc(d, opts = {}) {
  const engine = getEngine()
  const presets = {
    minimal: {
      title_style: 'base:1',
      text_style: 'base:0',
      text_preset: 'standard',
      text_indent: 'off',
      image_style: 'base:1',
      image_radius: 16,
      quote_style: 'base:1',
      line_style: 'base:1',
      table_style: 'base:0',
      pangu: true,
      clean: true,
      renumber: true,
    },
    editorial: {
      title_style: 'base:3',
      text_style: 'base:1',
      text_preset: 'magazine',
      text_indent: 'on',
      image_style: 'base:2',
      image_radius: 0,
      quote_style: 'base:2',
      line_style: 'base:0',
      table_style: 'base:3',
      pangu: true,
      clean: true,
      renumber: true,
    },
    ceremonyMix: {
      title_style: 'art:party-badge',
      text_style: 'base:0',
      text_preset: 'standard',
      text_indent: 'on',
      image_style: 'art:party-frame',
      quote_style: 'art:party-quote',
      line_style: 'art:party-scene',
      table_style: 'base:0',
      pangu: true,
      clean: true,
      renumber: true,
    },
  }
  const cfg = { ...(presets[opts.scheme] || {}), ...opts }
  const textPresets = {
    standard: { size: 15, leading: 1.85, spacing: 1, space: 18 },
    magazine: { size: 16, leading: 2.0, spacing: 1.5, space: 22 },
    compact: { size: 14, leading: 1.7, spacing: 0.5, space: 14 },
  }

  let seq = 0
  if (cfg.clean && d.title) d.title = cleanText(d.title)
  if (cfg.pangu && d.title) d.title = panguText(d.title)

  for (const b of d.blocks) {
    if (cfg.clean) {
      if (b.text) b.text = cleanText(b.text)
      if (b.other) b.other = cleanText(b.other)
    }
    if (cfg.pangu) {
      if (b.text) b.text = panguText(b.text)
      if (b.other) b.other = panguText(b.other)
    }
    if (b.kind === 'title') {
      if (cfg.title_style) applyStyleSpec(engine, b, cfg.title_style)
      if (cfg.renumber !== false && b.art?.type !== 'hero') b.number = String(++seq).padStart(2, '0')
    } else if (b.kind === 'text') {
      if (cfg.text_style) applyStyleSpec(engine, b, cfg.text_style)
      const tp = textPresets[cfg.text_preset]
      if (tp) Object.assign(b, tp)
      if (cfg.text_indent === 'on') b.indent = true
      else if (cfg.text_indent === 'off') b.indent = false
    } else if (b.kind === 'image') {
      if (cfg.image_style) applyStyleSpec(engine, b, cfg.image_style)
      if (typeof cfg.image_radius === 'number') b.radius = cfg.image_radius
      if (typeof cfg.image_width === 'number') b.width = cfg.image_width
    } else if (b.kind === 'quote') {
      if (cfg.quote_style) applyStyleSpec(engine, b, cfg.quote_style)
    } else if (b.kind === 'line') {
      if (cfg.line_style) applyStyleSpec(engine, b, cfg.line_style)
    } else if (b.kind === 'table') {
      if (cfg.table_style) applyStyleSpec(engine, b, cfg.table_style)
    }
    if (cfg.unify_color) {
      b.color = ''
      b.ownAccent = false
    }
  }
  engine.rememberSkins(d)
}

export function renderWeChatHtml(d) {
  const engine = getEngine()
  for (const skin of d.savedSkins || []) engine.bySkin.set(skin.id, skin)
  for (const item of d.savedArt || []) {
    if (item?.motif && item?.art) engine.registerCustomArt(item.motif, item.art)
  }
  return engine.output(d)
}

export function getCatalogSummary() {
  const engine = getEngine()
  return {
    colorSchemes: engine.colorSchemes.map((s) => ({
      id: s.id,
      name: s.name,
      colors: s.colors.map((hex, i) => ({ hex, name: s.names[i] })),
    })),
    blockKinds: Object.entries(engine.variants).map(([kind, list]) => ({
      kind,
      label: engine.kindLabel(kind),
      variants: list.map((name, index) => ({ index, name })),
    })),
    classicTemplates: engine.themes.map(([name, title, color], i) => ({
      id: 'base' + i,
      name,
      sampleTitle: title,
      color,
    })),
    illustrationEditions: engine.editions.map((e, i) => ({
      templateId: 'art' + i,
      motif: e.motif,
      name: e.name,
      ink: e.ink,
      accent: e.accent,
      subject: e.subject,
      artTypes: Object.entries(engine.artLabels).map(([type, label]) => ({
        type,
        kind: engine.artKinds[type],
        label,
      })),
    })),
    themeCatalog: engine.catalog.map((t, i) => ({
      index: i,
      id: t.id,
      name: t.name,
      group: t.group,
      tag: t.tag,
      primary: t.primary,
    })),
  }
}
