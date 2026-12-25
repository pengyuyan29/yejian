import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { extname, basename, join } from 'node:path'

const dir = 'dist/releases/'
const artDistDir = dir + 'art/'
const version = Number(process.argv[2])
if (!Number.isSafeInteger(version) || version <= 0) throw Error('需要递增的整数版本号')
const file = 'library-' + version + '.json'
const catalog = JSON.parse(
  readFileSync('app/src/main/assets/catalog.js', 'utf8').split('const catalog = ')[1],
)
const samples = JSON.parse(readFileSync('resources/samples.json', 'utf8'))
const additions = JSON.parse(readFileSync('resources/extra.json', 'utf8'))
const themes = catalog
  .map((t, i) => ({
    ...t,
    sample: samples[t.id],
    layout: i % 5,
    photo: ['hill.svg', 'coast.svg', 'dusk.svg'][i % 3],
  }))
  .concat(additions)
const allEditions = JSON.parse(
  readFileSync('app/src/main/assets/editions.js', 'utf8').split('const builtInEditions = ')[1],
)
const legacyMotifs = new Set(['bloom', 'ink', 'tide', 'school', 'lantern', 'winter', 'space', 'orange'])
const editions = allEditions.filter((e) => legacyMotifs.has(e.motif))
const extraMap = new Map(allEditions.filter((e) => !legacyMotifs.has(e.motif)).map((e) => [e.motif, e]))
const customEditions = existsSync('resources/editions.json')
  ? JSON.parse(readFileSync('resources/editions.json', 'utf8'))
  : []

const assetsMap = new Map()
const stagedFiles = new Map()
function stageAsset(srcName) {
  const full = join('resources/art', srcName)
  if (!existsSync(full)) throw Error('找不到专题素材文件: ' + full)
  const buf = readFileSync(full)
  if (buf.byteLength > 524288) throw Error('单个素材超过 512KB 上限: ' + srcName)
  const sha256 = createHash('sha256').update(buf).digest('hex')
  const ext = extname(srcName).toLowerCase()
  const stem = basename(srcName, ext).toLowerCase().replace(/[^a-z0-9_-]/g, '-')
  const hashed = `${stem}-${sha256.slice(0, 8)}${ext}`
  assetsMap.set(hashed, { file: hashed, sha256 })
  stagedFiles.set(hashed, buf)
  return hashed
}

for (const rawEd of customEditions) {
  const ed = structuredClone(rawEd)
  if (ed.art && (ed.art.emblemFile || ed.art.sceneFile || ed.art.coverFile)) {
    for (const k of ['emblemFile', 'sceneFile', 'coverFile']) {
      ed.art[k] = stageAsset(ed.art[k])
    }
  }
  extraMap.set(ed.motif, ed)
}

const extraEditions = [...extraMap.values()]
const assets = [...assetsMap.values()]
const data = JSON.stringify({
  version,
  themes,
  editions,
  ...(extraEditions.length ? { extraEditions } : {}),
  ...(assets.length ? { assets } : {}),
})
const hot = readFileSync('app/src/main/assets/hot.js', 'utf8').split('function loadPack')[0]
const validate = new Function(hot + '\nreturn checkPack')
validate()(JSON.parse(data))
if (Buffer.byteLength(data) > 2000000) throw Error('单包超过上限')
if (process.argv[3] === '--stdout') {
  process.stdout.write(data)
} else {
  mkdirSync(dir, { recursive: true })
  if (assets.length) {
    mkdirSync(artDistDir, { recursive: true })
    for (const [hashed, buf] of stagedFiles) writeFileSync(artDistDir + hashed, buf)
  }
  if (
    existsSync(dir + 'resources.json') &&
    version <= JSON.parse(readFileSync(dir + 'resources.json')).version
  )
    throw Error('请递增版本号')
  writeFileSync(dir + file, data)
  writeFileSync(
    dir + 'resources.json',
    JSON.stringify({ version, sha256: createHash('sha256').update(data).digest('hex') }),
  )
  console.log(file, themes.length, 'themes,', extraEditions.length, 'extraEditions,', assets.length, 'art assets')
}
