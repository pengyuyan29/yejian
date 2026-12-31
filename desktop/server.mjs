import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { ASSETS_DIR, DIST_ART_DIR, RESOURCES_ART_DIR, REPO_ROOT } from './shared/engine.mjs'
import {
  DEFAULT_DESKTOP_PORT,
  ensureInitialArticle,
  ensureStoreDirs,
  getDataDir,
  listArticles,
  readState,
  saveArticle,
  setActiveArticle,
  deleteArticle,
  clearMcpLogs,
  registerInProcessNotifier,
} from './shared/store.mjs'
import { createYejianMcpServer } from './shared/mcp-core.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_DIR = path.join(__dirname, 'renderer')

const MCP_TOOL_NAMES = [
  'list_articles',
  'get_article',
  'list_styles_and_templates',
  'create_article',
  'update_article_meta',
  'add_block',
  'update_block',
  'delete_block',
  'move_block',
  'apply_template',
  'import_markdown',
  'quick_format',
  'export_article',
  'open_article',
  'delete_article',
]

function mimeForExt(ext) {
  return (
    {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.json': 'application/json; charset=utf-8',
    }[ext.toLowerCase()] || 'application/octet-stream'
  )
}

function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        req.destroy()
        return reject(new Error('Body too large'))
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (!raw.trim()) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch (e) {
        reject(new Error('Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res, status, data) {
  const buf = Buffer.from(JSON.stringify(data), 'utf8')
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
  })
  res.end(buf)
}

export function startDesktopServer({ localFs, draftClient, updates, makeThumbnail, port = DEFAULT_DESKTOP_PORT } = {}) {
  ensureStoreDirs()
  ensureInitialArticle()

  const sseClients = new Set()

  function broadcastEvent(payload) {
    const line = `data: ${JSON.stringify(payload)}\n\n`
    for (const res of sseClients) {
      try {
        res.write(line)
      } catch {
        sseClients.delete(res)
      }
    }
  }

  registerInProcessNotifier((payload) => {
    broadcastEvent(payload)
  })

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://127.0.0.1:${port}`)
      const pathname = decodeURIComponent(url.pathname)

      // 1) Streamable HTTP MCP Endpoint (/mcp)
      if (pathname === '/mcp') {
        if (req.method === 'OPTIONS') {
          res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id',
          })
          return res.end()
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req)
          const mcpServer = createYejianMcpServer()
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
            enableJsonResponse: true,
          })
          res.on('close', () => {
            transport.close().catch(() => {})
            mcpServer.close().catch(() => {})
          })
          await mcpServer.connect(transport)
          await transport.handleRequest(req, res, body)
          return
        }
        if (req.method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            name: 'yejian-editor',
            transport: 'streamable-http',
            endpoint: `http://127.0.0.1:${actualPort}/mcp`,
            tools: MCP_TOOL_NAMES,
          })
        }
        res.writeHead(405)
        return res.end()
      }

      // 2) SSE event stream for live renderer refresh
      if (pathname === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        })
        res.write(`data: ${JSON.stringify({ type: 'connected', revision: readState().revision })}\n\n`)
        sseClients.add(res)
        req.on('close', () => sseClients.delete(res))
        return
      }

      // 3) Sync notify webhook (from standalone stdio MCP process)
      if (pathname === '/api/sync-notify' && req.method === 'POST') {
        const body = await readJsonBody(req, 1024 * 1024)
        broadcastEvent(body)
        return sendJson(res, 200, { ok: true })
      }

      // 4) Desktop REST API for bidirectional article persistence
      if (pathname === '/api/docs/metas' && req.method === 'GET') {
        const docs = ensureInitialArticle()
        const st = readState()
        const metas = docs.map((d) => ({
          id: d.id,
          updated: Number(d.updated || 0),
          title: d.title || '',
          category: d.category || '',
          uploaded: Boolean(d.uploaded),
          uploadedAt: Number(d.uploadedAt || 0),
        }))
        return sendJson(res, 200, { metas, activeDocId: st.activeDocId, revision: st.revision })
      }

      if (pathname.startsWith('/api/docs/') && req.method === 'GET') {
        const id = pathname.slice('/api/docs/'.length)
        const docs = listArticles()
        const found = docs.find((d) => d.id === id)
        if (!found) return sendJson(res, 404, { error: 'Not found' })
        return sendJson(res, 200, { ok: true, doc: found })
      }

      if (pathname === '/api/docs' && req.method === 'GET') {
        const docs = ensureInitialArticle()
        const st = readState()
        return sendJson(res, 200, { docs, activeDocId: st.activeDocId, revision: st.revision })
      }

      if (pathname === '/api/docs' && req.method === 'POST') {
        const body = await readJsonBody(req)
        if (!body.doc) return sendJson(res, 400, { error: 'Missing doc' })
        const saved = saveArticle(body.doc, {
          setActive: body.setActive !== false,
          notify: false,
          source: 'desktop-ui',
        })
        return sendJson(res, 200, { ok: true, id: saved.id })
      }

      if (pathname.startsWith('/api/docs/') && req.method === 'DELETE') {
        const id = pathname.slice('/api/docs/'.length)
        deleteArticle(id, { notify: false, source: 'desktop-ui' })
        return sendJson(res, 200, { ok: true })
      }

      if (pathname === '/api/active' && req.method === 'POST') {
        const body = await readJsonBody(req)
        if (body.id) {
          try {
            setActiveArticle(body.id, { notify: false, source: 'desktop-ui' })
          } catch {
            // ignore if article not yet mirrored
          }
        }
        return sendJson(res, 200, { ok: true })
      }

      if (pathname === '/api/mcp-info' && req.method === 'GET') {
        const st = readState()
        const mcpScript = path.join(__dirname, 'mcp', 'server.mjs')
        const httpUrl = `http://127.0.0.1:${actualPort}/mcp`
        const stdioConfig = {
          mcpServers: {
            'yejian-editor': {
              command: 'node',
              args: [mcpScript],
            },
          },
        }
        const httpConfig = {
          mcpServers: {
            'yejian-editor': {
              url: httpUrl,
            },
          },
        }
        return sendJson(res, 200, {
          ok: true,
          port: actualPort,
          httpUrl,
          mcpScript,
          dataDir: getDataDir(),
          tools: MCP_TOOL_NAMES,
          stdioConfigJson: JSON.stringify(stdioConfig, null, 2),
          httpConfigJson: JSON.stringify(httpConfig, null, 2),
          logs: st.mcpLogs || [],
        })
      }

      if (pathname === '/api/mcp-logs' && req.method === 'DELETE') {
        clearMcpLogs()
        return sendJson(res, 200, { ok: true })
      }

      // 4b) Native Yejian bridge HTTP fallback (used when launched via standalone App Window without Electron preload)
      if (pathname === '/api/bridge/listLocalDir' && req.method === 'GET') {
        const rel = url.searchParams.get('rel') || ''
        const mode = url.searchParams.get('mode') || 'image'
        const q = url.searchParams.get('q') || ''
        return sendJson(res, 200, localFs ? localFs.listLocalDir(rel, mode, q) : { granted: false, shortcuts: [], dirs: [], files: [] })
      }

      if (pathname === '/api/bridge/readLocalText' && req.method === 'GET') {
        const rel = url.searchParams.get('rel') || ''
        return sendJson(res, 200, localFs ? localFs.readLocalText(rel) : { ok: false, error: '无法读取文件' })
      }

      if (pathname === '/api/bridge/listMedia' && req.method === 'GET') {
        const bucket = url.searchParams.get('bucket') || 'all'
        const q = url.searchParams.get('q') || ''
        return sendJson(res, 200, localFs ? localFs.listMedia(bucket, q) : { granted: false, buckets: [], items: [] })
      }

      if (pathname === '/api/bridge/paired' && req.method === 'GET') {
        return sendJson(res, 200, { paired: draftClient ? draftClient.paired() : false })
      }

      if (pathname === '/api/bridge/draft' && req.method === 'POST') {
        const body = await readJsonBody(req)
        const result = draftClient
          ? await draftClient.execute(String(body.action || ''), String(body.input || ''))
          : { error: '桌面端同步服务未初始化' }
        return sendJson(res, 200, result)
      }

      if (pathname === '/api/bridge/refreshPack' && req.method === 'POST') {
        const body = await readJsonBody(req, 65536)
        if (updates) {
          updates.refreshLibrary(Number(body.local || 0), Boolean(body.manual)).catch(() => {})
        }
        return sendJson(res, 200, { ok: true })
      }

      // 5) Local file system & media routes (matching Android WebViewClient)
      if (pathname === '/fs/thumb' || pathname === '/fs/raw') {
        const rel = url.searchParams.get('path') || ''
        const abs = localFs?.resolveSafeFile(rel)
        if (!abs || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
          res.writeHead(404)
          return res.end()
        }
        if (pathname === '/fs/thumb' && makeThumbnail && !abs.toLowerCase().endsWith('.svg')) {
          const thumb = makeThumbnail(abs)
          if (thumb) {
            res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=300' })
            return res.end(thumb)
          }
        }
        res.writeHead(200, { 'Content-Type': localFs.mimeType(abs), 'Cache-Control': 'max-age=60' })
        return fs.createReadStream(abs).pipe(res)
      }

      if (pathname.startsWith('/media/thumb/') || pathname.startsWith('/media/full/')) {
        const isThumb = pathname.startsWith('/media/thumb/')
        const id = pathname.split('/').pop()
        const abs = localFs?.resolveMediaId(id)
        if (!abs || !fs.existsSync(abs)) {
          res.writeHead(404)
          return res.end()
        }
        if (isThumb && makeThumbnail && !abs.toLowerCase().endsWith('.svg')) {
          const thumb = makeThumbnail(abs)
          if (thumb) {
            res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=300' })
            return res.end(thumb)
          }
        }
        res.writeHead(200, { 'Content-Type': localFs.mimeType(abs), 'Cache-Control': 'max-age=60' })
        return fs.createReadStream(abs).pipe(res)
      }

      // 6) Realistic art assets (/art/<name>)
      if (pathname.startsWith('/art/')) {
        const name = pathname.slice('/art/'.length)
        if (!/^[a-z0-9_-]+\.(svg|webp|png)$/i.test(name)) {
          res.writeHead(404)
          return res.end()
        }
        const candidates = [
          path.join(getDataDir(), 'art', name),
          path.join(DIST_ART_DIR, name),
          path.join(RESOURCES_ART_DIR, name),
        ]
        const hit = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile())
        if (!hit) {
          res.writeHead(404)
          return res.end()
        }
        res.writeHead(200, { 'Content-Type': mimeForExt(path.extname(hit)), 'Cache-Control': 'max-age=3600' })
        return fs.createReadStream(hit).pipe(res)
      }

      // 7) Desktop extra assets
      if (pathname === '/desktop-bridge.js' || pathname === '/desktop-extra.css') {
        const file = path.join(RENDERER_DIR, pathname.slice(1))
        if (!fs.existsSync(file)) {
          res.writeHead(404)
          return res.end()
        }
        res.writeHead(200, { 'Content-Type': mimeForExt(path.extname(file)), 'Cache-Control': 'no-cache' })
        return fs.createReadStream(file).pipe(res)
      }

      // 8) Main index.html (tablet UI + desktop bridge injection)
      if (pathname === '/' || pathname === '/index.html') {
        let html = fs.readFileSync(path.join(ASSETS_DIR, 'index.html'), 'utf8')
        html = html.replace("connect-src 'none'", "connect-src 'self'")
        html = html.replace(
          '</head>',
          '    <link rel="stylesheet" href="desktop-extra.css" />\n  </head>',
        )
        html = html.replace(
          '</body>',
          '    <script src="desktop-bridge.js"></script>\n  </body>',
        )
        const buf = Buffer.from(html, 'utf8')
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': buf.length,
          'Cache-Control': 'no-cache',
        })
        return res.end(buf)
      }

      // 9) Tablet static assets from app/src/main/assets/
      const cleanName = pathname.replace(/^\/+/, '')
      if (/^[a-z0-9_-]+\.(js|css|svg|html|md|png|webp)$/i.test(cleanName)) {
        const file = path.join(ASSETS_DIR, cleanName)
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          res.writeHead(200, { 'Content-Type': mimeForExt(path.extname(file)), 'Cache-Control': 'no-cache' })
          return fs.createReadStream(file).pipe(res)
        }
      }

      res.writeHead(404)
      res.end('Not Found')
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { error: err?.message || 'Internal Server Error' })
      }
    }
  })

  let actualPort = port
  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && port !== 0) {
        server.listen(0, '127.0.0.1', () => {
          actualPort = server.address().port
          resolve({ server, port: actualPort, broadcastEvent })
        })
      } else {
        reject(err)
      }
    })
    server.listen(port, '127.0.0.1', () => {
      actualPort = server.address().port
      resolve({ server, port: actualPort, broadcastEvent })
    })
  })
}
