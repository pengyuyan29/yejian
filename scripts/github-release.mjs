import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const PINNED_SIGNING_SHA256 = (
  process.env.YEJIAN_SIGNING_SHA256 || '6b9cee56a1d9f32bdd3f44cba5701bcda595d253accc33c502c3ed6169c07177'
)
  .replace(/:/g, '')
  .toLowerCase()

const metaPath = 'dist/releases/android.json'
if (!existsSync(metaPath)) {
  throw Error('未找到 dist/releases/android.json，请先运行 node scripts/android-release.mjs "更新说明"')
}

const meta = JSON.parse(readFileSync(metaPath, 'utf8'))
const { code, version, notes, sha256 } = meta
const apkName = `Yejian-${version}-release.apk`
const apkPath = `dist/${apkName}`
if (!existsSync(apkPath)) {
  throw Error(`未找到已签名 APK：${apkPath}`)
}

const actualSha = createHash('sha256').update(readFileSync(apkPath)).digest('hex')
if (actualSha !== sha256) {
  throw Error(`APK SHA-256 与 android.json 不一致：期望 ${sha256}，实际 ${actualSha}`)
}

const sumsPath = 'dist/SHA256SUMS.txt'
writeFileSync(sumsPath, `${actualSha}  ${apkName}\n`, 'utf8')

const tag = `v${version}`
const body = [
  notes,
  '',
  '### 安装与校验信息',
  `- **版本号**：\`${version}\`（\`versionCode = ${code}\`）`,
  `- **APK SHA-256**：\`${actualSha}\``,
  `- **永久发布证书指纹（SHA-256）**：\`${PINNED_SIGNING_SHA256}\``,
  '- **覆盖升级**：与历史版本同签名，可直接覆盖安装并保留本机文章与连接配置。',
].join('\n')

const notesPath = 'dist/release-notes.md'
writeFileSync(notesPath, body + '\n', 'utf8')

const assets = [apkPath, sumsPath, metaPath]

function hasRelease(tagName) {
  try {
    execFileSync('gh', ['release', 'view', tagName], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

if (hasRelease(tag)) {
  execFileSync('gh', ['release', 'upload', tag, ...assets, '--clobber'], { stdio: 'inherit' })
  execFileSync('gh', ['release', 'edit', tag, '--title', `页间 ${tag}`, '--notes-file', notesPath], {
    stdio: 'inherit',
  })
  console.log(`Updated GitHub Release ${tag}`)
} else {
  execFileSync(
    'gh',
    ['release', 'create', tag, ...assets, '--title', `页间 ${tag}`, '--notes-file', notesPath, '--latest'],
    { stdio: 'inherit' },
  )
  console.log(`Created GitHub Release ${tag}`)
}
