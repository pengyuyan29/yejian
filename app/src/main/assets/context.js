'use strict'
// 全局 macOS 风格鼠标右键与触摸长按上下文菜单（样式卡片 / 插画组件 / 全文模板 / 画布组件）。

let suppressNextClickUntil = 0
let longPressTimer = null
let longPressStart = null
let ctxOpenedAt = 0
let ctxSubmenuCloseTimer = null
let lastCtxTrigger = null
let styleSwapState = { tab: 'all', applyAll: false }

function closeContextSubmenu() {
  clearTimeout(ctxSubmenuCloseTimer)
  const sub = $('ctxLayer')?.querySelector('.ctxSubmenu')
  if (sub) sub.remove()
  $('ctxLayer')?.querySelectorAll('.ctxHasSub.is-sub-open').forEach((el) => el.classList.remove('is-sub-open'))
}

function closeContextMenu(immediate = false, restoreFocus = false) {
  clearTimeout(ctxSubmenuCloseTimer)
  const layer = $('ctxLayer')
  if (!layer || layer.hidden) return
  if (layer.classList.contains('is-closing') && !immediate) return
  const trigger = lastCtxTrigger
  lastCtxTrigger = null
  if (typeof finishLayerClose === 'function') {
    finishLayerClose(
      'ctx',
      layer,
      () => {
        layer.innerHTML = ''
      },
      105,
      immediate,
    )
  } else {
    layer.hidden = true
    layer.innerHTML = ''
  }
  if (restoreFocus && trigger && typeof restoreFocusSafely === 'function') {
    restoreFocusSafely(trigger)
  }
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
  if (typeof cancelLayerClose === 'function') cancelLayerClose('ctx', layer)
  lastCtxTrigger = document.activeElement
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
  const ox = Math.max(8, Math.min(w - 8, x - left))
  const oy = Math.max(8, Math.min(h - 8, y - top))
  menu.style.transformOrigin = Math.round(ox) + 'px ' + Math.round(oy) + 'px'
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
    const ed = target.closest('[contenteditable="true"]')
    if (ed) {
      const sel = window.getSelection?.()
      if (sel && !sel.isCollapsed && sel.toString().trim()) return null
      ed.blur?.()
    }
    const idx = Number(blockEl.dataset.index)
    if (Number.isNaN(idx) || !doc.blocks[idx]) return null
    select(idx)
    const b = doc.blocks[idx]
    const sameCount = countBlocksOfKind(b.kind)
    const styleCount =
      (variants[b.kind]?.length || 0) +
      (skins[b.kind]?.length || 0) +
      (typeof artList === 'function' ? artList(b.kind).length : 0) +
      (Array.isArray(window.YejianCustomParts) ? window.YejianCustomParts.length : 0)
    let items = ''
    if (hasPhoto(b)) {
      const dual = b.kind === 'grid' && b.variant === 3
      items += ctxMenuItem('replace:src', 'image', dual ? '替换左图…' : '替换图片…')
      items += ctxMenuItem('crop:src', 'crop', dual ? '裁剪与编辑左图…' : '裁剪与编辑图片…')
      if (dual) {
        items += ctxMenuItem('replace:src2', 'image', '替换右图…')
        items += ctxMenuItem('crop:src2', 'crop', '裁剪与编辑右图…')
      }
    }
    if (b.kind === 'table') {
      items +=
        ctxMenuItem('tableOp:addRow', 'add', '表格加一行') +
        ctxMenuItem('tableOp:addCol', 'add', '表格加一列')
    } else if (!['image', 'line'].includes(b.kind) || (b.kind === 'image' && b.variant === 3)) {
      items += ctxMenuItem('ctxEditBlock', 'text', '编辑文字')
    }
    items +=
      '<button type="button" role="menuitem" class="menuItem ctxAccent ctxHasSub" data-do="ctxOpenStyleSwap" data-sub="swapStyle">' +
      icon('style') +
      '<span>样式替换</span>' +
      '<small class="menuHint">' +
      (styleCount ? styleCount + ' 款' : '切换') +
      '</small>' +
      icon('arrowRight') +
      '</button>' +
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

function buildSwapSubmenuHtml(b) {
  if (!b) return ''
  let html =
    ctxMenuItem('ctxOpenStyleSwap', 'grid', '可视化样式替换…', '预览全部', 'ctxAccent') +
    '<div class="menuSep"></div>'

  const baseList = variants[b.kind] || []
  if (baseList.length) {
    html += '<div class="menuGroup">基础' + esc(kindLabel(b.kind)) + '样式 · ' + baseList.length + '</div>'
    html += baseList
      .map((label, v) => {
        const on = b.kind !== 'custom' && !b.art && !b.skin && b.variant === v
        return (
          '<button type="button" role="menuitem" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="ctxSwapBase:' +
          b.kind +
          ':' +
          v +
          '"><span>' +
          esc(label) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }

  const skinList = skins[b.kind] || []
  if (skinList.length) {
    html += '<div class="menuGroup">主题皮肤 · ' + skinList.length + '</div>'
    html += skinList
      .slice(0, 14)
      .map((t) => {
        const on = b.skin === t.id
        return (
          '<button type="button" role="menuitem" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="ctxSwapSkin:' +
          b.kind +
          ':' +
          esc(t.id) +
          '"><i class="menuDot" style="background:' +
          t.primary +
          '"></i><span>' +
          esc(t.name) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }

  const arts = typeof artList === 'function' && b.kind !== 'table' && b.kind !== 'custom' && !(b.kind === 'grid' && [2, 3].includes(b.variant))
    ? artList(b.kind)
    : []
  if (arts.length) {
    html += '<div class="menuGroup">专题插画 · ' + arts.length + '</div>'
    html += arts
      .slice(0, 10)
      .map(({ t, type, id }) => {
        const on = b.art && b.art.motif === t.motif && b.art.type === type
        return (
          '<button type="button" role="menuitem" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="ctxSwapArt:' +
          esc(id) +
          '"><i class="menuDot" style="background:' +
          t.ink +
          '"></i><span>' +
          esc(t.name + ' · ' + (artLabels[type] || '插画')) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }

  if (['title', 'text', 'quote', 'custom'].includes(b.kind)) {
    const convertTargets = [
      ['title', 'title', '转为小节标题'],
      ['text', 'text', '转为正文段落'],
      ['quote', 'quote', '转为引用卡片'],
    ].filter(([k]) => k !== b.kind)
    html += '<div class="menuGroup">转换组件类型（保留文字）</div>'
    html += convertTargets.map(([k, ic, lbl]) => ctxMenuItem('ctxConvertKind:' + k, ic, lbl)).join('')
  }

  const customList = Array.isArray(window.YejianCustomParts) ? window.YejianCustomParts : []
  if (customList.length && ['title', 'text', 'quote', 'line', 'custom'].includes(b.kind)) {
    html += '<div class="menuGroup">自制组件 · ' + customList.length + '</div>'
    html += customList
      .slice(0, 8)
      .map((c) => {
        const on = b.kind === 'custom' && b.customId === c.id
        return (
          '<button type="button" role="menuitem" class="menuItem ' +
          (on ? 'active' : '') +
          '" data-do="ctxSwapCustom:' +
          esc(c.id) +
          '">' +
          icon('layers') +
          '<span>' +
          esc(c.name) +
          '</span>' +
          (on ? icon('check') : '') +
          '</button>'
        )
      })
      .join('')
  }
  return html
}

function openContextSubmenu(triggerEl) {
  const layer = $('ctxLayer')
  const b = current()
  if (!layer || layer.hidden || !triggerEl || !b) return
  closeContextSubmenu()
  const itemsHtml = buildSwapSubmenuHtml(b)
  if (!itemsHtml) return
  triggerEl.classList.add('is-sub-open')
  const sub = document.createElement('div')
  sub.className = 'popoverMenu contextMenu ctxSubmenu'
  sub.setAttribute('role', 'menu')
  sub.innerHTML =
    '<div class="menuGroup ctxHeader">样式替换 · ' +
    esc(kindLabel(b.kind)) +
    '</div><div class="menuBody">' +
    itemsHtml +
    '</div>'
  layer.appendChild(sub)

  const pad = 12
  const tRect = triggerEl.getBoundingClientRect()
  const w = Math.min(258, innerWidth - pad * 2)
  const maxH = Math.min(460, innerHeight - pad * 2)
  sub.style.width = w + 'px'
  sub.style.maxHeight = Math.round(maxH) + 'px'
  const h = Math.min(sub.scrollHeight || 320, maxH)

  let left = tRect.right + 4
  if (left + w + pad > innerWidth) left = Math.max(pad, tRect.left - w - 4)
  let top = tRect.top - 6
  if (top + h + pad > innerHeight) top = Math.max(pad, innerHeight - h - pad)
  sub.style.left = Math.round(left) + 'px'
  sub.style.top = Math.round(top) + 'px'
}

function convertCurrentBlockKind(targetKind) {
  const b = current()
  if (!b || !['title', 'text', 'quote'].includes(targetKind)) return
  const keptText = b.text || ''
  change(() => {
    const fresh = block(targetKind, 0, keptText)
    fresh.id = b.id
    if (b.color) fresh.color = b.color
    if (targetKind === 'title') {
      fresh.number = String(
        doc.blocks.slice(0, index + 1).filter((x) => x.kind === 'title').length + 1,
      ).padStart(2, '0')
    }
    doc.blocks[index] = fresh
  })
  closeDialog()
  notify('已转换为' + kindLabel(targetKind) + '，可撤销')
}

function swapCurrentBlockToCustom(customId) {
  const b = current()
  const list = Array.isArray(window.YejianCustomParts) ? window.YejianCustomParts : []
  const comp = list.find((c) => c.id === customId)
  if (!b || !comp) return notify('未找到该自制组件')
  change(() => {
    const keptText = b.text || comp.defaultText || ''
    delete b.skin
    delete b.art
    b.kind = 'custom'
    b.customId = comp.id
    b.customName = comp.name
    b.customCategory = comp.category || 'decoration'
    b.customHtml = comp.html
    b.text = keptText
    if (comp.label) b.label = comp.label
    if (comp.accent) b.color = comp.accent
  })
  closeDialog()
  notify('已替换为自制组件「' + comp.name + '」，可撤销')
}

function openStyleSwapDialog(tab = styleSwapState.tab) {
  const b = current()
  if (!b) return
  const baseList = variants[b.kind] || []
  const skinList = skins[b.kind] || []
  const arts =
    typeof artList === 'function' && b.kind !== 'table' && b.kind !== 'custom' && !(b.kind === 'grid' && [2, 3].includes(b.variant))
      ? artList(b.kind)
      : []
  const customList = Array.isArray(window.YejianCustomParts) ? window.YejianCustomParts : []
  const canConvert = ['title', 'text', 'quote', 'custom'].includes(b.kind)
  const sameCount = countBlocksOfKind(b.kind)

  const tabs = [
    ['all', '全部样式'],
    ...(baseList.length ? [['base', '基础样式 (' + baseList.length + ')']] : []),
    ...(skinList.length ? [['skin', '主题皮肤 (' + skinList.length + ')']] : []),
    ...(arts.length ? [['art', '专题插画 (' + arts.length + ')']] : []),
    ...(customList.length && ['title', 'text', 'quote', 'line', 'custom'].includes(b.kind)
      ? [['custom', '自制组件 (' + customList.length + ')']]
      : []),
    ...(canConvert ? [['convert', '转换类型']] : []),
  ]
  const validIds = tabs.map((t) => t[0])
  styleSwapState.tab = validIds.includes(tab) ? tab : 'all'
  const activeTab = styleSwapState.tab

  const previewSampleText = (b.text || '').trim().slice(0, 28) || (b.kind === 'title' ? '小节标题示例' : b.kind === 'quote' ? '向着光，慢慢走。' : '在这里写下你的故事。')

  const cards = []
  if (activeTab === 'all' || activeTab === 'base') {
    baseList.forEach((label, v) => {
      const sample = clone({ blocks: [b] }).blocks[0]
      sample.text = previewSampleText
      delete sample.skin
      delete sample.art
      sample.variant = v
      const on = b.kind !== 'custom' && !b.art && !b.skin && b.variant === v
      cards.push(
        '<button type="button" class="swapCard ' +
          (on ? 'is-active' : '') +
          '" data-do="' +
          (styleSwapState.applyAll ? 'ctxApplyAll:base:' : 'ctxSwapBase:') +
          b.kind +
          ':' +
          v +
          '">' +
          '<div class="swapCardPreview">' +
          render(sample, doc.theme, false) +
          '</div><div class="swapCardFoot"><span class="swapCardName">' +
          esc(label) +
          '</span><span class="swapCardTag">' +
          (on ? '当前' : '基础') +
          '</span></div></button>',
      )
    })
  }
  if (activeTab === 'all' || activeTab === 'skin') {
    skinList.forEach((t) => {
      const sample = clone({ blocks: [b] }).blocks[0]
      sample.text = previewSampleText
      skinBlock(sample, t)
      sample.ownAccent = true
      const on = b.skin === t.id
      cards.push(
        '<button type="button" class="swapCard ' +
          (on ? 'is-active' : '') +
          '" data-do="' +
          (styleSwapState.applyAll ? 'ctxApplyAll:skin:' : 'ctxSwapSkin:') +
          b.kind +
          ':' +
          esc(t.id) +
          '">' +
          '<div class="swapCardPreview">' +
          render(sample, doc.theme, false) +
          '</div><div class="swapCardFoot"><span class="swapCardName">' +
          esc(t.name) +
          '</span><span class="swapCardTag">' +
          (on ? '当前' : esc(t.group || '皮肤')) +
          '</span></div></button>',
      )
    })
  }
  if (activeTab === 'all' || activeTab === 'art') {
    arts.forEach(({ t, type, id }) => {
      const sample = clone({ blocks: [b] }).blocks[0]
      sample.text = previewSampleText
      artBlock(t, type, sample)
      const on = b.art && b.art.motif === t.motif && b.art.type === type
      cards.push(
        '<button type="button" class="swapCard ' +
          (on ? 'is-active' : '') +
          '" data-do="' +
          (styleSwapState.applyAll ? 'ctxApplyAll:art:' : 'ctxSwapArt:') +
          esc(id) +
          '">' +
          '<div class="swapCardPreview">' +
          render(sample, doc.theme, false) +
          '</div><div class="swapCardFoot"><span class="swapCardName">' +
          esc(t.name + ' · ' + (artLabels[type] || '插画')) +
          '</span><span class="swapCardTag">' +
          (on ? '当前' : '插画') +
          '</span></div></button>',
      )
    })
  }
  if ((activeTab === 'all' || activeTab === 'custom') && customList.length && ['title', 'text', 'quote', 'line', 'custom'].includes(b.kind)) {
    customList.forEach((c) => {
      const sample = {
        ...block('text', 0, previewSampleText),
        kind: 'custom',
        customId: c.id,
        customName: c.name,
        customHtml: c.html,
        label: c.label || '',
        color: c.accent || doc.theme,
      }
      const on = b.kind === 'custom' && b.customId === c.id
      cards.push(
        '<button type="button" class="swapCard ' +
          (on ? 'is-active' : '') +
          '" data-do="ctxSwapCustom:' +
          esc(c.id) +
          '">' +
          '<div class="swapCardPreview">' +
          render(sample, doc.theme, false) +
          '</div><div class="swapCardFoot"><span class="swapCardName">' +
          esc(c.name) +
          '</span><span class="swapCardTag">' +
          (on ? '当前' : '自制') +
          '</span></div></button>',
      )
    })
  }
  if ((activeTab === 'convert' || (activeTab === 'all' && b.kind === 'custom')) && canConvert) {
    ;[
      ['title', '小节标题'],
      ['text', '正文段落'],
      ['quote', '引用卡片'],
    ]
      .filter(([k]) => k !== b.kind)
      .forEach(([k, lbl]) => {
        const sample = block(k, 0, previewSampleText)
        cards.push(
          '<button type="button" class="swapCard" data-do="ctxConvertKind:' +
            k +
            '">' +
            '<div class="swapCardPreview">' +
            render(sample, doc.theme, false) +
            '</div><div class="swapCardFoot"><span class="swapCardName">转换为' +
            esc(lbl) +
            '</span><span class="swapCardTag">保留文字</span></div></button>',
        )
      })
  }

  const filterBar =
    '<div class="swapTopBar"><div class="swapFilterBar">' +
    tabs
      .map(
        ([id, label]) =>
          '<button type="button" class="helpTabBtn ' +
          (activeTab === id ? 'is-active' : '') +
          '" data-do="ctxSwapTab:' +
          id +
          '">' +
          esc(label) +
          '</button>',
      )
      .join('') +
    '</div>' +
    (sameCount > 1 && b.kind !== 'custom'
      ? '<button type="button" class="qfToggle ' +
        (styleSwapState.applyAll ? 'on' : '') +
        '" data-do="ctxSwapToggleAll"><i>' +
        (styleSwapState.applyAll ? icon('check') : '') +
        '</i><span>同步替换全文 ' +
        sameCount +
        ' 处' +
        esc(kindLabel(b.kind)) +
        '</span></button>'
      : '') +
    '</div>'

  showDialog(
    '样式替换 <small>' + esc(kindLabel(b.kind)) + '</small>',
    filterBar +
      '<div class="swapGrid">' +
      (cards.length ? cards.join('') : '<div class="mcpEmptyAgents">当前组件暂无可替换的其他样式。</div>') +
      '</div>',
    'styleSwapSheet',
  )
}

function handleContextAction(key, parts) {
  if (key === 'ctxOpenStyleSwap') {
    styleSwapState.applyAll = false
    openStyleSwapDialog('all')
    return true
  }
  if (key === 'ctxSwapTab') {
    openStyleSwapDialog(parts[1] || 'all')
    return true
  }
  if (key === 'ctxSwapToggleAll') {
    styleSwapState.applyAll = !styleSwapState.applyAll
    openStyleSwapDialog(styleSwapState.tab)
    return true
  }
  if (key === 'ctxSwapBase') {
    applyStyleToCurrent({ mode: 'base', kind: parts[1], variant: Number(parts[2]) })
    return true
  }
  if (key === 'ctxSwapSkin') {
    applyStyleToCurrent({ mode: 'skin', kind: parts[1], skinId: parts.slice(2).join(':') })
    return true
  }
  if (key === 'ctxSwapArt') {
    const artId = parts.slice(1).join(':')
    const type = artId.split('-')[1]
    applyStyleToCurrent({ mode: 'art', artId, kind: artKinds[type] })
    return true
  }
  if (key === 'ctxSwapCustom') {
    swapCurrentBlockToCustom(parts.slice(1).join(':'))
    return true
  }
  if (key === 'ctxConvertKind') {
    convertCurrentBlockKind(parts[1])
    return true
  }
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
  if (e.target.closest('input,textarea')) return
  const ed = e.target.closest('[contenteditable="true"]')
  if (ed) {
    if (document.body.classList.contains('touchEditor')) return
    const sel = window.getSelection?.()
    if (sel && !sel.isCollapsed && sel.toString().trim()) return
  }
  if (triggerContextMenuAt(e.target, e.clientX, e.clientY)) {
    e.preventDefault()
    e.stopPropagation()
  }
})

// 级联子菜单悬停展开（鼠标移到「样式替换 ▸」自动弹出子菜单）
$('ctxLayer')?.addEventListener(
  'pointerover',
  (e) => {
    if (e.pointerType === 'touch') return
    const subTrigger = e.target.closest('.ctxHasSub')
    if (subTrigger) {
      clearTimeout(ctxSubmenuCloseTimer)
      if (!subTrigger.classList.contains('is-sub-open')) openContextSubmenu(subTrigger)
      return
    }
    if (e.target.closest('.ctxSubmenu')) {
      clearTimeout(ctxSubmenuCloseTimer)
      return
    }
    if (e.target.closest('.contextMenu')) {
      clearTimeout(ctxSubmenuCloseTimer)
      ctxSubmenuCloseTimer = setTimeout(closeContextSubmenu, 180)
    }
  },
  true,
)

// 触摸 / 手写笔长按唤出同等上下文菜单
document.addEventListener(
  'pointerdown',
  (e) => {
    // 只拦截长按松手时合成的点击，下一次按下即可操作菜单。
    suppressNextClickUntil = 0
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

// =========================================================================
// 全局单行省略 + 鼠标悬停平滑滚动文字（除推文画布 / Markdown 预览 / 代码块 / 多行输入框外）
// =========================================================================
;(function initHoverMarquee() {
  const EXCLUDE_SEL =
    '#paper,.preview,#mdPreview,.sample,.cpPreviewBox,.tbPreview,.swapCardPreview,.mdView,pre,textarea,input,select,[contenteditable="true"]'
  const CONTAINER_SEL =
    'button,.menuItem,.menuAction,.settingsNavBtn,.settingsPaneHead,.prefSectionHead,.prefSkinCard,.prefToggleRow,.prefToggleText,.mcpHeroMeta,.mcpConnBar,.mcpConnChip,.mcpAgentRow,.mcpCardHead,.mcpLogItem,.cpCardTop,.finderRow,.finderTile,.finderSideItem,.finderCrumb,.cardGrid .doc,.outlineItem,.pickerBtn,.qfSchemeBtn,.qfFieldLabel,.qfToggle,.theme,.itemBar,#status'

  const active = new Map() // el -> { raf, lastTs, dir, pauseUntil, max }

  function stopOne(el) {
    const st = active.get(el)
    if (!st) return
    cancelAnimationFrame(st.raf)
    active.delete(el)
    el.classList.remove('yj-marquee-active')
    el.scrollLeft = 0
  }

  function stopAll() {
    for (const el of Array.from(active.keys())) stopOne(el)
  }

  function isOverflowSingleLine(el) {
    if (!el || el.nodeType !== 1) return false
    if (el.closest(EXCLUDE_SEL)) return false
    if (el.clientWidth < 12) return false
    if (el.scrollWidth <= el.clientWidth + 2) return false
    const cs = getComputedStyle(el)
    if (cs.whiteSpace !== 'nowrap') return false
    if (cs.overflowX !== 'hidden' && cs.overflowX !== 'clip') return false
    return true
  }

  function startOne(el) {
    if (active.has(el) || !isOverflowSingleLine(el)) return
    el.classList.add('yj-marquee-active')
    const max = el.scrollWidth - el.clientWidth
    if (max <= 2) {
      el.classList.remove('yj-marquee-active')
      return
    }
    const state = { raf: 0, lastTs: performance.now(), dir: 1, pauseUntil: performance.now() + 340, max, pos: 0 }
    active.set(el, state)

    const step = (now) => {
      if (!active.has(el) || !el.isConnected) {
        stopOne(el)
        return
      }
      const curMax = el.scrollWidth - el.clientWidth
      if (curMax <= 2) {
        stopOne(el)
        return
      }
      state.max = curMax
      const dt = Math.min(48, Math.max(0, now - state.lastTs))
      state.lastTs = now
      if (now >= state.pauseUntil) {
        const speed = state.dir > 0 ? 54 : 80 // px/s
        state.pos += (state.dir * speed * dt) / 1000
        if (state.dir > 0 && state.pos >= state.max) {
          state.pos = state.max
          el.scrollLeft = state.max
          state.dir = -1
          state.pauseUntil = now + 900
        } else if (state.dir < 0 && state.pos <= 0) {
          state.pos = 0
          el.scrollLeft = 0
          state.dir = 1
          state.pauseUntil = now + 680
        } else {
          el.scrollLeft = Math.round(state.pos)
        }
      }
      state.raf = requestAnimationFrame(step)
    }
    state.raf = requestAnimationFrame(step)
  }

  function collectTargets(rawTarget) {
    const set = new Set()
    if (!rawTarget || !(rawTarget instanceof Element)) return set
    if (rawTarget.closest(EXCLUDE_SEL)) return set

    // Check target and immediate ancestors
    let node = rawTarget
    for (let depth = 0; depth < 4 && node && node !== document.body; depth++) {
      if (isOverflowSingleLine(node)) set.add(node)
      node = node.parentElement
    }

    // Also check truncated text elements inside the hovered control/row
    const box = rawTarget.closest(CONTAINER_SEL)
    if (box && !box.closest(EXCLUDE_SEL)) {
      if (isOverflowSingleLine(box)) set.add(box)
      const kids = box.querySelectorAll('span,b,strong,small,code,p,.mcpAgentPath,.finderTileName,.finderRowName,.pickerLabel,.mcpBarLabel,.swapCardName,.settingsNavLabel,.cpDesc,.prefSingleHint')
      for (const k of kids) {
        if (set.size >= 5) break
        if (isOverflowSingleLine(k)) set.add(k)
      }
    }
    return set
  }

  let lastHoverNode = null
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return
      const t = e.target
      if (t === lastHoverNode) return
      lastHoverNode = t
      const nextSet = collectTargets(t)
      for (const el of Array.from(active.keys())) {
        if (!nextSet.has(el)) stopOne(el)
      }
      for (const el of nextSet) startOne(el)
    },
    { passive: true },
  )

  document.addEventListener('mouseleave', () => {
    lastHoverNode = null
    stopAll()
  })
  window.addEventListener('blur', () => {
    lastHoverNode = null
    stopAll()
  })
  document.addEventListener('mousedown', () => {
    lastHoverNode = null
    stopAll()
  })
})()

