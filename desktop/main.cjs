'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow, ipcMain, Menu, nativeImage, safeStorage, session } = require('electron')
const { DraftClient } = require('./draft-client.cjs')
const { DesktopUpdates } = require('./updates.cjs')
const { LocalFileSystem } = require('./local-fs.cjs')

const REPO_ROOT = path.resolve(__dirname, '..')
const ASSETS_DIR = path.join(REPO_ROOT, 'app', 'src', 'main', 'assets')
const DIST_RELEASES_DIR = path.join(REPO_ROOT, 'dist', 'releases')
const DATA_DIR = process.env.YEJIAN_DATA_DIR
  ? path.resolve(process.env.YEJIAN_DATA_DIR)
  : path.join(os.homedir(), '.yejian-desktop')

const MP_URL = 'https://mp.weixin.qq.com/'

let mainWindow = null
let portalWindow = null
let httpServer = null
let serverPort = 28491
let draftClient = null
let updates = null
let localFs = null

function createAppIcon() {
  try {
    const svgPath = path.join(REPO_ROOT, 'docs', 'favicon.svg')
    if (fs.existsSync(svgPath)) {
      const img = nativeImage.createFromPath(svgPath)
      if (!img.isEmpty()) return img
    }
  } catch {
    // ignore
  }
  return undefined
}

function makeThumbnail(absPath) {
  try {
    const img = nativeImage.createFromPath(absPath)
    if (img.isEmpty()) return null
    const size = img.getSize()
    const maxDim = Math.max(size.width, size.height)
    const resized =
      maxDim > 360
        ? img.resize(size.width >= size.height ? { width: 360 } : { height: 360 })
        : img
    return resized.toJPEG(82)
  } catch {
    return null
  }
}

function evalInEditor(code) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.executeJavaScript(code).catch(() => {})
  }
}

function openLegacyWeChatPortal(payloadJson) {
  if (portalWindow && !portalWindow.isDestroyed()) {
    portalWindow.focus()
    return
  }
  let parsed
  try {
    parsed = JSON.parse(payloadJson)
    if (!parsed.title || !parsed.html) return
  } catch {
    return
  }

  portalWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    title: `写入公众号图文 — ${parsed.title}`,
    parent: mainWindow || undefined,
    backgroundColor: '#f5f5f7',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  })

  const isArticleUrl = (urlStr) => {
    try {
      const u = new URL(urlStr)
      return (
        u.origin === 'https://mp.weixin.qq.com' &&
        ['/cgi-bin/appmsg', '/cgi-bin/appmsg_edit', '/cgi-bin/operate_appmsg'].includes(u.pathname)
      )
    } catch {
      return false
    }
  }

  const portalMenu = Menu.buildFromTemplate([
    { label: '公众号首页', click: () => portalWindow?.loadURL(MP_URL) },
    { label: '刷新', click: () => portalWindow?.webContents.reload() },
    {
      label: '写入当前空白图文',
      click: async () => {
        if (!portalWindow || portalWindow.isDestroyed()) return
        const curUrl = portalWindow.webContents.getURL()
        if (!isArticleUrl(curUrl)) {
          evalInEditor(`window.notify && notify(${JSON.stringify('请先在微信公众平台打开一篇空白图文')})`)
          return
        }
        const script = fs.readFileSync(path.join(ASSETS_DIR, 'wechat.js'), 'utf8')
        const chunks = []
        for (let i = 0; i < payloadJson.length; i += 96000) chunks.push(payloadJson.slice(i, i + 96000))
        for (let i = 0; i < chunks.length; i++) {
          const op = i === 0 ? '=' : '+='
          await portalWindow.webContents.executeJavaScript(`window.__yjData ${op} ${JSON.stringify(chunks[i])}; true`)
        }
        await portalWindow.webContents.executeJavaScript(script)
      },
    },
    {
      label: '清除登录 Cookie',
      click: async () => {
        await session.defaultSession.clearStorageData({ storages: ['cookies'] })
        portalWindow?.close()
      },
    },
  ])
  portalWindow.setMenu(portalMenu)
  portalWindow.loadURL(MP_URL)
  portalWindow.on('closed', () => {
    portalWindow = null
  })
}

async function createMainWindow() {
  localFs = new LocalFileSystem(REPO_ROOT)
  draftClient = new DraftClient(DATA_DIR, safeStorage)
  updates = new DesktopUpdates({
    dataDir: DATA_DIR,
    appVersion: app.getVersion(),
    sendJs: evalInEditor,
    distReleasesDir: DIST_RELEASES_DIR,
  })

  const { startDesktopServer } = await import('./server.mjs')
  const started = await startDesktopServer({ localFs, makeThumbnail })
  httpServer = started.server
  serverPort = started.port

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    title: '页间 · 桌面端',
    backgroundColor: '#eef3f9',
    icon: createAppIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  })

  // Hide default Electron menu bar so the app's macOS-style top menu bar matches tablet 1:1
  mainWindow.setMenuBarVisibility(false)

  // Allow DevTools via F12 / Ctrl+Shift+I
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' || ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow.webContents.toggleDevTools()
      event.preventDefault()
    }
  })

  await mainWindow.loadURL(`http://127.0.0.1:${serverPort}/index.html`)

  mainWindow.on('close', () => {
    evalInEditor('window.flushDraft && flushDraft()')
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function registerIpc() {
  ipcMain.on('yejian:paired', (ev) => {
    ev.returnValue = draftClient ? draftClient.paired() : false
  })
  ipcMain.on('yejian:listLocalDir', (ev, relPath, mode, query) => {
    ev.returnValue = JSON.stringify(localFs.listLocalDir(relPath, mode, query))
  })
  ipcMain.on('yejian:readLocalText', (ev, relPath) => {
    ev.returnValue = JSON.stringify(localFs.readLocalText(relPath))
  })
  ipcMain.on('yejian:listMedia', (ev, bucket, query) => {
    ev.returnValue = JSON.stringify(localFs.listMedia(bucket, query))
  })
  ipcMain.on('yejian:requestMediaPermission', () => {
    evalInEditor('window.onFinderPermission && onFinderPermission(true)')
  })
  ipcMain.on('yejian:requestStoragePermission', () => {
    evalInEditor('window.onFinderStoragePermission && onFinderStoragePermission(true)')
  })
  ipcMain.on('yejian:autoUpdate', (_ev, localVer) => {
    updates.refreshLibrary(localVer, false)
  })
  ipcMain.on('yejian:refreshPack', (_ev, localVer) => {
    updates.refreshLibrary(localVer, true)
  })
  ipcMain.on('yejian:updates', () => {
    updates.checkApp(true)
  })
  ipcMain.on('yejian:installUpdate', () => {
    evalInEditor(`window.notify && notify(${JSON.stringify('桌面端已是最新版本')})`)
  })
  ipcMain.on('yejian:draft', async (_ev, action, input) => {
    const result = await draftClient.execute(action, input)
    evalInEditor(`window.draftResult && draftResult(${JSON.stringify(action)}, ${JSON.stringify(result)})`)
  })
  ipcMain.on('yejian:prepare', (_ev, payload) => {
    openLegacyWeChatPortal(payload)
  })
}

app.whenReady().then(async () => {
  registerIpc()
  await createMainWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (httpServer) {
    try {
      httpServer.close()
    } catch {
      // ignore
    }
  }
  if (process.platform !== 'darwin') app.quit()
})
