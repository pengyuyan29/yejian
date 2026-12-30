'use strict'
// Apple HIG Search Fields 统一组件（遵循 Apple Human Interface Guidelines: Search fields）
// 包含：左侧搜索图标、词条令牌（Tokens）、语义占位符、圆形清除按钮、平滑取消按钮、
// 分段范围栏（Scope Bar）、最近搜索与快捷建议、中文输入法（IME）安全组合处理。

const HIG_SEARCH_RECENT_PREFIX = 'yj_search_recent_'
const HIG_SEARCH_RECENT_LIMIT = 6

function getSearchHistory(domain) {
  if (!domain) return []
  try {
    const raw = JSON.parse(localStorage.getItem(HIG_SEARCH_RECENT_PREFIX + domain) || '[]')
    if (Array.isArray(raw)) {
      return raw.map((x) => String(x || '').trim()).filter(Boolean).slice(0, HIG_SEARCH_RECENT_LIMIT)
    }
  } catch {}
  return []
}

function pushSearchHistory(domain, term) {
  const clean = String(term || '').trim().slice(0, 48)
  if (!domain || !clean) return
  const prev = getSearchHistory(domain).filter((x) => x.toLowerCase() !== clean.toLowerCase())
  prev.unshift(clean)
  try {
    localStorage.setItem(HIG_SEARCH_RECENT_PREFIX + domain, JSON.stringify(prev.slice(0, HIG_SEARCH_RECENT_LIMIT)))
  } catch {}
}

function clearSearchHistory(domain) {
  if (!domain) return
  try {
    localStorage.removeItem(HIG_SEARCH_RECENT_PREFIX + domain)
  } catch {}
}

function higSearchTokensHtml(tokens) {
  if (!Array.isArray(tokens) || !tokens.length) return ''
  return tokens
    .map(
      (tk) =>
        '<span class="higSearchToken" data-token-key="' +
        esc(tk.key) +
        '">' +
        (tk.color ? '<i class="higTokenDot" style="background:' + esc(tk.color) + '"></i>' : tk.icon ? icon(tk.icon) : '') +
        '<span>' +
        esc(tk.label) +
        '</span>' +
        '<button type="button" class="higTokenDel" data-hig-del-token="' +
        esc(tk.key) +
        '" aria-label="移除筛选 ' +
        esc(tk.label) +
        '">×</button></span>',
    )
    .join('')
}

function higScopeBarHtml(scopes, activeScope) {
  if (!Array.isArray(scopes) || !scopes.length) return ''
  return scopes
    .map((sc) => {
      const on = sc.id === activeScope
      return (
        '<button type="button" role="tab" class="higScopeBtn ' +
        (on ? 'is-selected' : '') +
        '" aria-selected="' +
        (on ? 'true' : 'false') +
        '" data-hig-scope="' +
        esc(sc.id) +
        '">' +
        esc(sc.label) +
        '</button>'
      )
    })
    .join('')
}

function higSearchFieldHtml(opts = {}) {
  const {
    id = '',
    wrapId = '',
    value = '',
    placeholder = '搜索',
    ariaLabel = '',
    tokens = [],
    badge = '',
    badgeId = '',
    active = false,
    cancelLabel = '取消',
    showCancel = true,
    compact = false,
    scopes = [],
    activeScope = '',
    showScopes = false,
    className = '',
  } = opts
  const hasVal = Boolean((value || '').length || (tokens && tokens.length))
  const wrapCls = [
    'higSearch',
    compact ? 'is-compact' : '',
    active ? 'is-active' : '',
    hasVal ? 'has-value' : '',
    tokens && tokens.length ? 'has-tokens' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    '<div class="' +
    wrapCls +
    '"' +
    (wrapId ? ' id="' + esc(wrapId) + '"' : '') +
    ' role="search">' +
    '<div class="higSearchRow">' +
    '<div class="higSearchField" data-hig-field>' +
    '<span class="higSearchLead" aria-hidden="true">' +
    icon('search') +
    '</span>' +
    '<div class="higSearchTokens" data-hig-tokens>' +
    higSearchTokensHtml(tokens) +
    '</div>' +
    '<input type="search"' +
    (id ? ' id="' + esc(id) + '"' : '') +
    ' class="higSearchInput" value="' +
    esc(value) +
    '" placeholder="' +
    esc(placeholder) +
    '" aria-label="' +
    esc(ariaLabel || placeholder) +
    '" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">' +
    (badgeId || badge
      ? '<span class="higSearchBadge"' +
        (badgeId ? ' id="' + esc(badgeId) + '"' : '') +
        (badge ? '' : ' hidden') +
        '>' +
        esc(badge) +
        '</span>'
      : '') +
    '<button type="button" class="higSearchClear" data-hig-clear aria-label="清除搜索内容" title="清除"' +
    (hasVal ? '' : ' tabindex="-1" aria-hidden="true"') +
    '><span class="higSearchClearGlyph" aria-hidden="true">×</span></button>' +
    '</div>' +
    (showCancel
      ? '<button type="button" class="higSearchCancel" data-hig-cancel aria-label="' +
        esc(cancelLabel) +
        '"' +
        (active || hasVal ? '' : ' tabindex="-1"') +
        '>' +
        esc(cancelLabel) +
        '</button>'
      : '') +
    '</div>' +
    (scopes.length
      ? '<div class="higScopeBar" role="tablist" aria-label="搜索范围" data-hig-scopes' +
        (showScopes ? '' : ' hidden') +
        '>' +
        higScopeBarHtml(scopes, activeScope) +
        '</div>'
      : '') +
    '<div class="higSuggestTray" role="listbox" aria-label="搜索建议" data-hig-suggest hidden></div>' +
    '</div>'
  )
}

function bindHigSearch(opts = {}) {
  const wrap = typeof opts.wrap === 'string' ? $(opts.wrap) : opts.wrap
  if (!wrap) return null
  const input = wrap.querySelector('.higSearchInput')
  const fieldEl = wrap.querySelector('[data-hig-field]')
  const clearBtn = wrap.querySelector('[data-hig-clear]')
  const cancelBtn = wrap.querySelector('[data-hig-cancel]')
  const tokensEl = wrap.querySelector('[data-hig-tokens]')
  const scopesEl = wrap.querySelector('[data-hig-scopes]')
  const suggestEl = wrap.querySelector('[data-hig-suggest]')
  if (!input) return null

  const domain = opts.domain || ''
  const debounceMs = Number(opts.debounceMs || 0)
  const keepScopesVisible = Boolean(opts.keepScopesVisible)
  const hideSuggestWhenTyping = opts.hideSuggestWhenTyping !== false
  let composing = false
  let timer = null
  let insidePointer = false
  let isFocused = document.activeElement === input

  function currentTokens() {
    return typeof opts.getTokens === 'function' ? opts.getTokens() || [] : []
  }

  function hasActiveContent() {
    return Boolean(input.value.length || currentTokens().length)
  }

  function syncVisualState() {
    const tokens = currentTokens()
    const hasVal = Boolean(input.value.length || tokens.length)
    const active = Boolean(isFocused || hasVal || opts.isScopeActive?.())
    wrap.classList.toggle('is-focused', isFocused)
    wrap.classList.toggle('is-active', active)
    wrap.classList.toggle('has-value', hasVal)
    wrap.classList.toggle('has-tokens', tokens.length > 0)
    if (clearBtn) {
      clearBtn.tabIndex = hasVal ? 0 : -1
      clearBtn.setAttribute('aria-hidden', hasVal ? 'false' : 'true')
    }
    if (cancelBtn) {
      cancelBtn.tabIndex = active ? 0 : -1
    }
    if (scopesEl) {
      const show = keepScopesVisible || active
      scopesEl.hidden = !show
    }
    opts.onActiveChange?.(active, isFocused)
    renderSuggestions()
  }

  function renderTokens() {
    if (!tokensEl) return
    tokensEl.innerHTML = higSearchTokensHtml(currentTokens())
  }

  function renderScopes(scopes, activeScope) {
    if (!scopesEl) return
    scopesEl.innerHTML = higScopeBarHtml(scopes, activeScope)
  }

  function renderSuggestions() {
    if (!suggestEl) return
    if (!isFocused) {
      suggestEl.hidden = true
      return
    }
    const q = input.value.trim()
    const data = typeof opts.getSuggestions === 'function' ? opts.getSuggestions(q) : null
    const recent = !q && domain ? getSearchHistory(domain) : []
    const quick = Array.isArray(data?.quick) ? data.quick : []
    const matches = Array.isArray(data?.matches) ? data.matches : []

    if (q && hideSuggestWhenTyping && !matches.length) {
      suggestEl.hidden = true
      return
    }

    let html = ''
    if (!q && recent.length) {
      html +=
        '<div class="higSuggestHead"><span>最近搜索</span><button type="button" class="higSuggestClearHist" data-hig-clear-hist>清除</button></div>' +
        '<div class="higSuggestChips">' +
        recent
          .map(
            (term) =>
              '<button type="button" class="higSuggestChip" role="option" data-hig-pick-query="' +
              esc(term) +
              '">' +
              icon('clock') +
              '<span>' +
              esc(term) +
              '</span></button>',
          )
          .join('') +
        '</div>'
    }
    if (!q && quick.length) {
      html +=
        '<div class="higSuggestHead"><span>' +
        esc(data?.quickTitle || '快速筛选') +
        '</span></div>' +
        '<div class="higSuggestChips">' +
        quick
          .map((item) => {
            const isTk = item.type === 'token'
            return (
              '<button type="button" class="higSuggestChip ' +
              (isTk ? 'is-token-chip' : '') +
              (item.active ? ' is-picked' : '') +
              '" role="option" data-hig-pick-type="' +
              esc(item.type || 'query') +
              '" data-hig-pick-val="' +
              esc(item.value) +
              '">' +
              (item.color
                ? '<i class="higTokenDot" style="background:' + esc(item.color) + '"></i>'
                : item.icon
                  ? icon(item.icon)
                  : '') +
              '<span>' +
              esc(item.label) +
              '</span>' +
              (item.meta ? '<small>' + esc(item.meta) + '</small>' : '') +
              '</button>'
            )
          })
          .join('') +
        '</div>'
    }
    if (q && matches.length) {
      html +=
        '<div class="higSuggestList">' +
        matches
          .slice(0, 5)
          .map(
            (m) =>
              '<button type="button" class="higSuggestRow" role="option" data-hig-pick-query="' +
              esc(m.value) +
              '">' +
              icon(m.icon || 'search') +
              '<span>' +
              esc(m.label || m.value) +
              '</span>' +
              (m.meta ? '<small>' + esc(m.meta) + '</small>' : '') +
              '</button>',
          )
          .join('') +
        '</div>'
    }

    if (!html) {
      suggestEl.hidden = true
      suggestEl.innerHTML = ''
    } else {
      suggestEl.innerHTML = html
      suggestEl.hidden = false
    }
  }

  function triggerQuery(immediate = false) {
    const val = input.value
    clearTimeout(timer)
    if (!debounceMs || immediate) {
      opts.onQuery?.(val)
    } else {
      timer = setTimeout(() => opts.onQuery?.(val), debounceMs)
    }
  }

  // 点击搜索胶囊内任意空白处聚焦输入框
  fieldEl?.addEventListener('pointerdown', (e) => {
    insidePointer = true
    if (e.target.closest('button')) {
      e.preventDefault()
      return
    }
    if (e.target !== input) {
      e.preventDefault()
      input.focus({ preventScroll: true })
    }
  })

  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-hig-scopes],[data-hig-suggest],[data-hig-clear],[data-hig-cancel],[data-hig-del-token]')) {
      insidePointer = true
    }
  })

  wrap.addEventListener('pointerup', () => {
    setTimeout(() => {
      insidePointer = false
    }, 60)
  })

  input.addEventListener('focus', () => {
    isFocused = true
    syncVisualState()
  })

  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (insidePointer) return
      if (document.activeElement === input) return
      isFocused = false
      syncVisualState()
    }, 120)
  })

  input.addEventListener('compositionstart', () => {
    composing = true
  })

  input.addEventListener('compositionend', () => {
    composing = false
    syncVisualState()
    triggerQuery(false)
  })

  input.addEventListener('input', () => {
    syncVisualState()
    if (composing && opts.waitComposition) return
    triggerQuery(false)
  })

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && input.selectionStart === 0 && input.selectionEnd === 0) {
      const tks = currentTokens()
      if (tks.length && typeof opts.onRemoveToken === 'function') {
        e.preventDefault()
        opts.onRemoveToken(tks[tks.length - 1].key)
        renderTokens()
        syncVisualState()
        return
      }
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const q = input.value.trim()
      if (q && domain) pushSearchHistory(domain, q)
      if (typeof opts.onSubmit === 'function') {
        opts.onSubmit(input.value, e)
      } else {
        triggerQuery(true)
        if (suggestEl) suggestEl.hidden = true
      }
      return
    }
    if (e.key === 'Escape') {
      if (hasActiveContent()) {
        e.preventDefault()
        e.stopPropagation()
        input.value = ''
        if (typeof opts.onClear === 'function') opts.onClear()
        else triggerQuery(true)
        renderTokens()
        syncVisualState()
      } else if (isFocused && cancelBtn) {
        e.preventDefault()
        e.stopPropagation()
        doCancel()
      }
    }
  })

  function doClear(e) {
    e?.preventDefault()
    e?.stopPropagation()
    clearTimeout(timer)
    input.value = ''
    if (typeof opts.onClear === 'function') opts.onClear()
    else opts.onQuery?.('')
    renderTokens()
    input.focus({ preventScroll: true })
    isFocused = true
    syncVisualState()
  }

  function doCancel(e) {
    e?.preventDefault()
    e?.stopPropagation()
    clearTimeout(timer)
    input.value = ''
    isFocused = false
    if (typeof opts.onCancel === 'function') opts.onCancel()
    else opts.onQuery?.('')
    renderTokens()
    input.blur()
    window.Yejian?.hideKeyboard?.()
    syncVisualState()
  }

  clearBtn?.addEventListener('click', doClear)
  cancelBtn?.addEventListener('click', doCancel)

  wrap.addEventListener('click', (e) => {
    const delTk = e.target.closest('[data-hig-del-token]')
    if (delTk) {
      e.preventDefault()
      e.stopPropagation()
      opts.onRemoveToken?.(delTk.dataset.higDelToken)
      renderTokens()
      input.focus({ preventScroll: true })
      isFocused = true
      syncVisualState()
      return
    }
    const scopeBtn = e.target.closest('[data-hig-scope]')
    if (scopeBtn) {
      e.preventDefault()
      e.stopPropagation()
      const nextScope = scopeBtn.dataset.higScope
      scopesEl?.querySelectorAll('[data-hig-scope]').forEach((b) => {
        const on = b === scopeBtn
        b.classList.toggle('is-selected', on)
        b.setAttribute('aria-selected', on ? 'true' : 'false')
      })
      opts.onScope?.(nextScope)
      syncVisualState()
      return
    }
    const clearHist = e.target.closest('[data-hig-clear-hist]')
    if (clearHist) {
      e.preventDefault()
      e.stopPropagation()
      clearSearchHistory(domain)
      renderSuggestions()
      return
    }
    const pickQuery = e.target.closest('[data-hig-pick-query]')
    if (pickQuery) {
      e.preventDefault()
      e.stopPropagation()
      const term = pickQuery.dataset.higPickQuery || ''
      input.value = term
      if (term && domain) pushSearchHistory(domain, term)
      triggerQuery(true)
      isFocused = true
      input.focus({ preventScroll: true })
      syncVisualState()
      if (suggestEl) suggestEl.hidden = true
      return
    }
    const pickItem = e.target.closest('[data-hig-pick-type]')
    if (pickItem) {
      e.preventDefault()
      e.stopPropagation()
      const type = pickItem.dataset.higPickType
      const val = pickItem.dataset.higPickVal
      if (type === 'token') {
        opts.onPickSuggestion?.({ type, value: val })
        renderTokens()
        syncVisualState()
        input.focus({ preventScroll: true })
      } else {
        input.value = val
        if (val && domain) pushSearchHistory(domain, val)
        triggerQuery(true)
        syncVisualState()
        if (suggestEl) suggestEl.hidden = true
      }
    }
  })

  syncVisualState()

  return {
    wrap,
    input,
    sync: syncVisualState,
    renderTokens,
    renderScopes,
    setPlaceholder(text) {
      input.placeholder = text
      input.setAttribute('aria-label', text)
    },
    setBadge(text) {
      const badgeEl = wrap.querySelector('.higSearchBadge')
      if (!badgeEl) return
      badgeEl.textContent = text || ''
      badgeEl.hidden = !text
    },
    commitHistory() {
      const q = input.value.trim()
      if (q && domain) pushSearchHistory(domain, q)
    },
    cancel: doCancel,
  }
}
