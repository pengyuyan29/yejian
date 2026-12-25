'use strict'
let lastTap = null
function selectTitle() {
  document.querySelector('.block.selected')?.classList.remove('selected')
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
    now - lastTap.when < 420 &&
    Math.hypot(lastTap.x - event.clientX, lastTap.y - event.clientY) < 38
  ) {
    lastTap = null
    if (field.dataset.image) pick(field.dataset.image)
    else enterField(field, event)
  } else lastTap = { field, when: now, x: event.clientX, y: event.clientY }
}
$('paper').addEventListener('dblclick', (e) => {
  if (e.target.closest('[data-key],[data-image]')) e.preventDefault()
})
