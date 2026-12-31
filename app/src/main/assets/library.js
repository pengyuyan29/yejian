'use strict'
const samples = [
  [
    '旧书里的车票',
    '翻到第一百页',
    '搬家那天下午，一张小小的蓝色车票从书里滑了出来。站名已经褪色，我却一下想起那场大雨。',
    '有些地方，合上书就能回去。',
    '最后一班慢车',
  ],
  [
    '把一周留给重要的事',
    '记录真正用掉的时间',
    '周一开始，我在每次切换任务时记下时间。三天后，日历里最密集的颜色来自临时消息。',
    '先看见时间去了哪里，再决定把它留给谁。',
    '留出完整的一小时',
  ],
  [
    '末班渡轮经过这座城',
    '灯亮起之前',
    '码头的风把对白吹得很远。取景器里，最后一班渡轮缓缓驶入灯火之间。',
    '按下快门，浪花在黑暗里停了一秒。',
    '靠岸的声音',
  ],
  [
    '周末看展指南',
    '光线的形状',
    '这组作品记录了同一扇窗在一天里的变化。沿着展墙顺时针走，光斑会从桌面移到你的脚下。',
    '请从离窗最近的那幅画开始。',
    '展厅路线',
  ],
  [
    '新手地图探索手册',
    '进入森林关卡',
    '从木桥向北，沿着发光的蘑菇找到第一个存档点。带上火把再进入下方的隧道。',
    '收集三枚星星，解锁隐藏路线。',
    '下一处补给站',
  ],
  [
    '校园接力赛战报',
    '弯道上的追赶',
    '最后一次交棒时，两支队伍几乎并肩。看台上的同学纷纷站起来，为最后一百米倒数。',
    '跑道上的每一步，都有人在回应。',
    '冲线瞬间',
  ],
  [
    '一张空桌的早晨',
    '把桌面清空',
    '只留下水杯和一本笔记。玻璃上的薄雾慢慢消散，楼下有人推着自行车经过。',
    '今天只写一页。',
    '窗外的光',
  ],
  [
    '蓝色观察计划',
    '海与天空的边界',
    '选一处固定机位，每隔两小时拍一次海面。从清晨到入夜，蓝色会经历多少次变化？',
    '记录色彩，也记录时间。',
    '采样记录',
  ],
  [
    '节气小笺 · 谷雨',
    '竹影落在茶盏里',
    '小雨把石阶洗得发亮。茶园的春梢舒展，山谷里传来清晰的鸟声。',
    '春深时，宜饮新茶。',
    '雨后采青',
  ],
  [
    '散步的半径',
    '从街角出发',
    '沿河向前，经过花店和旧书摊。桥下新长出的青草比上周更深了一点。',
    '慢下来，路就长了。',
    '树下的长椅',
  ],
  [
    '月度经营简报',
    '本月回顾',
    '本期从用户反馈、项目进度与交付质量三个角度回顾工作，重点记录值得复用的做法。',
    '先明确结果，再讨论原因与下一步。',
    '下月重点',
  ],
  [
    '烘焙课 · 橙香小蛋糕',
    '准备橙皮与黄油',
    '把橙皮轻轻擦入细砂糖中，用指尖揉出香气。留几片橙子，出炉后铺在蛋糕表面。',
    '小小的厨房，也装得下一个晴天。',
    '装盘分享',
  ],
  [
    '街角气泡饮上新',
    '青柠遇见薄荷',
    '先放入新鲜薄荷和两片青柠，再沿杯壁缓缓倒入气泡水。第一口是清凉的草本香。',
    '这一杯，送给午后的太阳。',
    '今日搭配',
  ],
  [
    '老厂房的第二次开门',
    '保留原有的痕迹',
    '沿着红砖墙向里走，旧车间已经成为开放的工作室。屋梁上还能看到当年的编号。',
    '改造从读懂一座建筑开始。',
    '车间档案',
  ],
  [
    '周末植物手帐',
    '林间观察笔记',
    '沿着林间步道收集落叶。叶脉的走向、边缘的锯齿和颜色的深浅，都值得单独画下来。',
    '在相同的路上发现不同的季节。',
    '本周收藏',
  ],
  [
    '校园周报 · 社团特刊',
    '编辑部来信',
    '这周，广播站、戏剧社和摄影小组一起策划了春日开放日。午休时，操场边搭起了第一座小舞台。',
    '把校园里的故事讲给更多人听。',
    '本周日程',
  ],
  [
    '结构设计笔记',
    '从一张草图开始',
    '先标出支点和主要受力方向，再比较不同连接方式。草图旁留出一栏，记录每轮模型测试的变化。',
    '先验证最重要的假设。',
    '模型与复盘',
  ],
  [
    '春日游园会邀请函',
    '一起去草地上见面',
    '周六下午，带一件想交换的旧物来花园。草地边有手作摊位、露天音乐和一面留言墙。',
    '带上好奇心，也欢迎带上朋友。',
    '游园路线',
  ],
  [
    '设计访谈 · 取舍',
    '一张海报的诞生',
    '设计师把初稿和成稿并排铺在桌上。删掉背景纹理之后，第一行字成了画面里最有力量的部分。',
    '选择留下什么，比添加什么更难。',
    '工作室对谈',
  ],
  [
    '社团招新进行时',
    '我们在找这样的你',
    '喜欢记录现场、整理故事或者尝试排版？这里有三个小组，每周一次碰面，一起完成一份校园刊物。',
    '第一次投稿，从一句话开始。',
    '报名方式',
  ],
  [
    '共读计划 · 第一章',
    '从一个问题读起',
    '本周我们共读开头的两节。请标出一处让你停下来的句子，带着自己的理解来分享。',
    '每一本书，都有许多种读法。',
    '下次共读',
  ],
  [
    '霓虹街角的晚餐',
    '招牌亮起来了',
    '电车转过街角，茶餐厅开始忙碌。靠窗的桌子上，一杯冻柠茶正慢慢凝出水珠。',
    '夜色从一盏招牌开始。',
    '街巷寻味',
  ],
  [
    '留白的房间',
    '让自然光进来',
    '把书桌转向窗边，用一盏小灯补足角落的光线。浅色窗帘为午后的房间留下一点温度。',
    '简单的空间，留给日常。',
    '材质清单',
  ],
  [
    '咖啡馆手记',
    '第一杯手冲',
    '热水穿过咖啡粉，空气里先有了坚果的香味。我们把今天的豆子和上一次的记录放在一起比较。',
    '一杯咖啡的时间，刚好读完一封信。',
    '风味记录',
  ],
  [
    '山水画里的远行',
    '青绿入画',
    '从画卷右侧启程，顺着山脚的小径穿过云雾。几间屋舍藏在树影里，一条小船驶向远山。',
    '在方寸之间，走过千山。',
    '画中行舟',
  ],
  [
    '夏日市集开场啦',
    '快乐摊位集合',
    '手工印章、彩色冰棒和限定明信片都准备好了。到服务台领取地图，从你最喜欢的颜色开始逛。',
    '把周末涂成喜欢的颜色。',
    '打卡清单',
  ],
  [
    '实验室开放日',
    '走近传感器',
    '用手掌遮住光线，屏幕上的数值会怎样变化？本次活动从一个简单实验出发，带大家认识传感器。',
    '让每一个问题都可以动手验证。',
    '体验环节',
  ],
  [
    '开发日志 · 版本发布',
    '这次更新了什么',
    '我们重新整理了文章列表，加入封面预览与本地搜索。本文记录从原型验证到发布测试的过程。',
    '让常用操作少走一步。',
    '验证清单',
  ],
]
const bySkin = new Map(catalog.map((t) => [t.id, t]))
const slot = { title: 'h2', text: 'p', quote: 'blockquote', line: 'hr' }

const skins = {}
let componentTotal = 0
function rebuildSkins() {
  for (const [kind, key] of Object.entries(slot)) {
    const unique = new Map()
    for (const t of catalog) {
      const signature =
        kind === 'line'
          ? t.hr
          : kind === 'title'
            ? t.h2 + t.h2WrapOpen
            : t[key] + (kind === 'text' ? t.container : '')
      if (!unique.has(signature)) unique.set(signature, t)
    }
    skins[kind] = [...unique.values()]
  }
  componentTotal = artCount() + Object.values(variants).flat().length + Object.values(skins).flat().length
}
rebuildSkins()
function prop(css, key) {
  return (
    css
      .split(';')
      .find((x) => x.trim().startsWith(key + ':'))
      ?.split(':')[1]
      ?.trim() || ''
  )
}
function skinBlock(b, t) {
  delete b.art
  if (!slot[b.kind]) return b
  b.skin = t.id
  b.ownAccent = false
  const css = t[slot[b.kind]]
  b.align = prop(css, 'text-align') || 'left'
  b.leading = parseFloat(prop(css, 'line-height')) || parseFloat(prop(t.container, 'line-height')) || 1.8
  b.size = Math.max(12, Math.min(32, Math.round((parseFloat(prop(css, 'font-size')) || 1) * 16)))
  b.spacing = Math.max(0, Math.round((parseFloat(prop(css, 'letter-spacing')) || 0) * b.size * 2) / 2)
  return b
}
function accent(css, t, c) {
  return css.replaceAll(t.primary, c)
}
function paperSkin(t) {
  const bg = prop(t.container, 'background-color') || '#ffffff'
  return (
    'background-color:' +
    bg +
    ';font-family:' +
    prop(t.container, 'font-family') +
    ';color:' +
    prop(t.container, 'color') +
    ';'
  )
}
function skinRender(b, c, edit, t, flow = 'single') {
  const key = slot[b.kind],
    title = b.kind === 'title'
  let css = accent(t[key], t, c).replace(/margin:[^;]+;/g, '')
  const indentCss =
    b.kind === 'text' ? (b.indent === true ? 'text-indent:2em;' : b.indent === false ? 'text-indent:0;' : '') : ''
  if (indentCss) css = css.replace(/text-indent\s*:[^;]+;?/gi, '')
  const colorCss = b.color ? 'color:' + b.color + ';' : ''
  const format =
    ';box-sizing:border-box;max-width:100%;margin:0;font-size:' +
    b.size +
    'px;line-height:' +
    b.leading +
    ';letter-spacing:' +
    b.spacing +
    'px;text-align:' +
    b.align +
    ';font-weight:' +
    (b.bold ? 700 : 400) +
    ';font-style:' +
    (b.italic ? 'italic' : 'normal') +
    ';text-decoration:' +
    (b.under ? 'underline' : 'none') +
    ';' +
    indentCss +
    colorCss
  const inner =
    b.kind === 'line'
      ? ''
      : title
        ? field(b, 'text', edit).replace('display:block', 'display:inline-block;max-width:100%')
        : field(b, 'text', edit)
  const wrapPad =
    b.kind === 'text' && flow === 'first'
      ? 'padding:6px 4px 10px'
      : b.kind === 'text' && flow === 'middle'
        ? 'padding:4px 4px 10px'
        : b.kind === 'text' && flow === 'last'
          ? 'padding:4px 4px 8px'
          : 'padding:4px 0'
  return (
    '<section style="' +
    paperSkin(t) +
    wrapPad +
    '"><section style="' +
    css +
    format +
    '">' +
    (title ? accent(t.h2WrapOpen, t, c) : '') +
    inner +
    (title ? accent(t.h2WrapClose, t, c) : '') +
    '</section></section>'
  )
}
function themedDoc(i) {
  const t = catalog[i],
    [title, h, p, q, h2] = samples[i],
    d = makeDoc(-1)
  Object.assign(d, { title, theme: t.primary, skin: t.id })
  const heading = skinBlock(block('title', 0, h), t),
    body = skinBlock(block('text', 0, p), t)
  const quote = skinBlock(block('quote', 0, q), t),
    line = skinBlock(block('line'), t)
  const second = skinBlock(block('title', 0, h2), t)
  const image = Object.assign(block('image', 1), {
    src: t.photo || ['hill.svg', 'coast.svg', 'dusk.svg'][i % 3],
  })
  const ending = skinBlock(block('text', 0, '双击这段文字，继续写下你的内容。'), t)
  const layouts = [
    [heading, body, quote, line, second, ending],
    [heading, quote, body, line, second, ending],
    [image, heading, body, line, second, quote],
    [heading, body, image, quote, second, ending],
    [heading, body, quote, second, ending, line],
  ]
  d.blocks = layouts[t.layout ?? i % layouts.length]
  return d
}
let group = '全部'
function gallery() {
  const filters = ['全部', '插画', '原创', '简约', '书卷', '杂志', '商务', '科技', '活力']
  let h =
    '<div class="sub">全文模板 · ' +
    (catalog.length + themes.length + editions.length) +
    '</div><div class="filters">' +
    filters.map((g) => btn('filter:' + g, '', g, g === group ? 'active' : '')).join('') +
    '</div><div class="list">'
  if (group === '全部' || group === '插画') h += collectionGallery()
  if (group === '全部' || group === '原创')
    themes.forEach(([n, title, c, src], i) => {
      h +=
        '<button class="theme" data-do="inspect:base' +
        i +
        '">' +
        (src ? '<img src="' + src + '">' : '<div class="mono">WEEKLY</div>') +
        '<strong style="color:' +
        c +
        '">' +
        n +
        '</strong><small>' +
        title +
        '</small></button>'
    })
  catalog.forEach((t, i) => {
    if (group !== '全部' && group !== t.group) return
    const title = skinBlock(block('title', 0, t.name), t)
    title.size = Math.min(title.size, 18)
    h +=
      '<button class="theme" data-do="inspect:' +
      i +
      '"><div class="swatch" style="' +
      paperSkin(t) +
      '">' +
      skinRender(title, t.primary, false, t) +
      '</div><strong>' +
      t.name +
      '</strong><small>' +
      t.tag +
      '</small></button>'
  })
  return h + '</div>'
}
let previewVersion = 0
function inspectTemplate(id) {
  previewVersion = packVersion
  const base = id.startsWith('base'),
    art = id.startsWith('art'),
    i = Number(base ? id.slice(4) : art ? id.slice(3) : id)
  const d = art ? collectionDoc(i) : base ? makeDoc(i) : themedDoc(i)
  showDialog(
    art ? editions[i].name : base ? themes[i][0] : catalog[i].name,
    '<div class="preview"><h2>' + esc(d.title) + '</h2>' + output(d) + '</div>',
    'templateReader',
  )
  $('dialog').insertAdjacentHTML(
    'beforeend',
    '<div class="templateActions">' +
      btn('apply:' + id, 'style', '套用到本文', 'bubble') +
      btn('create:' + id, 'add', '新建文章', 'primary') +
      '</div>',
  )
}
function useTemplate(id, create) {
  if (previewVersion !== packVersion) {
    closeDialog()
    notify('资源已更新，请重新选择模板')
    return
  }
  const base = id.startsWith('base'),
    art = id.startsWith('art'),
    i = Number(base ? id.slice(4) : art ? id.slice(3) : id)
  const d = art ? collectionDoc(i) : base ? makeDoc(i) : themedDoc(i)
  if (create) return openDoc(d, true)
  closeDialog()
  change(() => {
    doc.theme = d.theme
    doc.skin = d.skin
    let first = true
    for (const b of doc.blocks) {
      if (art) {
        if (b.kind !== 'grid' || b.variant < 2) {
          const type = {
            title: first ? 'hero' : 'badge',
            image: 'frame',
            text: 'body',
            grid: 'story',
            quote: 'quote',
            line: 'scene',
          }[b.kind]
          if (b.kind === 'title') first = false
          artBlock(editions[i], type, b)
        }
        continue
      }
      if (!slot[b.kind]) continue
      delete b.art
      if (!base) skinBlock(b, catalog[i])
      else {
        delete b.skin
        const model = d.blocks.find((x) => x.kind === b.kind) || block(b.kind)
        for (const key of ['variant', 'align', 'leading', 'size', 'spacing']) b[key] = model[key]
      }
    }
  })
  hideTools()
  notify('已保留图文内容，可撤销本次换肤')
}
function extraSamples(k) {
  return (skins[k] || [])
    .map((t) => {
      const b = skinBlock(
        block(k, 0, k === 'title' ? t.name : k === 'quote' ? '风从远山来。' : '记录生活里的小事。'),
        t,
      )
      b.size = k === 'title' ? 16 : 13
      return (
        '<button data-do="insertSkin:' +
        t.id +
        '" class="sample skinSample" aria-label="插入' +
        t.name +
        categories[k] +
        '">' +
        skinRender(b, t.primary, false, t) +
        '<small>' +
        t.name +
        '</small></button>'
      )
    })
    .join('')
}
const ARTICLE_CAT_COLORS = ['#2d5b94', '#278477', '#bc6948', '#946097', '#c24f69', '#2c4c70', '#1976d2', '#e86a33']
const UPLOADED_CATEGORY = '已上传'
const ARTICLE_PAGE_SIZE = 36
const ARTICLE_THUMB_CACHE_MAX = 120
const articleThumbCache = new Map()
let articleThumbQueueRunning = false
let articleThumbObserver = null
let articleLoadMoreObserver = null

const articleLibState = {
  activeCat: '__all__',
  query: '',
  searchScope: 'all',
  searchTokens: [],
  selectMode: false,
  selectedIds: new Set(),
  lastAnchorId: '',
  addingCat: false,
  editingCat: '',
  listCache: [],
  renderLimit: ARTICLE_PAGE_SIZE,
}

function isUploadedCategory(name) {
  return String(name || '').trim() === UPLOADED_CATEGORY
}

function isDocUploaded(d) {
  return Boolean(d && (d.uploaded || isUploadedCategory(d.category)))
}

function releaseArticleLibraryCache() {
  if (articleThumbObserver) {
    articleThumbObserver.disconnect()
    articleThumbObserver = null
  }
  if (articleLoadMoreObserver) {
    articleLoadMoreObserver.disconnect()
    articleLoadMoreObserver = null
  }
  articleLibState.listCache = []
  articleLibState.renderLimit = ARTICLE_PAGE_SIZE
  articleLibState.lastAnchorId = ''
}

function summarizeDocForLibrary(d) {
  for (const skin of d.savedSkins || []) bySkin.set(skin.id, skin)
  for (const item of d.savedArt || []) if (item?.motif && item?.art) registerCustomArt(item.motif, item.art)
  const blocks = Array.isArray(d.blocks) ? d.blocks : []
  const photo = blocks.find(hasPhoto)
  const rawPhotoSrc = photo ? (photo.src || (photo.kind === 'grid' && photo.variant === 3 ? photo.src2 : '') || '') : ''
  const isHeavyDataPhoto = Boolean(rawPhotoSrc && rawPhotoSrc.startsWith('data:') && rawPhotoSrc.length > 24000)
  const snippet = blocks
    .filter((b) => b.kind === 'text' || b.kind === 'quote')
    .map((b) => b.text)
    .join(' ')
    .trim()
    .slice(0, 88)
  const bodyText = blocks
    .flatMap((b) => (b.rows ? b.rows.flat() : [b.text, b.other]))
    .filter(Boolean)
    .join(' ')
    .slice(0, 2400)
  const h = blocks.find((b) => b.kind === 'title')
  const heading = h
    ? {
        kind: 'title',
        variant: h.variant || 0,
        text: String(h.text || '').slice(0, 64),
        number: h.number || '01',
        color: h.color || '',
        align: h.align || 'left',
        size: 17,
        leading: h.leading || 1.5,
        spacing: h.spacing || 1,
        bold: Boolean(h.bold),
        italic: Boolean(h.italic),
        under: Boolean(h.under),
        skin: h.skin,
        ownAccent: h.ownAccent,
        art: h.art,
        label: h.label,
      }
    : null
  const cat = String(d.category || '').trim()
  const uploaded = Boolean(d.uploaded || cat === UPLOADED_CATEGORY)
  return {
    id: d.id,
    title: String(d.title || ''),
    category: cat,
    uploaded,
    uploadedAt: Number(d.uploadedAt || 0),
    lastMediaId: String(d.lastMediaId || ''),
    theme: d.theme || '#2d5b94',
    skin: d.skin || '',
    updated: Number(d.updated || 0),
    blockCount: blocks.length,
    hasPhoto: Boolean(photo),
    thumbSrc: isHeavyDataPhoto ? '' : rawPhotoSrc,
    needsThumb: isHeavyDataPhoto,
    snippet,
    heading,
    titleSearch: (String(d.title || '') + ' ' + cat).toLowerCase(),
    bodySearch: bodyText.toLowerCase(),
  }
}

function capThumbCache() {
  while (articleThumbCache.size > ARTICLE_THUMB_CACHE_MAX) {
    const oldest = articleThumbCache.keys().next().value
    if (oldest === undefined) break
    articleThumbCache.delete(oldest)
  }
}

async function hydrateThumbElement(imgEl) {
  if (!imgEl || !imgEl.isConnected || imgEl.dataset.thumbDone === '1') return
  const docId = imgEl.dataset.thumbDoc
  const stamp = imgEl.dataset.thumbStamp || '0'
  if (!docId) return
  const cacheKey = docId + ':' + stamp
  if (articleThumbCache.has(cacheKey)) {
    imgEl.src = articleThumbCache.get(cacheKey)
    imgEl.dataset.thumbDone = '1'
    imgEl.classList.add('is-loaded')
    return
  }
  try {
    const full = await request(dbStore().get(docId))
    if (!full || !imgEl.isConnected) return
    const raw = typeof firstDocPhoto === 'function' ? firstDocPhoto(full) : ''
    if (!raw) return
    const thumb = typeof makeThumbDataUrl === 'function' ? await makeThumbDataUrl(raw, 360) : raw
    articleThumbCache.set(cacheKey, thumb)
    capThumbCache()
    if (imgEl.isConnected) {
      imgEl.src = thumb
      imgEl.dataset.thumbDone = '1'
      imgEl.classList.add('is-loaded')
    }
  } catch {
    // ignore thumbnail error
  }
}

const pendingThumbEls = []
async function drainThumbQueue() {
  if (articleThumbQueueRunning) return
  articleThumbQueueRunning = true
  try {
    while (pendingThumbEls.length) {
      const el = pendingThumbEls.shift()
      if (!el || !el.isConnected || el.dataset.thumbDone === '1') continue
      await hydrateThumbElement(el)
      await new Promise((r) => setTimeout(r, 0))
    }
  } finally {
    articleThumbQueueRunning = false
  }
}

function enqueueThumbElement(el) {
  if (!el || el.dataset.thumbDone === '1' || el.dataset.thumbQueued === '1') return
  el.dataset.thumbQueued = '1'
  pendingThumbEls.push(el)
  drainThumbQueue()
}

function bindArticleGridObservers() {
  if (articleThumbObserver) {
    articleThumbObserver.disconnect()
    articleThumbObserver = null
  }
  if (articleLoadMoreObserver) {
    articleLoadMoreObserver.disconnect()
    articleLoadMoreObserver = null
  }
  const mainEl = $('dialog')?.querySelector('.articlesMain')
  const grid = $('cardGrid')
  if (!grid) return
  const thumbImgs = grid.querySelectorAll('img[data-thumb-doc]:not([data-thumb-done="1"])')
  if (thumbImgs.length) {
    if (window.IntersectionObserver) {
      articleThumbObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              articleThumbObserver?.unobserve(entry.target)
              enqueueThumbElement(entry.target)
            }
          }
        },
        { root: mainEl || null, rootMargin: '220px 0px' },
      )
      thumbImgs.forEach((img) => articleThumbObserver.observe(img))
    } else {
      thumbImgs.forEach((img) => enqueueThumbElement(img))
    }
  }
  const sentinel = $('artLoadMoreSentinel')
  if (sentinel && window.IntersectionObserver) {
    articleLoadMoreObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMoreArticleCards()
        }
      },
      { root: mainEl || null, rootMargin: '260px 0px' },
    )
    articleLoadMoreObserver.observe(sentinel)
  }
}

function articleSearchScopes() {
  if (articleLibState.activeCat === '__all__') {
    return [
      { id: 'all', label: '全部内容' },
      { id: 'title', label: '仅标题' },
      { id: 'body', label: '仅正文' },
    ]
  }
  return [
    { id: 'all', label: '当前分类' },
    { id: 'global', label: '全部文章' },
    { id: 'title', label: '仅标题' },
  ]
}

function articleSearchPlaceholder() {
  const cat = articleLibState.activeCat
  const scope = articleLibState.searchScope
  const inAll = cat === '__all__' || scope === 'global'
  if (inAll) {
    if (scope === 'title') return '按标题搜索全部文章'
    if (scope === 'body') return '按正文搜索全部文章'
    return '搜索全部文章（标题、正文或分类）'
  }
  const catLabel = cat === '__uncat__' ? '未分类' : cat
  if (scope === 'title') return '在「' + catLabel + '」中搜索标题'
  return '在「' + catLabel + '」中搜索'
}

function toggleArticleSearchToken(key) {
  const defs = {
    hasPhoto: { key: 'hasPhoto', label: '含配图', icon: 'image' },
    textOnly: { key: 'textOnly', label: '纯文字', icon: 'text' },
    uploaded: { key: 'uploaded', label: '已上传', icon: 'check' },
    notUploaded: { key: 'notUploaded', label: '未上传', icon: 'docFile' },
  }
  if (!defs[key]) return
  const exists = articleLibState.searchTokens.some((t) => t.key === key)
  if (exists) {
    articleLibState.searchTokens = articleLibState.searchTokens.filter((t) => t.key !== key)
  } else {
    const opposites = { hasPhoto: 'textOnly', textOnly: 'hasPhoto', uploaded: 'notUploaded', notUploaded: 'uploaded' }
    const opp = opposites[key]
    articleLibState.searchTokens = articleLibState.searchTokens.filter((t) => t.key !== opp)
    articleLibState.searchTokens.push(defs[key])
  }
}

function catColorFor(name) {
  if (isUploadedCategory(name)) return '#23a55a'
  let h = 0
  const s = String(name || '')
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return ARTICLE_CAT_COLORS[h % ARTICLE_CAT_COLORS.length]
}

function getStoredArticleCategories() {
  try {
    const raw = JSON.parse(localStorage.articleCategories || '[]')
    if (Array.isArray(raw)) {
      const seen = new Set()
      const out = []
      for (const item of raw) {
        const name = String(item || '').trim().slice(0, 24)
        if (name && !isUploadedCategory(name) && !seen.has(name)) {
          seen.add(name)
          out.push(name)
        }
      }
      return out
    }
  } catch {}
  return []
}

function saveArticleCategories(cats, silentDesktop = false) {
  const seen = new Set()
  const clean = []
  for (const c of cats || []) {
    const name = String(c || '').trim().slice(0, 24)
    if (name && !isUploadedCategory(name) && !seen.has(name)) {
      seen.add(name)
      clean.push(name)
    }
  }
  localStorage.articleCategories = JSON.stringify(clean)
  if (!silentDesktop && typeof window.onArticleCategoriesChanged === 'function') {
    window.onArticleCategoriesChanged(clean)
  }
  return clean
}

function getMergedArticleCategories(list = articleLibState.listCache) {
  const base = getStoredArticleCategories()
  const seen = new Set(base)
  let changed = false
  for (const d of list || []) {
    const c = String(d?.category || '').trim().slice(0, 24)
    if (c && !isUploadedCategory(c) && !seen.has(c)) {
      seen.add(c)
      base.push(c)
      changed = true
    }
  }
  if (changed) saveArticleCategories(base, false)
  return base
}

function getFilteredArticleList(overrideScope) {
  const list = articleLibState.listCache || []
  const kw = articleLibState.query.toLowerCase().trim()
  const cat = articleLibState.activeCat
  const scope = overrideScope || articleLibState.searchScope || 'all'
  const tokens = articleLibState.searchTokens || []
  const needPhoto = tokens.some((t) => t.key === 'hasPhoto')
  const needTextOnly = tokens.some((t) => t.key === 'textOnly')
  const needUploaded = tokens.some((t) => t.key === 'uploaded')
  const needNotUploaded = tokens.some((t) => t.key === 'notUploaded')
  return list.filter((d) => {
    const dc = String(d.category || '').trim()
    const uploaded = isDocUploaded(d)
    if (scope !== 'global') {
      if (cat === '__uncat__' && dc) return false
      if (cat === UPLOADED_CATEGORY && !uploaded) return false
      if (cat !== '__all__' && cat !== '__uncat__' && cat !== UPLOADED_CATEGORY && dc !== cat) return false
    }
    if (needPhoto && !d.hasPhoto) return false
    if (needTextOnly && d.hasPhoto) return false
    if (needUploaded && !uploaded) return false
    if (needNotUploaded && uploaded) return false
    if (!kw) return true
    if (scope === 'title') {
      return d.titleSearch.includes(kw)
    }
    if (scope === 'body') {
      return d.bodySearch.includes(kw)
    }
    return d.titleSearch.includes(kw) || d.bodySearch.includes(kw)
  })
}

function renderArticleGridEmptyHtml() {
  const hasFilter = Boolean(articleLibState.query.trim() || articleLibState.searchTokens.length)
  if (!hasFilter) {
    if (articleLibState.activeCat === UPLOADED_CATEGORY) {
      return '<p class="artCatEmpty">暂无已上传文章。单篇或批量上传到公众号草稿箱后，文章会自动归档到这里。</p>'
    }
    return '<p class="artCatEmpty">此分类暂无文章，可点击右上角「新建文章」或从其他分类移入。</p>'
  }
  const canBroaden = articleLibState.activeCat !== '__all__' && articleLibState.searchScope !== 'global'
  const globalMatches = canBroaden ? getFilteredArticleList('global').length : 0
  return (
    '<div class="higEmptyState">' +
    '<div class="higEmptyIcon">' +
    icon('search') +
    '</div>' +
    '<strong>没有找到匹配的文章</strong>' +
    '<p>' +
    (globalMatches
      ? '当前分类下无结果，但在「全部文章」中找到 ' + globalMatches + ' 篇匹配内容。'
      : '可尝试缩短关键词、切换范围或清除筛选条件。') +
    '</p>' +
    '<div class="higEmptyOps">' +
    (globalMatches
      ? '<button type="button" class="primary" data-do="artSearchBroaden">在「全部文章」中查看 (' +
        globalMatches +
        ')</button>'
      : '') +
    '<button type="button" class="bubble" data-do="artSearchReset">清除筛选</button>' +
    '</div></div>'
  )
}

function buildBatchBarHtml(filtered = getFilteredArticleList()) {
  const selCount = articleLibState.selectedIds.size
  const showBatch = articleLibState.selectMode || selCount > 0
  if (!showBatch) return ''
  const inViewCount = filtered.reduce((n, d) => n + (articleLibState.selectedIds.has(d.id) ? 1 : 0), 0)
  const otherCount = Math.max(0, selCount - inViewCount)
  const allFilteredChecked = filtered.length > 0 && inViewCount === filtered.length
  return (
    '<div class="batchBar" role="toolbar" aria-label="批量操作">' +
    '<div class="batchCountWrap">' +
    '<span class="batchCount">已选 <b>' +
    selCount +
    '</b> 篇</span>' +
    (otherCount > 0
      ? '<small class="batchCrossHint">含其他分类 ' + otherCount + ' 篇</small>'
      : '<small class="batchCrossHint">按住 Shift 可连选 · Ctrl+A 全选</small>') +
    '</div>' +
    '<div class="batchBtns">' +
    '<button type="button" class="bubble" data-do="' +
    (allFilteredChecked ? 'artSelectNone' : 'artSelectAll') +
    '"' +
    (filtered.length ? '' : ' disabled') +
    '>' +
    icon(allFilteredChecked ? 'square' : 'checkSquare') +
    '<span>' +
    (allFilteredChecked ? '取消本栏' : '全选本栏') +
    '</span></button>' +
    '<button type="button" class="bubble" data-do="artSelectInvert"' +
    (filtered.length ? '' : ' disabled') +
    '><span>反选</span></button>' +
    (selCount > 0
      ? '<button type="button" class="bubble" data-do="artSelectClear"><span>清空</span></button>'
      : '') +
    '<button type="button" class="bubble" data-do="artBatchCatMenu"' +
    (selCount ? '' : ' disabled') +
    '>' +
    icon('tag') +
    '<span>移至分类</span></button>' +
    '<button type="button" class="primary" data-do="batchSyncStart"' +
    (selCount ? '' : ' disabled') +
    '>' +
    icon('send') +
    '<span>批量同步公众号' +
    (selCount ? ' (' + selCount + ')' : '') +
    '</span></button>' +
    '<button type="button" class="bubble danger" data-do="artBatchDeleteConfirm"' +
    (selCount ? '' : ' disabled') +
    '>' +
    icon('del') +
    '<span>删除</span></button>' +
    '<button type="button" class="bubble batchDoneBtn" data-do="artExitSelectMode" title="退出多选 (Esc)">' +
    icon('close') +
    '<span>退出</span></button>' +
    '</div></div>'
  )
}

function buildArticleGridMarkup(filtered) {
  if (!filtered.length) return renderArticleGridEmptyHtml()
  const limit = Math.max(ARTICLE_PAGE_SIZE, articleLibState.renderLimit || ARTICLE_PAGE_SIZE)
  const visible = filtered.slice(0, limit)
  const remaining = filtered.length - visible.length
  const moreHtml =
    remaining > 0
      ? '<div class="artLoadMoreRow" id="artLoadMoreSentinel">' +
        '<button type="button" class="bubble" data-do="artLoadMore">加载更多（剩余 ' +
        remaining +
        ' 篇）</button></div>'
      : ''
  return visible.map(articleCard).join('') + moreHtml
}

function loadMoreArticleCards() {
  const filtered = getFilteredArticleList()
  const prevLimit = articleLibState.renderLimit || ARTICLE_PAGE_SIZE
  if (prevLimit >= filtered.length) return
  articleLibState.renderLimit = prevLimit + ARTICLE_PAGE_SIZE
  const grid = $('cardGrid')
  if (!grid) return
  const oldSentinel = $('artLoadMoreSentinel')
  if (oldSentinel) oldSentinel.remove()
  const nextSlice = filtered.slice(prevLimit, articleLibState.renderLimit)
  const remaining = filtered.length - articleLibState.renderLimit
  const fragHtml =
    nextSlice.map(articleCard).join('') +
    (remaining > 0
      ? '<div class="artLoadMoreRow" id="artLoadMoreSentinel">' +
        '<button type="button" class="bubble" data-do="artLoadMore">加载更多（剩余 ' +
        remaining +
        ' 篇）</button></div>'
      : '')
  grid.insertAdjacentHTML('beforeend', fragHtml)
  bindArticleGridObservers()
}

function syncArticleSelectionUi() {
  const filtered = getFilteredArticleList()
  const selCount = articleLibState.selectedIds.size
  const showBatch = articleLibState.selectMode || selCount > 0
  const host = $('artBatchBarHost')
  if (host) host.innerHTML = buildBatchBarHtml(filtered)
  const toggleBtn = $('artSelectModeBtn')
  if (toggleBtn) {
    toggleBtn.classList.toggle('active', articleLibState.selectMode)
    const span = toggleBtn.querySelector('span')
    if (span) span.textContent = articleLibState.selectMode ? '完成多选' : '多选 / 批量同步'
  }
  const grid = $('cardGrid')
  if (grid) {
    grid.classList.toggle('is-selecting', showBatch)
    grid.querySelectorAll('.doc[data-doc-id]').forEach((card) => {
      const id = card.dataset.docId
      const checked = articleLibState.selectedIds.has(id)
      card.classList.toggle('is-checked', checked)
      const chk = card.querySelector('.docCheckBtn')
      if (chk) {
        chk.classList.toggle('checked', checked)
        chk.setAttribute('aria-pressed', checked ? 'true' : 'false')
        chk.setAttribute('aria-label', checked ? '取消勾选' : '勾选文章')
        chk.title = checked ? '取消勾选（按住 Shift 可连选）' : '勾选文章（按住 Shift 可连选）'
      }
      const openBtn = card.querySelector('.openCard')
      if (openBtn) {
        openBtn.dataset.do = articleLibState.selectMode ? 'artToggleSelect:' + id : 'open:' + id
      }
    })
  }
}

function toggleArticleSelection(id, { shiftKey = false, enterSelectMode = false } = {}) {
  if (!id) return
  if (enterSelectMode) articleLibState.selectMode = true
  const filtered = getFilteredArticleList()
  if (shiftKey && articleLibState.lastAnchorId && articleLibState.lastAnchorId !== id) {
    const aIdx = filtered.findIndex((d) => d.id === articleLibState.lastAnchorId)
    const bIdx = filtered.findIndex((d) => d.id === id)
    if (aIdx >= 0 && bIdx >= 0) {
      const start = Math.min(aIdx, bIdx)
      const end = Math.max(aIdx, bIdx)
      const shouldSelect = !articleLibState.selectedIds.has(id)
      for (let i = start; i <= end; i++) {
        if (shouldSelect) articleLibState.selectedIds.add(filtered[i].id)
        else articleLibState.selectedIds.delete(filtered[i].id)
      }
      articleLibState.lastAnchorId = id
      if (articleLibState.selectedIds.size > 0) articleLibState.selectMode = true
      syncArticleSelectionUi()
      return
    }
  }
  if (articleLibState.selectedIds.has(id)) articleLibState.selectedIds.delete(id)
  else articleLibState.selectedIds.add(id)
  articleLibState.lastAnchorId = id
  if (articleLibState.selectedIds.size > 0) articleLibState.selectMode = true
  syncArticleSelectionUi()
}

function exitArticleSelectMode() {
  articleLibState.selectMode = false
  articleLibState.selectedIds.clear()
  articleLibState.lastAnchorId = ''
  syncArticleSelectionUi()
}

function updateArticleSearchResults() {
  articleLibState.renderLimit = ARTICLE_PAGE_SIZE
  const grid = $('cardGrid')
  const nextFiltered = getFilteredArticleList()
  if (grid) {
    grid.innerHTML = buildArticleGridMarkup(nextFiltered)
    bindArticleGridObservers()
  }
  const badge = $('findDocBadge')
  if (badge) {
    const active = Boolean(articleLibState.query.trim() || articleLibState.searchTokens.length)
    badge.textContent = active ? nextFiltered.length + ' 篇' : ''
    badge.hidden = !active
  }
  syncArticleSelectionUi()
}

function articleCard(d) {
  const time = new Date(d.updated).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  let thumb = ''
  if (d.hasPhoto) {
    const cacheKey = d.id + ':' + d.updated
    const cachedThumb = d.needsThumb ? articleThumbCache.get(cacheKey) : d.thumbSrc
    if (cachedThumb) {
      thumb = '<img loading="lazy" decoding="async" class="is-loaded" src="' + esc(cachedThumb) + '" alt="">'
    } else if (d.needsThumb) {
      thumb =
        '<img loading="lazy" decoding="async" class="lazyThumb" data-thumb-doc="' +
        esc(d.id) +
        '" data-thumb-stamp="' +
        esc(String(d.updated || 0)) +
        '" alt="">'
    } else {
      thumb = '<img loading="lazy" decoding="async" class="is-loaded" src="' + esc(d.thumbSrc) + '" alt="">'
    }
  } else {
    thumb =
      '<div class="typeThumb" style="--accent:' +
      d.theme +
      '">' +
      (d.heading ? render(d.heading, d.theme) : esc((d.title || '未命名文章').slice(0, 18))) +
      '</div>'
  }
  const checked = articleLibState.selectedIds.has(d.id)
  const catName = String(d.category || '').trim()
  const uploaded = isDocUploaded(d)
  const openAction = articleLibState.selectMode ? 'artToggleSelect:' + d.id : 'open:' + d.id
  const catBadgeHtml = uploaded
    ? '<span class="docCatPill is-uploaded">' + icon('check') + '<span>已上传</span></span>'
    : catName
      ? '<span class="docCatPill">' + esc(catName) + '</span>'
      : ''
  return (
    '<div class="doc ' +
    (d.id === doc.id ? 'here ' : '') +
    (checked ? 'is-checked' : '') +
    '" data-doc-id="' +
    esc(d.id) +
    '">' +
    '<button type="button" class="docCheckBtn ' +
    (checked ? 'checked' : '') +
    '" data-do="artToggleSelect:' +
    esc(d.id) +
    '" aria-pressed="' +
    (checked ? 'true' : 'false') +
    '" aria-label="' +
    (checked ? '取消勾选' : '勾选文章') +
    '" title="' +
    (checked ? '取消勾选（按住 Shift 可连选）' : '勾选文章（按住 Shift 可连选）') +
    '">' +
    icon('check') +
    '</button>' +
    '<button type="button" class="openCard" data-do="' +
    esc(openAction) +
    '"><div class="cover">' +
    thumb +
    (d.id === doc.id ? '<small>编辑中</small>' : '') +
    catBadgeHtml +
    '</div><b>' +
    esc(d.title || '未命名文章') +
    '</b><p>' +
    esc(d.snippet || '暂无摘要') +
    '</p><footer>' +
    time +
    ' · ' +
    d.blockCount +
    ' 个组件</footer></button>' +
    '<div class="cardOps">' +
    mini('artCatMenu:' + d.id, 'tag', catName ? '分类：' + catName : '设置分类', 'cardCopy') +
    mini('dup:' + d.id, 'copy', '复制文章', 'cardCopy') +
    mini('remove:' + d.id, 'del', '删除文章', 'danger') +
    '</div>' +
    '</div>'
  )
}

function renderArticlesDialogBody() {
  const list = articleLibState.listCache || []
  const cats = getMergedArticleCategories(list)
  if (
    articleLibState.activeCat !== '__all__' &&
    articleLibState.activeCat !== '__uncat__' &&
    articleLibState.activeCat !== UPLOADED_CATEGORY &&
    !cats.includes(articleLibState.activeCat)
  ) {
    articleLibState.activeCat = '__all__'
  }
  const existingIds = new Set(list.map((d) => d.id))
  for (const id of [...articleLibState.selectedIds]) {
    if (!existingIds.has(id)) articleLibState.selectedIds.delete(id)
  }

  const uncatCount = list.filter((d) => !String(d.category || '').trim()).length
  const uploadedCount = list.filter((d) => isDocUploaded(d)).length
  const catCounts = new Map()
  for (const d of list) {
    const c = String(d.category || '').trim()
    if (c && !isUploadedCategory(c)) catCounts.set(c, (catCounts.get(c) || 0) + 1)
  }

  const addFormHtml = articleLibState.addingCat
    ? '<div class="artCatForm">' +
      '<input id="artNewCatInput" class="artCatInput" type="text" maxlength="24" placeholder="输入新分类名称（回车保存）">' +
      '<div class="artCatFormOps">' +
      '<button type="button" class="bubble" data-do="artCatCancel">取消</button>' +
      '<button type="button" class="primary" data-do="artCatSaveNew">添加</button>' +
      '</div></div>'
    : ''

  const catItemsHtml = cats.length
    ? cats
        .map((c) => {
          const active = articleLibState.activeCat === c
          if (articleLibState.editingCat === c) {
            return (
              '<div class="artCatForm">' +
              '<input id="artRenameCatInput" class="artCatInput" type="text" maxlength="24" value="' +
              esc(c) +
              '" placeholder="输入新名称">' +
              '<div class="artCatFormOps">' +
              '<button type="button" class="bubble" data-do="artCatCancel">取消</button>' +
              '<button type="button" class="primary" data-do="artCatSaveRename:' +
              encodeURIComponent(c) +
              '">保存</button>' +
              '</div></div>'
            )
          }
          return (
            '<div class="artCatRow ' +
            (active ? 'is-active' : '') +
            '">' +
            '<button type="button" class="artCatBtn ' +
            (active ? 'is-active' : '') +
            '" data-do="artCatSelect:' +
            encodeURIComponent(c) +
            '"><i class="artCatDot" style="background:' +
            catColorFor(c) +
            '"></i><span class="artCatName">' +
            esc(c) +
            '</span><span class="artCatCount">' +
            (catCounts.get(c) || 0) +
            '</span></button>' +
            '<div class="artCatRowOps">' +
            '<button type="button" data-do="artCatStartRename:' +
            encodeURIComponent(c) +
            '" title="重命名分类" aria-label="重命名分类">' +
            icon('edit') +
            '</button>' +
            '<button type="button" class="danger" data-do="artCatDelete:' +
            encodeURIComponent(c) +
            '" title="删除分类" aria-label="删除分类">' +
            icon('del') +
            '</button></div></div>'
          )
        })
        .join('')
    : '<div class="artCatEmpty">点击右上角「新建」创建分类，可按栏目/专题整理文章。</div>'

  const sidebarHtml =
    '<aside class="articlesSidebar" aria-label="文章分类">' +
    '<div class="artCatListWrap">' +
    '<div class="artCatRow ' +
    (articleLibState.activeCat === '__all__' ? 'is-active' : '') +
    '"><button type="button" class="artCatBtn ' +
    (articleLibState.activeCat === '__all__' ? 'is-active' : '') +
    '" data-do="artCatSelect:__all__">' +
    icon('folder') +
    '<span class="artCatName">全部文章</span><span class="artCatCount">' +
    list.length +
    '</span></button></div>' +
    '<div class="artCatRow ' +
    (articleLibState.activeCat === '__uncat__' ? 'is-active' : '') +
    '"><button type="button" class="artCatBtn ' +
    (articleLibState.activeCat === '__uncat__' ? 'is-active' : '') +
    '" data-do="artCatSelect:__uncat__">' +
    icon('docFile') +
    '<span class="artCatName">未分类</span><span class="artCatCount">' +
    uncatCount +
    '</span></button></div>' +
    '<div class="artCatRow ' +
    (articleLibState.activeCat === UPLOADED_CATEGORY ? 'is-active' : '') +
    '"><button type="button" class="artCatBtn is-uploaded-cat ' +
    (articleLibState.activeCat === UPLOADED_CATEGORY ? 'is-active' : '') +
    '" data-do="artCatSelect:' +
    encodeURIComponent(UPLOADED_CATEGORY) +
    '">' +
    icon('send') +
    '<span class="artCatName">已上传</span><span class="artCatCount is-uploaded">' +
    uploadedCount +
    '</span></button></div>' +
    '</div>' +
    '<div class="artCatHead"><span>自定义分类</span>' +
    '<button type="button" class="artCatAddBtn" data-do="artCatStartAdd">' +
    icon('add') +
    '<span>新建</span></button></div>' +
    addFormHtml +
    '<div class="artCatListWrap">' +
    catItemsHtml +
    '</div></aside>'

  const scopes = articleSearchScopes()
  if (!scopes.some((s) => s.id === articleLibState.searchScope)) {
    articleLibState.searchScope = 'all'
  }
  const filtered = getFilteredArticleList()
  const selCount = articleLibState.selectedIds.size
  const showBatch = articleLibState.selectMode || selCount > 0
  const hasSearchFilter = Boolean(articleLibState.query.trim() || articleLibState.searchTokens.length)

  const batchBarHtml = buildBatchBarHtml(filtered)
  const gridHtml = buildArticleGridMarkup(filtered)

  const searchHtml = higSearchFieldHtml({
    id: 'findDoc',
    wrapId: 'findDocSearch',
    value: articleLibState.query,
    placeholder: articleSearchPlaceholder(),
    tokens: articleLibState.searchTokens,
    badge: hasSearchFilter ? filtered.length + ' 篇' : '',
    badgeId: 'findDocBadge',
    active: hasSearchFilter,
    scopes,
    activeScope: articleLibState.searchScope,
    showScopes: hasSearchFilter || articleLibState.searchScope !== 'all',
    className: 'articlesSearch',
  })

  const mainHtml =
    '<section class="articlesMain">' +
    '<div class="libraryTools ' +
    (hasSearchFilter ? 'is-searching' : '') +
    '" id="articlesTools">' +
    searchHtml +
    '<div class="libraryToolsOps">' +
    '<button type="button" id="artSelectModeBtn" class="bubble ' +
    (articleLibState.selectMode ? 'active' : '') +
    '" data-do="artToggleSelectMode">' +
    icon('checkSquare') +
    '<span>' +
    (articleLibState.selectMode ? '完成多选' : '多选 / 批量同步') +
    '</span></button>' +
    btn('newInCurrentCat', 'add', '新建文章', 'primary') +
    '</div></div>' +
    '<div id="artBatchBarHost" class="batchBarHost">' +
    batchBarHtml +
    '</div>' +
    '<div class="cardGrid ' +
    (showBatch ? 'is-selecting' : '') +
    '" id="cardGrid">' +
    gridHtml +
    '</div></section>'

  const titleLabel =
    articleLibState.activeCat === '__all__'
      ? '文章库 <small>共 ' + list.length + ' 篇</small>'
      : articleLibState.activeCat === '__uncat__'
        ? '文章库 <small>未分类 · ' + uncatCount + ' 篇</small>'
        : articleLibState.activeCat === UPLOADED_CATEGORY
          ? '文章库 <small>已上传 · ' + uploadedCount + ' 篇</small>'
          : '文章库 <small>' + esc(articleLibState.activeCat) + ' · ' + (catCounts.get(articleLibState.activeCat) || 0) + ' 篇</small>'

  const prevMainScroll = $('dialog')?.querySelector('.articlesMain')?.scrollTop || 0
  const prevSideScroll = $('dialog')?.querySelector('.articlesSidebar')?.scrollTop || 0
  showDialog(titleLabel, '<div class="articlesLayout">' + sidebarHtml + mainHtml + '</div>', 'articles')

  const mainEl = $('dialog')?.querySelector('.articlesMain')
  const sideEl = $('dialog')?.querySelector('.articlesSidebar')
  if (mainEl && prevMainScroll) mainEl.scrollTop = prevMainScroll
  if (sideEl && prevSideScroll) sideEl.scrollTop = prevSideScroll
  bindArticleGridObservers()

  const artSearchCtrl = bindHigSearch({
    wrap: 'findDocSearch',
    domain: 'articles',
    getTokens: () => articleLibState.searchTokens,
    isScopeActive: () => articleLibState.searchScope !== 'all',
    onQuery(val) {
      articleLibState.query = val
      updateArticleSearchResults()
    },
    onClear() {
      articleLibState.query = ''
      articleLibState.searchTokens = []
      updateArticleSearchResults()
    },
    onCancel() {
      articleLibState.query = ''
      articleLibState.searchScope = 'all'
      articleLibState.searchTokens = []
      artSearchCtrl?.renderScopes(articleSearchScopes(), 'all')
      artSearchCtrl?.setPlaceholder(articleSearchPlaceholder())
      updateArticleSearchResults()
    },
    onScope(nextScope) {
      articleLibState.searchScope = nextScope
      artSearchCtrl?.setPlaceholder(articleSearchPlaceholder())
      updateArticleSearchResults()
    },
    onRemoveToken(key) {
      articleLibState.searchTokens = articleLibState.searchTokens.filter((t) => t.key !== key)
      updateArticleSearchResults()
    },
    onPickSuggestion(item) {
      if (item.type === 'token') {
        toggleArticleSearchToken(item.value)
        updateArticleSearchResults()
      }
    },
    getSuggestions() {
      const hasPhotoOn = articleLibState.searchTokens.some((t) => t.key === 'hasPhoto')
      const textOnlyOn = articleLibState.searchTokens.some((t) => t.key === 'textOnly')
      const uploadedOn = articleLibState.searchTokens.some((t) => t.key === 'uploaded')
      const notUploadedOn = articleLibState.searchTokens.some((t) => t.key === 'notUploaded')
      const quick = [
        { type: 'token', value: 'hasPhoto', label: '含配图', icon: 'image', active: hasPhotoOn },
        { type: 'token', value: 'textOnly', label: '纯文字', icon: 'text', active: textOnlyOn },
        { type: 'token', value: 'uploaded', label: '已上传', icon: 'check', active: uploadedOn },
        { type: 'token', value: 'notUploaded', label: '未上传', icon: 'docFile', active: notUploadedOn },
      ]
      return { quickTitle: '条件筛选', quick }
    },
    onActiveChange(active) {
      $('articlesTools')?.classList.toggle('is-searching', active)
    },
  })
  const newCatInput = $('artNewCatInput')
  if (newCatInput) {
    newCatInput.focus()
    newCatInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        saveNewArticleCategory()
      } else if (e.key === 'Escape') {
        e.stopPropagation()
        articleLibState.addingCat = false
        renderArticlesDialogBody()
      }
    }
  }
  const renameCatInput = $('artRenameCatInput')
  if (renameCatInput) {
    renameCatInput.focus()
    renameCatInput.select()
    renameCatInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        saveRenamedArticleCategory(articleLibState.editingCat)
      } else if (e.key === 'Escape') {
        e.stopPropagation()
        articleLibState.editingCat = ''
        renderArticlesDialogBody()
      }
    }
  }
}

async function docs(preserveState = false) {
  if (dirty) flushDraft()
  const summaries = []
  await dbForEachDoc((d) => {
    if (d && d.id) summaries.push(summarizeDocForLibrary(d))
  })
  summaries.sort((a, b) => b.updated - a.updated)
  articleLibState.listCache = summaries
  articleLibState.renderLimit = ARTICLE_PAGE_SIZE
  if (!preserveState) {
    articleLibState.query = ''
    articleLibState.searchScope = 'all'
    articleLibState.searchTokens = []
    articleLibState.selectMode = false
    articleLibState.selectedIds.clear()
    articleLibState.lastAnchorId = ''
    articleLibState.addingCat = false
    articleLibState.editingCat = ''
  }
  renderArticlesDialogBody()
}

function saveNewArticleCategory() {
  const name = ($('artNewCatInput')?.value || '').trim().slice(0, 24)
  if (!name) return notify('请输入分类名称')
  if (name === '全部文章' || name === '未分类' || name === UPLOADED_CATEGORY)
    return notify('不能使用系统保留分类名')
  const cats = getMergedArticleCategories()
  if (cats.includes(name)) {
    articleLibState.addingCat = false
    articleLibState.activeCat = name
    renderArticlesDialogBody()
    return notify('分类「' + name + '」已存在，已为你切换')
  }
  cats.push(name)
  saveArticleCategories(cats)
  articleLibState.addingCat = false
  articleLibState.activeCat = name
  renderArticlesDialogBody()
  notify('已新建分类「' + name + '」')
}

async function saveRenamedArticleCategory(oldName) {
  const nextName = ($('artRenameCatInput')?.value || '').trim().slice(0, 24)
  if (!nextName) return notify('分类名称不能为空')
  if (nextName === '全部文章' || nextName === '未分类' || nextName === UPLOADED_CATEGORY)
    return notify('不能使用系统保留分类名')
  if (nextName === oldName) {
    articleLibState.editingCat = ''
    renderArticlesDialogBody()
    return
  }
  const cats = getMergedArticleCategories()
  const idx = cats.indexOf(oldName)
  if (idx >= 0) cats.splice(idx, 1, nextName)
  else cats.push(nextName)
  saveArticleCategories(cats)
  const matchingIds = []
  await dbForEachDoc((item) => {
    if (String(item?.category || '').trim() === oldName) matchingIds.push(item.id)
  })
  for (const id of matchingIds) {
    const item = await request(dbStore().get(id))
    if (!item) continue
    item.category = nextName
    await request(dbStore('readwrite').put(item))
    if (doc && doc.id === item.id) doc.category = nextName
    if (typeof window.onDocMutated === 'function') window.onDocMutated(item)
  }
  if (articleLibState.activeCat === oldName) articleLibState.activeCat = nextName
  articleLibState.editingCat = ''
  await docs(true)
  notify('分类已重命名为「' + nextName + '」')
}

async function deleteArticleCategory(catName) {
  const cats = getMergedArticleCategories().filter((c) => c !== catName)
  saveArticleCategories(cats)
  const matchingIds = []
  await dbForEachDoc((item) => {
    if (String(item?.category || '').trim() === catName) matchingIds.push(item.id)
  })
  let moved = 0
  for (const id of matchingIds) {
    const item = await request(dbStore().get(id))
    if (!item) continue
    item.category = ''
    await request(dbStore('readwrite').put(item))
    if (doc && doc.id === item.id) doc.category = ''
    if (typeof window.onDocMutated === 'function') window.onDocMutated(item)
    moved++
  }
  if (articleLibState.activeCat === catName) articleLibState.activeCat = '__all__'
  await docs(true)
  notify('已删除分类「' + catName + '」' + (moved ? '，' + moved + ' 篇文章已移入未分类' : ''))
}

async function setDocsCategory(docIds, catName, { clearMovedSelection = false } = {}) {
  const cleanCat = String(catName || '').trim().slice(0, 24)
  if (cleanCat && !isUploadedCategory(cleanCat)) {
    const cats = getMergedArticleCategories()
    if (!cats.includes(cleanCat)) {
      cats.push(cleanCat)
      saveArticleCategories(cats)
    }
  }
  const uniqueIds = [...new Set((docIds || []).filter(Boolean))]
  let movedCount = 0
  for (const id of uniqueIds) {
    const item = await request(dbStore().get(id))
    if (!item) continue
    item.category = cleanCat
    if (isUploadedCategory(cleanCat)) {
      item.uploaded = true
      if (!item.uploadedAt) item.uploadedAt = Date.now()
    } else if (item.uploaded) {
      item.uploaded = false
    }
    await request(dbStore('readwrite').put(item))
    if (doc && doc.id === item.id) {
      doc.category = item.category
      doc.uploaded = item.uploaded
      if (item.uploadedAt) doc.uploadedAt = item.uploadedAt
    }
    if (typeof window.onDocMutated === 'function') window.onDocMutated(item)
    if (clearMovedSelection) articleLibState.selectedIds.delete(id)
    movedCount++
  }
  if (clearMovedSelection && articleLibState.selectedIds.size === 0) {
    articleLibState.selectMode = false
    articleLibState.lastAnchorId = ''
  }
  await docs(true)
  notify(
    movedCount > 1
      ? '已将 ' + movedCount + ' 篇文章移至「' + (cleanCat || '未分类') + '」'
      : '已归入「' + (cleanCat || '未分类') + '」',
  )
}

async function archiveDocsAsUploaded(entries) {
  const list = Array.isArray(entries) ? entries : [entries]
  const archivedIds = []
  for (const entry of list) {
    const id = typeof entry === 'string' ? entry : entry?.id
    const mediaId = typeof entry === 'object' && entry ? String(entry.mediaId || '') : ''
    if (!id) continue
    let item = null
    if (doc && doc.id === id) {
      item = doc
    } else if (db) {
      item = await request(dbStore().get(id))
    }
    if (!item) continue
    const now = Date.now()
    item.category = UPLOADED_CATEGORY
    item.uploaded = true
    item.uploadedAt = now
    if (mediaId) item.lastMediaId = mediaId
    if (db) await request(dbStore('readwrite').put(item))
    if (doc && doc.id === item.id) {
      doc.category = UPLOADED_CATEGORY
      doc.uploaded = true
      doc.uploadedAt = now
      if (mediaId) doc.lastMediaId = mediaId
    }
    if (typeof window.onDocMutated === 'function') window.onDocMutated(item)
    articleLibState.selectedIds.delete(id)
    const cached = articleLibState.listCache.find((x) => x.id === id)
    if (cached) {
      cached.category = UPLOADED_CATEGORY
      cached.uploaded = true
      cached.uploadedAt = now
      if (mediaId) cached.lastMediaId = mediaId
    }
    archivedIds.push(id)
  }
  return archivedIds
}

function openArticleCategoryMenu(docId, anchor, isBatch = false) {
  const cats = getMergedArticleCategories()
  const targetDoc = isBatch ? null : articleLibState.listCache.find((d) => d.id === docId)
  const currentCat = targetDoc ? String(targetDoc.category || '').trim() : ''
  const actionPrefix = isBatch ? 'artBatchSetCat:' : 'artSetCat:' + docId + ':'
  let body =
    '<div class="menuGroup">' +
    (isBatch ? '将已选 ' + articleLibState.selectedIds.size + ' 篇文章移至' : '设置文章分类') +
    '</div>' +
    '<button type="button" role="menuitem" class="menuItem ' +
    (!isBatch && !currentCat ? 'active' : '') +
    '" data-do="' +
    esc(actionPrefix) +
    '">' +
    icon('docFile') +
    '<span>未分类</span>' +
    (!isBatch && !currentCat ? icon('check') : '') +
    '</button>' +
    '<button type="button" role="menuitem" class="menuItem ' +
    (!isBatch && isUploadedCategory(currentCat) ? 'active' : '') +
    '" data-do="' +
    esc(actionPrefix + encodeURIComponent(UPLOADED_CATEGORY)) +
    '"><i class="menuDot" style="background:#23a55a"></i><span>已上传</span>' +
    (!isBatch && isUploadedCategory(currentCat) ? icon('check') : '') +
    '</button>'
  if (cats.length) {
    body += '<div class="menuSep"></div>'
    body += cats
      .map((c) => {
        const on = !isBatch && currentCat === c
        return (
          '<button type="button" role="menuitem" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="' +
          esc(actionPrefix + encodeURIComponent(c)) +
          '"><i class="menuDot" style="background:' +
          catColorFor(c) +
          '"></i><span>' +
          esc(c) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }
  const footer =
    '<button type="button" class="menuAction" data-do="artCatStartAdd">' +
    icon('add') +
    '<span>新建分类…</span></button>'
  openMenu(anchor, { body, footer, minWidth: 216, offsetY: 6 })
}

window.UPLOADED_CATEGORY = UPLOADED_CATEGORY
window.archiveDocsAsUploaded = archiveDocsAsUploaded
window.releaseArticleLibraryCache = releaseArticleLibraryCache
window.getStoredArticleCategories = getStoredArticleCategories
window.saveArticleCategories = saveArticleCategories

