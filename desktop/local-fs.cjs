'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg'])
const DOC_EXTS = new Set(['md', 'markdown', 'txt', 'text', 'html', 'htm', 'json', 'csv'])

class LocalFileSystem {
  constructor(repoRoot) {
    this.homeDir = os.homedir()
    this.repoRoot = repoRoot
    this.mediaIndex = new Map()
    this.mediaNextId = 1
  }

  _ext(name) {
    const idx = name.lastIndexOf('.')
    return idx >= 0 ? name.slice(idx + 1).toLowerCase() : ''
  }

  mimeType(filePath) {
    const ext = this._ext(filePath)
    return (
      {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        gif: 'image/gif',
        bmp: 'image/bmp',
        svg: 'image/svg+xml',
        avif: 'image/avif',
        md: 'text/plain; charset=utf-8',
        markdown: 'text/plain; charset=utf-8',
        txt: 'text/plain; charset=utf-8',
        text: 'text/plain; charset=utf-8',
        html: 'text/html; charset=utf-8',
        htm: 'text/html; charset=utf-8',
      }[ext] || 'application/octet-stream'
    )
  }

  resolveSafeFile(relPath) {
    const clean = String(relPath || '').trim().replace(/^\/+/, '')
    if (!clean) return this.homeDir
    if (clean === '__workspace__' || clean.startsWith('__workspace__/')) {
      const sub = clean.slice('__workspace__'.length).replace(/^\/+/, '')
      const target = path.resolve(this.repoRoot, sub)
      const rootNorm = path.resolve(this.repoRoot)
      if (target === rootNorm || target.startsWith(rootNorm + path.sep)) return target
      return null
    }
    const target = path.resolve(this.homeDir, clean)
    const homeNorm = path.resolve(this.homeDir)
    if (target === homeNorm || target.startsWith(homeNorm + path.sep)) return target
    return null
  }

  _relOf(absPath) {
    const rootNorm = path.resolve(this.repoRoot)
    if (absPath === rootNorm) return '__workspace__'
    if (absPath.startsWith(rootNorm + path.sep)) {
      return '__workspace__/' + absPath.slice(rootNorm.length + 1).replace(/\\/g, '/')
    }
    const homeNorm = path.resolve(this.homeDir)
    if (absPath === homeNorm) return ''
    if (absPath.startsWith(homeNorm + path.sep)) {
      return absPath.slice(homeNorm.length + 1).replace(/\\/g, '/')
    }
    return ''
  }

  _shortcuts() {
    const candidates = [
      ['', '主目录'],
      ['Desktop', '桌面'],
      ['Downloads', '下载'],
      ['Documents', '文档'],
      ['Pictures', '图片'],
      ['Pictures/Screenshots', '截图'],
      ['__workspace__/docs', '项目截图'],
    ]
    const out = []
    for (const [p, name] of candidates) {
      const abs = this.resolveSafeFile(p)
      try {
        if (abs && fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
          out.push({ path: p, name })
        }
      } catch {
        // skip unreadable shortcut
      }
    }
    return out
  }

  listLocalDir(relPath = '', mode = 'image', query = '') {
    const target = this.resolveSafeFile(relPath) || this.homeDir
    let isDir = false
    try {
      isDir = fs.statSync(target).isDirectory()
    } catch {
      isDir = false
    }
    const dir = isDir ? target : this.homeDir
    const normPath = this._relOf(dir)
    const parentPath = normPath.includes('/') ? normPath.slice(0, normPath.lastIndexOf('/')) : ''
    const allowed = mode === 'document' ? DOC_EXTS : IMAGE_EXTS
    const kw = String(query || '').trim().toLowerCase()

    const dirs = []
    const files = []

    const pushFile = (abs, st) => {
      const rel = this._relOf(abs)
      const enc = encodeURIComponent(rel)
      const obj = {
        id: 'fs:' + rel,
        relPath: rel,
        name: path.basename(abs),
        source: path.basename(path.dirname(abs)) || '本机存储',
        size: st.size,
        date: st.mtimeMs,
        ext: this._ext(abs),
        isDir: false,
      }
      if (mode !== 'document') {
        obj.thumb = 'fs/thumb?path=' + enc
        obj.src = 'fs/raw?path=' + enc
      }
      files.push(obj)
    }

    if (!kw) {
      let entries = []
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true })
      } catch {
        entries = []
      }
      for (const ent of entries) {
        if (ent.name.startsWith('.')) continue
        const abs = path.join(dir, ent.name)
        try {
          const st = fs.statSync(abs)
          if (st.isDirectory()) {
            const rel = this._relOf(abs)
            let count = 0
            try {
              count = fs.readdirSync(abs).filter((n) => !n.startsWith('.')).length
            } catch {
              count = 0
            }
            dirs.push({
              id: 'fsdir:' + rel,
              relPath: rel,
              name: ent.name,
              date: st.mtimeMs,
              count,
              isDir: true,
            })
          } else if (st.isFile() && allowed.has(this._ext(ent.name))) {
            pushFile(abs, st)
          }
        } catch {
          // ignore unreadable entry
        }
      }
      dirs.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
      files.sort((a, b) => b.date - a.date)
    } else {
      const queue = [[dir, 0]]
      let visited = 0
      while (queue.length && visited < 240 && files.length < 120) {
        const [cur, depth] = queue.shift()
        visited++
        let entries = []
        try {
          entries = fs.readdirSync(cur, { withFileTypes: true })
        } catch {
          continue
        }
        for (const ent of entries) {
          if (ent.name.startsWith('.') || ent.name === 'node_modules') continue
          const abs = path.join(cur, ent.name)
          try {
            const st = fs.statSync(abs)
            if (st.isDirectory()) {
              if (depth === 0 && ent.name.toLowerCase().includes(kw) && dirs.length < 40) {
                const rel = this._relOf(abs)
                dirs.push({ id: 'fsdir:' + rel, relPath: rel, name: ent.name, date: st.mtimeMs, isDir: true })
              }
              if (depth < 2) queue.push([abs, depth + 1])
            } else if (st.isFile() && allowed.has(this._ext(ent.name)) && ent.name.toLowerCase().includes(kw)) {
              pushFile(abs, st)
              if (files.length >= 120) break
            }
          } catch {
            // skip
          }
        }
      }
    }

    return {
      granted: true,
      rootName: '本机存储',
      path: normPath,
      parent: normPath ? parentPath : '',
      shortcuts: this._shortcuts(),
      dirs: dirs.slice(0, 120),
      files: files.slice(0, 200),
    }
  }

  readLocalText(relPath) {
    const abs = this.resolveSafeFile(relPath)
    if (!abs || !fs.existsSync(abs)) {
      return { ok: false, error: '无法读取该文件' }
    }
    try {
      const st = fs.statSync(abs)
      if (!st.isFile()) return { ok: false, error: '目标不是普通文件' }
      if (st.size > 512000) return { ok: false, error: '文件超过 500 KB，请分段后导入' }
      const text = fs.readFileSync(abs, 'utf8')
      if (text.includes('\0')) return { ok: false, error: '请选择 UTF-8 编码的 Markdown 或纯文本文件' }
      return { ok: true, text, size: st.size }
    } catch {
      return { ok: false, error: '读取文本文件失败' }
    }
  }

  listMedia(bucket = 'all', query = '') {
    const folders = [
      { name: '项目截图', dir: path.join(this.repoRoot, 'docs') },
      { name: '截图', dir: path.join(this.homeDir, 'Pictures', 'Screenshots') },
      { name: '图片', dir: path.join(this.homeDir, 'Pictures') },
      { name: '桌面', dir: path.join(this.homeDir, 'Desktop') },
      { name: '下载', dir: path.join(this.homeDir, 'Downloads') },
    ]
    const kw = String(query || '').trim().toLowerCase()
    const counts = new Map()
    const allItems = []
    const seenPaths = new Set()

    for (const f of folders) {
      if (!fs.existsSync(f.dir)) continue
      let entries = []
      try {
        entries = fs.readdirSync(f.dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const ent of entries) {
        if (!ent.isFile() || !IMAGE_EXTS.has(this._ext(ent.name))) continue
        const abs = path.join(f.dir, ent.name)
        if (seenPaths.has(abs)) continue
        seenPaths.add(abs)
        try {
          const st = fs.statSync(abs)
          counts.set(f.name, (counts.get(f.name) || 0) + 1)
          let id = null
          for (const [k, v] of this.mediaIndex.entries()) {
            if (v === abs) {
              id = k
              break
            }
          }
          if (!id) {
            id = String(this.mediaNextId++)
            this.mediaIndex.set(id, abs)
          }
          allItems.push({
            id,
            name: ent.name,
            bucket: f.name,
            size: st.size,
            date: st.mtimeMs,
            width: 0,
            height: 0,
            mime: this.mimeType(abs),
            thumb: 'media/thumb/' + id,
            src: 'media/full/' + id,
          })
        } catch {
          // ignore
        }
      }
    }

    allItems.sort((a, b) => b.date - a.date)
    const filtered = allItems
      .filter((it) => {
        if (bucket && bucket !== 'all' && it.bucket !== bucket) return false
        if (kw && !it.name.toLowerCase().includes(kw) && !it.bucket.toLowerCase().includes(kw)) return false
        return true
      })
      .slice(0, 180)

    const buckets = [{ id: 'all', name: '全部照片', count: allItems.length }]
    for (const [name, count] of counts.entries()) {
      buckets.push({ id: name, name, count })
    }
    return { granted: true, buckets, items: filtered }
  }

  resolveMediaId(id) {
    return this.mediaIndex.get(String(id)) || null
  }
}

module.exports = { LocalFileSystem }
