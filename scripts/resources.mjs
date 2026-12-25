import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
const dir = 'dist/releases/'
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
const extraBuiltIn = allEditions.filter((e) => !legacyMotifs.has(e.motif))
const customEditions = existsSync('resources/editions.json')
  ? JSON.parse(readFileSync('resources/editions.json', 'utf8'))
  : []
const extraEditions = extraBuiltIn.concat(customEditions)
const data = JSON.stringify({
  version,
  themes,
  editions,
  ...(extraEditions.length ? { extraEditions } : {}),
})
const hot = readFileSync('app/src/main/assets/hot.js', 'utf8').split('function loadPack')[0]
const validate = new Function(hot + '\nreturn checkPack')
validate()(JSON.parse(data))
if (Buffer.byteLength(data) > 1000000) throw Error('单包超过上限')
if (process.argv[3] === '--stdout') {
  process.stdout.write(data)
} else {
  mkdirSync(dir, { recursive: true })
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
  console.log(file, themes.length, 'themes')
}
