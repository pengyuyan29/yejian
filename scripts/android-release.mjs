import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const PINNED_SIGNING_SHA256 = (
  process.env.YEJIAN_SIGNING_SHA256 || '6b9cee56a1d9f32bdd3f44cba5701bcda595d253accc33c502c3ed6169c07177'
)
  .replace(/:/g, '')
  .toLowerCase()

function findSdkDir() {
  if (existsSync('local.properties')) {
    const m = readFileSync('local.properties', 'utf8').match(/^sdk\.dir=(.+)$/m)
    if (m) return m[1].trim().replace(/\\([:=\\])/g, '$1')
  }
  return process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || ''
}

function verifyApkSignature(apkPath) {
  const sdkDir = findSdkDir()
  const buildToolsDir = sdkDir ? join(sdkDir, 'build-tools') : ''
  let apksignerJar = ''
  if (buildToolsDir && existsSync(buildToolsDir)) {
    const versions = readdirSync(buildToolsDir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    for (const v of versions) {
      const candidate = join(buildToolsDir, v, 'lib', 'apksigner.jar')
      if (existsSync(candidate)) {
        apksignerJar = candidate
        break
      }
    }
  }
  if (!apksignerJar) throw Error('未找到 Android SDK build-tools 中的 apksigner.jar，无法校验 APK 签名')
  const out = execFileSync('java', ['-jar', apksignerJar, 'verify', '--print-certs', apkPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const match = out.match(/Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/)
  if (!match) throw Error('未能从 apksigner 输出中解析签名证书 SHA-256')
  const actual = match[1].replace(/:/g, '').toLowerCase()
  if (actual !== PINNED_SIGNING_SHA256) {
    throw Error(`APK 签名证书 SHA-256 不匹配！期望 ${PINNED_SIGNING_SHA256}，实际 ${actual}`)
  }
  return actual
}

const dir = 'dist/releases/'
const {
  elements: [{ versionCode: code, versionName: version, outputFile }],
} = JSON.parse(readFileSync('app/build/outputs/apk/release/output-metadata.json'))
if (!outputFile.endsWith('-release.apk')) throw Error('需要已签名的 release 构建')
const apkPath = 'app/build/outputs/apk/release/' + outputFile
const certSha256 = verifyApkSignature(apkPath)
const apk = readFileSync(apkPath)
mkdirSync(dir, { recursive: true })
const notes = process.argv[2] || '更新模板库、文章卡片和双击编辑体验。'
writeFileSync(dir + 'yejian-' + code + '.apk', apk)
writeFileSync('dist/Yejian-' + version + '-release.apk', apk)
writeFileSync(
  dir + 'android.json',
  JSON.stringify({ code, version, notes, sha256: createHash('sha256').update(apk).digest('hex') }),
)
console.log(`Prepared yejian-${code}.apk (v${version}), signer SHA-256: ${certSha256}`)
