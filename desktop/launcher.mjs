#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { startDesktopServer } from './server.mjs'
import { DEFAULT_DESKTOP_PORT, getDataDir } from './shared/store.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const require = createRequire(import.meta.url)
const { LocalFileSystem } = require('./local-fs.cjs')
const { DraftClient } = require('./draft-client.cjs')
const { DesktopUpdates } = require('./updates.cjs')

function findDesktopBrowser() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge']
  return candidates.find((p) => fs.existsSync(p)) || null
}

async function main() {
  const headless = process.argv.includes('--server-only')
  const dataDir = getDataDir()
  const localFs = new LocalFileSystem(REPO_ROOT)
  const draftClient = new DraftClient(dataDir, null)

  let broadcaster = () => {}
  const updates = new DesktopUpdates({
    dataDir,
    appVersion: '1.0.0',
    sendJs: (code) => broadcaster({ type: 'eval_js', code }),
    distReleasesDir: path.join(REPO_ROOT, 'dist', 'releases'),
  })

  const { server, port, broadcastEvent } = await startDesktopServer({
    localFs,
    draftClient,
    updates,
    port: DEFAULT_DESKTOP_PORT,
  })
  broadcaster = broadcastEvent

  const url = `http://127.0.0.1:${port}/index.html`
  console.log(`[yejian-desktop] 编辑器地址: ${url}`)
  console.log(`[yejian-desktop] MCP Streamable HTTP: http://127.0.0.1:${port}/mcp`)
  console.log(`[yejian-desktop] MCP stdio 命令: node "${path.join(__dirname, 'mcp', 'server.mjs')}"`)

  if (headless) return

  // Prefer native Electron only when explicitly requested via --electron and binary responds fast
  if (process.argv.includes('--electron')) {
    try {
      const electronPath = require('electron')
      const probe = spawn(electronPath, ['--version'], { stdio: 'ignore' })
      const ok = await new Promise((resolve) => {
        const t = setTimeout(() => {
          probe.kill()
          resolve(false)
        }, 2500)
        probe.on('exit', (code) => {
          clearTimeout(t)
          resolve(code === 0)
        })
        probe.on('error', () => {
          clearTimeout(t)
          resolve(false)
        })
      })
      if (ok) {
        server.close()
        const child = spawn(electronPath, [__dirname], { stdio: 'inherit' })
        child.on('exit', (code) => process.exit(code ?? 0))
        return
      }
    } catch {
      // fall through to standalone App Window
    }
  }

  const browser = findDesktopBrowser()
  if (!browser) {
    console.log(`[yejian-desktop] 未检测到 Chrome/Edge，请在浏览器打开: ${url}`)
    return
  }

  const profileDir = path.join(dataDir, 'app-window-profile')
  fs.mkdirSync(profileDir, { recursive: true })
  const child = spawn(
    browser,
    [
      `--app=${url}`,
      '--window-size=1380,860',
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
    { stdio: 'ignore' },
  )
  child.on('exit', () => {
    server.close()
    process.exit(0)
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
