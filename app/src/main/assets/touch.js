'use strict'
let lastTap = null
function selectTitle() {
  document.querySelector('.block.selected')?.classList.remove('selected')
  document.querySelectorAll('#paper .blockQuickBar').forEach((el) => el.remove())
  $('paper').firstChild.classList.add('selected')
  $('panel').innerHTML =
    '<div class="heading">' +
    icon('title') +
    '文章标题</div><div class="group">双击标题即可修改，按回车进入正文。</div><div class="group"><div class="groupHead"><b>全文配色</b><button type="button" class="schemeLink" data-do="colorStudio">' +
    esc(getActiveScheme().name) +
    ' ▾</button></div>' +
    palette(doc.theme, 'themeColor') +
    '</div>'
}
function enterField(field, event, start = false) {
  if (!field) return
  if (field.dataset.key === 'title') selectTitle()
  else select(+field.closest('.block').dataset.index)
  field.contentEditable = 'true'
  field.focus({ preventScroll: true })
  const range = event && document.caretRangeFromPoint?.(event.clientX, event.clientY)
  const caret = range && field.contains(range.startContainer) ? range : document.createRange()
  if (caret !== range) {
    caret.selectNodeContents(field)
    caret.collapse(start)
  }
  const selection = window.getSelection()
  selection.removeAllRanges()
  selection.addRange(caret)
  window.Yejian?.keyboard?.()
  setTimeout(() => {
    if (field === document.activeElement) field.scrollIntoView({ block: 'nearest' })
  }, 280)
}
function handlePaperTap(event) {
  if (event.target.closest('.blockQuickBar')) return
  const node = event.target.closest('[data-key],[data-image],.block')
  if (!node || !$('paper').contains(node)) {
    lastTap = null
    return
  }
  const field = node.matches('.block') ? node.querySelector('[data-key="text"],[data-image]') : node
  if (node.matches('.articleTitle')) selectTitle()
  else select(+node.closest('.block').dataset.index)
  if (!field || field.isContentEditable) {
    lastTap = null
    return
  }
  const now = performance.now()
  if (
    lastTap?.field === field &&
    now - lastTap.when < 440 &&
    Math.hypot(lastTap.x - event.clientX, lastTap.y - event.clientY) < 52
  ) {
    lastTap = null
    if (field.dataset.image) pick(field.dataset.image)
    else enterField(field, event)
  } else lastTap = { field, when: now, x: event.clientX, y: event.clientY }
}
$('paper').addEventListener('dblclick', (e) => {
  if (e.target.closest('[data-key],[data-image]')) e.preventDefault()
})

// 窄屏/平板竖屏下，左右轻滑关闭组件库或样式抽屉
;(function bindDrawerSwipe() {
  let startX = 0
  let startY = 0
  let tracking = ''
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1 || window.innerWidth >= 960) return
      if (document.body.classList.contains('left')) tracking = 'left'
      else if (document.body.classList.contains('right')) tracking = 'right'
      else {
        tracking = ''
        return
      }
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
    },
    { passive: true },
  )
  document.addEventListener(
    'touchend',
    (e) => {
      if (!tracking || !e.changedTouches.length) return
      const dx = e.changedTouches[0].clientX - startX
      const dy = Math.abs(e.changedTouches[0].clientY - startY)
      const dir = tracking
      tracking = ''
      if (dy > 56) return
      if (dir === 'left' && dx < -64) hideTools()
      else if (dir === 'right' && dx > 64) hideTools()
    },
    { passive: true },
  )
})()
