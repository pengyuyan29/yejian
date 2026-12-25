'use strict'
let sending = false
let coverSrc = ''
function syncDialog() {
  if (!window.Yejian?.draft) return notify('请在安卓应用内打开公众号同步')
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
  showDialog(
    '公众号连接',
    '<div class="endpoint">' +
      icon('glass') +
      ' editer.660304.xyz</div>' +
      '<div class="hint">' +
      (paired ? '已保存连接码，可直接测试或输入新码。' : '首次使用时，填写服务器为这台平板生成的连接码。') +
      '</div>' +
      '<label>平板连接码<input id="pairKey" type="password" autocomplete="off" maxlength="128" spellcheck="false" placeholder="' +
      (paired ? '留空沿用已保存的连接码' : '请输入连接码') +
      '"></label>' +
      '<div id="draftStatus" role="status">' +
      esc(message) +
      '</div>' +
      btn('checkDraft', 'check', '测试连接并保存', 'primary wide') +
      (paired
        ? btn('sync', 'send', '返回草稿设置', 'wide') + btn('unpair', '', '清除本机连接码', 'danger wide')
        : '') +
      btn('legacy', 'book', '旧版网页写入（实验）', 'wide'),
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
  const key = $('pairKey').value.trim()
  if (action === 'check' && !key && !Yejian.paired()) return statusDraft('请填写平板连接码', true)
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
    if (images.length > 40) throw Error('图片和插画合计超过 40 张，请减少图片后重试。')
    const json = JSON.stringify({
      title: data.title.trim(),
      html: output(data),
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
