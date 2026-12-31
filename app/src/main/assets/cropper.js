'use strict'
// 内置图片裁剪与编辑工作室（自由比例 / 16:9 / 4:3 / 1:1 / 3:4 / 2.35:1 封面、90° 旋转、水平/垂直翻转、实时输出像素预览）
let cropState = null

const CROP_RATIOS = [
  { id: 'free', label: '自由', ratio: 0 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '2.35:1', label: '2.35:1 封面', ratio: 2.35 },
]

async function loadCropImage(src) {
  let targetSrc = src
  let revokeUrl = ''
  if (!/^data:/i.test(src) && !/^blob:/i.test(src)) {
    try {
      const resp = await fetch(src)
      if (resp.ok) {
        const blob = await resp.blob()
        revokeUrl = URL.createObjectURL(blob)
        targetSrc = revokeUrl
      }
    } catch {
      // Fallback to direct Image load
    }
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!/^data:/i.test(targetSrc) && !/^blob:/i.test(targetSrc)) img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl)
      resolve(img)
    }
    img.onerror = () => {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl)
      reject(Error('无法加载此图片'))
    }
    img.src = targetSrc
  })
}

function releaseCropState() {
  if (!cropState) return
  if (cropState.transformed) {
    cropState.transformed.width = 0
    cropState.transformed.height = 0
    cropState.transformed = null
  }
  if (cropState.img) {
    cropState.img.src = ''
    cropState.img = null
  }
  cropState = null
}

function renderTransformedSource(st) {
  if (st.transformed) {
    st.transformed.width = 0
    st.transformed.height = 0
    st.transformed = null
  }
  const img = st.img
  const nw = Math.max(1, img.naturalWidth || img.width || 800)
  const nh = Math.max(1, img.naturalHeight || img.height || 600)
  const swap = st.rotate % 180 !== 0
  const tw = swap ? nh : nw
  const th = swap ? nw : nh
  const c = document.createElement('canvas')
  c.width = tw
  c.height = th
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, tw, th)
  ctx.save()
  ctx.translate(tw / 2, th / 2)
  ctx.rotate((st.rotate * Math.PI) / 180)
  ctx.scale(st.flipH ? -1 : 1, st.flipV ? -1 : 1)
  ctx.drawImage(img, -nw / 2, -nh / 2, nw, nh)
  ctx.restore()
  st.transformed = c
  st.tw = tw
  st.th = th
}

function fitCropRectToRatio(st, ratio) {
  const tw = st.tw || 1
  const th = st.th || 1
  if (!ratio) {
    st.rect = { x: 0, y: 0, w: 1, h: 1 }
    return
  }
  // Normalized rect (0..1 in transformed image coordinates) whose pixel aspect ratio equals `ratio`
  const imgAspect = tw / th
  let w = 0.92
  let h = (w * imgAspect) / ratio
  if (h > 0.92) {
    h = 0.92
    w = (h * ratio) / imgAspect
  }
  w = Math.min(1, Math.max(0.08, w))
  h = Math.min(1, Math.max(0.08, h))
  st.rect = {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  }
}

function updateCropOverlayUi() {
  const st = cropState
  if (!st) return
  const box = $('cropBox')
  const stage = $('cropCanvasWrap')
  if (!box || !stage) return
  const r = st.rect
  box.style.left = (r.x * 100).toFixed(3) + '%'
  box.style.top = (r.y * 100).toFixed(3) + '%'
  box.style.width = (r.w * 100).toFixed(3) + '%'
  box.style.height = (r.h * 100).toFixed(3) + '%'
  const outW = Math.max(1, Math.round(r.w * st.tw))
  const outH = Math.max(1, Math.round(r.h * st.th))
  const scale = Math.min(1, 1600 / Math.max(outW, outH))
  const finW = Math.max(1, Math.round(outW * scale))
  const finH = Math.max(1, Math.round(outH * scale))
  const meta = $('cropDimInfo')
  if (meta) {
    meta.textContent =
      '输出尺寸：' +
      finW +
      ' × ' +
      finH +
      ' px' +
      (st.rotate ? ' · 旋转 ' + st.rotate + '°' : '') +
      (st.flipH ? ' · 水平翻转' : '') +
      (st.flipV ? ' · 垂直翻转' : '')
  }
}

function paintCropPreview() {
  const st = cropState
  if (!st || !st.transformed) return
  const canvas = $('cropPreviewCanvas')
  if (!canvas) return
  const maxW = Math.min(640, Math.max(280, window.innerWidth - 108))
  const maxH = Math.min(360, Math.max(210, window.innerHeight - 330))
  const scale = Math.min(maxW / st.tw, maxH / st.th, 1)
  const dispW = Math.max(80, Math.round(st.tw * scale))
  const dispH = Math.max(60, Math.round(st.th * scale))
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.style.width = dispW + 'px'
  canvas.style.height = dispH + 'px'
  canvas.width = Math.round(dispW * dpr)
  canvas.height = Math.round(dispH * dpr)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, dispW, dispH)
  ctx.drawImage(st.transformed, 0, 0, dispW, dispH)
  const wrap = $('cropCanvasWrap')
  if (wrap) {
    wrap.style.width = dispW + 'px'
    wrap.style.height = dispH + 'px'
  }
  updateCropOverlayUi()
}

function bindCropInteractions() {
  const wrap = $('cropCanvasWrap')
  if (!wrap || wrap.dataset.bound === '1') return
  wrap.dataset.bound = '1'
  let drag = null

  wrap.addEventListener('pointerdown', (e) => {
    const st = cropState
    if (!st) return
    const handleEl = e.target.closest('[data-handle]')
    const mode = handleEl ? handleEl.dataset.handle : e.target.closest('#cropBox') ? 'move' : ''
    if (!mode) return
    e.preventDefault()
    const rectPx = wrap.getBoundingClientRect()
    drag = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      boxW: Math.max(1, rectPx.width),
      boxH: Math.max(1, rectPx.height),
      init: { ...st.rect },
    }
    try {
      wrap.setPointerCapture(e.pointerId)
    } catch {
      // ignore
    }
  })

  wrap.addEventListener('pointermove', (e) => {
    if (!drag || !cropState) return
    const st = cropState
    const dx = (e.clientX - drag.startX) / drag.boxW
    const dy = (e.clientY - drag.startY) / drag.boxH
    const minSize = 0.08
    let { x, y, w, h } = drag.init
    const ratioObj = CROP_RATIOS.find((it) => it.id === st.ratioId)
    const lockRatio = ratioObj?.ratio || 0
    const imgAspect = (st.tw || 1) / (st.th || 1)

    if (drag.mode === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx))
      y = Math.max(0, Math.min(1 - h, y + dy))
      st.rect = { x, y, w, h }
      updateCropOverlayUi()
      return
    }

    let left = x
    let right = x + w
    let top = y
    let bottom = y + h

    if (drag.mode.includes('w')) left = Math.max(0, Math.min(right - minSize, left + dx))
    if (drag.mode.includes('e')) right = Math.min(1, Math.max(left + minSize, right + dx))
    if (drag.mode.includes('n')) top = Math.max(0, Math.min(bottom - minSize, top + dy))
    if (drag.mode.includes('s')) bottom = Math.min(1, Math.max(top + minSize, bottom + dy))

    w = right - left
    h = bottom - top

    if (lockRatio > 0) {
      // Adjust coupled axis while keeping anchored edge fixed inside [0, 1]
      const adjustFromW = drag.mode === 'w' || drag.mode === 'e' || Math.abs(dx) >= Math.abs(dy)
      if (adjustFromW) {
        h = (w * imgAspect) / lockRatio
        if (drag.mode.includes('n')) {
          top = bottom - h
          if (top < 0) {
            top = 0
            h = bottom
            w = (h * lockRatio) / imgAspect
            if (drag.mode.includes('w')) left = right - w
          }
        } else {
          bottom = top + h
          if (bottom > 1) {
            bottom = 1
            h = 1 - top
            w = (h * lockRatio) / imgAspect
            if (drag.mode.includes('w')) left = right - w
          }
        }
      } else {
        w = (h * lockRatio) / imgAspect
        if (drag.mode.includes('w')) {
          left = right - w
          if (left < 0) {
            left = 0
            w = right
            h = (w * imgAspect) / lockRatio
            if (drag.mode.includes('n')) top = bottom - h
          }
        } else {
          right = left + w
          if (right > 1) {
            right = 1
            w = 1 - left
            h = (w * imgAspect) / lockRatio
            if (drag.mode.includes('n')) top = bottom - h
          }
        }
      }
      left = Math.max(0, Math.min(1 - minSize, left))
      top = Math.max(0, Math.min(1 - minSize, top))
      w = Math.max(minSize, Math.min(1 - left, w))
      h = Math.max(minSize, Math.min(1 - top, h))
    }

    st.rect = { x: left, y: top, w, h }
    updateCropOverlayUi()
  })

  const stop = () => {
    drag = null
  }
  wrap.addEventListener('pointerup', stop)
  wrap.addEventListener('pointercancel', stop)
}

function renderCropperDialog() {
  const st = cropState
  if (!st) return
  const ratioBtns = CROP_RATIOS.map(
    (r) =>
      '<button type="button" class="cropRatioBtn ' +
      (st.ratioId === r.id ? 'active' : '') +
      '" data-do="cropRatio:' +
      r.id +
      '">' +
      esc(r.label) +
      '</button>',
  ).join('')

  showDialog(
    esc(st.title || '裁剪与编辑图片'),
    '<div class="cropTopBar">' +
      '<div class="cropRatioRow">' +
      ratioBtns +
      '</div>' +
      '<div class="cropTransRow">' +
      btn('cropTrans:rotL', 'rotateLeft', '左转', 'bubble') +
      btn('cropTrans:rotR', 'rotateRight', '右转', 'bubble') +
      btn('cropTrans:flipH', 'flipH', '水平翻', 'bubble') +
      btn('cropTrans:flipV', 'flipV', '垂直翻', 'bubble') +
      btn('cropTrans:reset', 'refresh', '重置', 'bubble') +
      '</div></div>' +
      '<div class="cropStage">' +
      '<div id="cropCanvasWrap" class="cropCanvasWrap">' +
      '<canvas id="cropPreviewCanvas"></canvas>' +
      '<div id="cropBox" class="cropBox">' +
      '<span class="cropGridH g1"></span><span class="cropGridH g2"></span>' +
      '<span class="cropGridV g1"></span><span class="cropGridV g2"></span>' +
      '<i class="cropHandle nw" data-handle="nw"></i>' +
      '<i class="cropHandle ne" data-handle="ne"></i>' +
      '<i class="cropHandle sw" data-handle="sw"></i>' +
      '<i class="cropHandle se" data-handle="se"></i>' +
      '<i class="cropEdge n" data-handle="n"></i>' +
      '<i class="cropEdge s" data-handle="s"></i>' +
      '<i class="cropEdge w" data-handle="w"></i>' +
      '<i class="cropEdge e" data-handle="e"></i>' +
      '</div></div></div>' +
      '<div class="cropFooter">' +
      '<span id="cropDimInfo" class="cropDimInfo">拖动方框或四角可自由调整裁剪区域</span>' +
      '<div class="cropFooterBtns">' +
      btn('cropCancel', '', '取消', 'bubble') +
      btn('cropApply', 'check', '应用裁剪', 'primary') +
      '</div></div>',
    'cropperSheet',
  )
  paintCropPreview()
  bindCropInteractions()
}

async function openImageCropper({ src, title = '裁剪与编辑图片', defaultRatio = 'free', onApply, onCancel }) {
  if (!src) return notify('当前没有可裁剪的图片')
  try {
    const img = await loadCropImage(src)
    cropState = {
      img,
      title,
      ratioId: defaultRatio,
      rotate: 0,
      flipH: false,
      flipV: false,
      rect: { x: 0, y: 0, w: 1, h: 1 },
      onApply,
      onCancel,
    }
    renderTransformedSource(cropState)
    const rObj = CROP_RATIOS.find((it) => it.id === defaultRatio)
    if (rObj?.ratio) fitCropRectToRatio(cropState, rObj.ratio)
    renderCropperDialog()
  } catch {
    notify('无法加载这张图片进行裁剪，请先替换图片')
  }
}

function cropSetRatio(id) {
  const st = cropState
  if (!st) return
  const rObj = CROP_RATIOS.find((it) => it.id === id)
  if (!rObj) return
  st.ratioId = id
  fitCropRectToRatio(st, rObj.ratio)
  $('dialog')
    ?.querySelectorAll('.cropRatioBtn')
    .forEach((el) => el.classList.toggle('active', el.dataset.do === 'cropRatio:' + id))
  updateCropOverlayUi()
}

function cropTransform(op) {
  const st = cropState
  if (!st) return
  if (op === 'rotL') st.rotate = (st.rotate + 270) % 360
  else if (op === 'rotR') st.rotate = (st.rotate + 90) % 360
  else if (op === 'flipH') st.flipH = !st.flipH
  else if (op === 'flipV') st.flipV = !st.flipV
  else if (op === 'reset') {
    st.rotate = 0
    st.flipH = false
    st.flipV = false
    st.ratioId = 'free'
    $('dialog')
      ?.querySelectorAll('.cropRatioBtn')
      .forEach((el) => el.classList.toggle('active', el.dataset.do === 'cropRatio:free'))
  }
  renderTransformedSource(st)
  const rObj = CROP_RATIOS.find((it) => it.id === st.ratioId)
  fitCropRectToRatio(st, rObj?.ratio || 0)
  paintCropPreview()
}

function cropCancel() {
  const cb = cropState?.onCancel
  releaseCropState()
  closeDialog()
  if (typeof cb === 'function') cb()
}

function cropApply() {
  const st = cropState
  if (!st || !st.transformed) return
  const r = st.rect
  const sx = Math.max(0, Math.round(r.x * st.tw))
  const sy = Math.max(0, Math.round(r.y * st.th))
  const sw = Math.max(1, Math.min(st.tw - sx, Math.round(r.w * st.tw)))
  const sh = Math.max(1, Math.min(st.th - sy, Math.round(r.h * st.th)))
  const scale = Math.min(1, 1600 / Math.max(sw, sh))
  const outW = Math.max(1, Math.round(sw * scale))
  const outH = Math.max(1, Math.round(sh * scale))
  const out = document.createElement('canvas')
  out.width = outW
  out.height = outH
  const ctx = out.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, outW, outH)
  ctx.drawImage(st.transformed, sx, sy, sw, sh, 0, 0, outW, outH)
  let result = ''
  try {
    for (const q of [0.92, 0.84, 0.74, 0.6, 0.45]) {
      const candidate = out.toDataURL('image/jpeg', q)
      if (candidate.length < 1333300) {
        result = candidate
        break
      }
    }
  } catch {
    return notify('图片受跨域限制无法导出，请重新从本地选择此图片后再裁剪')
  } finally {
    out.width = 0
    out.height = 0
  }
  if (!result) return notify('裁剪后的图片仍过大，请适当缩小裁剪区域')
  const cb = st.onApply
  releaseCropState()
  closeDialog()
  if (typeof cb === 'function') cb(result)
}

function cropBlockImage(key = 'src') {
  const b = current()
  if (!b || !hasPhoto(b)) return notify('请先选中包含图片的组件')
  const src = b[key]
  if (!src) return notify('当前图片为空')
  const targetId = b.id
  const targetDocId = doc.id
  openImageCropper({
    src,
    title: key === 'src2' ? '裁剪与编辑右图' : b.kind === 'grid' && b.variant === 3 ? '裁剪与编辑左图' : '裁剪与编辑图片',
    defaultRatio: 'free',
    onApply: (dataUrl) => {
      if (doc.id !== targetDocId) return
      const i = doc.blocks.findIndex((it) => it.id === targetId)
      if (i < 0) return
      change(() => {
        index = i
        current()[key] = dataUrl
      }, true)
      notify('已完成图片裁剪，可随时撤销')
    },
  })
}

function cropDraftCoverImage() {
  if (!coverSrc) return notify('请先选择封面图片')
  const savedAuthor = $('author')?.value || ''
  const savedIntro = $('intro')?.value || ''
  openImageCropper({
    src: coverSrc,
    title: '裁剪公众号封面（建议 2.35:1 或 1:1）',
    defaultRatio: '2.35:1',
    onApply: (dataUrl) => {
      syncDialog()
      if ($('author')) $('author').value = savedAuthor
      if ($('intro')) $('intro').value = savedIntro
      updateDraftCover(dataUrl)
      notify('已应用裁剪后的封面')
    },
    onCancel: () => {
      syncDialog()
      if ($('author')) $('author').value = savedAuthor
      if ($('intro')) $('intro').value = savedIntro
    },
  })
}
