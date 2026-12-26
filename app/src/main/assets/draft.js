'use strict'
let sending = false
let coverSrc = ''
function syncDialog() {
  if (!window.Yejian?.draft) return notify('当前环境暂不支持公众号同步')
  if (sending) return notify('正在同步，请稍候')
  if (!Yejian.paired()) return connectionDialog()
  if (!doc.title.trim()) return notify('请先填写文章标题')
  if (!doc.blocks.some((b) => b.text.trim() || b.other.trim() || hasPhoto(b)))
    return notify('请添加正文或图片')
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
      '<div id="draftStatus" role="status"></div>' +
      btn('sendDraft', 'send', '创建微信草稿', 'primary wide') +
      btn('connect', 'style', '连接设置', 'wide'),
    'draft',
  )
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
        ? btn('sync', 'send', '返回草稿设置', 'wide') + btn('unpair', '', '清除本机连接码', 'danger wide')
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
  lockDraft(false)
  if (result.error) return statusDraft(result.error, true)
  if (action === 'clear') return connectionDialog('已清除本机连接码。')
  if (action === 'check') {
    connectionDialog('连接成功 · AppID 尾号 ' + result.account + ' · 现有 ' + result.count + ' 篇草稿')
    $('dialog').querySelector('[data-do="sync"] span').textContent = '继续同步'
    return
  }
  if (!result.media_id) return statusDraft('没有收到草稿编号，请到微信后台核对。', true)
  showDialog(
    result.reused ? '已同步过此版本' : '微信草稿已创建',
    '<p>' +
      esc(doc.title) +
      '</p><div class="hint">' +
      (result.reused
        ? '24 小时内已同步过相同内容，本次未重复创建。'
        : '可在微信公众平台的草稿箱里检查排版和封面。') +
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
    } catch {
      const fb = document.createElement('section')
      fb.setAttribute('style', 'height:1px;border-top:1px solid #d7e2f0;margin:8px 0')
      svg.replaceWith(fb)
    }
  }

  // 2. Convert any remaining <img> not yet referencing yj:N into registered JPEG images
  const imgs = [...host.querySelectorAll('img')]
  for (const img of imgs) {
    const src = (img.getAttribute('src') || '').trim()
    if (/^yj:\d+$/.test(src)) continue
    if (!src || /^javascript:/i.test(src)) {
      img.remove()
      continue
    }
    try {
      const id = await registerImage(src)
      img.setAttribute('src', 'yj:' + id)
    } catch {
      img.remove()
    }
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
  lockDraft(true)
  try {
    const data = clone(doc),
      ids = new Map(),
      images = []
    async function add(src) {
      if (ids.has(src)) return ids.get(src)
      statusDraft('正在处理第 ' + (images.length + 1) + ' 张图片…')
      const data = src.startsWith('data:image/jpeg;base64,') ? src : await jpeg(src)
      if (data.length > 1333300)
        throw Error('第 ' + (images.length + 1) + ' 张图片太大，请裁剪或更换图片。')
      const id = images.push(data.split(',')[1]) - 1
      ids.set(src, id)
      return id
    }
    for (const b of data.blocks)
      if (hasPhoto(b)) {
        b.src = 'yj:' + (await add(b.src))
        if (b.kind === 'grid' && b.variant === 3) b.src2 = 'yj:' + (await add(b.src2))
      }
    const cover = await add(coverSrc)
    await prepareArt(data, async (src) => 'yj:' + (await add(src)))
    const safeHtml = await prepareDraftHtml(output(data), add)
    if (images.length > 40) throw Error('图片和插画合计超过 40 张，请减少图片后重试。')
    const json = JSON.stringify({
      title: data.title.trim(),
      html: safeHtml,
      images,
      cover,
      author,
      digest,
    })
    if (json.length > 16000000) throw Error('图文超过传输上限，请减少图片。')
    statusDraft('正在上传图片并创建草稿，请保持应用打开…')
    Yejian.draft('send', json)
  } catch (e) {
    lockDraft(false)
    statusDraft(e.message || '准备图片失败', true)
  }
}
