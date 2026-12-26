#!/usr/bin/env node
/**
 * 通过真实 MCP stdio 客户端生成介绍页间（Android 平板 + 桌面端 + MCP）的推文，
 * 写入本地文章库（~/.yejian-desktop/）并设为当前打开文章。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DESKTOP_DIR = path.resolve(__dirname, '..')
const SHOWCASE_DIR = path.join(DESKTOP_DIR, 'showcase')
const OPT_DIR = path.join(SHOWCASE_DIR, 'opt')

const { Client } = await import(
  pathToFileURL(path.join(DESKTOP_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js')).href
)
const { StdioClientTransport } = await import(
  pathToFileURL(path.join(DESKTOP_DIR, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js')).href
)

function parseResult(res) {
  if (res.isError) throw new Error(res.content?.[0]?.text || 'MCP tool error')
  return JSON.parse(res.content?.[0]?.text || '{}')
}

function optimizeScreenshots() {
  fs.mkdirSync(OPT_DIR, { recursive: true })
  const py = `
from pathlib import Path
from PIL import Image
src = Path(${JSON.stringify(SHOWCASE_DIR)})
dst = Path(${JSON.stringify(OPT_DIR)})
dst.mkdir(parents=True, exist_ok=True)
for p in src.glob("*.png"):
    if p.name.startswith("verify-"):
        continue
    im = Image.open(p).convert("RGB")
    if im.width > 1440:
        h = round(im.height * 1440 / im.width)
        im = im.resize((1440, h), Image.Resampling.LANCZOS)
    im.save(dst / (p.stem + ".jpg"), "JPEG", quality=90, optimize=True)
`
  try {
    execFileSync('python', ['-c', py], { stdio: 'inherit' })
    return true
  } catch {
    return false
  }
}

function imgPath(stem, useOpt) {
  const optFile = path.join(OPT_DIR, `${stem}.jpg`)
  if (useOpt && fs.existsSync(optFile)) return optFile
  return path.join(SHOWCASE_DIR, `${stem}.png`)
}

async function main() {
  const useOpt = optimizeScreenshots()
  const exePath = process.env.YEJIAN_EXE_PATH || path.join(DESKTOP_DIR, 'dist', '页间.exe')
  const useNative = fs.existsSync(exePath)

  const transport = new StdioClientTransport({
    command: useNative ? exePath : process.execPath,
    args: useNative ? ['--mcp'] : [path.join(DESKTOP_DIR, 'mcp', 'server.mjs')],
    env: { ...process.env },
  })
  const client = new Client({ name: 'yejian-showcase-generator', version: '1.0.0' })
  await client.connect(transport)

  try {
    const tools = await client.listTools()
    console.log(`[MCP] 已连接，可用工具 ${tools.tools.length} 项`)
    await client.callTool({ name: 'list_styles_and_templates', arguments: {} })

    // 清理旧的演示推文，只保留本次最新生成的一篇
    const existing = parseResult(await client.callTool({ name: 'list_articles', arguments: {} }))
    for (const a of existing.articles || []) {
      if (a.title && a.title.startsWith('页间：')) {
        await client.callTool({ name: 'delete_article', arguments: { article_id: a.id } })
      }
    }

    const created = parseResult(
      await client.callTool({
        name: 'create_article',
        arguments: {
          title: '页间：Android 平板与桌面端公众号编辑器，支持 MCP',
          theme: '#2d5b94',
          set_active: true,
          blocks: [
            {
              kind: 'title',
              art_motif: 'tide',
              art_type: 'hero',
              text: '页间图文编辑器',
              label: 'YEJIAN',
              size: 23,
            },
            {
              kind: 'text',
              variant: 0,
              text: '页间是一款本机离线运行的公众号图文编辑器。最初面向 Android 平板设计，现在提供与平板端界面和功能一致的 Windows 桌面端，并加入 MCP 服务，让 AI 可以直接建稿、插图、排版并实时同步到画布。',
              size: 15,
              leading: 1.9,
            },
            {
              kind: 'quote',
              art_motif: 'tide',
              art_type: 'quote',
              text: '文字、图片、插画、版式与 AI 都在同一张画布上完成，不必反复复制粘贴。',
            },

            {
              kind: 'title',
              art_motif: 'tide',
              art_type: 'badge',
              number: '01',
              text: '桌面端工作台',
            },
            {
              kind: 'text',
              variant: 0,
              text: '桌面端完整复刻平板端的三栏工作台与顶部菜单栏：左侧选组件与模板，中间画布双击改字换图，右侧调节字号、行距、配色与组件布局，右下角显示保存状态与字数。顶栏右侧新增 MCP 入口，可查看连接配置与实时调用记录。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('desktop-workbench', useOpt),
              text: '桌面端三栏界面：左侧组件库、中间编辑画布、右侧样式栏，顶栏右侧提供 MCP 入口',
              radius: 10,
              width: 100,
            },
            {
              kind: 'text',
              variant: 0,
              text: '插入图片或导入 Markdown 时，窗口内直接弹出文件选择器，可浏览电脑桌面、下载、文档与图片目录并预览文件规格；画布组件支持右键菜单，可执行表格增删行列、格式刷以及一键应用样式到全文同类组件。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('desktop-finder', useOpt),
              text: '窗口内文件选择器：直接浏览本地目录、预览图片并选择通栏、圆角、相框或图注样式',
              radius: 10,
              width: 100,
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('desktop-table-context', useOpt),
              text: '原生可编辑表格与右键菜单：双击单元格直接改字，右键可格式刷或同步全文同类样式',
              radius: 10,
              width: 100,
            },

            { kind: 'line', art_motif: 'tide', art_type: 'scene' },

            {
              kind: 'title',
              art_motif: 'tide',
              art_type: 'badge',
              number: '02',
              text: 'Android 平板端',
            },
            {
              kind: 'text',
              variant: 0,
              text: 'Android 平板端（v0.9.4）同样离线存于本地 IndexedDB，无网时可正常写作与换图。横屏展开三栏工作台，支持外接键鼠与手写笔悬停反馈、长按唤出快捷菜单，并可在窗口内直接浏览平板相册与本机文件。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('android-tablet-v094', useOpt),
              text: 'Android 平板 v0.9.4 横屏界面：完整顶栏菜单、一键排版入口与画布悬停边框',
              radius: 10,
              width: 100,
            },
            {
              kind: 'text',
              variant: 0,
              text: '竖屏或分屏宽度小于 960px 时，左右侧栏自动收进底部工具栏（正文 / 组件与模板 / 样式调整），留出更大的阅读与书写区域。写完后可用 Keystore 加密保存的连接码直连微信草稿箱。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('android-tablet-portrait', useOpt),
              text: 'Android 平板竖屏自适应：侧栏自动收口至底部工具条，方便单手操作',
              radius: 10,
              width: 85,
            },

            { kind: 'line', art_motif: 'ink', art_type: 'scene' },

            {
              kind: 'title',
              art_motif: 'tide',
              art_type: 'badge',
              number: '03',
              text: '插画、一键排版、Markdown 与调色',
            },
            {
              kind: 'text',
              variant: 4,
              text: '双端共用同一排版引擎：内置 14 套插画系列（112 款组件）与 28 套主题皮肤，支持写实插画素材热更新、一键混搭洗版、离线 Markdown 转换与 2D 调色盘。',
            },
            {
              kind: 'text',
              variant: 0,
              text: '插画组件馆涵盖春日花信、青山入画、校园手帐、蓝色海岸、星际实验室，以及红心向党、盛世华诞、中秋雅韵、端午安康、桃李春风、感恩母爱等 14 个系列。所有标题、编号和小标签都可双击修改，新专题插画可通过资源包热更新加载，无需重装应用。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('android-art-shop', useOpt),
              text: '插画组件馆：按类型与系列筛选 112 款插画组件，支持插入或一键替换当前组件',
              radius: 10,
              width: 100,
            },
            {
              kind: 'text',
              variant: 0,
              text: '顶栏「一键排版」支持套用预设，也支持对底色、标题、正文、图片、引用、分隔线与表格逐项下拉混搭，同时自动处理中英文空格、清理多余空行、重新编号，并将连续正文段落合并为一个完整的正文框。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('android-quick-format', useOpt),
              text: '快速排版窗口：预设套用或逐项混搭，支持中英文自动空格与章节重编号',
              radius: 10,
              width: 100,
            },
            {
              kind: 'text',
              variant: 0,
              text: 'Markdown 自动排版支持打开 .md/.txt 文件或直接粘贴原文，左右双栏实时预览转换效果并可套用插画系列；配色内置经典精选、马卡龙、莫兰迪、东方国风、清新活力与常用色六组色系，配合 2D 调色盘自由取色。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('android-markdown', useOpt),
              text: 'Markdown 双栏排版：本机离线解析标题、列表、引用与代码，一键生成可继续编辑的组件',
              radius: 10,
              width: 100,
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('android-color-studio', useOpt),
              text: '2D 调色盘与六套色系：可设为全文主色或单块文字强调色，并收藏为常用色',
              radius: 10,
              width: 100,
            },

            { kind: 'line', art_motif: 'space', art_type: 'scene' },

            {
              kind: 'title',
              art_motif: 'tide',
              art_type: 'badge',
              number: '04',
              text: 'MCP 服务',
            },
            {
              kind: 'text',
              variant: 0,
              text: '桌面端内置标准 MCP 服务，同时支持 stdio（页间.exe --mcp）和 Streamable HTTP（http://127.0.0.1:28491/mcp）两种连接方式，提供 15 项工具与 3 类资源，适配 Claude Desktop、Cursor、Cherry Studio、Antigravity 等 AI 客户端。',
            },
            {
              kind: 'text',
              variant: 4,
              text: '这篇推文即由 AI 调用页间 MCP 工具链自动创建、插入双端最新截图并执行一键排版生成。桌面端打开时画布会实时刷新，关闭时调用也会写入本地文章库，下次启动自动显示。',
            },
            {
              kind: 'image',
              variant: 3,
              image_path: imgPath('desktop-mcp-panel', useOpt),
              text: 'MCP 服务面板：一键复制 stdio 与 HTTP 配置，查看 15 项工具与实时 AI 调用记录',
              radius: 10,
              width: 100,
            },
          ],
        },
      }),
    )

    await client.callTool({
      name: 'add_block',
      arguments: {
        article_id: created.id,
        block: {
          kind: 'title',
          art_motif: 'tide',
          art_type: 'badge',
          number: '05',
          text: '双端功能对比',
        },
      },
    })

    await client.callTool({
      name: 'add_block',
      arguments: {
        article_id: created.id,
        block: {
          kind: 'table',
          variant: 0,
          size: 13,
          rows: [
            ['模块', 'Android 平板端 (v0.9.4)', 'Windows 桌面端 (v1.0.0)'],
            ['工作台', '横屏三栏 + 竖屏底部工具栏', '三栏工作台 + 顶栏 MCP 入口'],
            ['交互', '双击编辑 / 悬停边框 / 长按菜单', '键鼠快捷键 / 全局右键菜单'],
            ['模板与插画', '14 套插画 (112 款) + 28 套皮肤 + 热更新', '同一排版引擎，支持一键混搭'],
            ['文件选择', '窗口内浏览平板相册与内部存储', '窗口内浏览电脑本地目录'],
            ['MCP 服务', '—', '内置 15 项工具 (stdio + HTTP 实时同步)'],
            ['导出与同步', 'Keystore 加密直连微信草稿箱', '加密直连微信草稿箱 / HTML / MD 导出'],
          ],
        },
      },
    })

    await client.callTool({
      name: 'add_block',
      arguments: {
        article_id: created.id,
        block: {
          kind: 'quote',
          art_motif: 'tide',
          art_type: 'quote',
          text: '平板随身写稿，桌面配合 AI 快速排版，页间让公众号编辑更省心。',
        },
      },
    })

    await client.callTool({
      name: 'add_block',
      arguments: {
        article_id: created.id,
        block: {
          kind: 'line',
          art_motif: 'tide',
          art_type: 'end',
          label: 'END',
        },
      },
    })

    const formatted = parseResult(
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

    await client.callTool({ name: 'open_article', arguments: { article_id: created.id } })
    await client.callTool({
      name: 'export_article',
      arguments: { article_id: created.id, format: 'wechat_html', output_path: path.join(SHOWCASE_DIR, 'showcase-article.wechat.html') },
    })
    await client.callTool({
      name: 'export_article',
      arguments: { article_id: created.id, format: 'markdown', output_path: path.join(SHOWCASE_DIR, 'showcase-article.md') },
    })

    console.log(`[MCP] 完成: id=${created.id}, ${formatted.stats.words} 字, ${formatted.stats.blocks} 个组件, ${formatted.stats.images} 张截图`)
  } finally {
    await client.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
