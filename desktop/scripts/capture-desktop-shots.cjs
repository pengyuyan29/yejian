'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow, ipcMain, nativeImage, safeStorage } = require('electron')
const { DraftClient } = require('../draft-client.cjs')
const { DesktopUpdates } = require('../updates.cjs')
const { LocalFileSystem } = require('../local-fs.cjs')

const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_RELEASES_DIR = path.join(REPO_ROOT, 'dist', 'releases')
const OUT_DIR = path.join(REPO_ROOT, 'desktop', 'showcase')
fs.mkdirSync(OUT_DIR, { recursive: true })

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yejian-desktop-shot-'))
process.env.YEJIAN_DATA_DIR = TMP_DATA

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function run() {
  const localFs = new LocalFileSystem(REPO_ROOT)
  const draftClient = new DraftClient(TMP_DATA, safeStorage)

  let win = null
  const evalJs = (code) => win && !win.isDestroyed() && win.webContents.executeJavaScript(code)

  const updates = new DesktopUpdates({
    dataDir: TMP_DATA,
    appVersion: '1.0.0',
    sendJs: (c) => evalJs(c),
    distReleasesDir: DIST_RELEASES_DIR,
  })

  ipcMain.on('yejian:paired', (ev) => { ev.returnValue = draftClient.paired() })
  ipcMain.on('yejian:listLocalDir', (ev, rel, mode, q) => {
    ev.returnValue = JSON.stringify(localFs.listLocalDir(rel, mode, q))
  })
  ipcMain.on('yejian:readLocalText', (ev, rel) => {
    ev.returnValue = JSON.stringify(localFs.readLocalText(rel))
  })
  ipcMain.on('yejian:listMedia', (ev, b, q) => {
    ev.returnValue = JSON.stringify(localFs.listMedia(b, q))
  })
  ipcMain.on('yejian:autoUpdate', (_ev, v) => updates.refreshLibrary(v, false))
  ipcMain.on('yejian:refreshPack', (_ev, v) => updates.refreshLibrary(v, true))
  ipcMain.on('yejian:updates', () => updates.checkApp(true))

  const { startDesktopServer } = await import('../server.mjs')
  const { appendMcpLog } = await import('../shared/store.mjs')

  // Seed realistic MCP call logs so the MCP control panel screenshot shows rich live activity
  appendMcpLog({ tool: 'quick_format', summary: '一键排版《页间 · 全平台公众号排版与 AI 协作体验》(盘古之白 + 自动编号)' })
  appendMcpLog({ tool: 'add_block', summary: '插入 table 组件到第 6 位（双端能力矩阵）' })
  appendMcpLog({ tool: 'create_article', summary: '创建《页间 · 全平台公众号排版与 AI 协作体验》（16 个组件）' })
  appendMcpLog({ tool: 'list_styles_and_templates', summary: '查询 14 套插画与 28 套主题模板目录' })

  const { server, port } = await startDesktopServer({
    localFs,
    makeThumbnail: (abs) => {
      try {
        const img = nativeImage.createFromPath(abs)
        if (img.isEmpty()) return null
        const s = img.getSize()
        const max = Math.max(s.width, s.height)
        return (max > 360 ? img.resize(s.width >= s.height ? { width: 360 } : { height: 360 }) : img).toJPEG(82)
      } catch {
        return null
      }
    },
    port: 0,
  })

  win = new BrowserWindow({
    width: 1360,
    height: 840,
    show: true,
    backgroundColor: '#eef3f9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })
  win.setMenuBarVisibility(false)

  await win.loadURL(`http://127.0.0.1:${port}/index.html`)
  await sleep(1400)

  // 1) Main Desktop 3-column workbench (with MCP badge on top right!)
  const shot1 = await win.webContents.capturePage()
  fs.writeFileSync(path.join(OUT_DIR, 'desktop-workbench.png'), shot1.toPNG())

  // 2) Open MCP Service & AI Integration dialog
  await evalJs(`document.querySelector('[data-do="mcpCenter"]')?.click()`)
  await sleep(550)
  const shot2 = await win.webContents.capturePage()
  fs.writeFileSync(path.join(OUT_DIR, 'desktop-mcp-panel.png'), shot2.toPNG())
  await evalJs(`document.querySelector('[data-do="close"]')?.click()`)
  await sleep(250)

  // 3) Open macOS Finder in-window local file picker (browsing real Desktop/project folder!)
  await evalJs(`document.querySelector('[data-do="macMenu:insert"]')?.click()`)
  await sleep(160)
  await evalJs(`document.querySelector('#menuLayer [data-do="quickAdd:image"]')?.click()`)
  await sleep(400)
  await evalJs(`document.querySelector('#finderDialog [data-do="finder:loc:fs:__workspace__/docs"]')?.click()`)
  await sleep(500)
  const shot3 = await win.webContents.capturePage()
  fs.writeFileSync(path.join(OUT_DIR, 'desktop-finder.png'), shot3.toPNG())
  await evalJs(`document.querySelector('[data-do="finder:close"]')?.click()`)
  await sleep(200)

  // 4) Open native Editable Table + right-click context menu preview
  await evalJs(`document.querySelector('[data-do="macMenu:insert"]')?.click()`)
  await sleep(150)
  await evalJs(`document.querySelector('#menuLayer [data-do="insertTable"]')?.click()`)
  await sleep(300)
  await evalJs(`document.querySelector('[data-do="tablePreset:compare"]')?.click()`)
  await sleep(200)
  await evalJs(`document.querySelector('[data-do="confirmTable"]')?.click()`)
  await sleep(300)
  await evalJs(`
    const blk = document.querySelector('#paper .block.selected');
    if (blk) {
      const r = blk.getBoundingClientRect();
      blk.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 220, clientY: r.top + 80 }));
    }
  `)
  await sleep(300)
  const shot4 = await win.webContents.capturePage()
  fs.writeFileSync(path.join(OUT_DIR, 'desktop-table-context.png'), shot4.toPNG())

  console.log('OK: captured 4 real Electron Desktop screenshots in', OUT_DIR)
  server.close()
  fs.rmSync(TMP_DATA, { recursive: true, force: true })
  app.quit()
}

app.whenReady().then(run).catch((err) => {
  console.error(err)
  process.exit(1)
})
