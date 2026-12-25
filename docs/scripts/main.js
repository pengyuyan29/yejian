// 页间展示站交互脚本：滚动显隐、图集切换、十四大插画标本、灯箱与实时 Release 拉取

const REPO = 'pengyuyan29/yejian'
const FALLBACK_VERSION = 'v0.8.0'
const FALLBACK_RELEASE_URL = `https://github.com/${REPO}/releases/latest`

// 与 app/src/main/assets/editions.js 保持一致的 14 大原创与专题插画系列数据
const EDITIONS = [
  {
    motif: 'bloom',
    name: '春日花信',
    title: '花开正当时',
    label: 'SPRING NOTES',
    ink: '#bd466a',
    accent: '#ffbf5c',
    subject: '校园的第一朵花',
    body: '沿着教学楼前的小径，春风把一树花香送进了教室。',
    quote: '把春天夹进书页，等下一次翻开。',
  },
  {
    motif: 'ink',
    name: '青山入画',
    title: '山水有清音',
    label: 'SHAN SHUI',
    ink: '#21675e',
    accent: '#db9c51',
    subject: '山间一日',
    body: '晨雾缓缓散去，溪水绕过石桥，远处传来两三声鸟鸣。',
    quote: '行到水穷处，坐看云起时。',
  },
  {
    motif: 'school',
    name: '校园手帐',
    title: '开学第一课',
    label: 'SCHOOL DAYS',
    ink: '#2955b4',
    accent: '#ffbd35',
    subject: '新学期见面会',
    body: '带上彩笔和好奇心，一起画下新学期最想做的三件事。',
    quote: '每次举手，都是勇气长大的瞬间。',
  },
  {
    motif: 'tide',
    name: '蓝色海岸',
    title: '向海风出发',
    label: 'BY THE SEA',
    ink: '#126eb0',
    accent: '#ff8253',
    subject: '追风计划',
    body: '从北岸码头上船，在白色灯塔前等一艘归航的帆船。',
    quote: '海风从远方寄来一封蓝色的信。',
  },
  {
    motif: 'lantern',
    name: '灯火迎春',
    title: '喜乐迎新岁',
    label: 'NEW YEAR',
    ink: '#ae272a',
    accent: '#d9a047',
    subject: '元宵游园会',
    body: '灯谜挂满长廊，沿着花灯走到尽头，就到了写春联的小摊。',
    quote: '愿灯火长明，家家团圆。',
  },
  {
    motif: 'space',
    name: '星际实验室',
    title: '探索未知星球',
    label: 'ORBIT LAB',
    ink: '#5943c4',
    accent: '#35d3ca',
    subject: '科学开放日',
    body: '记录行星的位置，寻找星图上的坐标，完成一次模拟着陆。',
    quote: '好奇心是通往宇宙的第一张船票。',
  },
  {
    motif: 'orange',
    name: '橘子汽水',
    title: '收集小确幸',
    label: 'CITRUS CLUB',
    ink: '#b9541b',
    accent: '#ffc737',
    subject: '周末市集',
    body: '带上一只帆布袋，来树下交换一本书，尝一口新鲜的橘子。',
    quote: '日子要有一点酸，也要有一点甜。',
  },
  {
    motif: 'winter',
    name: '冬日邮局',
    title: '初雪来信',
    label: 'WINTER POST',
    ink: '#30557e',
    accent: '#bf543f',
    subject: '雪夜小镇',
    body: '路灯亮的时候，屋顶已经积了薄薄一层雪。邮差按响了门铃。',
    quote: '世界慢了下来，刚好写一封长信。',
  },
  {
    motif: 'party',
    name: '红心向党',
    title: '初心如磐 使命在肩',
    label: 'PARTY BUILDING',
    ink: '#c61d1c',
    accent: '#dfa22b',
    subject: '主题党日学习纪实',
    body: '全体党员重温入党誓词，围绕基层服务与实干担当开展专题研讨，把学习成果转化为为民办实事的具体行动。',
    quote: '不忘初心，牢记使命，以实干书写时代答卷。',
  },
  {
    motif: 'national',
    name: '盛世华诞',
    title: '山河锦绣 家国同庆',
    label: 'NATIONAL DAY',
    ink: '#c91f1a',
    accent: '#e6a825',
    subject: '欢度国庆专题特刊',
    body: '金秋十月，红旗漫卷。大街小巷洋溢着热烈喜庆的节日气息，我们在光影与故事里共同祝福祖国繁荣昌盛。',
    quote: '目光所至皆为华夏，五星闪耀皆为信仰。',
  },
  {
    motif: 'midautumn',
    name: '中秋雅韵',
    title: '花好月圆 岁岁安澜',
    label: 'MID-AUTUMN',
    ink: '#24476e',
    accent: '#e8b44c',
    subject: '中秋团圆夜',
    body: '晚风送来满院桂香，一轮明月缓缓升上屋檐。切开莲蓉月饼，沏一壶清茶，与家人共话这一年的温暖时刻。',
    quote: '但愿人长久，千里共婵娟。',
  },
  {
    motif: 'dragonboat',
    name: '端午安康',
    title: '粽叶飘香 龙舟竞渡',
    label: 'DRAGON BOAT',
    ink: '#1f6f54',
    accent: '#e2a43b',
    subject: '五月五 · 话端午',
    body: '门前挂起青翠艾草，锅里飘出糯米与箬叶的清香。江面鼓声阵阵，龙舟破浪向前，载着夏日的热烈与祈愿。',
    quote: '仲夏端阳，愿岁岁平安，粽有好事发生。',
  },
  {
    motif: 'teacher',
    name: '桃李春风',
    title: '师恩如光 微以致远',
    label: 'TEACHERS DAY',
    ink: '#275a4e',
    accent: '#e69b3a',
    subject: '致敬最美的引路人',
    body: '三尺讲台写满春秋，一支粉笔点亮前路。感谢那些在课堂与课后耐心倾听、温柔托举我们成长的老师。',
    quote: '师泽如光，虽微致远；桃李不言，下自成蹊。',
  },
  {
    motif: 'mother',
    name: '感恩母爱',
    title: '岁月温柔 感恩有您',
    label: 'MOTHERS DAY',
    ink: '#c44d6e',
    accent: '#e8a87c',
    subject: '写给妈妈的一封信',
    body: '她把最细碎的牵挂藏在每一顿热饭与叮嘱里。趁阳光正好，送上一束康乃馨，认真说一句：妈妈，您辛苦了。',
    quote: '时光请慢些走，把世间所有温柔都留给您。',
  },
]

const announcer = document.getElementById('live-announcer')
function announce(text) {
  if (!announcer) return
  announcer.textContent = ''
  requestAnimationFrame(() => {
    announcer.textContent = text
  })
}

// 1. 滚动触发入场（IntersectionObserver，降级时直接显示）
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
    { threshold: 0.12, rootMargin: '0px 0px -32px 0px' },
  )
  nodes.forEach((el) => io.observe(el))
}

// 2. 界面实景图集切换
function initShowcase() {
  const tabs = Array.from(document.querySelectorAll('.showcase-tab'))
  const img = document.getElementById('showcase-image')
  const captionEl = document.getElementById('showcase-caption-text')
  const zoomBtn = document.getElementById('showcase-zoom-btn')
  if (!tabs.length || !img || !captionEl) return

  function selectTab(tab) {
    const shot = tab.dataset.shot
    const caption = tab.dataset.caption || ''
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)))
    img.classList.add('is-switching')
    window.setTimeout(() => {
      img.src = shot
      img.dataset.zoomSrc = shot
      img.dataset.zoomCaption = caption
      captionEl.textContent = caption
      img.classList.remove('is-switching')
    }, 110)
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => selectTab(tab))
  })

  if (zoomBtn) {
    zoomBtn.addEventListener('click', () => {
      openLightbox(img.dataset.zoomSrc || img.src, img.dataset.zoomCaption || captionEl.textContent)
    })
  }
}

// 3. 八大插画系列互动标本馆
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
    btn.style.setProperty('--pill-accent', item.accent)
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
    els.label.textContent = item.label
    els.title.textContent = item.title
    els.subject.textContent = item.subject
    els.body.textContent = item.body
    els.quote.textContent = item.quote
    els.ink.style.background = item.ink
    els.inkHex.textContent = item.ink.toUpperCase()
    els.accent.style.background = item.accent
    els.accentHex.textContent = item.accent.toUpperCase()
    announce(`已切换到「${item.name}」插画系列`)
  }

  applyEdition(0)
}

// 4. 图片灯箱（支持点击放大、ESC 关闭与焦点回退）
let lastFocused = null
const lightbox = document.getElementById('lightbox')
const lightboxImg = document.getElementById('lightbox-img')
const lightboxCaption = document.getElementById('lightbox-caption')
const lightboxClose = document.getElementById('lightbox-close')

function openLightbox(src, caption) {
  if (!lightbox || !lightboxImg) return
  lastFocused = document.activeElement
  lightboxImg.src = src
  lightboxImg.alt = caption || '界面预览'
  if (lightboxCaption) lightboxCaption.textContent = caption || ''
  lightbox.hidden = false
  requestAnimationFrame(() => lightbox.classList.add('is-open'))
  lightboxClose?.focus()
}

function closeLightbox() {
  if (!lightbox || lightbox.hidden) return
  lightbox.classList.remove('is-open')
  window.setTimeout(() => {
    lightbox.hidden = true
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus()
  }, 180)
}

function initLightbox() {
  document.querySelectorAll('[data-zoom-src]').forEach((img) => {
    img.addEventListener('click', () => {
      openLightbox(img.dataset.zoomSrc || img.src, img.dataset.zoomCaption || img.alt)
    })
  })
  lightboxClose?.addEventListener('click', closeLightbox)
  lightbox?.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox()
  })
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLightbox()
  })
}

// 5. 复制永久证书 SHA-256 指纹
function initCopySha() {
  const btn = document.getElementById('copy-sha-btn')
  const code = document.getElementById('pinned-sha')
  if (!btn || !code) return
  btn.addEventListener('click', async () => {
    const text = code.textContent.trim()
    try {
      await navigator.clipboard.writeText(text)
      btn.textContent = '已复制'
      announce('已复制 SHA-256 证书指纹')
    } catch {
      btn.textContent = '请手动选中复制'
    }
    window.setTimeout(() => {
      btn.textContent = '复制指纹'
    }, 1800)
  })
}

// 6. 自动同步 GitHub Releases 最新版本与 APK 直链
async function syncLatestRelease() {
  const statusEl = document.getElementById('release-status')
  const dateEl = document.getElementById('release-date')
  const headingEl = document.getElementById('release-heading')
  const notesEl = document.getElementById('release-notes-text')
  const primaryBtn = document.getElementById('primary-apk-btn')
  const versionBadges = document.querySelectorAll('[data-version-badge]')
  const heroApkBtn = document.querySelector('[data-apk-download]')

  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const rel = await res.json()
    const tag = rel.tag_name || FALLBACK_VERSION
    const apkAsset = (rel.assets || []).find((a) => a.name.endsWith('.apk'))
    const downloadUrl = apkAsset?.browser_download_url || rel.html_url || FALLBACK_RELEASE_URL
    const sizeText = apkAsset ? ` · ${(apkAsset.size / (1024 * 1024)).toFixed(2)} MB` : ''
    const dateText = rel.published_at ? rel.published_at.slice(0, 10) : ''

    versionBadges.forEach((el) => {
      el.textContent = tag
    })
    if (statusEl) statusEl.textContent = `GitHub Releases 已就绪 · ${tag}`
    if (dateEl && dateText) dateEl.textContent = `发布于 ${dateText}${sizeText}`
    if (headingEl) headingEl.textContent = `页间 ${tag}`
    if (notesEl && rel.body) {
      const firstLine = rel.body
        .split(/\r?\n/)
        .map((line) => line.replace(/^#+\s*/, '').trim())
        .find((line) => line && !line.startsWith('SHA-256') && !line.startsWith('```') && !line.startsWith('|'))
      if (firstLine) notesEl.textContent = firstLine
    }
    if (primaryBtn) {
      primaryBtn.href = downloadUrl
      primaryBtn.textContent = apkAsset ? `下载 ${apkAsset.name}` : `前往 ${tag} 下载页`
    }
    if (heroApkBtn && apkAsset) {
      heroApkBtn.href = downloadUrl
    }
  } catch {
    if (statusEl) statusEl.textContent = `最新构建 · ${FALLBACK_VERSION}`
    if (primaryBtn) primaryBtn.href = FALLBACK_RELEASE_URL
  }
}

initReveal()
initShowcase()
initEditions()
initLightbox()
initCopySha()
syncLatestRelease()
