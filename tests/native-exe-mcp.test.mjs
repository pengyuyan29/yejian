import { checkLimitWarnings } from './mcp-warnings.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const DESKTOP_DIR = path.join(REPO_ROOT, 'desktop')
const EXE_PATH = process.env.YEJIAN_EXE_PATH || path.join(DESKTOP_DIR, 'dist', '页间.exe')
const DESKTOP_VERSION = JSON.parse(fs.readFileSync(path.join(DESKTOP_DIR, 'package.json'), 'utf8')).version

const { Client } = await import(
  pathToFileURL(path.join(DESKTOP_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js')).href
)
const { StdioClientTransport } = await import(
  pathToFileURL(path.join(DESKTOP_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js')).href
)

test('Native Windows 页间.exe --mcp stdio server end-to-end', async () => {
  assert.ok(fs.existsSync(EXE_PATH), `Expected compiled exe at ${EXE_PATH}`)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yejian-native-mcp-'))
  const transport = new StdioClientTransport({
    command: EXE_PATH,
    args: ['--mcp'],
    env: {
      ...process.env,
      YEJIAN_DATA_DIR: tmpDir,
      YEJIAN_DISABLE_IPC_NOTIFY: '1',
    },
  })
  const client = new Client({ name: 'native-exe-test', version: '1.0.0' })
  await client.connect(transport)
  try {
    const tools = await client.listTools()
    assert.ok(tools.tools.length >= 15, `Expected >=15 tools, got ${tools.tools.length}`)

    const resources = await client.listResources()
    assert.ok(resources.resources.some((r) => r.uri === 'yejian://articles'))

    const createdRes = await client.callTool({
      name: 'create_article',
      arguments: {
        title: '原生EXE测试',
        blocks: [
          { kind: 'title', art_motif: 'tide', art_type: 'hero', text: '原生客户端验证' },
          { kind: 'text', text: '通过页间.exe --mcp直接创建。' },
          { kind: 'image', variant: 1, image_path: path.join(DESKTOP_DIR, 'showcase', 'opt', 'desktop-workbench.jpg') },
        ],
      },
    })
    assert.ok(!createdRes.isError)
    const created = JSON.parse(createdRes.content[0].text)
    assert.equal(created.stats.blocks, 3)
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
    const invalid = await client.callTool({
      name: 'update_block', arguments: { article_id: long.id, block_index: 0, patch: { text: ['错误格式'] } },
    })
    assert.ok(invalid.isError)
    assert.equal((await reviewCall('get_article', { article_id: long.id })).blocks[0].text, '第一段\n\n第二段')
    const imported = await reviewCall('import_markdown', {
      markdown: '段一\n\n段二\n\n- 选项甲\n- 选项乙', article_id: long.id, mode: 'replace', set_active: false,
    })
    assert.equal(imported.mergedParagraphs, 1)
    assert.equal(imported.importedBlocks, 3)
    assert.ok(imported.draftReview.estimatedChars > 0)
    await reviewCall('delete_article', { article_id: long.id })


    await client.callTool({
      name: 'quick_format',
      arguments: { article_id: created.id, pangu: true, clean: true, renumber: true },
    })

    const detail = JSON.parse(
      (await client.callTool({ name: 'get_article', arguments: { article_id: created.id } })).content[0].text,
    )
    assert.equal(detail.title, '原生 EXE 测试')
    assert.ok(detail.blocks[1].text.includes('通过页间.exe --mcp 直接创建'))
  } finally {
    await client.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('Native Windows 页间.exe embedded HTTP + Streamable HTTP MCP endpoint', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yejian-native-http-'))
  const port = 28691
  const proc = spawn(EXE_PATH, ['--server-only'], {
    env: { ...process.env, YEJIAN_DATA_DIR: tmpDir, YEJIAN_DESKTOP_PORT: String(port) },
    stdio: 'ignore',
  })

  try {
    let ready = false
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/mcp-info`)
        if (r.ok) {
          ready = true
          break
        }
      } catch {
        await new Promise((r) => setTimeout(r, 150))
      }
    }
    assert.ok(ready, 'Native exe HTTP server did not become ready')

    const info = await (await fetch(`http://127.0.0.1:${port}/api/mcp-info`)).json()
    assert.equal(info.ok, true)
    assert.equal(info.appVersion, DESKTOP_VERSION)
    assert.ok(info.stdioConfigJson.includes('--mcp'))
    assert.ok(Array.isArray(info.agents) && info.agents.length >= 10)

    // Initialize MCP over Streamable HTTP with clientInfo and verify live connected agent display
    const initResp = await (
      await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'claude-code', version: '1.2.3' },
          },
        }),
      })
    ).json()
    assert.equal(initResp.result.serverInfo.version, DESKTOP_VERSION)

    const mcpResp = await (
      await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
      })
    ).json()
    assert.ok(mcpResp.result.tools.length >= 19)

    // Verify agent guide resource & prompts
    const guideRes = await (
      await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'yejian://agent-guide' } }),
      })
    ).json()
    assert.ok(guideRes.result.contents[0].text.includes('import_custom_component'))

    const promptsRes = await (
      await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'prompts/list', params: {} }),
      })
    ).json()
    assert.ok(promptsRes.result.prompts.some((p) => p.name === 'create_custom_component'))

    // Verify import_custom_component + insert_into_article + XSS sanitization
    const importResp = await (
      await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'import_custom_component',
            arguments: {
              name: '测试霓虹角标',
              category: 'card',
              default_text: '自制组件测试正文',
              insert_into_article: true,
              html: '<section style="padding:12px;border:1px solid {{theme}}" onclick="alert(1)"><script>bad()</script>{{text}}</section>',
            },
          },
        }),
      })
    ).json()
    const imported = JSON.parse(importResp.result.content[0].text)
    assert.equal(imported.ok, true)
    assert.ok(!imported.component.html.includes('<script>'))
    assert.ok(!imported.component.html.includes('onclick'))
    assert.ok(imported.insertedIntoArticleId)
    assert.ok(imported.draftReview.estimatedChars > 0)
    const updated = await (await fetch('http://127.0.0.1:' + port + '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 6, method: 'tools/call',
        params: { name: 'update_article_meta', arguments: {
          article_id: imported.insertedIntoArticleId, title: '稿'.repeat(65),
        } },
      }),
    })).json()
    assert.ok(!updated.result.isError)
    const warning = JSON.parse(updated.result.content[0].text).warning
    assert.match(warning, /65\/64/)
    assert.equal(updated.result.content[1].text, warning)

    // Verify preferences persistence (skin, themeMode, closeAction=tray, customBg)
    const savedPrefs = await (
      await fetch(`http://127.0.0.1:${port}/api/prefs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          themeMode: 'dark',
          skin: 'midnight',
          closeAction: 'tray',
          autoCheckUpdate: true,
          customBgType: 'color',
          customBgValue: '#0b0d12',
          customBgBlur: 4,
          customBgDim: 20,
          darkSoftPaper: true,
          syncServerUrl: 'https://sync.example.com',
        }),
      })
    ).json()
    assert.equal(savedPrefs.skin, 'midnight')
    assert.equal(savedPrefs.closeAction, 'tray')
    assert.equal(savedPrefs.syncServerUrl, 'https://sync.example.com')
    const reloadedPrefs = await (await fetch(`http://127.0.0.1:${port}/api/prefs`)).json()
    assert.equal(reloadedPrefs.skin, 'midnight')
    assert.equal(reloadedPrefs.closeAction, 'tray')
    assert.equal(reloadedPrefs.syncServerUrl, 'https://sync.example.com')

    // Verify Finder bridge returns CORS header + granted=true + Windows drive shortcuts
    const fsRes = await fetch(`http://127.0.0.1:${port}/api/bridge/listLocalDir?rel=&mode=image`)
    assert.equal(fsRes.headers.get('access-control-allow-origin'), '*')
    const fsJson = await fsRes.json()
    assert.equal(fsJson.granted, true)
    assert.ok(Array.isArray(fsJson.shortcuts) && fsJson.shortcuts.some((s) => /^[A-Z]:$/.test(s.path)))

    const infoAfter = await (await fetch(`http://127.0.0.1:${port}/api/mcp-info`)).json()
    assert.ok(
      infoAfter.connectedAgents.includes('Claude Code'),
      `Expected Claude Code in connectedAgents, got ${JSON.stringify(infoAfter.connectedAgents)}`,
    )
    assert.ok(
      infoAfter.liveClients.some((c) => c.name === 'Claude Code' && c.active === true),
      'Expected active live client Claude Code',
    )
  } finally {
    proc.kill()
    await new Promise((r) => setTimeout(r, 200))
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('Native Windows 页间.exe local agent auto-discovery & one-click connect/disconnect (JSON + TOML)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yejian-agent-auto-'))
  const fakeHome = path.join(tmpDir, 'home')
  const fakeAppData = path.join(tmpDir, 'appdata')
  fs.mkdirSync(path.join(fakeHome, '.gemini', 'antigravity'), { recursive: true })
  fs.writeFileSync(
    path.join(fakeHome, '.gemini', 'antigravity', 'mcp_config.json'),
    JSON.stringify({ mcpServers: { existing: { command: 'echo', args: ['hi'] } } }, null, 2),
  )
  fs.mkdirSync(path.join(fakeHome, '.codex'), { recursive: true })
  fs.writeFileSync(
    path.join(fakeHome, '.codex', 'config.toml'),
    'model = "gpt-5"\n\n[desktop]\nlocale = "zh-CN"\n',
  )

  const port = 28695
  const proc = spawn(EXE_PATH, ['--server-only'], {
    env: {
      ...process.env,
      YEJIAN_DATA_DIR: path.join(tmpDir, 'data'),
      YEJIAN_DESKTOP_PORT: String(port),
      USERPROFILE: fakeHome,
      HOME: fakeHome,
      APPDATA: fakeAppData,
      LOCALAPPDATA: path.join(tmpDir, 'localappdata'),
    },
    stdio: 'ignore',
  })

  try {
    let ready = false
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/mcp-info`)
        if (r.ok) {
          ready = true
          break
        }
      } catch {
        await new Promise((r) => setTimeout(r, 150))
      }
    }
    assert.ok(ready)

    const info0 = await (await fetch(`http://127.0.0.1:${port}/api/mcp-info`)).json()
    const ag0 = info0.agents.find((a) => a.id === 'antigravity')
    const codex0 = info0.agents.find((a) => a.id === 'codex')
    assert.equal(ag0.detected, true)
    assert.equal(ag0.status, 'available')
    assert.equal(codex0.detected, true)
    assert.equal(codex0.status, 'available')

    // One-click connect Antigravity (JSON)
    const connAg = await (
      await fetch(`http://127.0.0.1:${port}/api/agents/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: 'antigravity' }),
      })
    ).json()
    assert.equal(connAg.ok, true)
    assert.equal(connAg.agent.status, 'connected')
    assert.ok(connAg.info.connectedAgents.includes('Antigravity'))

    const agJson = JSON.parse(fs.readFileSync(path.join(fakeHome, '.gemini', 'antigravity', 'mcp_config.json'), 'utf8'))
    assert.ok(agJson.mcpServers.existing, 'Must preserve existing servers')
    assert.ok(agJson.mcpServers['yejian-editor'])

    // One-click connect Codex (TOML)
    const connCodex = await (
      await fetch(`http://127.0.0.1:${port}/api/agents/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: 'codex' }),
      })
    ).json()
    assert.equal(connCodex.ok, true)
    assert.equal(connCodex.agent.status, 'connected')
    const tomlAfter = fs.readFileSync(path.join(fakeHome, '.codex', 'config.toml'), 'utf8')
    assert.ok(tomlAfter.includes('model = "gpt-5"'), 'Must preserve existing TOML')
    assert.ok(tomlAfter.includes('[mcp_servers.yejian-editor]'))

    // One-click disconnect both
    const discAg = await (
      await fetch(`http://127.0.0.1:${port}/api/agents/disconnect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: 'antigravity' }),
      })
    ).json()
    assert.equal(discAg.agent.status, 'available')

    const discCodex = await (
      await fetch(`http://127.0.0.1:${port}/api/agents/disconnect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: 'codex' }),
      })
    ).json()
    assert.equal(discCodex.agent.status, 'available')
    const tomlClean = fs.readFileSync(path.join(fakeHome, '.codex', 'config.toml'), 'utf8')
    assert.ok(!tomlClean.includes('[mcp_servers.yejian-editor]'))
    assert.ok(tomlClean.includes('model = "gpt-5"'))
  } finally {
    proc.kill()
    await new Promise((r) => setTimeout(r, 200))
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
