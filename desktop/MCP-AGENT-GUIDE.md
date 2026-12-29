# 页间（Yejian）MCP Agent 使用与自制组件开发说明

本指南面向接入「页间」桌面端 MCP 服务的 AI Agent（Antigravity、Claude Code、Codex、Cursor、Claude Desktop、Windsurf、Cherry Studio 等），同样可通过 MCP 工具 `get_agent_guide` 或资源 `yejian://agent-guide` 在线读取。

## 一、快速接入

1. 打开「页间」桌面端，点击顶栏右侧 **`● MCP`** 按钮。
2. 在「本机 Agent」列表中找到你使用的 AI 客户端，点击 **`一键接入`**（重启对应 Agent 或刷新 MCP 列表即可生效）。
3. 接入成功后，顶栏与 MCP 面板会实时显示当前已接入或在线调用的 Agent 名称。

### 写入后检查上传限制

创建文章或导入 Markdown 时，连续且格式相同的普通正文会合为一个可编辑组件，段落间保留空行。返回的 `mergedParagraphs` 是合并次数。后续编辑请使用返回的组件 ID 或重新读取索引。

当写入结果以 `warning` 开头时，本次编辑已保存。请向用户说明超限项和建议，按原文章 ID 继续修改并用 `get_article` 复查，避免重复新建。调用端可读取 `draftReview.overLimit` 判断是否超限，或直接展示返回的第二段文本。正文与图片数量按排版估算，接近上限时只在 `issues` 中提示。

读写文章后检查 `draftReview.issues`。预估包含排版开销，每处图片链接预留 256 字符。接近 20,000 字符时，先精简重复的装饰和自制组件样式，保留原文、引用和图片。用 `get_article` 复查，交付前可在「文件 → 上传自检」检查实际排版。没有正文配图时，同步时另选封面。

## 二、全部 MCP 工具（19 项）

| 工具名 | 用途 |
| --- | --- |
| `get_agent_guide` | 获取完整 Agent 使用手册与自制组件/装饰开发规范 |
| `list_custom_components` | 列出用户已保存的自制组件与装饰 |
| `import_custom_component` | 创建/导入自制组件或装饰（可选 `insert_into_article: true` 直接插入当前画布） |
| `delete_custom_component` | 删除指定 ID 的自制组件 |
| `list_articles` | 列出文章库全部文章 |
| `get_article` | 读取指定/当前文章完整结构与统计信息 |
| `list_styles_and_templates` | 获取全部组件、配色、14 套插画系列与 28+ 全文主题模板 |
| `create_article` | 通过结构化 `blocks` 或 `markdown` 创建新推文 |
| `update_article_meta` | 修改标题或主题色 |
| `add_block` | 插入组件（支持 `custom_component_id` 或 `custom_html` 插入自制组件/装饰） |
| `update_block` | 修改指定组件内容、图片或样式 |
| `delete_block` | 删除组件 |
| `move_block` | 调整组件顺序 |
| `apply_template` | 保留图文内容一键换肤/套模板 |
| `import_markdown` | 将 Markdown 解析为独立组件 |
| `quick_format` | 一键排版（中英文空格、清理空行、自动重编号） |
| `export_article` | 导出微信 HTML / Markdown / JSON |
| `open_article` | 在编辑器中切换打开指定文章 |
| `delete_article` | 删除指定文章 |

## 三、MCP Resources 与 Prompts

- **Resources**：`yejian://articles`、`yejian://active-article`、`yejian://catalog`、`yejian://agent-guide`、`yejian://custom-components`
- **Prompts**：`create_custom_component`（自制微信安全组件/装饰引导）、`write_wechat_article`（微信公众号推文创作引导）

## 四、自制组件与装饰规范（WeChat 安全 HTML / SVG）

- 所有样式必须使用内联 `style="..."`，禁止 `<style>`、`class`、CSS 变量 `var(--x)`、`<script>`、`<iframe>` 及 `on*` 事件属性。
- 支持模板占位符：`{{text}}`（画布支持双击直接编辑）、`{{theme}}`（文章主题色）、`{{accent}}`（强调色）、`{{number}}`（编号）、`{{label}}`（英文眉标）。
- 支持 `{{theme}}14`、`{{theme}}38` 等 8 位 hex 透明度写法。
- 用户也可在桌面端通过 **「插入 → 自制组件 / 装饰…」** 或 **「插入 → 导入组件 / 装饰文件…」** 直接导入 `.json` / `.svg` / `.html` 文件。

### 单组件 JSON 示例

```json
{
  "name": "渐变双线标题",
  "category": "title",
  "label": "PART",
  "accent": "#ff8253",
  "defaultText": "在这里输入小节标题",
  "description": "左侧色条 + 英文眉标小节标题",
  "html": "<section style=\"margin:8px 0;padding:8px 14px;border-left:4px solid {{theme}};background:linear-gradient(90deg,{{theme}}14,transparent)\"><section style=\"font-size:11px;font-weight:700;letter-spacing:1.6px;color:{{accent}};margin-bottom:3px\">{{label}} {{number}}</section><section style=\"font-size:18px;font-weight:700;color:{{theme}};line-height:1.45\">{{text}}</section></section>"
}
```

批量组件包请使用 `{ "components": [ ... ] }`。
