'use strict'
// 格式区间以 UTF-16 偏移保存，编辑器、预览和同步共用同一份文本。
const inlineStyles = {
  strong: 'font-weight:700',
  em: 'font-style:italic',
  del: 'text-decoration:line-through',
  codespan: 'font-family:monospace;background-color:#edf1f6;color:#9b3754;white-space:pre-wrap',
  link: 'text-decoration:underline;color:#245d99',
}
function richText(b) {
  let html = '',
    pos = 0
  const text = (a, z) => esc(b.text.slice(a, z)).replace(/\n/g, '<br>')
  for (const [start, end, marks] of b.runs) {
    const style = marks
      .map((m) => inlineStyles[m])
      .filter(Boolean)
      .join(';')
    html += text(pos, start) + '<span style="' + style + '">' + text(start, end) + '</span>'
    pos = end
  }
  return html + text(pos)
}
function sliceRuns(b, start, end) {
  return (b.runs || [])
    .filter(([a, z]) => a < end && z > start)
    .map(([a, z, m]) => [Math.max(0, a - start), Math.min(z, end) - start, m])
}
function reviseText(b, value) {
  const old = b.text
  if (b.runs?.length && value !== old) {
    let left = 0,
      right = 0
    const len = Math.min(old.length, value.length)
    while (left < len && old[left] === value[left]) left++
    while (right < len - left && old[old.length - 1 - right] === value[value.length - 1 - right]) right++
    const delta = value.length - old.length
    b.runs = b.runs
      .map(([a, z, m]) => {
        if (z <= left) return [a, z, m]
        if (a >= old.length - right) return [a + delta, z + delta, m]
        return [Math.min(a, left), Math.max(z + delta, value.length - right), m]
      })
      .filter(([a, z], i, arr) => a < z && (!i || arr[i - 1][1] <= a))
  }
  b.text = value
}
function focusText(start = false) {
  enterField($('blocks').querySelector('.selected [data-key="text"]'), null, start)
}
function addParagraph(append = false) {
  const fromTitle = $('paper').firstChild.classList.contains('selected')
  hideTools()
  change(() => {
    index = append ? doc.blocks.length : fromTitle ? 0 : index + 1
    doc.blocks.splice(index, 0, block('text', 0, ''))
  }, true)
  focusText()
}
function caretOffset(el, range, end) {
  const r = document.createRange()
  r.selectNodeContents(el)
  r.setEnd(end ? range.endContainer : range.startContainer, end ? range.endOffset : range.startOffset)
  const copy = r.cloneContents()
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n')
  return copy.textContent.length
}
function newParagraph(e) {
  if (e.isComposing || e.shiftKey || e.keyCode === 229 || !e.target.isContentEditable) return
  const key = e.target.dataset.key
  if (key === 'title') {
    e.preventDefault()
    const target = $('blocks').querySelector('[data-key="text"]')
    if (target) enterField(target, null, true)
    else addParagraph()
    return
  }
  if (key !== 'text' || !['text', 'title'].includes(current().kind)) return
  const sel = window.getSelection()
  if (!sel.rangeCount || !e.target.contains(sel.anchorNode) || !e.target.contains(sel.focusNode)) return
  e.preventDefault()
  const range = sel.getRangeAt(0),
    old = current()
  const a = caretOffset(e.target, range, false),
    z = caretOffset(e.target, range, true)
  const next = block('text', 0, old.text.slice(z))
  if (old.kind === 'text') {
    for (const key of [
      'variant',
      'size',
      'leading',
      'spacing',
      'align',
      'space',
      'skin',
      'ownAccent',
      'color',
      'bold',
      'italic',
      'under',
      'indent',
      'label',
    ])
      if (old[key] !== undefined) next[key] = old[key]
    if (old.art && old.art.type === 'body') next.art = { ...old.art }
  }
  next.runs = sliceRuns(old, z, old.text.length)
  change(() => {
    old.runs = sliceRuns(old, 0, a)
    old.text = old.text.slice(0, a)
    doc.blocks.splice(++index, 0, next)
  }, true)
  focusText(true)
}
function looksLikeMarkdown(source) {
  return /^(?: {0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+|```|~~~|(?:-{3,}|\*{3,})\s*$|\|.*\|))|\*\*[^*\n]+\*\*|!?\[[^\]]+\]\([^)]+\)/m.test(
    source,
  )
}
function parseMarkdown(source, scheme = 'clean') {
  if (source.length > 120000) throw Error('文章过长，请分段导入。')
  const d = makeDoc(-1)
  d.blocks = []
  const series = editions.find((t) => t.motif === scheme)
  d.theme = series?.ink || doc.theme
  let part = 0,
    images = 0
  function push(b) {
    if (d.blocks.length >= 500) throw Error('文章超过 500 个组件，请分段导入。')
    if (series && ['title', 'quote', 'line'].includes(b.kind)) {
      artBlock(series, { title: 'badge', quote: 'quote', line: 'scene' }[b.kind], b)
    } else if (scheme === 'journal') {
      if (b.kind === 'title') b.variant = 0
      if (b.kind === 'quote') b.variant = 0
      if (b.kind === 'text' && !b.runs?.length) b.variant = 1
    }
    d.blocks.push(b)
  }
  function inline(b, tokens, marks = []) {
    for (const token of tokens) {
      const kind = token.type
      if (kind === 'image') {
        images++
        b.text += '〔配图 · ' + (token.text || '图片') + '〕'
        continue
      }
      if (kind === 'br') {
        b.text += '\n'
        continue
      }
      const style = inlineStyles[kind] ? [...marks, kind] : marks
      if (token.tokens?.length) inline(b, token.tokens, style)
      else {
        const start = b.text.length
        b.text += token.text ?? token.raw ?? ''
        if (style.length && b.text.length > start) b.runs.push([start, b.text.length, style])
      }
      if (kind === 'link' && token.href !== token.text && /^https?:\/\//i.test(token.href))
        b.text += '（' + token.href + '）'
    }
  }
  function para(kind, variant, tokens, prefix = '') {
    const b = block(kind, variant, prefix)
    b.runs = []
    inline(b, tokens)
    return b
  }
  function walk(tokens, depth = 0, quoted = false) {
    for (const token of tokens) {
      const kind = token.type
      if (kind === 'space') continue
      if (kind === 'heading') {
        const b = para('title', token.depth <= 2 ? 1 : 3, token.tokens)
        if (token.depth === 1 && !d.title && !d.blocks.length) {
          d.title = b.text
          continue
        }
        b.number = String(++part).padStart(2, '0')
        b.size = token.depth <= 2 ? 21 : 17
        push(b)
      } else if (kind === 'hr') push(block('line', 0))
      else if (kind === 'blockquote') walk(token.tokens, depth, true)
      else if (kind === 'list') {
        token.items.forEach((item, i) => {
          const bullet = item.task
            ? item.checked
              ? '☑ '
              : '☐ '
            : token.ordered
              ? `${token.start + i}. `
              : '• '
          const prefix = '　'.repeat(Math.min(depth, 4)) + bullet
          const nested = item.tokens.filter((t) => t.type === 'list')
          const main = item.tokens.filter((t) => t.type !== 'list' && t.type !== 'space')
          const b = para(quoted ? 'quote' : 'text', quoted ? 1 : 0, [], prefix)
          main.forEach((t, j) => {
            if (j) b.text += '\n'
            inline(b, [t])
          })
          b.space = 8
          push(b)
          walk(nested, depth + 1, quoted)
        })
      } else if (kind === 'code') {
        const b = block('text', 2, token.text)
        b.runs = [[0, b.text.length, ['codespan']]]
        b.size = 14
        b.spacing = 0
        push(b)
      } else if (kind === 'table') {
        ;[token.header, ...token.rows].forEach((row, i) => {
          const b = para('text', i ? 0 : 2, [])
          row.forEach((cell, j) => {
            if (j) b.text += '　│　'
            inline(b, cell.tokens)
          })
          b.bold = i === 0
          b.space = 8
          push(b)
        })
      } else {
        const b = para(quoted ? 'quote' : 'text', quoted ? 1 : 0, token.tokens || [token])
        if (b.text.trim()) push(b)
      }
    }
  }
  walk(marked.lexer(source.replace(/^\uFEFF/, ''), { gfm: true }))
  if (!d.title && !d.blocks.length) throw Error('请先输入 Markdown 内容。')
  d.imagesPending = images
  return d
}

let mdSession = null,
  mdTimer,
  mdStyleValue = 'clean'
function mdStyleOptions() {
  return [
    { group: '基础排版', items: [['clean', '清爽阅读', ''], ['journal', '杂志序号', '']] },
    { group: '插画套系', items: editions.map((t) => [t.motif, t.name, t.ink]) },
  ]
}
function mdStyleLabel(val) {
  for (const g of mdStyleOptions()) {
    const found = g.items.find(([id]) => id === val)
    if (found) return found[1]
  }
  return '清爽阅读'
}
function openMdStyleMenu(anchor) {
  const html = mdStyleOptions()
    .map(
      (g) =>
        '<div class="menuGroup">' +
        g.group +
        '</div>' +
        g.items
          .map(([id, name, dot]) => {
            const on = id === mdStyleValue
            return (
              '<button type="button" role="option" aria-selected="' +
              on +
              '" class="menuItem ' +
              (on ? 'active' : '') +
              '" data-do="mdStyle:' +
              esc(id) +
              '">' +
              (dot ? '<i class="menuDot" style="background:' + dot + '"></i>' : '') +
              '<span>' +
              esc(name) +
              '</span>' +
              (on ? icon('check') : '') +
              '</button>'
            )
          })
          .join(''),
    )
    .join('')
  openMenu(anchor, { body: html, minWidth: 210 })
}
function setMdStyle(val) {
  mdStyleValue = val
  const trigger = $('mdStyleBtn')
  if (trigger) {
    const label = trigger.querySelector('.pickerLabel')
    if (label) label.textContent = mdStyleLabel(val)
    trigger.dataset.value = val
  }
  closeMenu()
  previewMarkdown()
}
function showMarkdown(paste = null) {
  const b = current(),
    reuse = !paste && b.kind === 'text' && looksLikeMarkdown(b.text)
  mdSession = { paste, reuse, anchor: b.id, docId: doc.id, filename: '' }
  mdStyleValue = 'clean'
  showDialog(
    'Markdown 自动排版',
    `<div class="mdRow">${btn('mdFile', 'folder', '打开文件', 'bubble')}<button type="button" id="mdStyleBtn" class="pickerBtn compact" data-do="openMdStyle" data-value="clean" aria-label="排版风格" aria-haspopup="listbox" aria-expanded="false"><span class="pickerLabel">${esc(mdStyleLabel(mdStyleValue))}</span>${icon('down')}</button><small id="mdInfo"></small></div>
 <div class="mdPages"><textarea id="mdInput" spellcheck="false" aria-label="Markdown 原文" placeholder="粘贴 Markdown，或打开 .md / .txt 文件"></textarea><div id="mdPreview"></div></div>
 <div class="mdRow mdBottom">${paste ? btn('mdPlain', '', '按原文粘贴', 'bubble') : btn('mdExample', '', '试用示例', 'bubble')}<div class="spacer"></div>${btn('mdNew', '', '新建文章', 'bubble')}${btn('mdInsert', 'add', reuse ? '排版本段' : '插入本文', 'primary')}</div>`,
    'markdown',
  )
  const input = $('mdInput')
  input.value = paste?.value ?? (reuse ? b.text : '')
  input.oninput = () => {
    clearTimeout(mdTimer)
    mdTimer = setTimeout(previewMarkdown, 160)
  }
  previewMarkdown()
}
function previewMarkdown() {
  const view = $('mdPreview')
  if (!view) return
  let result
  try {
    result = parseMarkdown($('mdInput').value, mdStyleValue)
    $('mdInfo').textContent =
      `${result.blocks.length} 个组件` +
      (result.imagesPending ? ` · ${result.imagesPending} 张图片以文字占位` : '')
    view.innerHTML = (result.title ? '<h2>' + esc(result.title) + '</h2>' : '') + output(result)
  } catch (err) {
    $('mdInfo').textContent = ''
    view.innerHTML = ''
    const hint = document.createElement('p')
    hint.textContent = $('mdInput').value.trim()
      ? err.message || '暂时无法解析这段文本。'
      : '排版预览会显示在这里。'
    view.append(hint)
  }
  for (const el of $('dialog').querySelectorAll('[data-do="mdNew"],[data-do="mdInsert"]'))
    el.disabled = !result
  return result
}
function applyMarkdown(create) {
  const state = mdSession,
    d = previewMarkdown()
  if (!state || !d || state.docId !== doc.id) return
  const i = doc.blocks.findIndex((b) => b.id === state.anchor)
  if (i === -1) return notify('选中内容已改变，请重新导入')
  const b = doc.blocks[i]
  closeDialog()
  hideTools()
  if (create) {
    if (!d.title)
      d.title = state.filename || d.blocks.find((b) => b.text)?.text.slice(0, 40) || '未命名文章'
    if (!d.blocks.length) d.blocks.push(block('text', 0, ''))
    openDoc(d, true)
    return
  }
  change(() => {
    const replace = state.reuse || (b.kind === 'text' && !b.text.trim())
    const empty = doc.blocks.length === 1 && replace
    if (!doc.title.trim() && d.title) doc.title = d.title
    else if (d.title) d.blocks.unshift(block('title', 1, d.title))
    if (!d.blocks.length) d.blocks.push(block('text', 0, ''))
    if (empty) {
      doc.theme = d.theme
      delete doc.skin
    } else if (d.theme !== doc.theme)
      for (const n of d.blocks) if (!n.art && ['title', 'quote'].includes(n.kind)) n.color = d.theme
    index = replace ? i : i + 1
    doc.blocks.splice(index, replace ? 1 : 0, ...d.blocks)
  }, true)
  notify('已插入 ' + d.blocks.length + ' 个组件，可撤销')
}
function pasteMarkdown(e, text) {
  const field = e.target
  if (
    !field.isContentEditable ||
    !['text', 'title'].includes(field.dataset.key) ||
    !looksLikeMarkdown(text)
  )
    return false
  const sel = window.getSelection()
  if (!sel.rangeCount) return false
  showMarkdown({ value: text, field, range: sel.getRangeAt(0).cloneRange() })
  return true
}
function pastePlain() {
  const { field, range, value } = mdSession.paste
  closeDialog()
  if (!field.isConnected) return
  enterField(field)
  const sel = window.getSelection()
  sel.removeAllRanges()
  sel.addRange(range)
  document.execCommand('insertText', false, value)
}
$('markdownFile').onchange = async (e) => {
  const f = e.target.files[0],
    state = mdSession
  if (!f) return
  if (typeof finderState !== 'undefined' && finderState && finderState.mode === 'document') {
    return finderHandleNativeFile(f)
  }
  if (!state) return
  try {
    if (f.size > 500000) throw Error('文件过大，请分段导入。')
    const source = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer())
    if (source.includes('\0')) throw Error('请选择 UTF-8 编码的 Markdown 或文本文件。')
    if (state !== mdSession || !$('mdInput')) return
    state.filename = f.name.replace(/\.(md|markdown|txt)$/i, '')
    state.reuse = false
    $('dialog').querySelector('[data-do="mdInsert"] span').textContent = '插入本文'
    $('mdInput').value = source
    previewMarkdown()
  } catch (err) {
    notify(err instanceof TypeError ? '请选择 UTF-8 编码的文本文件。' : err.message)
  }
}
