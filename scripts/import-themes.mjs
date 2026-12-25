import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync, existsSync, mkdirSync } from 'node:fs'
const checkout = '.local/work/md-wechat'
const ref = '8a21962efdc44b83d1673e557a52cf963c72b669'
if (!existsSync(checkout)) {
  mkdirSync('.local/work', { recursive: true })
  execFileSync('git', ['clone', '--no-checkout', 'https://github.com/laogou717/md-wechat.git', checkout])
}
function read(path, sha) {
  const data = execFileSync('git', ['-C', checkout, 'show', ref + ':' + path])
    .toString('utf8')
    .replace(/\r\n/g, '\n')
  if (createHash('sha256').update(data).digest('hex') !== sha) throw Error('需要先审核上游文件 ' + path)
  return data
}
const source = read('src/lib/themes.js', 'bcb3398f1ac56c86d89a532d132e339e527a68d1d5b2f41fdaed0f3227633588')
const license = read('LICENSE', 'e06f2f486c720250a9b9489068cc15dcce76fbaf237d2521411c2a72247cd2dc')
const { themes, themeCategories, buildStyles } = await import(
  'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
)
const list = themes.map((theme) => {
  const { id, name, primary, tag } = theme
  const s = buildStyles(theme)
  const result = { id, name, primary, tag, group: themeCategories[id] }
  for (const key of ['container', 'h2', 'h2WrapOpen', 'h2WrapClose', 'blockquote', 'p', 'hr']) {
    const css = s[key] || ''
    if (/url\(|javascript:|<(?!\/?span\b)|\son\w+=/i.test(css)) throw Error(id + key)
    result[key] = css
  }
  return result
})
writeFileSync(
  'app/src/main/assets/catalog.js',
  '// md-wechat @ ' +
    ref +
    '\nconst themeLicense = ' +
    JSON.stringify(license) +
    '\nconst catalog = ' +
    JSON.stringify(list, null, 2) +
    '\n',
)
console.log('Imported', list.length, 'themes')
