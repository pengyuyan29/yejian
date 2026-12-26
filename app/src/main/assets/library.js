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
function articleCard(d) {
  for (const skin of d.savedSkins || []) bySkin.set(skin.id, skin)
  for (const item of d.savedArt || []) if (item?.motif && item?.art) registerCustomArt(item.motif, item.art)
  const photo = d.blocks.find(hasPhoto)
  const snippet = d.blocks
    .filter((b) => b.kind === 'text' || b.kind === 'quote')
    .map((b) => b.text)
    .join(' ')
    .trim()
    .slice(0, 88)
  const heading = d.blocks.find((b) => b.kind === 'title')
  const time = new Date(d.updated).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const thumb = photo
    ? '<img loading="lazy" src="' + esc(photo.src) + '" alt="">'
    : '<div class="typeThumb" style="--accent:' +
      d.theme +
      '">' +
      (heading ? render({ ...heading, size: 17 }, d.theme) : esc((d.title || '未命名文章').slice(0, 18))) +
      '</div>'
  return (
    '<div class="doc ' +
    (d.id === doc.id ? 'here' : '') +
    '"><button class="openCard" data-do="open:' +
    d.id +
    '"><div class="cover">' +
    thumb +
    (d.id === doc.id ? '<small>编辑中</small>' : '') +
    '</div><b>' +
    esc(d.title || '未命名文章') +
    '</b><p>' +
    esc(snippet || '暂无摘要') +
    '</p><footer>' +
    time +
    ' · ' +
    d.blocks.length +
    ' 个组件</footer></button>' +
    '<div class="cardOps">' +
    mini('dup:' + d.id, 'copy', '复制文章', 'cardCopy') +
    mini('remove:' + d.id, 'del', '删除文章', 'danger') +
    '</div>' +
    '</div>'
  )
}
async function docs() {
  if (dirty) flushDraft()
  const list = (await request(dbStore().getAll())).sort((a, b) => b.updated - a.updated)
  showDialog(
    '文章库 · ' + list.length,
    '<div class="libraryTools"><input type="search" placeholder="搜索标题或正文" id="findDoc">' +
      btn('new', 'add', '新建文章', 'primary') +
      '</div><div class="cardGrid" id="cardGrid"></div>',
    'articles',
  )
  const filter = () => {
    const keyword = $('findDoc').value.toLowerCase().trim()
    $('cardGrid').innerHTML =
      list
        .filter((d) =>
          [d.title, ...d.blocks.flatMap((b) => [b.text, b.other])]
            .join(' ')
            .toLowerCase()
            .includes(keyword),
        )
        .map(articleCard)
        .join('') || '<p>没有找到匹配的文章</p>'
  }
  $('findDoc').oninput = filter
  filter()
}
