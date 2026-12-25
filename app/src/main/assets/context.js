'use strict'
// 全局 macOS 风格鼠标右键与触摸长按上下文菜单（样式卡片 / 插画组件 / 全文模板 / 画布组件）。

let suppressNextClickUntil = 0
let longPressTimer = null
let longPressStart = null
let ctxOpenedAt = 0

function closeContextMenu() {
  const layer = $('ctxLayer')
  if (!layer || layer.hidden) return
  layer.hidden = true
  layer.innerHTML = ''
}

function closeContextMenuOnScroll() {
  if (Date.now() - ctxOpenedAt < 260) return
  closeContextMenu()
}

function applyBaseVariantToBlock(b, v) {
  delete b.skin
  delete b.art
  b.variant = v
  const model = block(b.kind, v)
  if (b.kind === 'title' || b.kind === 'quote') {
    b.align = model.align
  }
  if (b.kind === 'image') {
    b.radius = v === 1 ? 16 : v === 3 ? 10 : 0
    if (v === 3 && !b.text) b.text = '双击添加图片说明'
  }
  if (b.kind === 'grid') {
    if (!b.other) b.other = '右栏文字'
    if (!b.text) b.text = '编辑文字'
  }
}

function applyStyleSpecToBlock(b, spec) {
  if (!b || !spec) return false
  if (spec.mode === 'base') {
    if (b.kind !== spec.kind) return false
    applyBaseVariantToBlock(b, spec.variant)
    return true
  }
  if (spec.mode === 'skin') {
    const t = bySkin.get(spec.skinId)
    if (!t || b.kind !== spec.kind || !slot[b.kind]) return false
    skinBlock(b, t)
    b.ownAccent = true
    return true
  }
  if (spec.mode === 'art') {
    const [iStr, type] = spec.artId.split('-')
    const t = editions[Number(iStr)]
    if (!t || !artKinds[type] || b.kind !== artKinds[type]) return false
    if (b.kind === 'grid' && [2, 3].includes(b.variant)) return false
    artBlock(t, type, b)
    return true
  }
  return false
}

function applyStyleToCurrent(spec) {
  const b = current()
  if (!b || b.kind !== spec.kind) {
    return notify('当前选中组件不是' + kindLabel(spec.kind) + '，可选择「插入」或「应用到全文」')
  }
  change(() => {
    applyStyleSpecToBlock(b, spec)
  })
  closeDialog()
  hideTools()
  notify('已将样式应用到当前' + kindLabel(spec.kind) + '，可撤销')
}

function applyStyleToAll(spec) {
  const matches = doc.blocks.filter((b) => {
    if (b.kind !== spec.kind) return false
    if (spec.mode === 'art' && b.kind === 'grid' && [2, 3].includes(b.variant)) return false
    return true
  })
  if (!matches.length) {
    return notify('本文暂未包含' + kindLabel(spec.kind) + '组件，可先选择「插入」')
  }
  change(() => {
    let seq = 0
    for (const b of doc.blocks) {
      if (b.kind !== spec.kind) continue
      if (spec.mode === 'art' && b.kind === 'grid' && [2, 3].includes(b.variant)) continue
      applyStyleSpecToBlock(b, spec)
      if (b.kind === 'title') b.number = String(++seq).padStart(2, '0')
    }
  })
  closeDialog()
  hideTools()
  notify('已应用到全文 ' + matches.length + ' 处' + kindLabel(spec.kind) + '，可撤销')
}

function applyCurrentStyleToAll() {
  const src = current()
  if (!src) return
  const targets = doc.blocks.filter((b) => b.kind === src.kind)
  if (targets.length <= 1) return notify('本文只有当前 1 处' + kindLabel(src.kind))
  change(() => {
    let seq = 0
    for (const b of doc.blocks) {
      if (b.kind !== src.kind) continue
      for (const k of ['size', 'leading', 'spacing', 'align', 'bold', 'italic', 'under', 'space', 'color', 'width', 'radius']) {
        if (src[k] !== undefined) b[k] = src[k]
      }
      if (src.art) {
        if (!(b.kind === 'grid' && [2, 3].includes(b.variant))) {
          const t = editions.find((e) => e.motif === src.art.motif)
          if (t) artBlock(t, src.art.type, b)
          else b.art = { ...src.art }
          b.ownAccent = !!src.ownAccent
        }
      } else if (src.skin && bySkin.has(src.skin)) {
        skinBlock(b, bySkin.get(src.skin))
        b.ownAccent = !!src.ownAccent
        b.size = src.size
        b.leading = src.leading
        b.spacing = src.spacing
        b.align = src.align
      } else {
        delete b.art
        delete b.skin
        if (!(b.kind === 'grid' && [2, 3].includes(b.variant))) {
          b.variant = src.variant
        }
      }
      if (b.kind === 'title') b.number = String(++seq).padStart(2, '0')
    }
  })
  notify('已将当前' + kindLabel(src.kind) + '样式同步到全文 ' + targets.length + ' 处，可撤销')
}

function countBlocksOfKind(kind, skipGrid23 = false) {
  return doc.blocks.filter((b) => b.kind === kind && !(skipGrid23 && b.kind === 'grid' && [2, 3].includes(b.variant))).length
}

function ctxMenuItem(action, ic, label, hint = '', extra = '', disabled = false) {
  return (
    '<button type="button" role="menuitem" class="menuItem ' +
    extra +
    '" data-do="' +
    esc(action) +
    '"' +
    (disabled ? ' disabled' : '') +
    '>' +
    (ic ? icon(ic) : '') +
    '<span>' +
    esc(label) +
    '</span>' +
    (hint ? '<small class="menuHint">' + esc(hint) + '</small>' : '') +
    '</button>'
  )
}

function openContextMenu(x, y, headerText, itemsHtml) {
  const layer = $('ctxLayer')
  if (!layer || !itemsHtml) return
  ctxOpenedAt = Date.now()
  layer.hidden = false
  layer.innerHTML =
    '<div class="popoverMenu contextMenu" role="menu">' +
    (headerText ? '<div class="menuGroup ctxHeader">' + esc(headerText) + '</div>' : '') +
    '<div class="menuBody">' +
    itemsHtml +
    '</div></div>'
  const menu = layer.firstElementChild
  const pad = 12
  const maxW = Math.min(268, innerWidth - pad * 2)
  const maxH = innerHeight - pad * 2
  menu.style.width = maxW + 'px'
  menu.style.maxHeight = Math.round(maxH) + 'px'
  const rect = menu.getBoundingClientRect()
  const w = rect.width || maxW
  const h = Math.min(rect.height || menu.scrollHeight || 260, maxH)
  const left = Math.max(pad, Math.min(x, innerWidth - w - pad))
  const top = Math.max(pad, Math.min(y, innerHeight - h - pad))
  menu.style.left = Math.round(left) + 'px'
  menu.style.top = Math.round(top) + 'px'
}

function resolveContextSpec(target) {
  if (!target || !doc) return null

  // 1. Style samples (left library, top-bar Components menu, Art Market)
  const styleBtn = target.closest(
    '[data-do^="add:"],[data-do^="addKind:"],[data-do^="insertSkin:"],[data-do^="insertSkinKind:"],[data-do^="piece:"]',
  )
  if (styleBtn) {
    const raw = styleBtn.dataset.do
    const parts = raw.split(':')
    const [key, a, b] = parts
    if (key === 'add' || key === 'addKind') {
      const k = key === 'add' ? category : a
      const v = Number(key === 'add' ? a : b)
      const label = variants[k]?.[v] || kindLabel(k)
      const cnt = countBlocksOfKind(k)
      const sameCur = current()?.kind === k
      const items =
        ctxMenuItem('addKind:' + k + ':' + v, 'add', k === 'image' ? '插入此样式图片…' : '插入到当前下方') +
        ctxMenuItem(
          'ctxApplyCur:base:' + k + ':' + v,
          'check',
          '应用到当前' + kindLabel(k),
          sameCur ? '' : '未选中',
          '',
          !sameCur,
        ) +
        ctxMenuItem(
          'ctxApplyAll:base:' + k + ':' + v,
          'wand',
          '应用到全文所有' + kindLabel(k),
          cnt ? cnt + ' 处' : '暂无',
          cnt ? 'ctxAccent' : '',
          !cnt,
        )
      return { header: kindLabel(k) + '样式 · ' + label, items }
    }
    if (key === 'insertSkin' || key === 'insertSkinKind') {
      const k = key === 'insertSkin' ? category : a
      const skinId = key === 'insertSkin' ? parts.slice(1).join(':') : parts.slice(2).join(':')
      const t = bySkin.get(skinId)
      if (!t) return null
      const cnt = countBlocksOfKind(k)
      const sameCur = current()?.kind === k
      const items =
        ctxMenuItem('insertSkinKind:' + k + ':' + skinId, 'add', '插入到当前下方') +
        ctxMenuItem(
          'ctxApplyCur:skin:' + k + ':' + skinId,
          'check',
          '应用到当前' + kindLabel(k),
          sameCur ? '' : '未选中',
          '',
          !sameCur,
        ) +
        ctxMenuItem(
          'ctxApplyAll:skin:' + k + ':' + skinId,
          'wand',
          '应用到全文所有' + kindLabel(k),
          cnt ? cnt + ' 处' : '暂无',
          cnt ? 'ctxAccent' : '',
          !cnt,
        )
      return { header: '主题皮肤 · ' + t.name, items }
    }
    if (key === 'piece') {
      const artId = a
      const [iStr, type] = artId.split('-')
      const t = editions[Number(iStr)]
      const k = artKinds[type]
      if (!t || !k) return null
      const cnt = countBlocksOfKind(k, true)
      const sameCur = current()?.kind === k && !(k === 'grid' && [2, 3].includes(current().variant))
      const items =
        ctxMenuItem('piece:' + artId, 'add', '插入到当前下方') +
        ctxMenuItem(
          'swapPiece:' + artId,
          'check',
          '替换当前' + kindLabel(k) + '样式',
          sameCur ? '' : '未选中',
          '',
          !sameCur,
        ) +
        ctxMenuItem(
          'ctxApplyAll:art:' + artId,
          'wand',
          '应用到全文所有' + kindLabel(k),
          cnt ? cnt + ' 处' : '暂无',
          cnt ? 'ctxAccent' : '',
          !cnt,
        )
      return { header: '插画样式 · ' + t.name + ' · ' + artLabels[type], items }
    }
  }

  // 2. Full-article templates (left library or top-bar Templates menu)
  const tplBtn = target.closest('[data-do^="inspect:"]')
  if (tplBtn) {
    const id = tplBtn.dataset.do.slice(8)
    const isBase = id.startsWith('base')
    const isArt = id.startsWith('art')
    const idx = Number(isBase ? id.slice(4) : isArt ? id.slice(3) : id)
    const name = isArt ? editions[idx]?.name : isBase ? themes[idx]?.[0] : catalog[idx]?.name
    const items =
      ctxMenuItem('inspect:' + id, 'eye', '预览模板效果') +
      ctxMenuItem('ctxApplyTpl:' + id, 'wand', '直接套用到本文', '保留图文', 'ctxAccent') +
      ctxMenuItem('ctxCreateTpl:' + id, 'add', '以此模板新建文章')
    return { header: '全文模板 · ' + (name || '模板'), items }
  }

  // 3. Article title in canvas
  const titleEl = target.closest('#paper .articleTitle')
  if (titleEl) {
    if (titleEl.isContentEditable) return null
    selectTitle()
    const items =
      ctxMenuItem('ctxEditTitle', 'title', '编辑文章标题') +
      ctxMenuItem('paragraph', 'add', '在下方插入正文段落') +
      '<div class="menuSep"></div>' +
      ctxMenuItem('formatTool', 'wand', '快速排版（一键刷全文格式）…') +
      ctxMenuItem('outlineTool', 'list', '大纲与字数统计…')
    return { header: '文章标题', items }
  }

  // 4. Canvas blocks
  const blockEl = target.closest('#paper .block')
  if (blockEl) {
    if (target.closest('[contenteditable="true"]')) return null
    const idx = Number(blockEl.dataset.index)
    if (Number.isNaN(idx) || !doc.blocks[idx]) return null
    select(idx)
    const b = doc.blocks[idx]
    const sameCount = countBlocksOfKind(b.kind)
    let items = ''
    if (hasPhoto(b)) {
      items += ctxMenuItem('replace:src', 'image', b.variant === 3 ? '替换左图…' : '替换图片…')
      if (b.variant === 3) items += ctxMenuItem('replace:src2', 'image', '替换右图…')
    }
    if (b.kind === 'table') {
      items +=
        ctxMenuItem('tableOp:addRow', 'add', '表格加一行') +
        ctxMenuItem('tableOp:addCol', 'add', '表格加一列')
    } else if (!['image', 'line'].includes(b.kind) || (b.kind === 'image' && b.variant === 3)) {
      items += ctxMenuItem('ctxEditBlock', 'text', '编辑文字')
    }
    items +=
      ctxMenuItem(
        'brush',
        'brush',
        styleBrush ? '刷上已复制的样式' : '复制此块样式（格式刷）',
        '',
        styleBrush ? 'active' : '',
      ) +
      ctxMenuItem(
        'ctxApplyCurrentToAll',
        'wand',
        '将此样式应用到全文所有' + kindLabel(b.kind),
        sameCount + ' 处',
        sameCount > 1 ? 'ctxAccent' : '',
        sameCount <= 1,
      ) +
      ctxMenuItem('formatTool', 'style', '快速排版（刷全文格式）…') +
      '<div class="menuSep"></div>' +
      ctxMenuItem('paragraph', 'add', '在下方插入正文') +
      ctxMenuItem('quickAdd:image', 'image', '在下方插入图片…') +
      ctxMenuItem('insertTable', 'table', '在下方插入表格…') +
      '<div class="menuSep"></div>' +
      ctxMenuItem('up', 'up', '上移一层') +
      ctxMenuItem('down', 'down', '下移一层') +
      ctxMenuItem('copy', 'copy', '复制此组件') +
      ctxMenuItem('del', 'del', '删除此组件', '', 'danger')
    return { header: '组件 · ' + kindLabel(b.kind), items }
  }

  return null
}

function triggerContextMenuAt(target, x, y) {
  const resolved = resolveContextSpec(target)
  if (!resolved) return false
  openContextMenu(x, y, resolved.header, resolved.items)
  return true
}

function handleContextAction(key, parts) {
  if (key === 'ctxApplyCur' || key === 'ctxApplyAll') {
    const mode = parts[1]
    const spec =
      mode === 'base'
        ? { mode: 'base', kind: parts[2], variant: Number(parts[3]) }
        : mode === 'skin'
          ? { mode: 'skin', kind: parts[2], skinId: parts.slice(3).join(':') }
          : (() => {
              const artId = parts.slice(2).join(':')
              const type = artId.split('-')[1]
              return { mode: 'art', artId, kind: artKinds[type] }
            })()
    if (key === 'ctxApplyCur') applyStyleToCurrent(spec)
    else applyStyleToAll(spec)
    return true
  }
  if (key === 'ctxApplyCurrentToAll') {
    applyCurrentStyleToAll()
    return true
  }
  if (key === 'ctxApplyTpl' || key === 'ctxCreateTpl') {
    const id = parts.slice(1).join(':')
    previewVersion = packVersion
    useTemplate(id, key === 'ctxCreateTpl')
    return true
  }
  if (key === 'ctxEditTitle') {
    enterField($('paper').querySelector('.articleTitle'))
    return true
  }
  if (key === 'ctxEditBlock') {
    const field = $('blocks').querySelector('.selected [data-key="text"], .selected [data-key="other"]')
    if (field) enterField(field)
    return true
  }
  return false
}

// 鼠标右键菜单监听
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('input,textarea,[contenteditable="true"]')) return
  if (triggerContextMenuAt(e.target, e.clientX, e.clientY)) {
    e.preventDefault()
    e.stopPropagation()
  }
})

// 触摸 / 手写笔长按唤出同等上下文菜单
document.addEventListener(
  'pointerdown',
  (e) => {
    clearTimeout(longPressTimer)
    longPressStart = null
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return
    if (e.target.closest('input,textarea,[contenteditable="true"],#ctxLayer')) return
    const target = e.target
    if (
      !target.closest(
        '[data-do^="add:"],[data-do^="addKind:"],[data-do^="insertSkin:"],[data-do^="insertSkinKind:"],[data-do^="piece:"],[data-do^="inspect:"],#paper .block,#paper .articleTitle',
      )
    ) {
      return
    }
    const sx = e.clientX
    const sy = e.clientY
    longPressStart = { x: sx, y: sy }
    longPressTimer = setTimeout(() => {
      longPressTimer = null
      longPressStart = null
      if (triggerContextMenuAt(target, sx, sy)) {
        suppressNextClickUntil = Date.now() + 550
        navigator.vibrate?.(12)
      }
    }, 460)
  },
  { passive: true },
)

document.addEventListener(
  'pointermove',
  (e) => {
    if (!longPressStart || !longPressTimer) return
    if (Math.hypot(e.clientX - longPressStart.x, e.clientY - longPressStart.y) > 10) {
      clearTimeout(longPressTimer)
      longPressTimer = null
      longPressStart = null
    }
  },
  { passive: true },
)

function cancelLongPress() {
  clearTimeout(longPressTimer)
  longPressTimer = null
  longPressStart = null
}
document.addEventListener('pointerup', cancelLongPress, { passive: true })
document.addEventListener('pointercancel', cancelLongPress, { passive: true })
window.addEventListener('resize', closeContextMenu)
$('stage')?.addEventListener('scroll', closeContextMenuOnScroll, { passive: true })
$('library')?.addEventListener('scroll', closeContextMenuOnScroll, { passive: true })

// =========================================================================
// 鼠标 / 触控板 / 手写笔悬停追踪（确保安卓平板 WebView 与桌面端均实时响应悬停阴影与正文实线框）
// =========================================================================
const HOVER_CTRL_SEL =
  'button:not(:disabled),.sample,.theme,.item,.cardGrid .doc,.menuBtn,.menuItem:not(:disabled),.pickerBtn,.qfDropBtn,.qfSchemeBtn,.qfToggle,.finderTile,.finderRow,.finderSideItem,.outlineItem,.settingRow,.toneChip,.tbCell'
let hoverCtrlEl = null
let hoverBlockEl = null
let lastTouchHoverAt = 0

function setHoverPair(ctrl, blk) {
  if (hoverCtrlEl !== ctrl) {
    hoverCtrlEl?.classList.remove('is-hover')
    hoverCtrlEl = ctrl || null
    hoverCtrlEl?.classList.add('is-hover')
  }
  if (hoverBlockEl !== blk) {
    hoverBlockEl?.classList.remove('is-hover')
    hoverBlockEl = blk || null
    hoverBlockEl?.classList.add('is-hover')
  }
}

function clearAllHover() {
  setHoverPair(null, null)
}

function updateHoverFromTarget(target) {
  if (!target || !(target instanceof Element)) return clearAllHover()
  const ctrl = target.closest(HOVER_CTRL_SEL)
  const blk = target.closest('#paper .block, #paper .articleTitle')
  setHoverPair(ctrl, blk)
}

document.addEventListener(
  'touchstart',
  () => {
    lastTouchHoverAt = Date.now()
    clearAllHover()
  },
  { passive: true },
)

document.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType === 'touch') {
      lastTouchHoverAt = Date.now()
      return
    }
    updateHoverFromTarget(e.target)
  },
  { passive: true },
)

document.addEventListener(
  'mousemove',
  (e) => {
    if (Date.now() - lastTouchHoverAt < 650) return
    updateHoverFromTarget(e.target)
  },
  { passive: true },
)

document.addEventListener('mouseleave', clearAllHover)
window.addEventListener('blur', clearAllHover)
window.onNativeHover = (x, y) => {
  const el = document.elementFromPoint(x, y)
  updateHoverFromTarget(el)
}
window.clearAllHover = clearAllHover

