import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { getEngine, articleStats } from './engine.mjs'

export const DEFAULT_DESKTOP_PORT = Number(process.env.YEJIAN_DESKTOP_PORT || 28491)

export function getDataDir() {
  return process.env.YEJIAN_DATA_DIR
    ? path.resolve(process.env.YEJIAN_DATA_DIR)
    : path.join(os.homedir(), '.yejian-desktop')
}

export function ensureStoreDirs() {
  const root = getDataDir()
  const articlesDir = path.join(root, 'articles')
  const artDir = path.join(root, 'art')
  fs.mkdirSync(articlesDir, { recursive: true })
  fs.mkdirSync(artDir, { recursive: true })
  return { root, articlesDir, artDir, statePath: path.join(root, 'state.json') }
}

function atomicWriteJson(filePath, data) {
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, filePath)
}

function safeId(id) {
  const clean = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '')
  if (!clean) throw new Error('无效的文章 ID')
  return clean
}

export function readState() {
  const { statePath } = ensureStoreDirs()
  if (!fs.existsSync(statePath)) {
    return { activeDocId: '', revision: 0, mcpLogs: [] }
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'))
    return {
      activeDocId: parsed.activeDocId || '',
      revision: Number(parsed.revision || 0),
      mcpLogs: Array.isArray(parsed.mcpLogs) ? parsed.mcpLogs : [],
    }
  } catch {
    return { activeDocId: '', revision: 0, mcpLogs: [] }
  }
}

export function writeState(patch) {
  const { statePath } = ensureStoreDirs()
  const cur = readState()
  const next = {
    ...cur,
    ...patch,
    revision: cur.revision + 1,
    updatedAt: Date.now(),
  }
  if (next.mcpLogs.length > 80) next.mcpLogs = next.mcpLogs.slice(0, 80)
  atomicWriteJson(statePath, next)
  return next
}

export function listArticles() {
  const { articlesDir } = ensureStoreDirs()
  const files = fs.readdirSync(articlesDir).filter((f) => f.endsWith('.json'))
  const docs = []
  for (const f of files) {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(articlesDir, f), 'utf8'))
      if (d && d.id && Array.isArray(d.blocks)) docs.push(d)
    } catch {
      // skip corrupted temp files
    }
  }
  docs.sort((a, b) => (b.updated || 0) - (a.updated || 0))
  return docs
}

export function ensureInitialArticle() {
  let docs = listArticles()
  if (!docs.length) {
    const engine = getEngine()
    const sample = engine.makeDoc(0)
    saveArticle(sample, { setActive: true, notify: false })
    docs = [sample]
  }
  const st = readState()
  if (!st.activeDocId || !docs.some((d) => d.id === st.activeDocId)) {
    writeState({ activeDocId: docs[0].id })
  }
  return docs
}

export function getArticle(id) {
  const { articlesDir } = ensureStoreDirs()
  const filePath = path.join(articlesDir, `${safeId(id)}.json`)
  if (!fs.existsSync(filePath)) return null
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

export function getActiveArticle() {
  const docs = ensureInitialArticle()
  const st = readState()
  return docs.find((d) => d.id === st.activeDocId) || docs[0]
}

export function saveArticle(doc, { setActive = false, notify = true, source = 'mcp', summary = '' } = {}) {
  const { articlesDir } = ensureStoreDirs()
  const engine = getEngine()
  const id = safeId(doc.id || engine.uid())
  const normalized = {
    ...doc,
    id,
    title: String(doc.title ?? ''),
    theme: doc.theme || '#2d5b94',
    blocks: Array.isArray(doc.blocks) && doc.blocks.length ? doc.blocks : [engine.block('text', 0, '')],
    updated: Date.now(),
  }
  engine.rememberSkins(normalized)
  const filePath = path.join(articlesDir, `${id}.json`)
  atomicWriteJson(filePath, normalized)
  const st = writeState(setActive ? { activeDocId: id } : {})
  if (notify) {
    notifyRunningDesktop({
      type: 'article_updated',
      articleId: id,
      setActive,
      source,
      summary: summary || `已更新《${normalized.title || '未命名文章'}》`,
      revision: st.revision,
    })
  }
  return normalized
}

export function setActiveArticle(id, { notify = true, source = 'mcp' } = {}) {
  const doc = getArticle(id)
  if (!doc) throw new Error(`未找到文章: ${id}`)
  const st = writeState({ activeDocId: doc.id })
  if (notify) {
    notifyRunningDesktop({
      type: 'active_changed',
      articleId: doc.id,
      setActive: true,
      source,
      summary: `已切换到《${doc.title || '未命名文章'}》`,
      revision: st.revision,
    })
  }
  return doc
}

export function deleteArticle(id, { notify = true, source = 'mcp' } = {}) {
  const { articlesDir } = ensureStoreDirs()
  const clean = safeId(id)
  const filePath = path.join(articlesDir, `${clean}.json`)
  if (!fs.existsSync(filePath)) return false
  fs.unlinkSync(filePath)
  const remaining = listArticles()
  const st = readState()
  const nextActive =
    st.activeDocId === clean ? (remaining[0]?.id || '') : st.activeDocId
  const updatedState = writeState({ activeDocId: nextActive })
  if (notify) {
    notifyRunningDesktop({
      type: 'article_deleted',
      articleId: clean,
      activeDocId: nextActive,
      source,
      summary: '已删除文章',
      revision: updatedState.revision,
    })
  }
  return true
}

export function appendMcpLog(entry) {
  const cur = readState()
  const item = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    time: Date.now(),
    tool: entry.tool || 'unknown',
    ok: entry.ok !== false,
    summary: String(entry.summary || ''),
    articleId: entry.articleId || '',
  }
  const next = writeState({ mcpLogs: [item, ...cur.mcpLogs].slice(0, 60) })
  notifyRunningDesktop({ type: 'mcp_log', log: item, revision: next.revision })
  return item
}

export function clearMcpLogs() {
  return writeState({ mcpLogs: [] })
}

export function summarizeArticle(d, activeDocId = '') {
  const s = articleStats(d)
  const snippet = (d.blocks || [])
    .filter((b) => b.kind === 'text' || b.kind === 'quote')
    .map((b) => b.text)
    .join(' ')
    .trim()
    .slice(0, 96)
  return {
    id: d.id,
    title: d.title || '未命名文章',
    theme: d.theme,
    skin: d.skin || null,
    updated: d.updated,
    isActive: d.id === activeDocId,
    snippet,
    stats: s,
  }
}

let inProcessNotifier = null
export function registerInProcessNotifier(fn) {
  inProcessNotifier = fn
}

export function notifyRunningDesktop(payload) {
  if (typeof inProcessNotifier === 'function') {
    try {
      inProcessNotifier(payload)
      return
    } catch {
      // fall through
    }
  }
  if (process.env.YEJIAN_DISABLE_IPC_NOTIFY === '1') return
  try {
    const body = Buffer.from(JSON.stringify(payload), 'utf8')
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: DEFAULT_DESKTOP_PORT,
        path: '/api/sync-notify',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': body.length,
        },
        timeout: 400,
      },
      (res) => {
        res.resume()
      },
    )
    req.on('error', () => {})
    req.on('timeout', () => req.destroy())
    req.end(body)
  } catch {
    // ignore if desktop app is not running
  }
}
