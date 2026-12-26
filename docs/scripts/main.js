// 页间官网交互脚本：网页明暗切换、首屏界面预览切换、14 大插画标本馆、灯箱与双端 GitHub Releases 实时拉取

const REPO = 'pengyuyan29/yejian'
const FALLBACK_DESKTOP_VERSION = 'v1.6.2'
const FALLBACK_ANDROID_VERSION = 'v0.9.10'
const FALLBACK_RELEASE_URL = `https://github.com/${REPO}/releases`

const EDITIONS = [
  { motif: 'bloom', name: '春日花信', title: '花开正当时', label: 'SPRING NOTES', ink: '#bd466a', accent: '#ffbf5c', subject: '校园的第一朵花', body: '沿着教学楼前的小径，春风把一树花香送进了教室。', quote: '把春天夹进书页，等下一次翻开。' },
  { motif: 'ink', name: '青山入画', title: '山水有清音', label: 'SHAN SHUI', ink: '#21675e', accent: '#db9c51', subject: '山间一日', body: '晨雾缓缓散去，溪水绕过石桥，远处传来两三声鸟鸣。', quote: '行到水穷处，坐看云起时。' },
  { motif: 'school', name: '校园手帐', title: '开学第一课', label: 'SCHOOL DAYS', ink: '#2955b4', accent: '#ffbd35', subject: '新学期见面会', body: '带上彩笔和好奇心，一起画下新学期最想做的三件事。', quote: '每次举手，都是勇气长大的瞬间。' },
  { motif: 'tide', name: '蓝色海岸', title: '向海风出发', label: 'BY THE SEA', ink: '#126eb0', accent: '#ff8253', subject: '追风计划', body: '从北岸码头上船，在白色灯塔前等一艘归航的帆船。', quote: '海风从远方寄来一封蓝色的信。' },
  { motif: 'lantern', name: '灯火迎春', title: '喜乐迎新岁', label: 'NEW YEAR', ink: '#ae272a', accent: '#d9a047', subject: '元宵游园会', body: '灯谜挂满长廊，沿着花灯走到尽头，就到了写春联的小摊。', quote: '愿灯火长明，家家团圆。' },
  { motif: 'space', name: '星际实验室', title: '探索未知星球', label: 'ORBIT LAB', ink: '#5943c4', accent: '#35d3ca', subject: '科学开放日', body: '记录行星的位置，寻找星图上的坐标，完成一次模拟着陆。', quote: '好奇心是通往宇宙的第一张船票。' },
  { motif: 'orange', name: '橘子汽水', title: '收集小确幸', label: 'CITRUS CLUB', ink: '#b9541b', accent: '#f3be3f', subject: '夏日记录清单', body: '冰块撞击玻璃杯发出清脆的声响，午后的阳光慢慢铺满桌面。', quote: '把平凡的一天，调成甜润的橘子味。' },
  { motif: 'winter', name: '冬日暖炉', title: '岁末温茶时', label: 'WINTER HEARTH', ink: '#415573', accent: '#d88c51', subject: '冬日读书会', body: '窗外飘起细雪，屋里炉火正暖，刚好适合静下心来读完这一章。', quote: '雪落无声，书页生暖。' },
  { motif: 'party', name: '红心向党', title: '不忘初心 牢记使命', label: 'RED HERITAGE', ink: '#b31f24', accent: '#e5b84b', subject: '主题党日学习', body: '重温入党誓词，在历史细节中汲取前行力量，把初心落到日常实事。', quote: '胸怀千秋伟业，恰是百年风华。' },
  { motif: 'national', name: '盛世华诞', title: '山河锦绣 礼赞华诞', label: 'NATIONAL DAY', ink: '#c02126', accent: '#f0c451', subject: '国庆专题纪念', body: '红旗映照广场，万家灯火与山河晨光交织出最动人的时代画卷。', quote: '以吾辈之青春，护盛世之中华。' },
  { motif: 'midautumn', name: '中秋雅韵', title: '明月共此时', label: 'MID-AUTUMN', ink: '#2c4270', accent: '#e7b95c', subject: '中秋赏月雅集', body: '桂影轻摇，清辉洒满庭院，沏一壶清茶与亲友共话团圆。', quote: '但愿人长久，千里共婵娟。' },
  { motif: 'dragonboat', name: '端午安康', title: '粽香艾草青', label: 'DRAGON BOAT', ink: '#256c58', accent: '#d99a3c', subject: '端午民俗活动', body: '门前新悬艾草，江面龙舟鼓点渐近，折一片青苇包裹清甜糯香。', quote: '岁岁安康，顺遂长安。' },
  { motif: 'teacher', name: '桃李春风', title: '师恩如光 照亮前路', label: 'TEACHERS DAY', ink: '#2f5d8c', accent: '#e5a44d', subject: '教师节致敬专题', body: '三尺讲台写尽四季耕耘，那些耐心的批注与鼓励长成人生底气。', quote: '一朝沐杏雨，一生念师恩。' },
  { motif: 'mother', name: '感恩母爱', title: '温柔岁月 感恩有你', label: 'MOTHERS DAY', ink: '#b84b6b', accent: '#f2b880', subject: '母亲节暖心特辑', body: '康乃馨带着清晨微露，把平日没说出口的感谢认真写进字里行间。', quote: '爱在细水长流，岁岁年年皆温柔。' },
]

function announce(text) {
  const el = document.getElementById('live-announcer')
  if (el) el.textContent = text
}

// 1. 网页明暗外观切换
function initSiteTheme() {
  const btn = document.getElementById('site-theme-toggle')
  const label = document.getElementById('site-theme-label')
  const root = document.documentElement
  const apply = (mode) => {
    root.dataset.siteTheme = mode
    if (label) label.textContent = mode === 'dark' ? '浅色外观' : '午夜黑'
    try { localStorage.setItem('yejianSiteTheme', mode) } catch {}
  }
  const saved = (() => {
    try { return localStorage.getItem('yejianSiteTheme') } catch { return null }
  })()
  if (saved === 'dark' || saved === 'light') apply(saved)
  btn?.addEventListener('click', () => {
    apply(root.dataset.siteTheme === 'dark' ? 'light' : 'dark')
  })
}

// 2. 滚动渐显
function initReveal() {
  const nodes = document.querySelectorAll('.reveal')
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    nodes.forEach((el) => el.classList.add('is-visible'))
    return
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          io.unobserve(entry.target)
        }
      })
    },
    { threshold: 0.1, rootMargin: '0px 0px -24px 0px' },
  )
  nodes.forEach((el) => io.observe(el))
}

// 3. 首屏工作台实景切换
function initHeroStage() {
  const tabs = Array.from(document.querySelectorAll('.stage-tab'))
  const img = document.getElementById('hero-stage-img')
  const captionEl = document.getElementById('stage-caption')
  if (!tabs.length || !img) return

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const shot = tab.dataset.shot
      const caption = tab.dataset.caption || ''
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)))
      img.classList.add('is-switching')
      window.setTimeout(() => {
        img.src = shot
        img.dataset.zoomSrc = shot
        img.dataset.zoomCaption = caption
        if (captionEl) captionEl.textContent = caption
        img.classList.remove('is-switching')
      }, 110)
    })
  })
}

// 4. 14 大插画系列互动标本馆
function initEditions() {
  const host = document.getElementById('edition-pills')
  if (!host) return
  const els = {
    label: document.getElementById('spec-label'),
    title: document.getElementById('spec-title'),
    subject: document.getElementById('spec-subject'),
    body: document.getElementById('spec-body'),
    quote: document.getElementById('spec-quote'),
    ink: document.getElementById('swatch-ink'),
    inkHex: document.getElementById('swatch-ink-hex'),
    accent: document.getElementById('swatch-accent'),
    accentHex: document.getElementById('swatch-accent-hex'),
  }

  const buttons = EDITIONS.map((item, idx) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'edition-pill'
    btn.style.setProperty('--pill-ink', item.ink)
    btn.setAttribute('aria-pressed', String(idx === 0))
    btn.innerHTML = `<span class="edition-dot" aria-hidden="true"></span><span>${item.name}</span>`
    btn.addEventListener('click', () => applyEdition(idx))
    host.appendChild(btn)
    return btn
  })

  function applyEdition(index) {
    const item = EDITIONS[index]
    if (!item) return
    document.documentElement.style.setProperty('--series-ink', item.ink)
    document.documentElement.style.setProperty('--series-accent', item.accent)
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)))
    if (els.label) els.label.textContent = item.label
    if (els.title) els.title.textContent = item.title
    if (els.subject) els.subject.textContent = item.subject
    if (els.body) els.body.textContent = item.body
    if (els.quote) els.quote.textContent = item.quote
    if (els.ink) els.ink.style.background = item.ink
    if (els.inkHex) els.inkHex.textContent = item.ink.toUpperCase()
    if (els.accent) els.accent.style.background = item.accent
    if (els.accentHex) els.accentHex.textContent = item.accent.toUpperCase()
    announce(`已切换到「${item.name}」插画系列`)
  }
  applyEdition(0)
}

// 5. 灯箱放大
function initLightbox() {
  const lightbox = document.getElementById('lightbox')
  const lightboxImg = document.getElementById('lightbox-img')
  const lightboxCaption = document.getElementById('lightbox-caption')
  const lightboxClose = document.getElementById('lightbox-close')
  let lastFocused = null

  function open(src, caption) {
    if (!lightbox || !lightboxImg) return
    lastFocused = document.activeElement
    lightboxImg.src = src
    lightboxImg.alt = caption || '界面预览'
    if (lightboxCaption) lightboxCaption.textContent = caption || ''
    lightbox.hidden = false
    requestAnimationFrame(() => lightbox.classList.add('is-open'))
    lightboxClose?.focus()
  }
  function close() {
    if (!lightbox || lightbox.hidden) return
    lightbox.classList.remove('is-open')
    window.setTimeout(() => {
      lightbox.hidden = true
      if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus()
    }, 180)
  }
  document.querySelectorAll('[data-zoom-src]').forEach((img) => {
    img.addEventListener('click', () => open(img.dataset.zoomSrc || img.src, img.dataset.zoomCaption || img.alt))
  })
  lightboxClose?.addEventListener('click', close)
  lightbox?.addEventListener('click', (e) => { if (e.target === lightbox) close() })
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
}

// 6. 复制 Android 永久证书指纹
function initCopySha() {
  const btn = document.getElementById('copy-sha-btn')
  const code = document.getElementById('pinned-sha')
  if (!btn || !code) return
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent.trim())
      btn.textContent = '已复制'
    } catch {
      btn.textContent = '请手动复制'
    }
    window.setTimeout(() => { btn.textContent = '复制指纹' }, 1800)
  })
}

// 7. 自动从 GitHub Releases 同步桌面端与平板端最新版本
async function syncGitHubReleases() {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=15`, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const releases = await res.json()

    const desktopRel = releases.find((r) => !r.draft && (r.assets || []).some((a) => /\.exe$/i.test(a.name)))
    const androidRel = releases.find((r) => !r.draft && (r.assets || []).some((a) => /\.apk$/i.test(a.name)))

    if (desktopRel) {
      const cleanVer = desktopRel.tag_name.replace(/^desktop-/, '')
      const setup = (desktopRel.assets || []).find((a) => /setup\.exe$/i.test(a.name)) ||
        (desktopRel.assets || []).find((a) => /\.exe$/i.test(a.name))
      const zip = (desktopRel.assets || []).find((a) => /portable\.zip$/i.test(a.name))
      const sizeMb = setup ? ` · ${(setup.size / 1048576).toFixed(2)} MB` : ''
      const dateStr = desktopRel.published_at ? desktopRel.published_at.slice(0, 10) : ''

      document.querySelectorAll('[data-desktop-version]').forEach((el) => { el.textContent = cleanVer })
      const meta = document.getElementById('desktop-release-meta')
      const head = document.getElementById('desktop-release-heading')
      const setupBtn = document.getElementById('desktop-setup-btn')
      const zipBtn = document.getElementById('desktop-zip-btn')
      const heroBtn = document.getElementById('hero-desktop-btn')
      if (meta) meta.textContent = `${dateStr}${sizeMb}`
      if (head) head.textContent = `页间桌面端 ${cleanVer}`
      if (setupBtn && setup) {
        setupBtn.href = setup.browser_download_url
        setupBtn.textContent = `下载 ${setup.name}`
      }
      if (heroBtn && setup) heroBtn.href = setup.browser_download_url
      if (zipBtn && zip) {
        zipBtn.href = zip.browser_download_url
        zipBtn.textContent = `便携版 (${(zip.size / 1048576).toFixed(1)} MB)`
      }
    }

    if (androidRel) {
      const tag = androidRel.tag_name || FALLBACK_ANDROID_VERSION
      const apk = (androidRel.assets || []).find((a) => /\.apk$/i.test(a.name))
      const sizeMb = apk ? ` · ${(apk.size / 1048576).toFixed(2)} MB` : ''
      const dateStr = androidRel.published_at ? androidRel.published_at.slice(0, 10) : ''

      document.querySelectorAll('[data-version-badge]').forEach((el) => { el.textContent = tag })
      const dateEl = document.getElementById('release-date')
      const head = document.getElementById('release-heading')
      const apkBtn = document.getElementById('primary-apk-btn')
      const heroApk = document.getElementById('hero-apk-btn')
      if (dateEl) dateEl.textContent = `${dateStr}${sizeMb}`
      if (head) head.textContent = `页间平板端 ${tag}`
      if (apkBtn && apk) {
        apkBtn.href = apk.browser_download_url
        apkBtn.textContent = `下载 ${apk.name}`
      }
      if (heroApk && apk) heroApk.href = apk.browser_download_url
    }
  } catch {
    const meta = document.getElementById('desktop-release-meta')
    if (meta) meta.textContent = FALLBACK_DESKTOP_VERSION
    const dateEl = document.getElementById('release-date')
    if (dateEl) dateEl.textContent = FALLBACK_ANDROID_VERSION
    const setupBtn = document.getElementById('desktop-setup-btn')
    if (setupBtn) setupBtn.href = FALLBACK_RELEASE_URL
  }
}

initSiteTheme()
initReveal()
initHeroStage()
initEditions()
initLightbox()
initCopySha()
syncGitHubReleases()
