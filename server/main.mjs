import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { service, SyncError } from './wechat.mjs'

const limit = 16 * 1024 * 1024
async function read(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || ''))
    throw new SyncError('需要 JSON 请求', 415)
  let n = 0
  const parts = []
  for await (const chunk of req) {
    n += chunk.length
    if (n > limit) throw new SyncError('图文过大，请减少图片', 413)
    parts.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'))
  } catch {
    throw new SyncError('图文格式错误', 400)
  }
}
export function createApp(env, transport) {
  const { WX_APP_ID: appid, WX_APP_SECRET: secret, YEJIAN_KEY: key } = env
  if (
    !/^wx[a-zA-Z0-9]{16}$/.test(appid || '') ||
    !/^[A-Za-z0-9_-]{24,128}$/.test(secret || '') ||
    !/^[a-zA-Z0-9_-]{32,128}$/.test(key || '')
  ) {
    throw Error('请检查 WX_APP_ID、WX_APP_SECRET、YEJIAN_KEY 配置。')
  }
  const expected = Buffer.from('Bearer ' + key)
  const wx = service({ appid, secret, dir: env.DATA_DIR || resolve('data'), transport })
  const app = createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(JSON.stringify(body))
    }
    try {
      if (req.method === 'GET' && req.url === '/healthz')
        return send(200, { service: 'yejian', version: 1, configured: true })
      const auth = Buffer.from(req.headers.authorization || '')
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
        return send(401, { error: '连接码错误，请核对服务器上的连接码。' })
      if (req.method === 'GET' && req.url === '/v1/check')
        return send(200, { ...(await wx.test()), account: appid.slice(-4) })
      if (req.method === 'POST' && req.url === '/v1/drafts')
        return send(200, await wx.save(await read(req)))
      return send(404, { error: '找不到该接口，请检查域名及服务版本。' })
    } catch (e) {
      if (e instanceof SyncError) send(e.status, { error: e.message, wxCode: e.code })
      else send(500, { error: '同步服务异常，请检查服务端数据目录权限与磁盘空间。' })
    }
  })
  app.requestTimeout = 90000
  app.headersTimeout = 12000
  return app
}
// 在首次配置前只提供健康状态，所有业务请求均返回 503。
export function startMode(env) {
  if (env.WX_APP_ID || env.WX_APP_SECRET || env.YEJIAN_KEY) return createApp(env)
  return createServer((req, res) => {
    const health = req.method === 'GET' && req.url === '/healthz'
    res.writeHead(health ? 200 : 503, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(health
      ? { service: 'yejian', version: 1, configured: false }
      : { error: '服务等待配置。请先在电脑上运行「配置公众号.cmd」。' }))
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = startMode(process.env)
  app.listen(Number(process.env.PORT || 18743), '127.0.0.1', () => console.log('页间草稿服务已启动'))
}
