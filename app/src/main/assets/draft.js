'use strict'
let sending = false
let coverSrc = ''
let pendingSingleDraftDocId = ''
let batchDraftResolver = null
let pendingBatchSyncIds = null
let batchSyncState = null

function releaseBatchSyncState() {
  if (batchSyncState && !batchSyncState.running) {
    batchSyncState = null
  }
}

function isValidJpegBase64(b64) {
  if (!b64 || b64.length < 8) return false
  if (!b64.startsWith('/9j/')) return false
  const rawStart = Math.max(0, b64.length - 12)
  const start = rawStart - (rawStart % 4)
  try {
    const tail = atob(b64.slice(start))
    return tail.endsWith('\xff\xd9')
  } catch {
    return false
  }
}

function firstDocPhoto(d) {
  if (!d?.blocks) return ''
  for (const b of d.blocks) {
    if (!hasPhoto(b)) continue
    if (b.src) return b.src
    if (b.kind === 'grid' && b.variant === 3 && b.src2) return b.src2
  }
  return ''
}

function docHasBody(d) {
  if (typeof d?.hasBody === 'boolean') return d.hasBody
  return (d?.blocks || []).some(
    (b) => (b.text || '').trim() || (b.other || '').trim() || hasPhoto(b) || b.kind === 'table' || b.kind === 'custom',
  )
}

function validateArticleForDraft(d, coverVal) {
  const title = String(d?.title || '').trim()
  if (!title) return { ok: false, reason: '缺少文章标题' }
  if ([...title].length > 64) return { ok: false, reason: '标题超过 64 字' }
  if (!docHasBody(d)) return { ok: false, reason: '正文与图片为空' }
  if (!coverVal) return { ok: false, reason: '缺少封面（点击左侧选图或设置默认封面）', needCover: true }
  return { ok: true, reason: '' }
}

async function buildDraftPayload(targetDoc, coverSrcVal, author, digest, onProgress, reviewOnly = false) {
  const check = validateArticleForDraft(targetDoc, coverSrcVal)
  if (!check.ok && !(reviewOnly && check.needCover)) throw Error(check.reason)
  author = String(author || '').trim()
  digest = String(digest || '').trim()
  if ([...author].length > 16) throw Error('作者超过 16 字，请缩短署名。')
  if ([...digest].length > 120) throw Error('摘要超过 120 字，请缩短摘要。')
  const data = clone(targetDoc)
  for (const skin of data.savedSkins || []) bySkin.set(skin.id, skin)
  for (const item of data.savedArt || []) if (item?.motif && item?.art) registerCustomArt(item.motif, item.art)
  const ids = new Map()
  const images = []
  async function add(src) {
    if (ids.has(src)) return ids.get(src)
    onProgress?.('正在处理第 ' + (images.length + 1) + ' 张图片…')
    if (images.length >= 40) throw Error('图片、插画和封面合计超过 40 张，请减少图片或复用正文配图。')
    let encoded
    let b64
    try {
      encoded = src.startsWith('data:image/jpeg;base64,') && src.length <= 1333300 ? src : await jpeg(src)
      const comma = encoded.indexOf(',')
      b64 = comma >= 0 ? encoded.slice(comma + 1) : ''
      if (!isValidJpegBase64(b64)) throw Error()
    } catch {
      throw Error('第 ' + (images.length + 1) + ' 张图片无法转换，请裁剪或更换图片。')
    }
    const id = images.push(b64) - 1
    ids.set(src, id)
    return id
  }
  for (const b of data.blocks) {
    if (hasPhoto(b)) {
      b.src = 'yj:' + (await add(b.src))
      if (b.kind === 'grid' && b.variant === 3) b.src2 = 'yj:' + (await add(b.src2))
    }
  }
  const cover = coverSrcVal ? await add(coverSrcVal) : null
  await prepareArt(data, async (src) => 'yj:' + (await add(src)))
  const review = {}
  const html = await prepareDraftHtml(output(data, review), add)
  // 同一张图片在正文重复出现时，每处都要换成微信链接。
  let chars = [...html].length
  for (const [, id] of html.matchAll(/<img\b[^>]* src="yj:(\d+)"/g)) {
    if (!images[Number(id)]) throw Error('正文图片引用无效，请检查自制组件。')
    chars += 256 - ('yj:' + id).length
  }
  if (chars > 20000) {
    throw Error('合并后正文含样式和图片链接预计 ' + chars + '/20000 字符，请精简自制组件或拆分文章。')
  }
  const json = JSON.stringify({ title: data.title.trim(), html, images, cover, author, digest })
  if (new TextEncoder().encode(json).length > 16000000) throw Error('图文超过传输上限，请减少或缩小图片。')
  if (reviewOnly) {
    return '正文预计 ' + chars + '/20000 字符 · 图片 ' + images.length + '/40 张' +
      (review.merged ? ' · 已合并 ' + review.merged + ' 处相邻正文' : '') +
      (cover === null ? ' · 还需选择封面' : '') +
      (chars > 19000 ? ' · 接近上限，建议精简样式' : '')
  }
  return json
}

async function reviewDraft() {
  const el = $('draftReview')
  if (!el) return
  const selected = coverSrc
  el.textContent = '正在本地检查正文和图片…'
  el.classList.remove('danger')
  try {
    const result = await buildDraftPayload(doc, selected, $('author')?.value, $('intro')?.value, null, true)
    if (selected === coverSrc) el.textContent = result
  } catch (e) {
    if (selected !== coverSrc) return
    el.classList.add('danger')
    el.textContent = e.message
  }
}

function draftReviewDialog() {
  if (sending) return notify('正在同步，请稍候')
  if (dirty) flushDraft()
  coverSrc = firstDocPhoto(doc)
  showDialog(
    '上传自检',
    '<div id="draftReview" role="status"></div>' +
      '<div class="hint">按排版后的正文计算，每处图片链接预留 256 字符。自检只在本机进行。</div>' +
      btn('close', 'check', '返回编辑', 'primary wide'),
    'draft',
  )
  reviewDraft()
}

function sendDraftPayloadAsync(json) {
  return new Promise((resolve) => {
    batchDraftResolver = resolve
    Yejian.draft('send', json)
  })
}
function syncDialog() {
  if (!window.Yejian?.draft) return notify('当前环境暂不支持公众号同步')
  if (sending) return notify('正在同步，请稍候')
  if (!Yejian.paired()) return connectionDialog()
  if (!doc.title.trim()) return notify('请先填写文章标题')
  const check = validateArticleForDraft(doc, firstDocPhoto(doc))
  if (!check.ok && !check.needCover) return notify(check.reason)
  const photos = [
    ...new Set(
      doc.blocks.flatMap((b) =>
        !hasPhoto(b) ? [] : b.kind === 'grid' && b.variant === 3 ? [b.src, b.src2] : [b.src],
      ),
    ),
  ]
  coverSrc = photos[0] || ''
  showDialog(
    '同步到微信草稿箱',
    '<div class="draftName">' +
      esc(doc.title) +
      '</div><label>封面 · 可点选正文图片或从相册选择</label>' +
      '<div id="covers">' +
      photos
        .map(
          (src, i) =>
            '<button class="thumb ' +
            (i ? '' : 'chosen') +
            '" data-do="cover"><img src="' +
            esc(src) +
            '" alt="正文图片 ' +
            (i + 1) +
            '"></button>',
        )
        .join('') +
      btn('pickCover', 'add', '相册', 'bubble') +
      btn('cropCover', 'crop', '裁剪封面', 'bubble') +
      '</div>' +
      '<label>作者<input id="author" maxlength="16" placeholder="选填" value="' +
      esc(localStorage.author || '') +
      '"></label>' +
      '<label>摘要<textarea id="intro" maxlength="120" rows="2" placeholder="留空使用正文摘要"></textarea></label>' +
      '<div class="hint">将新建一篇草稿，不会发布。封面会上传到公众号永久素材库。</div>' +
      '<div id="draftReview" role="status"></div><div id="draftStatus" role="status"></div>' +
      btn('sendDraft', 'send', '创建微信草稿', 'primary wide') +
      btn('connect', 'style', '连接设置', 'wide'),
    'draft',
  )
  reviewDraft()
}
function connectionDialog(message = '') {
  const paired = Yejian.paired()
  const savedHost = window.Yejian?.getSyncServer ? String(window.Yejian.getSyncServer() || '') : ''
  showDialog(
    '公众号一键导入连接',
    '<div class="hint">' +
      (paired
        ? '已保存连接设置，可直接测试或更新服务器地址与连接码。'
        : '页间不连接任何第三方服务器，请填写你自建的同步服务器地址与连接码。') +
      '</div>' +
      '<label>自建同步服务器地址（HTTPS）<input id="syncServerUrl" type="url" autocomplete="off" spellcheck="false" placeholder="https://sync.example.com" value="' +
      esc(savedHost) +
      '"></label>' +
      '<label>连接码<input id="pairKey" type="password" autocomplete="off" maxlength="128" spellcheck="false" placeholder="' +
      (paired ? '留空沿用已保存的连接码' : '请输入服务器生成的连接码') +
      '"></label>' +
      '<div id="draftStatus" role="status">' +
      esc(message) +
      '</div>' +
      btn('checkDraft', 'check', '测试连接并保存', 'primary wide') +
      (paired
        ? (pendingBatchSyncIds?.length
            ? btn('batchSyncResume', 'send', '继续批量同步（' + pendingBatchSyncIds.length + ' 篇）', 'wide')
            : btn('sync', 'send', '返回草稿设置', 'wide')) +
          btn('unpair', '', '清除本机连接码', 'danger wide')
        : '') +
      btn('helpTab:sync', 'book', '公众号一键导入配置指引…', 'wide'),
    'draft',
  )
}
function statusDraft(message, failed = false) {
  const el = $('draftStatus')
  if (el) {
    el.textContent = message
    el.classList.toggle('danger', failed)
  }
}
function lockDraft(value) {
  sending = value
  $('dialog')
    .querySelectorAll('button,input,textarea')
    .forEach((el) => (el.disabled = value))
}
function connectDraft(action) {
  if (sending) return
  const hostInput = $('syncServerUrl')
  if (action === 'check' && hostInput) {
    const hostVal = hostInput.value.trim().replace(/\/+$/, '')
    if (!hostVal) return statusDraft('请先填写自建同步服务器地址（如 https://sync.example.com）', true)
    if (!/^https:\/\//i.test(hostVal) && !/^http:\/\/(127\.0\.0\.1|localhost)/i.test(hostVal)) {
      return statusDraft('同步服务器地址请以 https:// 开头', true)
    }
    if (window.Yejian?.setSyncServer) window.Yejian.setSyncServer(hostVal)
  }
  const key = $('pairKey').value.trim()
  if (action === 'check' && !key && !Yejian.paired()) return statusDraft('请填写连接码', true)
  lockDraft(true)
  statusDraft('正在连接服务器并检查微信草稿读取权限…')
  Yejian.draft(action, key)
}
function draftResult(action, result) {
  if (action === 'send' && batchDraftResolver) {
    const resolve = batchDraftResolver
    batchDraftResolver = null
    resolve(result || { error: '未收到服务器响应' })
    return
  }
  lockDraft(false)
  if (result.error) {
    pendingSingleDraftDocId = ''
    return statusDraft(result.error, true)
  }
  if (action === 'clear') return connectionDialog('已清除本机连接码。')
  if (action === 'check') {
    connectionDialog('连接成功 · AppID 尾号 ' + result.account + ' · 现有 ' + result.count + ' 篇草稿')
    const nextBtn = $('dialog')?.querySelector('[data-do="batchSyncResume"] span, [data-do="sync"] span')
    if (nextBtn) nextBtn.textContent = pendingBatchSyncIds?.length ? '继续批量同步（' + pendingBatchSyncIds.length + ' 篇）' : '继续同步'
    return
  }
  if (!result.media_id) {
    pendingSingleDraftDocId = ''
    return statusDraft('没有收到草稿编号，请到微信后台核对。', true)
  }
  const uploadedId = pendingSingleDraftDocId || doc?.id || ''
  pendingSingleDraftDocId = ''
  if (uploadedId && typeof window.archiveDocsAsUploaded === 'function') {
    window.archiveDocsAsUploaded({ id: uploadedId, mediaId: result.media_id }).catch(() => {})
  }
  showDialog(
    result.reused ? '已同步过此版本' : '微信草稿已创建',
    '<p>' +
      esc(doc.title) +
      '</p><div class="hint">' +
      (result.reused
        ? '24 小时内已同步过相同内容，本次未重复创建；文章已自动归档至「已上传」。'
        : '可在微信公众平台的草稿箱里检查排版和封面；文章已自动归档至「已上传」。') +
      '</div>' +
      '<label>草稿编号<input readonly value="' +
      esc(result.media_id) +
      '"></label>' +
      btn('close', 'check', '完成', 'primary wide'),
    'draft',
  )
}
function selectCover(el) {
  $('covers')
    .querySelectorAll('.thumb')
    .forEach((item) => item.classList.toggle('chosen', item === el))
  coverSrc = el.querySelector('img').getAttribute('src')
  reviewDraft()
}
$('coverFile').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  const object = URL.createObjectURL(file)
  try {
    if (!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type)) throw Error()
    const data = await jpeg(object)
    if (!$('covers') || sending) return
    $('customCover')?.remove()
    $('covers').insertAdjacentHTML(
      'afterbegin',
      '<button class="thumb" id="customCover" data-do="cover"><img alt="相册封面" src="' +
        data +
        '"></button>',
    )
    selectCover($('customCover'))
    $('covers').scrollLeft = 0
  } catch {
    statusDraft('无法读取这张封面，请更换图片。', true)
  } finally {
    URL.revokeObjectURL(object)
  }
}
function updateDraftCover(dataUrl) {
  if (!dataUrl || !$('covers') || sending) return
  $('customCover')?.remove()
  $('covers').insertAdjacentHTML(
    'afterbegin',
    '<button class="thumb" id="customCover" data-do="cover"><img alt="已裁剪封面" src="' +
      esc(dataUrl) +
      '"></button>',
  )
  selectCover($('customCover'))
  $('covers').scrollLeft = 0
}
function sanitizeDraftStyle(raw) {
  if (!raw) return ''
  return String(raw)
    .replace(/url\s*\([^)]*\)/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/(?:javascript|vbscript|data)\s*:/gi, '')
    .replace(/@import[^;]*;?/gi, '')
    .replace(/position\s*:\s*fixed\s*;?/gi, '')
    .replace(/;;+/g, ';')
    .trim()
}
async function svgToDraftJpeg(svgEl) {
  const cloneSvg = svgEl.cloneNode(true)
  if (!cloneSvg.getAttribute('xmlns')) cloneSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const vb = (cloneSvg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  let w = parseFloat(cloneSvg.getAttribute('width'))
  let h = parseFloat(cloneSvg.getAttribute('height'))
  if (!Number.isFinite(w) || String(cloneSvg.getAttribute('width') || '').includes('%')) {
    w = vb.length === 4 && vb[2] > 0 ? vb[2] : 320
  }
  if (!Number.isFinite(h) || String(cloneSvg.getAttribute('height') || '').includes('%')) {
    h = vb.length === 4 && vb[3] > 0 ? vb[3] : 40
  }
  w = Math.max(24, Math.min(1200, Math.round(w)))
  h = Math.max(12, Math.min(1200, Math.round(h)))
  const scale = Math.min(3, Math.max(2, Math.floor(960 / Math.max(w, 1))))
  cloneSvg.setAttribute('width', String(w * scale))
  cloneSvg.setAttribute('height', String(h * scale))
  if (vb.length !== 4) cloneSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
  const xml = new XMLSerializer().serializeToString(cloneSvg)
  const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
  const dataUrl = await jpeg(uri)
  const maxWMatch = (svgEl.getAttribute('style') || '').match(/max-width\s*:\s*([^;]+)/i)
  const maxW = maxWMatch ? maxWMatch[1].trim() : w + 'px'
  return { dataUrl, maxW }
}
async function prepareDraftHtml(rawHtml, registerImage) {
  const host = document.createElement('div')
  host.innerHTML = String(rawHtml || '')

  // 1. Rasterize any inline <svg> into crisp Retina JPEG <img> (WeChat Draft API safe)
  const svgs = [...host.querySelectorAll('svg')]
  for (const svg of svgs) {
    try {
      const { dataUrl, maxW } = await svgToDraftJpeg(svg)
      const id = await registerImage(dataUrl)
      const img = document.createElement('img')
      img.setAttribute('src', 'yj:' + id)
      img.setAttribute('alt', '')
      img.setAttribute(
        'style',
        'display:block;width:100%;max-width:' + maxW + ';height:auto;margin:0 auto',
      )
      svg.replaceWith(img)
    } catch (e) {
      throw Error('第 ' + (svgs.indexOf(svg) + 1) + ' 个矢量图转换失败。' + e.message)
    }
  }

  // 2. Convert any remaining <img> not yet referencing yj:N into registered JPEG images
  const imgs = [...host.querySelectorAll('img')]
  for (const img of imgs) {
    const src = (img.getAttribute('src') || '').trim()
    if (/^yj:\d+$/.test(src)) continue
    if (!src || /^javascript:/i.test(src)) throw Error('第 ' + (imgs.indexOf(img) + 1) + ' 张配图缺少有效来源。')
    const id = await registerImage(src)
    img.setAttribute('src', 'yj:' + id)
  }

  // 3. Recursively normalize all nodes to strict <section> / <span> / <img> / <br>
  const DROP_TAGS = new Set([
    'script',
    'style',
    'iframe',
    'object',
    'embed',
    'form',
    'input',
    'textarea',
    'select',
    'option',
    'noscript',
    'template',
    'canvas',
    'video',
    'audio',
    'source',
    'meta',
    'link',
    'head',
    'title',
  ])
  const INLINE_STYLES = {
    span: '',
    strong: 'font-weight:700;',
    b: 'font-weight:700;',
    em: 'font-style:italic;',
    i: 'font-style:italic;',
    u: 'text-decoration:underline;',
    s: 'text-decoration:line-through;',
    del: 'text-decoration:line-through;',
    strike: 'text-decoration:line-through;',
    code: 'font-family:monospace;',
    a: '',
    mark: '',
    small: 'font-size:0.88em;',
    sub: 'font-size:0.75em;vertical-align:sub;',
    sup: 'font-size:0.75em;vertical-align:super;',
    label: '',
    font: '',
    abbr: '',
    cite: 'font-style:italic;',
    q: '',
  }
  const BLOCK_EXTRA = {
    table: 'display:table;width:100%;border-collapse:collapse;',
    thead: 'display:table-header-group;',
    tbody: 'display:table-row-group;',
    tfoot: 'display:table-footer-group;',
    tr: 'display:table-row;',
    th: 'display:table-cell;font-weight:700;',
    td: 'display:table-cell;',
  }

  function serializeNode(node) {
    if (node.nodeType === 3) return esc(node.nodeValue || '')
    if (node.nodeType !== 1) return ''
    const tag = node.tagName.toLowerCase()
    if (DROP_TAGS.has(tag)) return ''
    if (tag === 'br') return '<br>'
    if (tag === 'hr') return '<section style="height:1px;border-top:1px solid #d7e2f0;margin:10px 0"></section>'
    if (tag === 'img') {
      const src = (node.getAttribute('src') || '').trim()
      if (!/^yj:\d+$/.test(src)) return ''
      const style = sanitizeDraftStyle(node.getAttribute('style') || 'display:block;width:100%;height:auto')
      const alt = esc(node.getAttribute('alt') || '')
      return '<img' + (style ? ' style="' + esc(style) + '"' : '') + ' alt="' + alt + '" src="' + src + '">'
    }
    let children = ''
    for (const child of node.childNodes) children += serializeNode(child)
    const rawStyle = sanitizeDraftStyle(node.getAttribute('style') || '')
    if (tag in INLINE_STYLES) {
      const merged = (INLINE_STYLES[tag] + rawStyle).trim()
      return '<span' + (merged ? ' style="' + esc(merged) + '"' : '') + '>' + children + '</span>'
    }
    // 自制组件外层与段落容器同宽，保留内容自身的全部样式。
    if (tag === 'section' && rawStyle === 'box-sizing:border-box;width:100%' &&
        node.parentElement?.getAttribute('style')?.startsWith('padding:0 0 ') &&
        node.childNodes.length === 1 && node.firstElementChild?.tagName === 'SECTION') return children
    const extra = BLOCK_EXTRA[tag] || ''
    const merged = (extra + rawStyle).trim()
    return '<section' + (merged ? ' style="' + esc(merged) + '"' : '') + '>' + children + '</section>'
  }

  let out = ''
  for (const child of host.childNodes) out += serializeNode(child)
  return out
}
async function sendDraft() {
  if (sending) return
  if (!coverSrc) return statusDraft('请先选择封面图片。', true)
  if ([...doc.title.trim()].length > 64) return statusDraft('请将标题缩短到 64 字以内。', true)
  const author = $('author').value.trim(),
    digest = $('intro').value.trim()
  localStorage.author = author
  flushDraft()
  pendingSingleDraftDocId = doc?.id || ''
  lockDraft(true)
  try {
    const json = await buildDraftPayload(doc, coverSrc, author, digest, (msg) => statusDraft(msg))
    statusDraft('正在上传图片并创建草稿，请保持应用打开…')
    Yejian.draft('send', json)
  } catch (e) {
    pendingSingleDraftDocId = ''
    lockDraft(false)
    statusDraft(e.message || '准备图片失败', true)
  }
}

async function batchSyncDialog(docIds) {
  if (!window.Yejian?.draft) return notify('当前环境暂不支持公众号同步')
  if (sending) return notify('正在同步，请稍候')
  const ids = [...new Set((docIds || []).filter(Boolean))]
  if (!ids.length) return notify('请先勾选至少一篇文章')
  if (!Yejian.paired()) {
    pendingBatchSyncIds = ids
    return connectionDialog('批量同步前请先配置并测试自建公众号同步服务器。')
  }
  pendingBatchSyncIds = null
  if (dirty) flushDraft()
  const items = []
  for (const id of ids) {
    const d = await request(dbStore().get(id))
    if (!d) continue
    const rawCover = firstDocPhoto(d)
    const thumb =
      rawCover && rawCover.startsWith('data:') && typeof makeThumbDataUrl === 'function'
        ? await makeThumbDataUrl(rawCover, 200)
        : rawCover
    items.push({
      id: d.id,
      title: String(d.title || ''),
      category: String(d.category || '').trim(),
      blockCount: (d.blocks || []).length,
      hasBody: docHasBody(d),
      hasDocPhoto: Boolean(rawCover),
      customCoverSrc: '',
      coverThumb: thumb,
      status: 'pending', // pending | running | ok | reused | error | skipped
      message: '',
      mediaId: '',
      archived: false,
      reviewDone: false,
      reviewOk: false,
      reviewText: '',
    })
  }
  if (!items.length) return notify('未找到选中的文章')
  batchSyncState = {
    items,
    author: localStorage.author || '',
    defaultCover: '',
    defaultCoverThumb: '',
    running: false,
    finished: false,
    stopRequested: false,
    doneCount: 0,
  }
  renderBatchSyncDialog()
}

function batchItemMetaCheck(item, st) {
  if (item.doc) {
    return validateArticleForDraft(item.doc, item.customCoverSrc || item.coverSrc || st.defaultCover)
  }
  const hasCover = Boolean(item.customCoverSrc || item.coverSrc || item.hasDocPhoto || st.defaultCover)
  return validateArticleForDraft(item, hasCover ? '1' : '')
}

function batchItemTitle(item) {
  return String((item.doc ? item.doc.title : item.title) || '未命名文章')
}

function batchItemCategory(item) {
  return String((item.doc ? item.doc.category : item.category) || '').trim()
}

function batchItemBlockCount(item) {
  return item.doc ? (item.doc.blocks || []).length : Number(item.blockCount || 0)
}

function updateBatchRowDom(idx) {
  const st = batchSyncState
  const list = $('dialog')?.querySelector('.batchSyncList')
  if (!st || !list) return
  const item = st.items[idx]
  const row = list.children[idx]
  if (!item || !row) return
  const check = batchItemMetaCheck(item, st)
  let rowCls = ''
  let tagCls = ''
  let tagText = !check.ok ? '待完善' : item.reviewDone ? (item.reviewOk ? '就绪' : '待完善') : '待自检'
  let subText = !check.ok
    ? check.reason
    : item.reviewDone
      ? item.reviewText
      : (batchItemCategory(item) ? batchItemCategory(item) + ' · ' : '') + batchItemBlockCount(item) + ' 个组件'
  let subCls = !check.ok || (item.reviewDone && !item.reviewOk) ? 'danger' : ''

  if (item.status === 'running') {
    rowCls = 'is-running'
    tagCls = 'running'
    tagText = '同步中'
    subText = item.message || '正在处理并上传…'
    subCls = ''
  } else if (item.status === 'ok') {
    rowCls = 'is-ok'
    tagCls = 'ok'
    tagText = item.archived ? '已归档' : '已创建'
    subText = (item.archived ? '已归档至「已上传」 · ' : '') + '草稿编号：' + item.mediaId
    subCls = 'ok'
  } else if (item.status === 'reused') {
    rowCls = 'is-ok'
    tagCls = 'ok'
    tagText = item.archived ? '已归档' : '已同步'
    subText = (item.archived ? '已归档至「已上传」 · 24 小时内已同步 · ' : '24 小时内已同步此版本 · ') + item.mediaId
    subCls = 'ok'
  } else if (item.status === 'error') {
    rowCls = 'is-err'
    tagCls = 'err'
    tagText = '失败'
    subText = item.message || '同步失败'
    subCls = 'danger'
  } else if (item.status === 'skipped') {
    tagText = '已跳过'
    subText = item.message || '用户已停止剩余任务'
    subCls = ''
  }
  row.className = 'batchSyncRow ' + rowCls
  const tag = row.querySelector('.batchStateTag')
  if (tag) {
    tag.className = 'batchStateTag ' + tagCls
    tag.textContent = tagText
  }
  const detail = row.querySelector('.batchRowInfo small')
  if (detail) {
    detail.className = subCls
    detail.textContent = subText
  }
}

function updateBatchProgressDom() {
  const st = batchSyncState
  if (!st) return
  const total = st.items.length
  const pct = total ? Math.round((st.doneCount * 100) / total) : 0
  const box = $('dialog')?.querySelector('.batchProgressBox')
  if (!box) return
  const strong = box.querySelector('.progressTop strong')
  if (strong) strong.textContent = st.doneCount + ' / ' + total
  const bar = box.querySelector('.progressTrack i')
  if (bar) bar.style.width = pct + '%'
}

async function reviewBatch(st, list) {
  const run = $('dialog')?.querySelector('[data-do="batchSyncRun"]')
  if (!run) return
  run.disabled = true
  let ready = 0
  for (const [idx, item] of st.items.entries()) {
    if (!list.isConnected || st !== batchSyncState || st.running) return
    const check = batchItemMetaCheck(item, st)
    if (!check.ok) {
      item.reviewDone = true
      item.reviewOk = false
      item.reviewText = check.reason
      updateBatchRowDom(idx)
      continue
    }
    if (item.reviewDone) {
      if (item.reviewOk) ready++
      updateBatchRowDom(idx)
      continue
    }
    const row = list.children[idx]
    const tag = row?.querySelector('.batchStateTag')
    if (tag) tag.textContent = '自检中'
    try {
      const fullDoc = item.doc || (item.id ? await request(dbStore().get(item.id)) : null)
      if (!fullDoc) throw Error('未找到本地文章')
      const cover = item.customCoverSrc || item.coverSrc || firstDocPhoto(fullDoc) || st.defaultCover
      const result = await buildDraftPayload(fullDoc, cover, '', '', null, true)
      item.reviewDone = true
      item.reviewOk = true
      item.reviewText = result
      ready++
    } catch (e) {
      item.reviewDone = true
      item.reviewOk = false
      item.reviewText = e?.message || '自检未通过'
    }
    if (!list.isConnected || st !== batchSyncState || st.running) return
    updateBatchRowDom(idx)
    await new Promise((r) => setTimeout(r, 0))
  }
  if (!list.isConnected || st !== batchSyncState || st.running) return
  run.disabled = !ready
  const label = ready ? '开始批量同步（' + ready + ' 篇）' : '请先完善文章'
  const sp = run.querySelector('span')
  if (sp) sp.textContent = label
  run.title = label
  run.setAttribute('aria-label', label)
}

function renderBatchSyncDialog() {
  const st = batchSyncState
  if (!st) return
  const total = st.items.length
  const pct = total ? Math.round((st.doneCount * 100) / total) : 0
  let okCount = 0
  let reusedCount = 0
  let errCount = 0
  let archivedCount = 0

  const rowsHtml = st.items
    .map((item, idx) => {
      const effectiveThumb = item.coverThumb || item.coverSrc || st.defaultCoverThumb || st.defaultCover
      const check = batchItemMetaCheck(item, st)
      if (item.status === 'ok') okCount++
      if (item.status === 'reused') reusedCount++
      if (item.status === 'error') errCount++
      if (item.archived) archivedCount++

      let rowCls = ''
      let tagCls = ''
      let tagText = !check.ok ? '待完善' : item.reviewDone ? (item.reviewOk ? '就绪' : '待完善') : '待自检'
      let subText = !check.ok
        ? check.reason
        : item.reviewDone
          ? item.reviewText
          : (batchItemCategory(item) ? batchItemCategory(item) + ' · ' : '') + batchItemBlockCount(item) + ' 个组件'
      let subCls = !check.ok || (item.reviewDone && !item.reviewOk) ? 'danger' : ''

      if (item.status === 'running') {
        rowCls = 'is-running'
        tagCls = 'running'
        tagText = '同步中'
        subText = item.message || '正在处理并上传…'
        subCls = ''
      } else if (item.status === 'ok') {
        rowCls = 'is-ok'
        tagCls = 'ok'
        tagText = item.archived ? '已归档' : '已创建'
        subText = (item.archived ? '已归档至「已上传」 · ' : '') + '草稿编号：' + item.mediaId
        subCls = 'ok'
      } else if (item.status === 'reused') {
        rowCls = 'is-ok'
        tagCls = 'ok'
        tagText = item.archived ? '已归档' : '已同步'
        subText = (item.archived ? '已归档至「已上传」 · 24 小时内已同步 · ' : '24 小时内已同步此版本 · ') + item.mediaId
        subCls = 'ok'
      } else if (item.status === 'error') {
        rowCls = 'is-err'
        tagCls = 'err'
        tagText = '失败'
        subText = item.message || '同步失败'
        subCls = 'danger'
      } else if (item.status === 'skipped') {
        tagText = '已跳过'
        subText = item.message || '用户已停止剩余任务'
        subCls = ''
      }

      const coverBtn =
        '<button type="button" class="batchRowCover" data-do="batchSyncPickCover:' +
        idx +
        '" title="点击更换此篇封面"' +
        (st.running ? ' disabled' : '') +
        '>' +
        (effectiveThumb ? '<img decoding="async" src="' + esc(effectiveThumb) + '" alt="">' : '<span>选封面</span>') +
        '</button>'

      const opsHtml = !st.running && !st.finished
        ? '<div class="batchRowOps">' +
          '<button type="button" data-do="batchSyncMoveUp:' + idx + '" title="上移"' + (idx === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
          '<button type="button" data-do="batchSyncMoveDown:' + idx + '" title="下移"' + (idx === total - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
          '<button type="button" class="danger" data-do="batchSyncRemove:' + idx + '" title="移出队列">' + icon('close') + '</button>' +
          '</div>'
        : ''

      return (
        '<div class="batchSyncRow ' +
        rowCls +
        '">' +
        coverBtn +
        '<div class="batchRowInfo"><strong>' +
        esc(batchItemTitle(item)) +
        '</strong><small class="' +
        subCls +
        '">' +
        esc(subText) +
        '</small></div>' +
        '<span class="batchStateTag ' +
        tagCls +
        '">' +
        tagText +
        '</span>' +
        opsHtml +
        '</div>'
      )
    })
    .join('')

  const progressHtml =
    st.running || st.finished
      ? '<div class="batchProgressBox">' +
        '<div class="progressTop"><span>' +
        (st.running
          ? '正在按顺序同步至微信草稿箱，上传成功后自动归档至「已上传」…'
          : '批量同步结束 · 新增 ' +
            okCount +
            ' 篇，复用 ' +
            reusedCount +
            ' 篇' +
            (archivedCount ? '（已自动归档 ' + archivedCount + ' 篇至「已上传」）' : '') +
            '，失败 ' +
            errCount +
            ' 篇') +
        '</span><strong>' +
        st.doneCount +
        ' / ' +
        total +
        '</strong></div>' +
        '<div class="progressTrack"><i style="width:' +
        pct +
        '%"></i></div></div>'
      : ''

  let actionsHtml = ''
  if (st.running) {
    actionsHtml =
      '<div class="dialogActions">' +
      '<button type="button" class="dangerBtn" data-do="batchSyncStop"' +
      (st.stopRequested ? ' disabled' : '') +
      '>' +
      icon('close') +
      '<span>' +
      (st.stopRequested ? '正在完成当前篇后停止…' : '停止剩余任务') +
      '</span></button></div>'
  } else if (st.finished) {
    actionsHtml =
      '<div class="dialogActions">' +
      btn('docsKeep', 'folder', '返回文章库', 'bubble') +
      (errCount > 0 ? btn('batchSyncRetryFailed', 'refresh', '重试失败项（' + errCount + '）', 'bubble') : '') +
      btn('close', 'check', '完成', 'primary') +
      '</div>'
  } else {
    actionsHtml =
      '<div class="dialogActions">' +
      btn('docsKeep', 'folder', '返回文章库', 'bubble') +
      btn('connect', 'style', '连接设置', 'bubble') +
      btn('batchSyncRun', 'send', '正在自检…', 'primary') +
      '</div>'
  }

  const prevScroll = $('dialog')?.querySelector('.batchSyncList')?.scrollTop || 0
  showDialog(
    '批量同步到微信草稿箱 <small>' + total + ' 篇</small>',
    '<div class="draft">' +
      '<div class="batchMetaGrid">' +
      '<label style="margin:0">统一作者（选填）<input id="batchAuthorInput" maxlength="16" placeholder="选填，将应用到本次同步的文章" value="' +
      esc(st.author) +
      '"' +
      (st.running ? ' disabled' : '') +
      '></label>' +
      '<div class="batchDefaultCoverWrap">' +
      '<div class="batchDefaultThumb">' +
      (st.defaultCoverThumb || st.defaultCover
        ? '<img decoding="async" src="' + esc(st.defaultCoverThumb || st.defaultCover) + '" alt="">'
        : '无图兜底') +
      '</div>' +
      '<button type="button" class="bubble" data-do="batchSyncPickDefaultCover"' +
      (st.running ? ' disabled' : '') +
      '>' +
      icon('image') +
      '<span>默认备用封面</span></button></div></div>' +
      progressHtml +
      '<div class="batchSyncList">' +
      rowsHtml +
      '</div>' +
      '<div class="hint">按顺序逐篇创建独立微信草稿，仅存入草稿箱不会发布；上传成功后自动归档至「已上传」。</div>' +
      actionsHtml +
      '</div>',
    'batchSyncSheet',
  )
  const listEl = $('dialog')?.querySelector('.batchSyncList')
  if (listEl && !st.running && !st.finished) reviewBatch(st, listEl)
  if (listEl && prevScroll) listEl.scrollTop = prevScroll
  const authorEl = $('batchAuthorInput')
  if (authorEl) {
    authorEl.oninput = () => {
      if (batchSyncState) batchSyncState.author = authorEl.value
    }
  }
}

async function runBatchSync(onlyFailed = false) {
  const st = batchSyncState
  if (!st || st.running || sending) return
  const author = String(st.author || '').trim()
  localStorage.author = author
  st.running = true
  st.finished = false
  st.stopRequested = false
  sending = true

  const targetIndices = []
  st.items.forEach((item, idx) => {
    const match = onlyFailed
      ? item.status === 'error' || item.status === 'skipped'
      : item.status !== 'ok' && item.status !== 'reused'
    if (match) {
      item.status = 'pending'
      item.message = ''
      targetIndices.push(idx)
    }
  })
  st.doneCount = st.items.filter((x) => x.status === 'ok' || x.status === 'reused').length
  renderBatchSyncDialog()

  try {
    for (const idx of targetIndices) {
      const item = st.items[idx]
      if (!item) continue
      if (st.stopRequested) {
        item.status = 'skipped'
        item.message = '已停止剩余任务'
        updateBatchRowDom(idx)
        continue
      }
      item.status = 'running'
      item.message = '正在读取文章并整理图片…'
      updateBatchRowDom(idx)
      try {
        const fullDoc = item.doc || (item.id ? await request(dbStore().get(item.id)) : null)
        if (!fullDoc) throw Error('未找到本地文章')
        const coverVal = item.customCoverSrc || item.coverSrc || firstDocPhoto(fullDoc) || st.defaultCover
        const check = validateArticleForDraft(fullDoc, coverVal)
        if (!check.ok) {
          item.status = 'error'
          item.message = check.reason
          st.doneCount++
          updateBatchRowDom(idx)
          updateBatchProgressDom()
          continue
        }
        const json = await buildDraftPayload(fullDoc, coverVal, author, '', (msg) => {
          item.message = msg
          updateBatchRowDom(idx)
        })
        item.message = '正在上传图片并创建微信草稿…'
        updateBatchRowDom(idx)
        const result = await sendDraftPayloadAsync(json)
        if (result?.error) {
          item.status = 'error'
          item.message = result.error
        } else if (result?.media_id) {
          item.status = result.reused ? 'reused' : 'ok'
          item.mediaId = result.media_id
          item.message = ''
          const archId = item.id || item.doc?.id || ''
          if (archId && typeof window.archiveDocsAsUploaded === 'function') {
            await window.archiveDocsAsUploaded({ id: archId, mediaId: result.media_id })
            item.archived = true
            item.category = typeof UPLOADED_CATEGORY !== 'undefined' ? UPLOADED_CATEGORY : '已上传'
          }
        } else {
          item.status = 'error'
          item.message = '未收到草稿编号，请到微信后台核对。'
        }
      } catch (e) {
        item.status = 'error'
        item.message = e?.message || '同步失败'
      }
      st.doneCount++
      updateBatchRowDom(idx)
      updateBatchProgressDom()
      await new Promise((r) => setTimeout(r, 0))
    }
  } finally {
    st.running = false
    st.finished = true
    sending = false
    batchDraftResolver = null
    renderBatchSyncDialog()
  }
}

function pickBatchCover(itemIndex = -1) {
  if (!batchSyncState || batchSyncState.running) return
  if (typeof openFilePicker === 'function') {
    openFilePicker({
      mode: 'image',
      title: itemIndex >= 0 ? '选择该篇封面' : '选择默认备用封面',
      confirmLabel: '设为封面',
      onSelect: async (picked) => {
        if (!batchSyncState || batchSyncState.running) return
        const data = picked.src.startsWith('data:image/jpeg;') ? picked.src : await jpeg(picked.src)
        const thumb = typeof makeThumbDataUrl === 'function' ? await makeThumbDataUrl(data, 200) : data
        if (itemIndex >= 0 && batchSyncState.items[itemIndex]) {
          batchSyncState.items[itemIndex].customCoverSrc = data
          batchSyncState.items[itemIndex].coverThumb = thumb
          batchSyncState.items[itemIndex].reviewDone = false
        } else {
          batchSyncState.defaultCover = data
          batchSyncState.defaultCoverThumb = thumb
          for (const it of batchSyncState.items) {
            if (!it.customCoverSrc && !it.hasDocPhoto) it.reviewDone = false
          }
        }
        renderBatchSyncDialog()
      },
    })
  } else {
    notify('请在文件选择器中选择封面')
  }
}

window.releaseBatchSyncState = releaseBatchSyncState
