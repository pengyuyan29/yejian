import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'

export class SyncError extends Error {
  constructor(message, status = 422, code = 0) {
    super(message)
    this.status = status
    this.code = code
  }
}

const hints = {
  40001: '请核对 AppSecret 与 AppID 是否匹配',
  40007: '请检查封面是否能作为永久图片素材',
  40013: '请核对公众号 AppID',
  40014: '微信凭据无效，请检查服务器设置',
  40125: '请检查服务器上的 AppSecret',
  40164: '请将服务器访问微信时使用的公网出口 IP 加入公众号 API IP 白名单',
  40243: '请在微信开发者平台解冻 AppSecret',
  42001: '微信凭据已过期',
  45001: '图片太大，请缩小图片',
  45002: '图文内容过长，请精简正文',
  45003: '请缩短标题',
  45009: '微信接口调用次数已达上限，请稍后重试',
  48001: '当前公众号没有该接口权限，请检查公众号接口权限',
  50002: '公众号状态受限，请检查后台通知',
}
const digest = (data) => createHash('sha256').update(data).digest('hex')
const invalid = (msg) => {
  throw new SyncError(msg, 400)
}
function parseArticle(data) {
  if (!data || typeof data !== 'object') invalid('图文数据格式错误')
  const { title, html, images, cover, author = '', digest: intro = '' } = data
  for (const [name, value, max] of [
    ['标题', title, 64],
    ['作者', author, 16],
    ['摘要', intro, 120],
  ]) {
    if (typeof value !== 'string' || [...value].length > max) invalid(name + '最多 ' + max + ' 字')
  }
  if (!title.trim() || typeof html !== 'string' || !html.trim()) invalid('请填写标题和正文')
  if (!Array.isArray(images) || !Number.isInteger(cover) || cover < 0 || cover >= images.length)
    invalid('请选择封面')
  if (images.length > 40 || html.length > 1000000) invalid('图片或正文超出同步上限')
  {
    // 文本由编辑器转义，限制只针对标签及其属性。
    for (const tag of html.match(/<[^>]*>/g) || []) {
      if (
        /<(?!\/?(?:section|span|img|br|strong|b|em|i|u|s|del|p|blockquote|ul|ol|li|table|thead|tbody|tfoot|tr|th|td|hr|h[1-6]|code|pre)\b)|\son\w+\s*=|url\s*\(|data:|javascript:/i.test(
          tag,
        )
      )
        invalid('正文含不支持的标签或属性')
    }
  }
  if ([...html].length > 20000) invalid('正文含样式已超过 20000 字符，请精简组件或拆分文章')
  const pictures = images.map((s, i) => {
    if (typeof s !== 'string' || s.length > 1350000 || !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(s))
      invalid('第 ' + (i + 1) + ' 张图片格式不正确或过大')
    const bytes = Buffer.from(s, 'base64')
    if (bytes.length > 1000000 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217)
      invalid('请重新选择第 ' + (i + 1) + ' 张图片')
    return bytes
  })
  const used = new Set()
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const attr = tag.match(/ src="yj:(\d+)"/)
    if (!attr || !pictures[+attr[1]] || (tag.match(/src\s*=/gi) || []).length !== 1)
      invalid('正文图片引用无效')
    used.add(+attr[1])
  }
  return { title: title.trim(), html, pictures, cover, author, intro, used }
}

export function service({ appid, secret, dir, transport = fetch }) {
  let token,
    expires = 0,
    pending,
    busy = false
  function check(json, label) {
    if (json.errcode) {
      const code = Number(json.errcode)
      throw new SyncError(
        label + '失败（微信 ' + code + '）。' + (hints[code] || '请核对微信后台权限和文章内容。'),
        422,
        code,
      )
    }
    return json
  }
  async function call(path, body, label, method = 'POST') {
    let data
    try {
      const multipart = body instanceof FormData
      const response = await transport('https://api.weixin.qq.com/cgi-bin/' + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(25000),
        headers: multipart || !body ? {} : { 'Content-Type': 'application/json; charset=utf-8' },
        body: multipart ? body : body ? JSON.stringify(body) : undefined,
      })
      if (!response.ok) throw Error()
      data = await response.json()
      if (!data || typeof data !== 'object') throw Error()
    } catch {
      throw new SyncError(label + '未收到有效响应，请检查服务器网络。', 502)
    }
    return check(data, label)
  }
  async function credential() {
    if (token && Date.now() < expires) return token
    if (!pending)
      pending = call(
        'stable_token',
        { grant_type: 'client_credential', appid, secret, force_refresh: false },
        '获取微信凭据',
      )
        .then((data) => {
          if (!data.access_token) throw new SyncError('微信没有返回访问凭据', 502)
          token = data.access_token
          expires = Date.now() + Math.max(0, (Number(data.expires_in) || 7200) - 300) * 1000
          return token
        })
        .finally(() => {
          pending = null
        })
    return pending
  }
  async function api(path, body, label, query = '', method = 'POST') {
    for (let i = 0; i < 2; i++) {
      const key = await credential()
      try {
        return await call(path + '?access_token=' + encodeURIComponent(key) + query, body, label, method)
      } catch (e) {
        if (i || ![40014, 42001].includes(e.code)) throw e
        if (token === key) token = null
      }
    }
  }
  async function upload(bytes, cover, i) {
    const form = new FormData()
    form.append('media', new Blob([bytes], { type: 'image/jpeg' }), 'image.jpg')
    if (cover) {
      const result = await api('material/add_material', form, '上传封面', '&type=image')
      if (!result.media_id) throw new SyncError('封面上传未返回素材编号', 502)
      return result.media_id
    }
    const result = await api('media/uploadimg', form, '上传正文图片 ' + (i + 1))
    if (!/^https?:\/\/[a-z0-9.-]+\/[^"'<>\s]+$/i.test(result.url || ''))
      throw new SyncError('未取得微信正文图片地址', 502)
    return result.url
  }
  async function save(data) {
    if (busy) throw new SyncError('另一篇文章正在同步，请稍后再试。', 409)
    busy = true
    try {
      const { title, html, pictures, cover, author, intro, used } = parseArticle(data)
      const id = digest(JSON.stringify([appid, title, html, pictures.map(digest), cover, author, intro]))
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const file = join(dir, id + '.json')
      const previous = await readFile(file, 'utf8')
        .then(JSON.parse)
        .catch((e) => {
          if (e.code !== 'ENOENT') throw e
        })
      if (previous?.media_id && Date.now() - previous.time < 86400000)
        return { media_id: previous.media_id, reused: true }
      if (previous?.pending)
        throw new SyncError('上次提交结果不明确，请先核对微信草稿箱。记录编号 ' + id.slice(0, 12), 409)
      if (previous) await unlink(file)
      const urls = []
      for (const i of used) urls[i] = await upload(pictures[i], false, i)
      const content = html.replace(/<img\b[^>]*>/gi, (tag) =>
        tag.replace(/ src="yj:(\d+)"/, (_, i) => ' src="' + urls[+i] + '"'),
      )
      if (Buffer.byteLength(content) > 1000000 || [...content].length > 20000)
        invalid('正文连同样式超过微信上限，请减少组件或拆成多篇')
      const thumb_media_id = await upload(pictures[cover], true, cover)
      const article = { article_type: 'news', title, content, thumb_media_id, need_open_comment: 0 }
      if (author) article.author = author
      if (intro) article.digest = intro
      // 写入前保留请求标记，连接中断时不自动重发创建草稿请求。
      await writeFile(file, JSON.stringify({ pending: true, time: Date.now() }), {
        flag: 'wx',
        mode: 0o600,
      })
      try {
        const result = await api('draft/add', { articles: [article] }, '新增草稿')
        if (!result.media_id) throw Error()
        const receipt = { media_id: result.media_id, time: Date.now() }
        await writeFile(file + '.tmp', JSON.stringify(receipt), { mode: 0o600 })
        await rename(file + '.tmp', file)
        return { media_id: result.media_id, reused: false }
      } catch (e) {
        if (e.code && typeof e.code === 'number') {
          await unlink(file)
          throw e
        }
        throw new SyncError('提交结果不明确，请先核对微信草稿箱。记录编号 ' + id.slice(0, 12), 502)
      }
    } finally {
      busy = false
    }
  }
  async function test() {
    const info = await api('draft/count', null, '查询草稿数量', '', 'GET')
    if (!Number.isInteger(info.total_count)) throw new SyncError('微信未返回草稿数量', 502)
    return { count: info.total_count }
  }
  return { save, test }
}
