import { checkLimitWarnings } from './mcp-warnings.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const DESKTOP_DIR = path.join(REPO_ROOT, 'desktop')
const require = createRequire(path.join(DESKTOP_DIR, 'package.json'))

const { Client } = await import(
  pathToFileURL(path.join(DESKTOP_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js')).href
)
const { StdioClientTransport } = await import(
  pathToFileURL(path.join(DESKTOP_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js')).href
)
const { StreamableHTTPClientTransport } = await import(
  pathToFileURL(path.join(DESKTOP_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js')).href
)

function parseToolJson(result) {
  assert.ok(!result.isError, `MCP tool returned error: ${JSON.stringify(result)}`)
  const text = result.content?.[0]?.text || ''
  return JSON.parse(text)
}

test('MCP stdio server full workflow (create, edit, image, table, art, quick_format, export)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yejian-mcp-stdio-'))
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(DESKTOP_DIR, 'mcp', 'server.mjs')],
    env: {
      ...process.env,
      YEJIAN_DATA_DIR: tmpDir,
      YEJIAN_DISABLE_IPC_NOTIFY: '1',
    },
  })
  const client = new Client({ name: 'yejian-test-client', version: '1.0.0' })
  await client.connect(transport)

  try {
    const tools = await client.listTools()
    const names = tools.tools.map((t) => t.name)
    assert.ok(names.includes('create_article'))
    assert.ok(names.includes('add_block'))
    assert.ok(names.includes('quick_format'))
    assert.ok(names.includes('apply_template'))
    assert.ok(names.includes('export_article'))
    assert.ok(names.length >= 14)

    const resources = await client.listResources()
    assert.ok(resources.resources.some((r) => r.uri === 'yejian://articles'))

    const catalog = parseToolJson(await client.callTool({ name: 'list_styles_and_templates', arguments: {} }))
    assert.ok(catalog.illustrationEditions.length >= 14)
    assert.ok(catalog.themeCatalog.length >= 28)

    const created = parseToolJson(
      await client.callTool({
        name: 'create_article',
        arguments: {
          title: 'MCP自动化测试推文',
          theme: '#2d5b94',
          blocks: [
            { kind: 'title', art_motif: 'tide', art_type: 'hero', text: '页间桌面端测试', label: 'DESKTOP MCP' },
            { kind: 'text', variant: 0, text: '这是一段由MCP创建的中文和English混排段落。' },
            { kind: 'image', variant: 1, image_path: 'docs/pad.png', radius: 14 },
            {
              kind: 'table',
              variant: 0,
              rows: [
                ['端侧', '核心能力'],
                ['Android 平板', '触控手写笔 + 液态玻璃'],
                ['Windows 桌面', '本地 MCP + 实时画布联动'],
              ],
            },
          ],
        },
      }),
    )
    assert.ok(created.id)
    assert.equal(created.stats.blocks, 4)
    assert.equal(created.stats.images, 1)
    assert.ok(created.draftReview.estimatedChars > 0)
    const reviewCall = async (name, args) => {
      const res = await client.callTool({ name, arguments: args })
      assert.ok(!res.isError, res.content[0].text)
      return JSON.parse(res.content[0].text)
    }
    const long = await reviewCall('create_article', {
      title: '测'.repeat(65), set_active: false,
      blocks: [
        { kind: 'text', text: '第一段' }, { kind: 'text', text: '第二段' },
        { kind: 'text', text: '第三段', bold: true }, { kind: 'quote', text: '引用' },
        { kind: 'text', text: '甲'.repeat(20001) },
      ],
    })
    assert.match(long.warning, /65\/64.*正文.*20000/)
    assert.equal(long.mergedParagraphs, 1)
    assert.equal(long.stats.blocks, 4)
    assert.ok(long.draftReview.estimatedChars > 20000)
    assert.match(long.draftReview.issues.join(' '), /标题.*封面.*20000/)
    const readBack = await reviewCall('get_article', { article_id: long.id })
    assert.equal(readBack.blocks[0].text, '第一段\n\n第二段')
    assert.equal(readBack.blocks[1].bold, true)
    const fixed = await reviewCall('update_block', { article_id: long.id, block_index: 3, patch: { text: '短文' } })
    assert.ok(fixed.draftReview.estimatedChars < 20000)
    assert.match(fixed.warning, /65\/64/)
    assert.doesNotMatch(fixed.warning, /20000/)
    await checkLimitWarnings(client, long.id)
    await reviewCall('delete_article', { article_id: long.id })


    const added = parseToolJson(
      await client.callTool({
        name: 'add_block',
        arguments: {
          article_id: created.id,
          block: { kind: 'quote', art_motif: 'tide', art_type: 'quote', text: '让每一次排版都像翻开一页好书。' },
        },
      }),
    )
    assert.equal(added.insertedIndex, 4)

    parseToolJson(
      await client.callTool({
        name: 'quick_format',
        arguments: {
          article_id: created.id,
          pangu: true,
          clean: true,
          renumber: true,
        },
      }),
    )

    const detail = parseToolJson(
      await client.callTool({
        name: 'get_article',
        arguments: { article_id: created.id },
      }),
    )
    assert.equal(detail.title, 'MCP 自动化测试推文')
    assert.ok(detail.blocks[1].text.includes('由 MCP 创建的中文和 English 混排'))

    const htmlExport = parseToolJson(
      await client.callTool({
        name: 'export_article',
        arguments: { article_id: created.id, format: 'wechat_html' },
      }),
    )
    assert.ok(htmlExport.content.includes('data:image/png;base64,'))
    assert.ok(htmlExport.content.includes('display:table'))

    const mdImported = parseToolJson(
      await client.callTool({
        name: 'import_markdown',
        arguments: {
          markdown: '# Markdown 测试\n\n## 第一节\n\n支持 **加粗** 与列表。\n\n- 条目一\n- 条目二',
          scheme: 'journal',
          mode: 'new_article',
        },
      }),
    )
    assert.equal(mdImported.title, 'Markdown 测试')
    assert.ok(mdImported.importedBlocks >= 4)

    const listed = parseToolJson(await client.callTool({ name: 'list_articles', arguments: {} }))
    assert.ok(listed.total >= 2)

    parseToolJson(
      await client.callTool({
        name: 'delete_article',
        arguments: { article_id: mdImported.articleId },
      }),
    )
  } finally {
    await client.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('Desktop HTTP server + Streamable HTTP MCP transport', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yejian-mcp-http-'))
  const prevDataDir = process.env.YEJIAN_DATA_DIR
  process.env.YEJIAN_DATA_DIR = tmpDir

  const { LocalFileSystem } = require('./local-fs.cjs')
  const { startDesktopServer } = await import(pathToFileURL(path.join(DESKTOP_DIR, 'server.mjs')).href)
  const localFs = new LocalFileSystem(REPO_ROOT)
  const { server, port } = await startDesktopServer({ localFs, port: 0 })

  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`))
  const client = new Client({ name: 'yejian-http-test', version: '1.0.0' })

  try {
    // Check index.html has desktop-bridge injected and connect-src 'self'
    const htmlRes = await fetch(`http://127.0.0.1:${port}/index.html`)
    assert.equal(htmlRes.status, 200)
    const html = await htmlRes.text()
    assert.ok(html.includes('desktop-bridge.js'))
    assert.ok(html.includes("connect-src 'self'"))

    // Check /api/mcp-info
    const infoRes = await fetch(`http://127.0.0.1:${port}/api/mcp-info`)
    const info = await infoRes.json()
    assert.equal(info.ok, true)
    assert.equal(info.port, port)

    // Connect MCP over Streamable HTTP
    await client.connect(transport)
    const tools = await client.listTools()
    assert.ok(tools.tools.length >= 14)

    const created = parseToolJson(
      await client.callTool({
        name: 'create_article',
        arguments: {
          title: 'HTTP MCP 创建测试',
          markdown: '# HTTP MCP 创建测试\n\n## 实时同步\n\n通过 Streamable HTTP 写入桌面端。',
          scheme: 'tide',
        },
      }),
    )
    assert.equal(created.title, 'HTTP MCP 创建测试')
    const edited = await client.callTool({
      name: 'update_article_meta', arguments: { article_id: created.id, title: '稿'.repeat(65) },
    })
    const { warning } = parseToolJson(edited)
    assert.match(warning, /已保存.*65\/64/)
    assert.equal(edited.content[1].text, warning)

    const docsRes = await fetch(`http://127.0.0.1:${port}/api/docs`)
    const docsPayload = await docsRes.json()
    assert.equal(docsPayload.activeDocId, created.id)
    assert.ok(docsPayload.docs.some((d) => d.id === created.id))
  } finally {
    await client.close().catch(() => {})
    server.close()
    if (prevDataDir === undefined) delete process.env.YEJIAN_DATA_DIR
    else process.env.YEJIAN_DATA_DIR = prevDataDir
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
