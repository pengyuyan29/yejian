'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const https = require('node:https')

const HOST = (process.env.YEJIAN_SYNC_SERVER || '').replace(/\/+$/, '')

class DraftClient {
  constructor(dataDir, safeStorage = null) {
    this.dataDir = dataDir
    this.safeStorage = safeStorage
    this.keyFile = path.join(dataDir, 'draft-connection.json')
    fs.mkdirSync(dataDir, { recursive: true })
  }

  paired() {
    try {
      if (!fs.existsSync(this.keyFile)) return false
      const parsed = JSON.parse(fs.readFileSync(this.keyFile, 'utf8'))
      return !!(parsed && parsed.data)
    } catch {
      return false
    }
  }

  _machineKey() {
    const seed = `${os.hostname()}:${os.userInfo().username}:yejian-desktop-v1`
    return crypto.createHash('sha256').update(seed).digest()
  }

  _saveKey(value) {
    let payload
    if (this.safeStorage && this.safeStorage.isEncryptionAvailable && this.safeStorage.isEncryptionAvailable()) {
      const buf = this.safeStorage.encryptString(value)
      payload = { mode: 'dpapi', data: buf.toString('base64') }
    } else {
      const iv = crypto.randomBytes(12)
      const cipher = crypto.createCipheriv('aes-256-gcm', this._machineKey(), iv)
      const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
      const tag = cipher.getAuthTag()
      payload = { mode: 'gcm', data: Buffer.concat([iv, tag, enc]).toString('base64') }
    }
    fs.writeFileSync(this.keyFile, JSON.stringify(payload, null, 2), 'utf8')
  }

  _readKey() {
    const parsed = JSON.parse(fs.readFileSync(this.keyFile, 'utf8'))
    if (parsed.mode === 'dpapi') {
      if (!this.safeStorage || !this.safeStorage.decryptString) {
        throw new Error('safeStorage unavailable')
      }
      return this.safeStorage.decryptString(Buffer.from(parsed.data, 'base64'))
    }
    const raw = Buffer.from(parsed.data, 'base64')
    const iv = raw.subarray(0, 12)
    const tag = raw.subarray(12, 28)
    const enc = raw.subarray(28)
    const decipher = crypto.createDecipheriv('aes-256-gcm', this._machineKey(), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8')
  }

  _request(key, article) {
    return new Promise((resolve) => {
      const endpoint = article == null ? '/v1/check' : '/v1/drafts'
      const url = new URL(HOST + endpoint)
      const bodyBuf = article != null ? Buffer.from(article, 'utf8') : null
      if (bodyBuf && bodyBuf.length > 16777216) {
        return resolve({ error: '图文超过 16 MB，请减少图片。' })
      }
      const headers = {
        Authorization: 'Bearer ' + key,
      }
      if (bodyBuf) {
        headers['Content-Type'] = 'application/json'
        headers['Content-Length'] = bodyBuf.length
      }
      const req = https.request(
        {
          hostname: url.hostname,
          port: url.port || 443,
          path: url.pathname,
          method: bodyBuf ? 'POST' : 'GET',
          headers,
          timeout: bodyBuf ? 310000 : 60000,
        },
        (res) => {
          const chunks = []
          let total = 0
          res.on('data', (c) => {
            if (total < 16384) {
              chunks.push(c)
              total += c.length
            }
          })
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8')
            let parsed = null
            try {
              parsed = JSON.parse(text)
            } catch {
              parsed = null
            }
            if (res.statusCode !== 200) {
              const fallback =
                res.statusCode === 401
                  ? '请核对连接码'
                  : res.statusCode === 413
                    ? '图文过大，请减少图片'
                    : '请检查反向代理和服务状态，提交后请先查看微信草稿箱'
              return resolve({
                error: (parsed && parsed.error) || `HTTP ${res.statusCode} · ${fallback}`,
              })
            }
            resolve(parsed || { error: '响应格式不正确，请检查服务器配置。' })
          })
        },
      )
      req.on('timeout', () => {
        req.destroy(new Error('ETIMEDOUT'))
      })
      req.on('error', (err) => {
        if (err && err.code === 'ENOTFOUND') {
          resolve({ error: '无法解析同步服务器域名，请检查自建服务器地址、域名解析与网络。' })
        } else if (err && /CERT|SSL|TLS/i.test(String(err.code || err.message))) {
          resolve({ error: 'HTTPS 证书验证失败，请检查服务器证书及设备时间。' })
        } else {
          resolve({
            error:
              article != null
                ? '连接中断，请先核对微信草稿箱，避免重复创建。'
                : '无法连接，请检查网络及服务器配置。',
          })
        }
      })
      if (bodyBuf) req.write(bodyBuf)
      req.end()
    })
  }

  async execute(action, input) {
    try {
      if (action === 'clear') {
        if (fs.existsSync(this.keyFile)) fs.unlinkSync(this.keyFile)
        return { cleared: true }
      }
      if (action === 'check') {
        const key = !String(input || '').trim() && this.paired() ? this._readKey() : String(input || '').trim()
        if (!/^[a-zA-Z0-9_-]{32,128}$/.test(key)) {
          return { error: '请输入服务器生成的连接码。' }
        }
        const reply = await this._request(key, null)
        if (typeof reply.count === 'number' && reply.count >= 0 && !reply.error) {
          this._saveKey(key)
          return reply
        }
        return reply.error ? reply : { error: '未能验证草稿读取权限。' }
      }
      if (action === 'send') {
        const key = this._readKey()
        const reply = await this._request(key, input)
        if (reply.error || reply.media_id) return reply
        return { error: '没有收到草稿编号，请到微信后台核对。' }
      }
      return { error: '无法识别的操作' }
    } catch {
      return { error: '无法读取本机连接设置，请重新输入连接码。' }
    }
  }
}

module.exports = { DraftClient }
