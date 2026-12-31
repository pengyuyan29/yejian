'use strict'
async function act(action, eventCover, ev = null) {
  const parts = action.split(':'),
    [key, val, extra] = parts,
    b = current(),
    v = Number(val)
  if (!['openStyleMenu', 'openMdStyle', 'openQfMenu', 'macMenu', 'toolsMenu', 'menuCat', 'menuFilter', 'finder', 'artCatMenu', 'artBatchCatMenu'].includes(key))
    closeMenu()
  if (typeof closeContextMenu === 'function') closeContextMenu()
  if (key.startsWith('ctx') && typeof handleContextAction === 'function') {
    handleContextAction(key, parts)
    return
  }
  switch (key) {
    case 'openQfMenu':
      openQuickFmtMenu(val, eventCover)
      break
    case 'qfPick':
      closeMenu()
      setQuickFmtField(val, parts.slice(2).join(':'))
      break
    case 'qfPreset':
      setQuickFmtScheme(val)
      break
    case 'qfSet':
      setQuickFmtField(val, parts.slice(2).join(':'))
      break
    case 'qfToggle':
      toggleQuickFmtFlag(val)
      break
    case 'finder':
      await handleFinderAction(parts)
      break
    case 'insertTable':
      showTableDialog()
      break
    case 'tableGrid':
      tableBuilder.rows = Math.max(2, Math.min(8, Number(val) || 3))
      tableBuilder.cols = Math.max(2, Math.min(6, Number(extra) || 3))
      tableBuilder.preset = ''
      renderTableDialog()
      break
    case 'tablePreset':
      if (tablePresets[val]) {
        tableBuilder.preset = val
        tableBuilder.rows = tablePresets[val].rows.length
        tableBuilder.cols = tablePresets[val].rows[0].length
        renderTableDialog()
      }
      break
    case 'tableVariant':
      tableBuilder.variant = Number(val) || 0
      renderTableDialog()
      break
    case 'confirmTable': {
      const rows = buildTableDialogRows()
      const variant = tableBuilder.variant
      closeDialog()
      change(() => {
        const tb = block('table', variant)
        tb.rows = rows
        doc.blocks.splice(++index, 0, tb)
      }, true)
      hideTools()
      break
    }
    case 'tableOp':
      if (b.kind !== 'table') break
      change(() => {
        if (!Array.isArray(b.rows) || !b.rows.length) b.rows = makeTableRows(3, 3)
        const cols = b.rows[0].length
        if (val === 'addRow' && b.rows.length < 16) {
          b.rows.push(Array.from({ length: cols }, (_, ci) => '内容 ' + b.rows.length + '-' + (ci + 1)))
        } else if (val === 'delRow' && b.rows.length > 2) {
          b.rows.pop()
        } else if (val === 'addCol' && cols < 6) {
          b.rows.forEach((row, ri) => row.push(ri === 0 ? '列 ' + (cols + 1) : '内容'))
        } else if (val === 'delCol' && cols > 2) {
          b.rows.forEach((row) => row.pop())
        }
      })
      break
    case 'insertDoc':
      openFilePicker({
        mode: 'document',
        title: '导入 Markdown / 文本文件',
        confirmLabel: '导入并预览',
        onSelect: async (picked) => {
          showMarkdown()
          if (mdSession && $('mdInput')) {
            mdSession.filename = (picked.name || '').replace(/\.(md|markdown|txt)$/i, '')
            mdSession.reuse = false
            $('dialog').querySelector('[data-do="mdInsert"] span').textContent = '插入本文'
            $('mdInput').value = picked.text || ''
            previewMarkdown()
          }
        },
      })
      break
    case 'macMenu':
      openMacMenu(val, eventCover)
      break
    case 'menuCat':
      tab = 'parts'
      category = val
      drawLibrary()
      if (menuAnchor) openMacMenu('parts', menuAnchor, true)
      break
    case 'menuFilter':
      tab = 'themes'
      group = val
      drawLibrary()
      if (menuAnchor) openMacMenu('themes', menuAnchor, true)
      break
    case 'addKind': {
      const k = val,
        variantIdx = Number(extra)
      category = k
      if (k === 'image') return pick('src', variantIdx)
      change(() => {
        const n = block(k, variantIdx)
        n.number = String(
          doc.blocks.slice(0, index + 1).filter((x) => x.kind === 'title').length + 1,
        ).padStart(2, '0')
        doc.blocks.splice(++index, 0, n)
      }, true)
      hideTools()
      break
    }
    case 'insertSkinKind': {
      const k = val,
        skinId = parts.slice(2).join(':')
      category = k
      change(() => {
        const n = skinBlock(block(k), bySkin.get(skinId))
        n.ownAccent = true
        doc.blocks.splice(++index, 0, n)
      }, true)
      hideTools()
      break
    }
    case 'saveNow':
      flushDraft()
      notify('已保存到本地')
      break
    case 'quickAdd':
      if (val === 'image') return pick('src', 0)
      if (val === 'text') return addParagraph(false)
      change(() => {
        const n = block(val, 0)
        if (val === 'title') {
          n.number = String(
            doc.blocks.slice(0, index + 1).filter((x) => x.kind === 'title').length + 1,
          ).padStart(2, '0')
        }
        doc.blocks.splice(++index, 0, n)
      }, true)
      hideTools()
      break
    case 'openTemplates':
      tab = 'themes'
      drawLibrary()
      if (innerWidth < 960) document.body.classList.add('left')
      break
    case 'fontSize':
      change(() => {
        b.size = Math.max(12, Math.min(36, (b.size || 16) + Number(val)))
      })
      break
    case 'setScheme': {
      setColorScheme(val)
      if ($('dialog')?.classList.contains('colorStudio') && !$('overlay').hidden) {
        showColorStudio(studioHex())
      } else {
        notify('已切换色系：' + getActiveScheme().name)
      }
      break
    }
    case 'colorStudio':
      showColorStudio()
      break
    case 'studioPick':
      pickStudioColor(val)
      break
    case 'pinStudioColor':
      pinFavoriteColor(studioHex())
      showColorStudio(studioHex())
      break
    case 'applyStudioTheme': {
      const hex = studioHex()
      closeDialog()
      changeThemeColor(hex)
      notify('已设为全文配色 ' + hex.toUpperCase())
      break
    }
    case 'applyStudioBlock': {
      const hex = studioHex()
      closeDialog()
      change(() => (current().color = hex))
      notify('已设为当前块文字色 ' + hex.toUpperCase())
      break
    }
    case 'left':
    case 'right':
      hideTools()
      document.body.classList.add(key)
      break
    case 'hideTools':
      hideTools()
      break
    case 'undo':
      step(historyStack, future)
      break
    case 'redo':
      step(future, historyStack)
      break
    case 'new':
      openDoc(makeDoc(-1), true)
      selectTitle()
      break
    case 'newInCurrentCat': {
      const targetCat =
        articleLibState.activeCat !== '__all__' &&
        articleLibState.activeCat !== '__uncat__' &&
        articleLibState.activeCat !== (typeof UPLOADED_CATEGORY !== 'undefined' ? UPLOADED_CATEGORY : '已上传')
          ? articleLibState.activeCat
          : ''
      openDoc(makeDoc(-1, targetCat), true)
      selectTitle()
      break
    }
    case 'tab':
      tab = val
      librarySearchState.query = ''
      librarySearchState.scope = 'all'
      drawLibrary()
      break
    case 'paragraph':
    case 'appendText':
      addParagraph(key === 'appendText')
      break
    case 'markdown':
      showMarkdown()
      break
    case 'mdFile':
      if (typeof openFilePicker === 'function') {
        openFilePicker({
          mode: 'document',
          title: '打开 Markdown / 文本文件',
          confirmLabel: '导入文档',
          onSelect: async (picked) => {
            if (!mdSession || !$('mdInput')) return
            mdSession.filename = (picked.name || '').replace(/\.(md|markdown|txt)$/i, '')
            mdSession.reuse = false
            $('dialog').querySelector('[data-do="mdInsert"] span').textContent = '插入本文'
            $('mdInput').value = picked.text || ''
            previewMarkdown()
          },
        })
      } else {
        $('markdownFile').value = ''
        $('markdownFile').click()
      }
      break
    case 'mdExample':
      $('mdInput').value =
        '# 校园里的春天\n\n## 去操场寻找春色\n\n今天的自然课从一张 **观察清单** 开始。\n\n- 记录一种新芽\n- 画下叶子的形状\n\n> 从一片叶子开始，认识整个春天。\n\n---\n\n## 分享观察笔记\n\n周五下午，我们在图书馆见。'
      previewMarkdown()
      break
    case 'mdPlain':
      pastePlain()
      break
    case 'mdInsert':
    case 'mdNew':
      applyMarkdown(key === 'mdNew')
      break
    case 'more':
      if (innerWidth < 960) document.body.classList.add('left')
      tab = 'parts'
      drawLibrary()
      notify('选择样式，插入到当前组件下方')
      break
    case 'cat':
      category = val
      librarySearchState.query = ''
      drawLibrary()
      break
    case 'add':
      if (category === 'image') return pick('src', v)
      change(() => {
        const n = block(category, v)
        n.number = String(
          doc.blocks.slice(0, index + 1).filter((x) => x.kind === 'title').length + 1,
        ).padStart(2, '0')
        doc.blocks.splice(++index, 0, n)
      }, true)
      hideTools()
      break
    case 'openStyleMenu':
      openStyleMenu(eventCover)
      break
    case 'openMdStyle':
      openMdStyleMenu(eventCover)
      break
    case 'mdStyle':
      setMdStyle(val)
      break
    case 'installUpdate':
      updateProgress(2, '正在连接服务器下载安装包…', false)
      window.Yejian?.installUpdate?.()
      break
    case 'toolsMenu':
      openToolsMenu(eventCover)
      break
    case 'formatTool':
      showFormatTool()
      break
    case 'runFormat':
      runAutoFormat()
      break
    case 'findTool':
      showFindReplace()
      break
    case 'findPrev':
      findPrev()
      break
    case 'findNext':
      findNext()
      break
    case 'libSearchBroaden':
      librarySearchState.scope = 'all'
      drawLibrary()
      $('libSearchInput')?.focus({ preventScroll: true })
      break
    case 'libSearchClear':
      librarySearchState.query = ''
      librarySearchState.scope = 'all'
      drawLibrary()
      break
    case 'artSearchBroaden':
      articleLibState.searchScope = 'global'
      renderArticlesDialogBody()
      break
    case 'artSearchReset':
      articleLibState.query = ''
      articleLibState.searchTokens = []
      articleLibState.searchScope = 'all'
      renderArticlesDialogBody()
      break
    case 'artMarketReset':
      shopKind = 'all'
      shopSeries = 'all'
      shopQuery = ''
      market()
      break
    case 'replaceOne':
      replaceOnce()
      break
    case 'replaceAll':
      replaceAllMatches()
      break
    case 'outlineTool':
      showOutline()
      break
    case 'jump':
      jumpBlock(v)
      break
    case 'copyRich':
      await copyRichHtml()
      break
    case 'exportMd':
      await exportMarkdown()
      break
    case 'copyExportMd':
      await copyExportMd()
      break
    case 'downloadExportMd':
      downloadExportMd(val)
      break
    case 'dup':
      await duplicateDoc(val)
      break
    case 'brush':
      if (styleBrush) applyBlockStyle()
      else copyBlockStyle()
      break
    case 'blockColor':
      change(() => (b.color = val))
      break
    case 'market': {
      const fromPanelStyle =
        eventCover.closest('#panel') ||
        (eventCover.closest('#menuLayer') && !$('menuLayer').classList.contains('fromBar'))
      closeMenu()
      shopKind = b.art && fromPanelStyle ? b.kind : category
      shopSeries = 'all'
      shopQuery = ''
      market()
      break
    }
    case 'artKind':
      shopKind = val
      market()
      break
    case 'artSeries':
      shopSeries = val
      market()
      break
    case 'piece':
    case 'swapPiece':
      usePiece(val, key === 'swapPiece')
      break
    case 'variant':
      closeMenu()
      if (b.kind === 'grid' && b.variant !== v && (b.variant === 2 || b.variant === 3 || v >= 2)) {
        return showDialog(
          '更换布局',
          '<p>切换布局会隐藏当前样式不显示的图片或文字，切回原样式可以恢复。</p><div class="dialogActions">' +
            btn('close', '', '取消', 'bubble') +
            btn('layout:' + v, '', '切换布局', 'primary') +
            '</div>',
        )
      }
      change(() => {
        delete b.skin
        delete b.art
        b.variant = v
        b.align = block(b.kind, v).align
        if (b.kind === 'text') {
          if (v === 1) b.indent = true
          else delete b.indent
        }
        if (b.kind === 'image') {
          b.radius = v === 1 ? 16 : v === 3 ? 10 : 0
          if (v === 3 && !b.text) b.text = '双击添加图片说明'
        }
      })
      break
    case 'layout':
      closeDialog()
      change(() => {
        delete b.art
        b.variant = v
        if (!b.other) b.other = '右栏文字'
        if (!b.text) b.text = '编辑文字'
      })
      break
    case 'replace':
      pick(val)
      break
    case 'crop':
      cropBlockImage(val || 'src')
      break
    case 'cropCover':
      cropDraftCoverImage()
      break
    case 'cropRatio':
      cropSetRatio(parts.slice(1).join(':'))
      break
    case 'cropTrans':
      cropTransform(val)
      break
    case 'cropCancel':
      cropCancel()
      break
    case 'cropApply':
      cropApply()
      break
    case 'toggleIndent':
      change(() => {
        const next = effectiveTextIndent(b) !== true
        b.indent = next
        if (!b.art && !b.skin) {
          if (next && b.variant === 0) b.variant = 1
          else if (!next && b.variant === 1) b.variant = 0
        }
      })
      break
    case 'toggle':
      change(() => (b[val] = !b[val]))
      break
    case 'align':
      change(() => (b.align = val))
      break
    case 'themeColor':
      changeThemeColor(val)
      break
    case 'refresh':
      if (window.Yejian?.refreshPack) Yejian.refreshPack(packVersion)
      else notify('当前环境暂不支持刷新在线模板')
      break
    case 'filter':
      group = val
      librarySearchState.query = ''
      drawLibrary()
      break
    case 'inspect':
      if (librarySearchState.query.trim()) pushSearchHistory('library_themes', librarySearchState.query.trim())
      inspectTemplate(val)
      break
    case 'apply':
    case 'create':
      useTemplate(val, key === 'create')
      break
    case 'helpDoc':
      closeMenu()
      openHelpDialog('start')
      break
    case 'helpTab':
      openHelpDialog(val || 'start')
      break
    case 'credits':
      showDialog(
        '主题来源与许可',
        '<p>基于 md-wechat 主题库适配 · 28 套主题</p><pre style="white-space:pre-wrap;user-select:text">' +
          esc(themeLicense) +
          '</pre>',
      )
      break
    case 'update':
      if (!window.Yejian?.updates) return notify('当前环境暂不支持在线检查更新')
      flushDraft()
      window.Yejian.updates()
      break
    case 'skin':
      closeMenu()
      change(() => {
        skinBlock(b, bySkin.get(val))
        b.ownAccent = true
      })
      break
    case 'insertSkin':
      change(() => {
        const n = skinBlock(block(category), bySkin.get(val))
        n.ownAccent = true
        doc.blocks.splice(++index, 0, n)
      }, true)
      hideTools()
      break

    case 'up':
    case 'down': {
      const to = index + (key === 'up' ? -1 : 1)
      if (!doc.blocks[to]) return notify(key === 'up' ? '已是第一个组件' : '已是最后一个组件')
      change(() => {
        doc.blocks.splice(index, 1)
        doc.blocks.splice(to, 0, b)
        index = to
      }, true)
      break
    }
    case 'copy':
      change(() => doc.blocks.splice(++index, 0, { ...cloneBlock(b), id: uid() }), true)
      break
    case 'del':
      change(() => {
        doc.blocks.splice(index, 1)
        if (!doc.blocks.length) doc.blocks = [block('text', 0, '')]
        index = Math.min(index, doc.blocks.length - 1)
      }, true)
      break
    case 'preview': {
      const s = articleStats()
      showDialog(
        '手机预览 <small>' + s.words + ' 字 · 约 ' + s.minutes + ' 分钟</small>',
        '<div class="preview"><h2>' +
          esc(doc.title || '未命名文章') +
          '</h2>' +
          output(doc) +
          '</div>',
        'reader',
      )
      $('dialog').insertAdjacentHTML(
        'beforeend',
        '<div class="templateActions">' +
          btn('copyRich', 'clipboard', '复制排版', 'bubble') +
          btn('exportMd', 'download', '导出 MD', 'bubble') +
          btn('sync', 'send', '同步公众号', 'primary') +
          '</div>',
      )
      break
    }
    case 'docs':
      await docs(false)
      break
    case 'docsKeep':
      await docs(true)
      break
    case 'artCatSelect':
      articleLibState.activeCat = val === '__all__' || val === '__uncat__' ? val : decodeURIComponent(parts.slice(1).join(':'))
      articleLibState.renderLimit = ARTICLE_PAGE_SIZE
      articleLibState.lastAnchorId = ''
      articleLibState.addingCat = false
      articleLibState.editingCat = ''
      renderArticlesDialogBody()
      break
    case 'artCatStartAdd':
      closeMenu(true)
      articleLibState.addingCat = true
      articleLibState.editingCat = ''
      renderArticlesDialogBody()
      break
    case 'artCatCancel':
      articleLibState.addingCat = false
      articleLibState.editingCat = ''
      renderArticlesDialogBody()
      break
    case 'artCatSaveNew':
      saveNewArticleCategory()
      break
    case 'artCatStartRename':
      articleLibState.addingCat = false
      articleLibState.editingCat = decodeURIComponent(parts.slice(1).join(':'))
      renderArticlesDialogBody()
      break
    case 'artCatSaveRename':
      await saveRenamedArticleCategory(decodeURIComponent(parts.slice(1).join(':')))
      break
    case 'artCatDelete': {
      const cname = decodeURIComponent(parts.slice(1).join(':'))
      showDialog(
        '删除文章分类？',
        '<p>删除分类「' +
          esc(cname) +
          '」不会删除任何文章，该分类下的文章将自动移入「未分类」。</p><div class="dialogActions">' +
          btn('docsKeep', '', '取消', 'bubble') +
          btn('artCatConfirmDelete:' + encodeURIComponent(cname), 'del', '确认删除分类', 'dangerBtn') +
          '</div>',
      )
      break
    }
    case 'artCatConfirmDelete':
      await deleteArticleCategory(decodeURIComponent(parts.slice(1).join(':')))
      break
    case 'artCatMenu':
      openArticleCategoryMenu(val, eventCover, false)
      break
    case 'artSetCat': {
      const targetId = val
      const targetCat = decodeURIComponent(parts.slice(2).join(':'))
      await setDocsCategory([targetId], targetCat)
      break
    }
    case 'artToggleSelectMode':
      if (articleLibState.selectMode) {
        exitArticleSelectMode()
      } else {
        articleLibState.selectMode = true
        syncArticleSelectionUi()
      }
      break
    case 'artExitSelectMode':
      exitArticleSelectMode()
      break
    case 'artToggleSelect':
      toggleArticleSelection(val, { shiftKey: Boolean(ev?.shiftKey), enterSelectMode: true })
      break
    case 'artSelectAll':
      for (const item of getFilteredArticleList()) articleLibState.selectedIds.add(item.id)
      articleLibState.selectMode = true
      syncArticleSelectionUi()
      break
    case 'artSelectNone':
      for (const item of getFilteredArticleList()) articleLibState.selectedIds.delete(item.id)
      syncArticleSelectionUi()
      break
    case 'artSelectInvert':
      for (const item of getFilteredArticleList()) {
        if (articleLibState.selectedIds.has(item.id)) articleLibState.selectedIds.delete(item.id)
        else articleLibState.selectedIds.add(item.id)
      }
      articleLibState.selectMode = true
      syncArticleSelectionUi()
      break
    case 'artSelectClear':
      articleLibState.selectedIds.clear()
      articleLibState.lastAnchorId = ''
      syncArticleSelectionUi()
      break
    case 'artLoadMore':
      loadMoreArticleCards()
      break
    case 'artBatchCatMenu':
      if (articleLibState.selectedIds.size) openArticleCategoryMenu('', eventCover, true)
      break
    case 'artBatchSetCat': {
      const targetCat = decodeURIComponent(parts.slice(1).join(':'))
      await setDocsCategory([...articleLibState.selectedIds], targetCat, { clearMovedSelection: true })
      break
    }
    case 'artBatchDeleteConfirm': {
      const cnt = articleLibState.selectedIds.size
      if (!cnt) break
      showDialog(
        '删除选中的 ' + cnt + ' 篇文章？',
        '<p>所选文章和其中的图片将从本机移除，此操作无法撤销。</p><div class="dialogActions">' +
          btn('docsKeep', '', '取消', 'bubble') +
          btn('artBatchDeleteRun', 'del', '确认删除 ' + cnt + ' 篇', 'dangerBtn') +
          '</div>',
      )
      break
    }
    case 'artBatchDeleteRun': {
      if (dirty) flushDraft()
      const ids = [...articleLibState.selectedIds]
      let deletedActive = false
      for (const id of ids) {
        await request(dbStore('readwrite').delete(id))
        if (typeof window.onDocDeleted === 'function') window.onDocDeleted(id)
        if (doc && doc.id === id) deletedActive = true
      }
      articleLibState.selectedIds.clear()
      articleLibState.lastAnchorId = ''
      if (deletedActive) {
        const first = await dbFirstDoc()
        openDoc(first || makeDoc(-1), !first)
      }
      await docs(true)
      notify('已删除 ' + ids.length + ' 篇文章')
      break
    }
    case 'batchSyncStart':
      await batchSyncDialog([...articleLibState.selectedIds])
      break
    case 'batchSyncResume':
      if (pendingBatchSyncIds?.length) await batchSyncDialog(pendingBatchSyncIds)
      break
    case 'batchSyncRun':
      await runBatchSync(false)
      break
    case 'batchSyncRetryFailed':
      await runBatchSync(true)
      break
    case 'batchSyncStop':
      if (batchSyncState && batchSyncState.running) {
        batchSyncState.stopRequested = true
        renderBatchSyncDialog()
      }
      break
    case 'batchSyncPickCover':
      pickBatchCover(Number(val))
      break
    case 'batchSyncPickDefaultCover':
      pickBatchCover(-1)
      break
    case 'batchSyncMoveUp': {
      const i = Number(val)
      if (batchSyncState && !batchSyncState.running && i > 0) {
        const arr = batchSyncState.items
        ;[arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]
        renderBatchSyncDialog()
      }
      break
    }
    case 'batchSyncMoveDown': {
      const i = Number(val)
      if (batchSyncState && !batchSyncState.running && i < batchSyncState.items.length - 1) {
        const arr = batchSyncState.items
        ;[arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]
        renderBatchSyncDialog()
      }
      break
    }
    case 'batchSyncRemove': {
      const i = Number(val)
      if (batchSyncState && !batchSyncState.running && batchSyncState.items[i]) {
        batchSyncState.items.splice(i, 1)
        if (!batchSyncState.items.length) await docs(true)
        else renderBatchSyncDialog()
      }
      break
    }
    case 'quickEditBlock': {
      const field = primaryField($('paper').querySelector('.selected'))
      if (field?.dataset.image) pick(field.dataset.image)
      else if (field) enterField(field, null, false)
      break
    }
    case 'hideIme':
      document.activeElement?.blur?.()
      window.Yejian?.hideKeyboard?.()
      break
    case 'sharedMode': {
      const nextPatch = { themeMode: val }
      const curSkin = YEJIAN_SKINS.find((s) => s.id === sharedAppearance.skin)
      if (val === 'dark' && curSkin && curSkin.mode !== 'dark') nextPatch.skin = 'midnight'
      if (val === 'light' && curSkin && curSkin.mode !== 'light') nextPatch.skin = 'glass'
      saveLocalAppearance(nextPatch, true)
      appearance('appearance')
      break
    }
    case 'sharedSkin': {
      const meta = YEJIAN_SKINS.find((s) => s.id === val)
      const nextPatch = { skin: val }
      if (meta && sharedAppearance.themeMode !== 'system') nextPatch.themeMode = meta.mode
      saveLocalAppearance(nextPatch, true)
      appearance('appearance')
      break
    }
    case 'sharedToggleSoftPaper':
      saveLocalAppearance({ darkSoftPaper: !sharedAppearance.darkSoftPaper }, false)
      appearance('appearance')
      break
    case 'sharedBgPreset': {
      const preset = YEJIAN_BG_PRESETS.find((p) => p.id === val)
      if (preset) {
        saveLocalAppearance({ customBgType: preset.type, customBgValue: preset.value }, true)
        appearance('background')
      }
      break
    }
    case 'sharedBgPick':
      if (typeof openFilePicker === 'function') {
        openFilePicker({
          mode: 'image',
          title: '选择自定义背景图',
          confirmLabel: '设为背景',
          onSelect: async (picked) => {
            const data = picked.src.startsWith('data:image/jpeg;') ? picked.src : await jpeg(picked.src)
            saveLocalAppearance({ customBgType: 'image', customBgValue: data }, true)
            appearance('background')
            notify('已更新自定义背景图片')
          },
        })
      }
      break
    case 'sharedBgClear':
      saveLocalAppearance({ customBgType: 'none', customBgValue: '' }, true)
      appearance('background')
      notify('已恢复皮肤默认背景')
      break
    case 'open':
      if (ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey) && $('dialog')?.classList.contains('articles')) {
        toggleArticleSelection(val, { shiftKey: Boolean(ev.shiftKey), enterSelectMode: true })
        break
      }
      if (articleLibState.query.trim()) pushSearchHistory('articles', articleLibState.query.trim())
      openDoc(await request(dbStore().get(val)))
      break
    case 'remove':
      showDialog(
        '删除这篇本地文章？',
        '<p>文章和其中的图片将从本机移除，此操作无法撤销。</p><div class="dialogActions">' +
          btn('close', '', '取消', 'bubble') +
          btn('erase:' + val, 'del', '确认删除', 'dangerBtn') +
          '</div>',
      )
      break
    case 'erase':
      if (dirty) flushDraft()
      await request(dbStore('readwrite').delete(val))
      if (typeof window.onDocDeleted === 'function') window.onDocDeleted(val)
      if (doc.id === val) {
        const first = await dbFirstDoc()
        openDoc(first || makeDoc(-1), !first)
      }
      await docs(true)
      break
    case 'draftReview':
      draftReviewDialog()
      break
    case 'sync':
      syncDialog()
      break
    case 'connect':
      connectionDialog()
      break
    case 'checkDraft':
      connectDraft('check')
      break
    case 'unpair':
      connectDraft('clear')
      break
    case 'cover':
      selectCover(eventCover)
      break
    case 'pickCover':
      if (typeof openFilePicker === 'function') {
        openFilePicker({
          mode: 'image',
          title: '选择公众号封面',
          confirmLabel: '设为封面',
          onSelect: async (picked) => {
            if (!$('covers') || sending) return
            const data = picked.src.startsWith('data:image/jpeg;') ? picked.src : await jpeg(picked.src)
            $('customCover')?.remove()
            $('covers').insertAdjacentHTML(
              'afterbegin',
              '<button class="thumb" id="customCover" data-do="cover"><img alt="相册封面" src="' +
                data +
                '"></button>',
            )
            selectCover($('customCover'))
            $('covers').scrollLeft = 0
          },
        })
      } else {
        $('coverFile').value = ''
        $('coverFile').click()
      }
      break
    case 'sendDraft':
      await sendDraft()
      break
    case 'legacy':
      await sync()
      break
    case 'close':
      closeDialog()
      break
    case 'appearance':
      appearance()
      break
    case 'settingsTab':
      appearance(val || 'appearance')
      break
    case 'saveSharedSyncUrl': {
      const raw = ($('sharedSyncUrlInput')?.value || '').trim().replace(/\/+$/, '')
      if (raw && !/^https:\/\//i.test(raw) && !/^http:\/\/(127\.0\.0\.1|localhost)/i.test(raw)) {
        return notify('服务器地址请以 https:// 开头')
      }
      if (window.Yejian?.setSyncServer) {
        window.Yejian.setSyncServer(raw)
        notify(raw ? '已保存自建同步服务器：' + raw : '已清空同步服务器地址')
      }
      break
    }
    case 'reset':
      localStorage.removeItem('blur')
      localStorage.removeItem('opacity')
      applyGlass()
      appearance('appearance')
      break
  }
}
function changeThemeColor(color) {
  const title = $('paper').querySelector('.articleTitle.selected')
  change(() => {
    doc.theme = color
    for (const b of doc.blocks) b.ownAccent = false
  })
  if (title) selectTitle()
}
document.addEventListener('click', (e) => {
  if (typeof suppressNextClickUntil !== 'undefined' && Date.now() < suppressNextClickUntil) {
    e.preventDefault()
    e.stopPropagation()
    return
  }
  if (e.target === $('ctxLayer')) {
    closeContextMenu()
    return
  }
  if (e.target === $('menuLayer')) {
    closeMenu()
    return
  }
  const el = e.target.closest('[data-do]')
  if (el) act(el.dataset.do, el, e).catch(() => notify('操作失败，请检查本地存储'))
  if (e.target === $('finderOverlay')) {
    closeFilePicker()
    return
  }
  if (e.target === $('overlay')) closeDialog()
  if (e.target === $('veil')) hideTools()
  handlePaperTap(e)
})
$('bar').addEventListener('pointerenter', (e) => {
  if (e.pointerType !== 'mouse' || !isLayerOpen($('menuLayer')) || !menuAnchor?.closest('#bar')) return
  const btnEl = e.target.closest('[data-do^="macMenu:"]')
  if (btnEl && btnEl !== menuAnchor) {
    menuHoverAt = Date.now()
    openMacMenu(btnEl.dataset.do.split(':')[1], btnEl)
  }
}, true)
window.addEventListener('resize', () => {
  if (innerWidth >= 960 && document.body.matches('.left,.right')) hideTools()
  else closeMenu(true)
})
$('panel').addEventListener('scroll', () => closeMenu(true), { passive: true })
$('stage')?.addEventListener(
  'scroll',
  () => {
    const st = $('stage')
    $('bar')?.classList.toggle('is-scrolled', st.scrollTop > 4)
  },
  { passive: true },
)
$('stageWrap')?.addEventListener(
  'pointermove',
  (e) => {
    const pill = $('status')
    if (!pill || e.pointerType !== 'mouse') return
    if (pill.contains(e.target)) {
      pill.classList.remove('is-yielding')
      return
    }
    const r = pill.getBoundingClientRect()
    const nearX = e.clientX >= r.left - 36 && e.clientX <= r.right + 16
    const nearY = e.clientY >= r.top - 28 && e.clientY <= r.bottom + 16
    const overPaper = Boolean(e.target.closest('#paper'))
    pill.classList.toggle('is-yielding', overPaper && nearX && nearY)
  },
  { passive: true },
)
$('stageWrap')?.addEventListener('pointerleave', () => {
  $('status')?.classList.remove('is-yielding')
})
$('paper').addEventListener('focusin', (e) => {
  const item = e.target.closest('.block')
  if (item) select(Number(item.dataset.index))
})
$('paper').addEventListener('focusout', (e) => {
  if (!e.target.matches('[data-key][contenteditable="true"]')) return
  typing = ''
  e.target.contentEditable = 'false'
  if (dirty) flushDraft()
})
$('paper').addEventListener('paste', (e) => {
  e.preventDefault()
  const text = e.clipboardData.getData('text/plain')
  if (!pasteMarkdown(e, text)) document.execCommand('insertText', false, text)
})
$('paper').addEventListener('drop', (e) => e.preventDefault())
$('paper').addEventListener('beforeinput', (e) => {
  if (e.target.dataset.key?.startsWith('cell-')) return
  if (
    e.inputType === 'insertParagraph' ||
    (e.target.dataset.key === 'title' && e.inputType === 'insertLineBreak')
  )
    newParagraph(e)
})
$('paper').addEventListener('keydown', (e) => {
  if (e.target.dataset.key?.startsWith('cell-')) return
  if (e.key === 'Enter') newParagraph(e)
})
$('paper').addEventListener('input', (e) => {
  const el = e.target,
    key = el.dataset.key
  if (!key) return
  if (typing !== el) {
    remember()
    typing = el
  }
  const value = el.innerText.replace(/\r/g, '').replace(/\n$/, '')
  if (key === 'title') doc.title = value.replace(/\n/g, ' ')
  else if (key.startsWith('cell-')) {
    const [, rs, cs] = key.split('-')
    const b = doc.blocks[Number(el.closest('.block').dataset.index)]
    if (b?.rows?.[Number(rs)]) b.rows[Number(rs)][Number(cs)] = value
  } else {
    const b = doc.blocks[Number(el.closest('.block').dataset.index)]
    if (key === 'text') reviseText(b, value)
    else b[key] = value
  }
  save()
  if (document.body.classList.contains('ime-open')) requestAnimationFrame(revealCaret)
})
document.addEventListener('input', (e) => {
  const el = e.target,
    k = el.dataset.range
  if (el.type === 'range') {
    const min = Number(el.min || 0)
    const max = Number(el.max || 100)
    const pct = max > min ? Math.max(0, Math.min(100, ((Number(el.value) - min) / (max - min)) * 100)) : 0
    el.style.setProperty('--pct', pct.toFixed(1) + '%')
  }
  if (!k) {
    if (el.id === 'sharedBgBlur') {
      const val = Number(el.value || 0)
      if ($('sharedBgBlurVal')) $('sharedBgBlurVal').textContent = val + 'px'
      saveLocalAppearance({ customBgBlur: val }, false)
    } else if (el.id === 'sharedBgDim') {
      const val = Number(el.value || 0)
      if ($('sharedBgDimVal')) $('sharedBgDimVal').textContent = val + '%'
      saveLocalAppearance({ customBgDim: val }, false)
    } else if (el.id === 'sharedBgColorPick') {
      saveLocalAppearance({ customBgType: 'color', customBgValue: el.value }, false)
    }
    return
  }
  const val = Number(el.value)
  el.nextElementSibling.textContent = k === 'opacity' ? val + '%' : k === 'blur' ? val + 'px' : val
  if (k === 'opacity' || k === 'blur') {
    localStorage[k] = val
    applyGlass()
    return
  }
  if (typing !== el) {
    remember()
    typing = el
  }
  current()[k] = val
  if (!window._rangeRafId) {
    window._rangeRafId = requestAnimationFrame(() => {
      window._rangeRafId = 0
      if (typeof updateBlockDom === 'function') updateBlockDom(index)
      else drawPaper()
    })
  }
  save()
})
document.addEventListener('change', (e) => {
  if (e.target.dataset.range) typing = ''
})
function focusableElementsIn(root) {
  if (!root) return []
  return Array.from(
    root.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0)
}
function handleMenuArrowKeys(layer, e) {
  const items = Array.from(layer.querySelectorAll('.menuItem:not([disabled]), .menuAction:not([disabled])')).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  )
  if (!items.length) return false
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    const curIdx = items.indexOf(document.activeElement)
    let nextIdx = 0
    if (e.key === 'ArrowDown') nextIdx = curIdx >= 0 ? (curIdx + 1) % items.length : 0
    else if (e.key === 'ArrowUp') nextIdx = curIdx >= 0 ? (curIdx - 1 + items.length) % items.length : items.length - 1
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = items.length - 1
    items[nextIdx]?.focus({ preventScroll: true })
    items[nextIdx]?.scrollIntoView({ block: 'nearest' })
    return true
  }
  if (layer.id === 'menuLayer' && layer.classList.contains('fromBar') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    const barBtns = Array.from($('bar').querySelectorAll('[data-do^="macMenu:"]')).filter(
      (el) => el.offsetParent !== null,
    )
    const idx = barBtns.indexOf(menuAnchor)
    if (idx >= 0 && barBtns.length > 1) {
      e.preventDefault()
      const nextBtn = barBtns[(idx + (e.key === 'ArrowRight' ? 1 : -1) + barBtns.length) % barBtns.length]
      openMacMenu(nextBtn.dataset.do.split(':')[1], nextBtn)
      const firstItem = $('menuLayer')?.querySelector('.menuItem:not([disabled])')
      firstItem?.focus({ preventScroll: true })
      return true
    }
  }
  return false
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (goBack()) e.preventDefault()
    return
  }
  if (isLayerOpen($('ctxLayer'))) {
    if (handleMenuArrowKeys($('ctxLayer'), e)) return
  } else if (isLayerOpen($('menuLayer'))) {
    if (handleMenuArrowKeys($('menuLayer'), e)) return
  }
  if (e.key === 'Tab') {
    const activeModal =
      (isLayerOpen($('finderOverlay')) && $('finderDialog')) ||
      (isLayerOpen($('overlay')) && $('dialog')) ||
      null
    if (activeModal) {
      const focusables = focusableElementsIn(activeModal)
      if (focusables.length) {
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first || !activeModal.contains(document.activeElement)) {
            e.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !activeModal.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
      return
    }
  }
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === 'a' &&
    !e.target.matches('input,textarea,select') &&
    isLayerOpen($('overlay')) &&
    $('dialog')?.classList.contains('articles')
  ) {
    e.preventDefault()
    act('artSelectAll')
    return
  }
  if (e.target.matches('input,textarea,select') || isLayerOpen($('overlay')) || isLayerOpen($('finderOverlay')))
    return
  if (e.ctrlKey || e.metaKey) {
    if (e.key === ',') {
      e.preventDefault()
      appearance('appearance')
    }
    if (e.key === 's') {
      e.preventDefault()
      flushDraft()
    }
    if (e.key === 'o' && e.shiftKey) {
      e.preventDefault()
      docs(false)
    }
    if (e.key === 'f' || e.key === 'h') {
      e.preventDefault()
      showFindReplace()
    }
    if (e.key === 'z' || e.key === 'y') {
      e.preventDefault()
      act(e.shiftKey || e.key === 'y' ? 'redo' : 'undo')
    }
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && dirty) flushDraft()
})
window.addEventListener('pagehide', () => {
  if (dirty) flushDraft()
})
async function start() {
  if (isTouchToolbarEnv()) {
    document.body.classList.add('touchEditor')
    $('stageFooter').classList.add('glass')
    $('status').classList.remove('glass')
  }
  applyGlass()
  drawHeader()
  const open = indexedDB.open('yejian', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('docs', { keyPath: 'id' })
  db = await request(open)
  const last = localStorage.active && (await request(dbStore().get(localStorage.active)))
  const d = last || (await dbFirstDoc())
  openDoc(d || makeDoc(0), !d)
  window.Yejian?.autoUpdate?.(packVersion)
}
start().catch(() => notify('无法打开本地文章库，请检查存储空间'))
