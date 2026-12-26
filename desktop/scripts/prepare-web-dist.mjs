import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DESKTOP_DIR = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(DESKTOP_DIR, '..')
const TABLET_ASSETS = path.join(REPO_ROOT, 'app', 'src', 'main', 'assets')
const DIST_ART = path.join(REPO_ROOT, 'packs', 'art')
const FALLBACK_DIST_ART = path.join(REPO_ROOT, 'dist', 'releases', 'art')
const RENDERER_DIR = path.join(DESKTOP_DIR, 'renderer')
const WEB_DIST = path.join(DESKTOP_DIR, 'web-dist')

fs.rmSync(WEB_DIST, { recursive: true, force: true })
fs.mkdirSync(path.join(WEB_DIST, 'art'), { recursive: true })

// 1. Copy all tablet assets
for (const name of fs.readdirSync(TABLET_ASSETS)) {
  const src = path.join(TABLET_ASSETS, name)
  if (!fs.statSync(src).isFile()) continue
  if (name === 'index.html') continue
  fs.copyFileSync(src, path.join(WEB_DIST, name))
}

// 2. Build desktop index.html (let Tauri 2 manage CSP cleanly; inject desktop bridge & styles)
let html = fs.readFileSync(path.join(TABLET_ASSETS, 'index.html'), 'utf8')
html = html.replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/i, '')
html = html.replace('</head>', '    <link rel="stylesheet" href="desktop-extra.css" />\n  </head>')
html = html.replace('</body>', '    <script src="desktop-bridge.js"></script>\n  </body>')
fs.writeFileSync(path.join(WEB_DIST, 'index.html'), html, 'utf8')

// 3. Copy desktop renderer bridge & CSS
fs.copyFileSync(path.join(RENDERER_DIR, 'desktop-bridge.js'), path.join(WEB_DIST, 'desktop-bridge.js'))
fs.copyFileSync(path.join(RENDERER_DIR, 'desktop-extra.css'), path.join(WEB_DIST, 'desktop-extra.css'))

// 4. Copy all realistic art assets from GitHub-tracked packs/art into web-dist/art/ (100% built-in offline)
const artSource = fs.existsSync(DIST_ART) ? DIST_ART : FALLBACK_DIST_ART
if (fs.existsSync(artSource)) {
  for (const name of fs.readdirSync(artSource)) {
    const src = path.join(artSource, name)
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, path.join(WEB_DIST, 'art', name))
    }
  }
}

console.log('OK: prepared desktop/web-dist with', fs.readdirSync(WEB_DIST).length, 'root entries')
