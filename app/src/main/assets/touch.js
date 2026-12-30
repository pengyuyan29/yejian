'use strict'
let lastTap = null
function selectTitle() {
  $('blocks').querySelector('.block.selected')?.classList.remove('selected')
  $('paper').firstChild.classList.add('selected')
  syncBlockQuickBar()
  $('panel').scrollTop = 0
  $('panel').innerHTML =
    '<div class="heading">' +
    icon('title') +
    '文章标题<button type="button" class="drawerDoneBtn" data-do="hideTools" aria-label="完成">完成</button></div><div class="group">双击标题即可修改，按回车进入正文。</div><div class="group"><div class="groupHead"><b>全文配色</b><button type="button" class="schemeLink" data-do="colorStudio">' +
    esc(getActiveScheme().name) +
    ' ▾</button></div>' +
    palette(doc.theme, 'themeColor') +
    '</div>'
}
// 软键盘会分多次改变可视高度。只移动画布，避免长段落的开头或末尾被滚出视口。
function revealCaret() {
  const field = document.activeElement
  if (!field?.isContentEditable || !$('paper').contains(field)) return
  const sel = window.getSelection()
  if (!sel?.rangeCount || !sel.isCollapsed || !field.contains(sel.focusNode)) return
  const caret = sel.getRangeAt(0)
  let line = caret.getBoundingClientRect()
  // 通过工具栏进入编辑时，光标可能位于最后一个文本节点之后，折叠区域没有高度。
  if (!line.height) {
    const { startContainer: node, startOffset: offset } = caret
    const adjacent = node.childNodes[offset ? offset - 1 : 0]
    if (adjacent) {
      const neighbor = caret.cloneRange()
      neighbor.selectNodeContents(adjacent)
      const rects = neighbor.getClientRects()
      line = rects[offset ? rects.length - 1 : 0] || line
    }
    if (!line.height) line = field.getBoundingClientRect()
  }
  const stage = $('stage')
  const bounds = stage.getBoundingClientRect()
  const gap = Math.min(24, bounds.height / 6)
  if (line.top < bounds.top + gap) stage.scrollTop += line.top - bounds.top - gap
  else if (line.bottom > bounds.bottom - gap) stage.scrollTop += line.bottom - bounds.bottom + gap
}
window.addEventListener('resize', () => requestAnimationFrame(revealCaret))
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
  requestAnimationFrame(revealCaret)
}
function handlePaperTap(event) {
  const node = event.target.closest('[data-key],[data-image],.block')
  if (!node || !$('paper').contains(node)) {
    lastTap = null
    return
  }
  const field = node.matches('.block') ? primaryField(node) : node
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
      tracking = ''
      if (e.touches.length !== 1 || window.innerWidth >= 960 || e.target.closest('input,textarea,select')) return
      if (e.target.closest('body.left #library')) tracking = 'left'
      else if (e.target.closest('body.right #panel')) tracking = 'right'
      else return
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
