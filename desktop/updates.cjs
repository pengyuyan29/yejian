'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const https = require('node:https')

const HOST = 'https://raw.githubusercontent.com/pengyuyan29/yejian/main/packs/'

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex')
}

function fetchBytes(relPath, limit, expectedHash = null) {
  return new Promise((resolve, reject) => {
    const req = https.get(HOST + relPath, { timeout: 15000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error(`HTTP ${res.statusCode}`))
      }
      const chunks = []
      let total = 0
      res.on('data', (chunk) => {
        total += chunk.length
        if (total > limit) {
          req.destroy(new Error('Response too large'))
          return
        }
        chunks.push(chunk)
      })
      res.on('end', () => {
        const buf = Buffer.concat(chunks)
        if (expectedHash && sha256Hex(buf) !== expectedHash) {
          return reject(new Error('SHA-256 mismatch'))
        }
        resolve(buf)
      })
    })
    req.on('timeout', () => req.destroy(new Error('Timeout')))
    req.on('error', reject)
  })
}

class DesktopUpdates {
  constructor({ dataDir, appVersion, sendJs, distReleasesDir }) {
    this.dataDir = dataDir
    this.artDir = path.join(dataDir, 'art')
    this.appVersion = appVersion || '1.0.0'
    this.sendJs = sendJs
    this.distReleasesDir = distReleasesDir
    fs.mkdirSync(this.artDir, { recursive: true })
  }

  _note(msg) {
    this.sendJs(`window.notify && notify(${JSON.stringify(msg)})`)
  }

  async _syncArtAssets(pack) {
    const list = Array.isArray(pack.assets) ? pack.assets : []
    const validName = /^[a-z0-9_-]{3,80}\.(svg|webp|png)$/
    const validHash = /^[0-9a-f]{64}$/
    for (const item of list) {
      const name = String(item.file || '')
      const expected = String(item.sha256 || '')
      if (!validName.test(name) || !validHash.test(expected)) throw new Error('Invalid asset entry')
      const dest = path.join(this.artDir, name)
      if (fs.existsSync(dest) && sha256Hex(fs.readFileSync(dest)) === expected) continue
      const localSeed = this.distReleasesDir ? path.join(this.distReleasesDir, 'art', name) : ''
      if (localSeed && fs.existsSync(localSeed) && sha256Hex(fs.readFileSync(localSeed)) === expected) {
        fs.copyFileSync(localSeed, dest)
        continue
      }
      const bytes = await fetchBytes('art/' + name, 524288, expected)
      const tmp = dest + '.tmp'
      fs.writeFileSync(tmp, bytes)
      fs.renameSync(tmp, dest)
    }
  }

  async refreshLibrary(localVersion, manual) {
    // 1) Try remote OTA resource pack first
    try {
      const meta = JSON.parse((await fetchBytes('resources.json', 8192)).toString('utf8'))
      const version = Number(meta.version)
      if (version > Number(localVersion || 0)) {
        const raw = (await fetchBytes(`library-${version}.json`, 2500000, meta.sha256)).toString('utf8')
        const pack = JSON.parse(raw)
        if (pack.version === version) {
          await this._syncArtAssets(pack)
          this.sendJs(`window.loadPack && loadPack(${JSON.stringify(raw)}, ${Boolean(manual)})`)
          return
        }
      } else if (manual) {
        this._note('模板和组件已是最新版本')
        return
      }
    } catch {
      // fall back to local dist/releases pack if available
    }

    // 2) Fallback to bundled local dist/releases resource pack (so realistic art loads offline!)
    try {
      if (this.distReleasesDir) {
        const metaPath = path.join(this.distReleasesDir, 'resources.json')
        if (fs.existsSync(metaPath)) {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
          const version = Number(meta.version)
          if (version > Number(localVersion || 0)) {
            const packPath = path.join(this.distReleasesDir, `library-${version}.json`)
            if (fs.existsSync(packPath)) {
              const raw = fs.readFileSync(packPath, 'utf8')
              const pack = JSON.parse(raw)
              await this._syncArtAssets(pack)
              this.sendJs(`window.loadPack && loadPack(${JSON.stringify(raw)}, ${Boolean(manual)})`)
              return
            }
          }
        }
      }
      if (manual) this._note('模板和组件已是本地最新版本')
    } catch {
      if (manual) this._note('暂时无法更新，已保留本地模板和组件')
    }
  }

  checkApp(manual) {
    if (manual) {
      this._note(`页间桌面端 v${this.appVersion} 已是最新版本（内置 MCP 服务）`)
    }
  }
}

module.exports = { DesktopUpdates }
