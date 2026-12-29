import fs from 'node:fs'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  getEngine,
  articleStats,
  docToMarkdown,
  buildBlockFromSpec,
  applyTemplateToDoc,
  runQuickFormatOnDoc,
  renderWeChatHtml,
  getCatalogSummary,
  resolveImageSource,
  REPO_ROOT,
} from './engine.mjs'
import {
  ensureInitialArticle,
  listArticles,
  getArticle,
  getActiveArticle,
  saveArticle,
  setActiveArticle,
  deleteArticle,
  readState,
  summarizeArticle,
  appendMcpLog,
} from './store.mjs'

const blockSpecSchema = z.object({
  kind: z.enum(['title', 'text', 'image', 'quote', 'line', 'grid', 'table']).default('text'),
  variant: z.number().int().min(0).max(10).optional(),
  text: z.string().optional(),
  other: z.string().optional(),
  label: z.string().optional(),
  number: z.string().optional(),
  image_path: z.string().optional().describe('本地图片路径（如 docs/pad.png）或 data URI / 内置图名'),
  image_path_2: z.string().optional().describe('双图并排布局(grid variant=3)的右图路径'),
  rows: z.array(z.array(z.string())).optional().describe('表格二维数组（首行为表头），仅 kind="table"'),
  art_motif: z.string().optional().describe('插画系列 motif，如 tide / school / ink / party / national / space / bloom'),
  art_type: z.enum(['hero', 'badge', 'body', 'quote', 'frame', 'story', 'scene', 'end']).optional(),
  skin: z.string().optional().describe('主题皮肤 ID 或名称'),
  own_accent: z.boolean().optional(),
  size: z.number().min(12).max(36).optional(),
  leading: z.number().min(1).max(3).optional(),
  spacing: z.number().min(0).max(8).optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  under: z.boolean().optional(),
  color: z.string().optional(),
  indent: z.boolean().optional(),
  radius: z.number().min(0).max(60).optional(),
  width: z.number().min(30).max(100).optional(),
  space: z.number().min(0).max(56).optional(),
})

function mergeInput(d) {
  const blocks = []
  const plain = b => b?.kind === 'text' && [0, 1].includes(b.variant) && !b.art &&
    !b.skin && !b.customHtml && !b.runs?.length && b.text?.trim() && !/^\s*(?:[•☑☐]|\d+\.) /.test(b.text)
  const keys = ['variant', 'size', 'leading', 'spacing', 'align', 'color', 'bold', 'italic',
    'under', 'indent', 'space', 'label', 'other', 'number']
  for (const b of d.blocks) {
    const prev = blocks.at(-1)
    if (plain(prev) && plain(b) && keys.every(key => b[key] === prev[key])) prev.text += '\n\n' + b.text
    else blocks.push(b)
  }
  const merged = d.blocks.length - blocks.length
  d.blocks = blocks
  return merged
}

function draftReview(d) {
  const issues = []
  const titleChars = [...(d.title || '').trim()].length
  if (!titleChars || titleChars > 64) issues.push('标题请控制在 1 至 64 字。')
  const sources = new Set()
  let illustrations = 0
  const html = renderWeChatHtml(d)
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, () => {
      illustrations++
      return ' '.repeat(360)
    })
    .replace(/<img\b[^>]*>/gi, tag => tag.replace(/ src="([^"]*)"/, (_, src) => {
      if (src) sources.add(src)
      else issues.push('请补齐正文图片。')
      return ' src="' + 'x'.repeat(256) + '"'
    }))
  const estimatedChars = [...html].length
  const estimatedImages = sources.size + illustrations
  if (!sources.size) issues.push('同步时请另选封面。')
  if (!sources.size && !d.blocks.some(b => b.text?.trim() || b.other?.trim() || b.kind === 'table'))
    issues.push('请补充正文或图片。')
  if (estimatedImages > 40) issues.push('图片和插画预计超过 40 张，请减少或复用配图。')
  if (estimatedChars >= 18000) issues.push('正文含排版预计 ' + estimatedChars + '/20000 字符，请精简样式或拆分文章。')
  const overLimit = titleChars > 64 || estimatedChars > 20000 || estimatedImages > 40
  return { status: issues.length ? 'attention' : 'ok', overLimit, titleChars, estimatedChars, charLimit: 20000,
    estimatedImages, imageLimit: 40, issues }
}

function okJson(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  }
}

function savedJson(data) {
  const { overLimit, titleChars, estimatedChars, estimatedImages, charLimit, imageLimit } = data.draftReview
  if (!overLimit) return okJson(data)
  let warning = '微信草稿超限提醒，本次编辑已保存。'
  if (titleChars > 64)
    warning += '标题 ' + titleChars + '/64 字，请缩短 ' + (titleChars - 64) + ' 字。'
  if (estimatedChars > charLimit)
    warning += '正文含排版预计 ' + estimatedChars + '/' + charLimit + ' 字符，超出约 ' +
      (estimatedChars - charLimit) + ' 字符，请精简样式或拆分文章。'
  if (estimatedImages > imageLimit)
    warning += '图片和插画预计 ' + estimatedImages + '/' + imageLimit + ' 张，请减少或复用配图。'
  warning += '请修改原稿并用 get_article 复查。'
  const result = okJson({ warning, ...data })
  result.content.push({ type: 'text', text: warning })
  return result
}

function errText(message) {
  return {
    isError: true,
    content: [{ type: 'text', text: String(message) }],
  }
}

function resolveTargetDoc(articleId) {
  if (articleId) {
    const found = getArticle(articleId)
    if (!found) throw new Error(`未找到文章 ID: ${articleId}`)
    return found
  }
  return getActiveArticle()
}

function summarizeBlocks(blocks) {
  return blocks.map((b, i) => ({
    index: i,
    id: b.id,
    kind: b.kind,
    variant: b.variant,
    art: b.art ? `${b.art.motif}:${b.art.type}` : null,
    skin: b.skin || null,
    text: (b.text || '').slice(0, 80),
    other: (b.other || '').slice(0, 60),
    hasImage: !!(b.kind === 'image' || (b.kind === 'grid' && b.variant !== 2)),
    rows: b.rows ? `${b.rows.length}x${b.rows[0]?.length || 0}` : null,
  }))
}

export function createYejianMcpServer() {
  const server = new McpServer({
    name: 'yejian-editor',
    version: '1.0.0',
  })

  // 1. list_articles
  server.tool(
    'list_articles',
    '列出页间桌面端文章库中的全部文章（含标题、配色、字数、组件数及当前激活状态）',
    {},
    async () => {
      try {
        const docs = ensureInitialArticle()
        const st = readState()
        const items = docs.map((d) => summarizeArticle(d, st.activeDocId))
        appendMcpLog({ tool: 'list_articles', summary: `查询文章库（共 ${items.length} 篇）` })
        return okJson({ total: items.length, activeDocId: st.activeDocId, articles: items })
      } catch (e) {
        appendMcpLog({ tool: 'list_articles', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 2. get_article
  server.tool(
    'get_article',
    '读取指定文章（默认当前正在编辑的文章）的完整组件结构与统计信息',
    {
      article_id: z.string().optional().describe('文章 ID，留空则读取当前活动文章'),
      include_image_data: z.boolean().optional().default(false).describe('是否包含完整 base64 图片数据'),
    },
    async ({ article_id, include_image_data }) => {
      try {
        const d = resolveTargetDoc(article_id)
        const blocks = include_image_data
          ? d.blocks
          : d.blocks.map((b) => {
              const copy = { ...b }
              if (typeof copy.src === 'string' && copy.src.startsWith('data:')) {
                copy.src = `[data-uri length=${copy.src.length}]`
              }
              if (typeof copy.src2 === 'string' && copy.src2.startsWith('data:')) {
                copy.src2 = `[data-uri length=${copy.src2.length}]`
              }
              return copy
            })
        appendMcpLog({ tool: 'get_article', articleId: d.id, summary: `读取《${d.title || '未命名文章'}》` })
        return okJson({
          id: d.id,
          title: d.title,
          theme: d.theme,
          skin: d.skin || null,
          updated: d.updated,
          draftReview: draftReview(d), stats: articleStats(d),
          blocks,
        })
      } catch (e) {
        appendMcpLog({ tool: 'get_article', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 3. list_styles_and_templates
  server.tool(
    'list_styles_and_templates',
    '获取页间全部可用的组件类型、基础样式变体、6 套配色色系、14 大专题插画系列（112 款插画组件）与 28+ 全文主题模板',
    {},
    async () => {
      try {
        const catalog = getCatalogSummary()
        appendMcpLog({ tool: 'list_styles_and_templates', summary: '查询模板与插画组件目录' })
        return okJson(catalog)
      } catch (e) {
        appendMcpLog({ tool: 'list_styles_and_templates', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 4. create_article
  server.tool(
    'create_article',
    '在页间中创建一篇新推文。支持传入结构化 blocks 数组（可混搭基础组件、专题插画、本地截图、表格、双栏图文）或直接传入 Markdown 文本，并可立即在桌面端打开。',
    {
      title: z.string().optional().describe('文章标题'),
      theme: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe('全文主题色，如 #2d5b94'),
      markdown: z.string().optional().describe('直接从 Markdown 创建文章'),
      scheme: z.string().optional().default('clean').describe('Markdown 排版风格：clean / journal / 或插画 motif（如 tide / space / party）'),
      blocks: z.array(blockSpecSchema).optional().describe('结构化组件列表'),
      template_id: z.string().optional().describe('创建后套用的全文模板 ID（如 base0 / art3 / 主题 ID）'),
      set_active: z.boolean().optional().default(true).describe('是否在桌面端编辑器中立即打开此文章'),
    },
    async ({ title, theme, markdown, scheme, blocks, template_id, set_active }) => {
      try {
        const engine = getEngine()
        let d
        if (markdown && markdown.trim()) {
          d = engine.parseMarkdown(markdown, scheme || 'clean')
          if (title) d.title = title
          if (theme) d.theme = theme
        } else {
          d = engine.makeDoc(-1)
          d.title = title || '未命名文章'
          d.theme = theme || '#2d5b94'
          d.blocks = []
        }

        if (Array.isArray(blocks) && blocks.length) {
          let seq = d.blocks.filter((b) => b.kind === 'title').length
          for (const spec of blocks) {
            const built = buildBlockFromSpec(spec)
            if (built.kind === 'title' && !spec.number) {
              built.number = String(++seq).padStart(2, '0')
            }
            d.blocks.push(built)
          }
        }

        if (!d.blocks.length) {
          d.blocks = [engine.block('text', 0, '')]
        }

        let appliedTemplate = null
        if (template_id) {
          appliedTemplate = applyTemplateToDoc(d, template_id)
        }

        const mergedParagraphs = mergeInput(d)
        const saved = saveArticle(d, {
          setActive: set_active !== false,
          source: 'mcp',
          summary: `AI 创建文章《${d.title}》`,
        })
        appendMcpLog({
          tool: 'create_article',
          articleId: saved.id,
          summary: `创建《${saved.title}》（${saved.blocks.length} 个组件）`,
        })
        return savedJson({
          id: saved.id,
          title: saved.title,
          theme: saved.theme,
          mergedParagraphs,
          appliedTemplate,
          draftReview: draftReview(saved), stats: articleStats(saved),
          blocks: summarizeBlocks(saved.blocks),
        })
      } catch (e) {
        appendMcpLog({ tool: 'create_article', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 5. update_article_meta
  server.tool(
    'update_article_meta',
    '修改文章标题或全文主题色',
    {
      article_id: z.string().optional(),
      title: z.string().optional(),
      theme: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      unify_accent: z.boolean().optional().default(true).describe('改主题色时是否清除单块独立强调色'),
    },
    async ({ article_id, title, theme, unify_accent }) => {
      try {
        const d = resolveTargetDoc(article_id)
        if (title !== undefined) d.title = title
        if (theme !== undefined) {
          d.theme = theme
          if (unify_accent) {
            for (const b of d.blocks) b.ownAccent = false
          }
        }
        const saved = saveArticle(d, { summary: `更新《${d.title}》元数据` })
        appendMcpLog({ tool: 'update_article_meta', articleId: saved.id, summary: `更新元信息《${saved.title}》` })
        return savedJson({ id: saved.id, title: saved.title, theme: saved.theme, draftReview: draftReview(saved), stats: articleStats(saved) })
      } catch (e) {
        appendMcpLog({ tool: 'update_article_meta', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 6. add_block
  server.tool(
    'add_block',
    '向指定文章插入一个新组件（标题/正文/本地图片/引用/分隔线/图文双栏/可编辑表格/专题插画）',
    {
      article_id: z.string().optional(),
      index: z.number().int().optional().describe('插入位置索引，留空则追加到文末'),
      block: blockSpecSchema,
    },
    async ({ article_id, index, block: spec }) => {
      try {
        const d = resolveTargetDoc(article_id)
        const built = buildBlockFromSpec(spec)
        const pos =
          index === undefined ? d.blocks.length : Math.max(0, Math.min(d.blocks.length, index))
        if (built.kind === 'title' && !spec.number) {
          const priorTitles = d.blocks.slice(0, pos).filter((b) => b.kind === 'title').length
          built.number = String(priorTitles + 1).padStart(2, '0')
        }
        d.blocks.splice(pos, 0, built)
        const saved = saveArticle(d, { summary: `向《${d.title}》插入 ${built.kind} 组件` })
        appendMcpLog({
          tool: 'add_block',
          articleId: saved.id,
          summary: `插入 ${built.kind} 组件到第 ${pos + 1} 位`,
        })
        return savedJson({
          articleId: saved.id,
          insertedIndex: pos,
          blockId: built.id,
          draftReview: draftReview(saved), stats: articleStats(saved),
        })
      } catch (e) {
        appendMcpLog({ tool: 'add_block', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 7. update_block
  server.tool(
    'update_block',
    '修改指定文章中的某个组件内容、图片、表格单元格或排版样式',
    {
      article_id: z.string().optional(),
      block_index: z.number().int().optional(),
      block_id: z.string().optional(),
      patch: blockSpecSchema.partial(),
    },
    async ({ article_id, block_index, block_id, patch }) => {
      try {
        const d = resolveTargetDoc(article_id)
        const idx =
          block_id !== undefined
            ? d.blocks.findIndex((b) => b.id === block_id)
            : Number(block_index)
        if (!Number.isInteger(idx) || idx < 0 || idx >= d.blocks.length) {
          throw new Error('未找到目标组件，请检查 block_index 或 block_id')
        }
        const b = d.blocks[idx]
        const engine = getEngine()
        if (patch.art_motif && patch.art_type) {
          const ed = engine.editions.find((e) => e.motif === patch.art_motif || e.name === patch.art_motif)
          if (!ed) throw new Error(`未找到插画系列: ${patch.art_motif}`)
          engine.artBlock(ed, patch.art_type, b)
        } else if (patch.skin) {
          const t =
            engine.bySkin.get(patch.skin) ||
            engine.catalog.find((x) => x.id === patch.skin || x.id.startsWith(patch.skin + '-') || x.name === patch.skin)
          if (t) {
            engine.skinBlock(b, t)
            b.ownAccent = true
          }
        } else if (patch.variant !== undefined) {
          delete b.art
          delete b.skin
          b.variant = patch.variant
        }

        if (patch.text !== undefined) b.text = patch.text
        if (patch.other !== undefined) b.other = patch.other
        if (patch.label !== undefined) b.label = patch.label
        if (patch.number !== undefined) b.number = patch.number
        if (Array.isArray(patch.rows) && b.kind === 'table') {
          b.rows = patch.rows.map((r) => r.map((c) => String(c ?? '')))
        }
        if (patch.image_path) b.src = resolveImageSource(patch.image_path)
        if (patch.image_path_2) b.src2 = resolveImageSource(patch.image_path_2)
        for (const [k, target] of [
          ['size', 'size'],
          ['leading', 'leading'],
          ['spacing', 'spacing'],
          ['align', 'align'],
          ['bold', 'bold'],
          ['italic', 'italic'],
          ['under', 'under'],
          ['color', 'color'],
          ['indent', 'indent'],
          ['radius', 'radius'],
          ['width', 'width'],
          ['space', 'space'],
          ['own_accent', 'ownAccent'],
        ]) {
          if (patch[k] !== undefined) b[target] = patch[k]
        }

        const saved = saveArticle(d, { summary: `更新第 ${idx + 1} 个组件` })
        appendMcpLog({ tool: 'update_block', articleId: saved.id, summary: `修改第 ${idx + 1} 个组件 (${b.kind})` })
        return savedJson({ articleId: saved.id, updatedIndex: idx, blockId: b.id, draftReview: draftReview(saved), stats: articleStats(saved) })
      } catch (e) {
        appendMcpLog({ tool: 'update_block', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 8. delete_block
  server.tool(
    'delete_block',
    '删除文章中的一个组件',
    {
      article_id: z.string().optional(),
      block_index: z.number().int().optional(),
      block_id: z.string().optional(),
    },
    async ({ article_id, block_index, block_id }) => {
      try {
        const d = resolveTargetDoc(article_id)
        const idx =
          block_id !== undefined
            ? d.blocks.findIndex((b) => b.id === block_id)
            : Number(block_index)
        if (!Number.isInteger(idx) || idx < 0 || idx >= d.blocks.length) {
          throw new Error('未找到目标组件')
        }
        const [removed] = d.blocks.splice(idx, 1)
        const saved = saveArticle(d, { summary: `删除第 ${idx + 1} 个组件` })
        appendMcpLog({ tool: 'delete_block', articleId: saved.id, summary: `删除组件 (${removed.kind})` })
        return savedJson({ articleId: saved.id, draftReview: draftReview(saved), removedKind: removed.kind, remainingBlocks: saved.blocks.length })
      } catch (e) {
        appendMcpLog({ tool: 'delete_block', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 9. move_block
  server.tool(
    'move_block',
    '移动文章中组件的位置顺序',
    {
      article_id: z.string().optional(),
      from_index: z.number().int(),
      to_index: z.number().int(),
    },
    async ({ article_id, from_index, to_index }) => {
      try {
        const d = resolveTargetDoc(article_id)
        if (from_index < 0 || from_index >= d.blocks.length) throw new Error('from_index 越界')
        const target = Math.max(0, Math.min(d.blocks.length - 1, to_index))
        const [item] = d.blocks.splice(from_index, 1)
        d.blocks.splice(target, 0, item)
        const saved = saveArticle(d, { summary: `移动组件 ${from_index} -> ${target}` })
        appendMcpLog({ tool: 'move_block', articleId: saved.id, summary: `移动组件 ${from_index} → ${target}` })
        return savedJson({ articleId: saved.id, draftReview: draftReview(saved), from_index, to_index: target, blocks: summarizeBlocks(saved.blocks) })
      } catch (e) {
        appendMcpLog({ tool: 'move_block', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 10. apply_template
  server.tool(
    'apply_template',
    '保留文字和图片，一键为整篇文章套用页间模板（经典原创 base0~base3 / 14 套插画 art0~art13 或 art:<motif> / 28+ 主题皮肤）',
    {
      article_id: z.string().optional(),
      template_id: z.string().describe('模板 ID，例如 base0 / art3 / art:tide / literary'),
    },
    async ({ article_id, template_id }) => {
      try {
        const d = resolveTargetDoc(article_id)
        const info = applyTemplateToDoc(d, template_id)
        const saved = saveArticle(d, { summary: `套用模板「${info.name}」` })
        appendMcpLog({ tool: 'apply_template', articleId: saved.id, summary: `套用模板「${info.name}」` })
        return savedJson({ articleId: saved.id, template: info, theme: saved.theme, draftReview: draftReview(saved), stats: articleStats(saved) })
      } catch (e) {
        appendMcpLog({ tool: 'apply_template', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 11. import_markdown
  server.tool(
    'import_markdown',
    '使用页间内置 Markdown 引擎解析 Markdown 为独立组件，可新建文章、追加到当前文章或替换文章内容',
    {
      markdown: z.string().min(1),
      scheme: z.string().optional().default('clean').describe('clean / journal / 或插画 motif（如 tide / space / ink）'),
      mode: z.enum(['new_article', 'append', 'replace']).optional().default('new_article'),
      article_id: z.string().optional(),
      title: z.string().optional(),
      set_active: z.boolean().optional().default(true),
    },
    async ({ markdown, scheme, mode, article_id, title, set_active }) => {
      try {
        const engine = getEngine()
        const parsed = engine.parseMarkdown(markdown, scheme || 'clean')
        if (title) parsed.title = title
        const mergedParagraphs = mergeInput(parsed)

        let saved
        if (mode === 'new_article') {
          if (!parsed.title) parsed.title = 'Markdown 导入文章'
          saved = saveArticle(parsed, {
            setActive: set_active !== false,
            summary: `从 Markdown 新建《${parsed.title}》`,
          })
        } else {
          const d = resolveTargetDoc(article_id)
          if (title) d.title = title
          else if (!d.title.trim() && parsed.title) d.title = parsed.title
          if (mode === 'replace') d.blocks = parsed.blocks
          else d.blocks.push(...parsed.blocks)
          saved = saveArticle(d, { setActive: set_active === true, summary: `Markdown 导入到《${d.title}》` })
        }

        appendMcpLog({
          tool: 'import_markdown',
          articleId: saved.id,
          summary: `Markdown ${mode} →《${saved.title}》（${parsed.blocks.length} 块）`,
        })
        return savedJson({
          articleId: saved.id,
          title: saved.title,
          mergedParagraphs,
          importedBlocks: parsed.blocks.length,
          imagesPending: parsed.imagesPending || 0,
          draftReview: draftReview(saved), stats: articleStats(saved),
        })
      } catch (e) {
        appendMcpLog({ tool: 'import_markdown', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 12. quick_format
  server.tool(
    'quick_format',
    '执行页间「一键排版」洗版与混搭：支持中英文空格（盘古之白）、清理多余空行、章节自动重编号及标题/正文/图片/引用/表格样式混搭',
    {
      article_id: z.string().optional(),
      scheme: z.enum(['minimal', 'editorial', 'ceremonyMix', 'custom']).optional().default('custom'),
      pangu: z.boolean().optional().default(true).describe('自动在中英文及数字之间加空格'),
      clean: z.boolean().optional().default(true).describe('清理首尾空白和多余空行'),
      renumber: z.boolean().optional().default(true).describe('重新按 01/02/03 为小节标题编号'),
      title_style: z.string().optional().describe('如 keep / base:1 / skin:literary / art:tide-badge'),
      text_style: z.string().optional(),
      text_preset: z.enum(['keep', 'standard', 'magazine', 'compact']).optional(),
      text_indent: z.enum(['keep', 'on', 'off']).optional(),
      image_style: z.string().optional(),
      image_radius: z.number().min(0).max(60).optional(),
      image_width: z.number().min(30).max(100).optional(),
      quote_style: z.string().optional(),
      line_style: z.string().optional(),
      table_style: z.string().optional(),
      unify_color: z.boolean().optional().default(false),
    },
    async (args) => {
      try {
        const d = resolveTargetDoc(args.article_id)
        runQuickFormatOnDoc(d, args)
        const saved = saveArticle(d, { summary: `一键排版《${d.title}》` })
        appendMcpLog({ tool: 'quick_format', articleId: saved.id, summary: `一键排版《${saved.title}》(${args.scheme})` })
        return savedJson({ articleId: saved.id, title: saved.title, draftReview: draftReview(saved), stats: articleStats(saved) })
      } catch (e) {
        appendMcpLog({ tool: 'quick_format', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 13. export_article
  server.tool(
    'export_article',
    '将文章导出为微信公众号兼容内联 HTML、Markdown 或 JSON，可选直接写入指定本地文件路径',
    {
      article_id: z.string().optional(),
      format: z.enum(['wechat_html', 'markdown', 'json']).default('wechat_html'),
      output_path: z.string().optional().describe('可选，导出内容写入到本地文件路径'),
    },
    async ({ article_id, format, output_path }) => {
      try {
        const d = resolveTargetDoc(article_id)
        let content = ''
        if (format === 'wechat_html') content = renderWeChatHtml(d)
        else if (format === 'markdown') content = docToMarkdown(d)
        else content = JSON.stringify(d, null, 2)

        let writtenPath = null
        if (output_path) {
          const abs = path.isAbsolute(output_path) ? output_path : path.resolve(REPO_ROOT, output_path)
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          fs.writeFileSync(abs, content, 'utf8')
          writtenPath = abs
        }
        appendMcpLog({
          tool: 'export_article',
          articleId: d.id,
          summary: `导出《${d.title}》(${format})${writtenPath ? ' → ' + path.basename(writtenPath) : ''}`,
        })
        return okJson({
          articleId: d.id,
          title: d.title,
          format,
          bytes: Buffer.byteLength(content, 'utf8'),
          writtenPath,
          preview: content.slice(0, 1200),
          content: writtenPath ? undefined : content,
        })
      } catch (e) {
        appendMcpLog({ tool: 'export_article', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 14. open_article
  server.tool(
    'open_article',
    '在页间桌面端编辑器中切换并聚焦打开指定文章',
    {
      article_id: z.string(),
    },
    async ({ article_id }) => {
      try {
        const d = setActiveArticle(article_id, { source: 'mcp' })
        appendMcpLog({ tool: 'open_article', articleId: d.id, summary: `打开《${d.title}》` })
        return okJson({ opened: true, id: d.id, title: d.title, draftReview: draftReview(d), stats: articleStats(d) })
      } catch (e) {
        appendMcpLog({ tool: 'open_article', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // 15. delete_article
  server.tool(
    'delete_article',
    '从页间文章库中删除指定文章',
    {
      article_id: z.string(),
    },
    async ({ article_id }) => {
      try {
        const deleted = deleteArticle(article_id, { source: 'mcp' })
        if (!deleted) throw new Error(`未找到文章: ${article_id}`)
        appendMcpLog({ tool: 'delete_article', articleId: article_id, summary: `删除文章 ${article_id}` })
        return okJson({ deleted: true, articleId: article_id })
      } catch (e) {
        appendMcpLog({ tool: 'delete_article', ok: false, summary: e.message })
        return errText(e.message)
      }
    },
  )

  // MCP Resources
  server.resource('articles', 'yejian://articles', async (uri) => {
    const docs = ensureInitialArticle()
    const st = readState()
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            docs.map((d) => summarizeArticle(d, st.activeDocId)),
            null,
            2,
          ),
        },
      ],
    }
  })

  server.resource('active-article', 'yejian://active-article', async (uri) => {
    const d = getActiveArticle()
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              id: d.id,
              title: d.title,
              theme: d.theme,
              draftReview: draftReview(d), stats: articleStats(d),
              blocks: summarizeBlocks(d.blocks),
            },
            null,
            2,
          ),
        },
      ],
    }
  })

  server.resource('catalog', 'yejian://catalog', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(getCatalogSummary(), null, 2),
      },
    ],
  }))

  return server
}
