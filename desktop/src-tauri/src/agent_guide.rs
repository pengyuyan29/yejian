pub const AGENT_GUIDE_MD: &str = r##"# 页间（Yejian）MCP Agent 使用与自制组件开发说明

本指南面向接入「页间」桌面端 MCP 服务的 AI Agent（Antigravity / Claude Code / Codex / Cursor / Claude Desktop / Cherry Studio 等），帮助 Agent 高质量完成公众号推文创作、排版美化，以及**自制组件与装饰的编写和导入**。

---

## 一、核心工作流（推荐顺序）

1. **查看已有内容与素材目录**
   - `list_articles`：查看本地文章库及当前打开的文章 ID。
   - `list_styles_and_templates`：查看全部 6 大基础组件、14 套专题插画系列（`bloom` / `ink` / `school` / `tide` / `lantern` / `space` / `orange` / `paper` / `party` / `national` / `midautumn` / `dragonboat` / `teacher` / `mother`）和 28+ 全文主题模板。
   - `list_custom_components`：查看用户组件库中已保存的自制组件与装饰。
2. **创建或编辑推文**
   - `create_article`：一次性传入 `title`、`theme` 和结构化 `blocks`（或 `markdown`），直接创建并实时同步到画布。
   - `add_block` / `update_block` / `delete_block` / `move_block`：精准增删改排任意组件。
   - `import_markdown`：将 Markdown 一键解析为独立排版组件。
   - `apply_template`：保留图文内容一键切换全套主题或插画皮肤。
3. **收尾排版与导出**
   - `quick_format`：执行中英文自动空格（pangu）、清理多余空行、自动重编号（跳过 hero 大标题）。
   - `export_article`：导出微信安全 HTML（`wechat_html`）、Markdown 或 JSON。

---

### 写入后检查上传限制

创建文章或导入 Markdown 时，连续且格式相同的普通正文会合为一个可编辑组件，段落间保留空行。返回的 `mergedParagraphs` 是合并次数。后续编辑请使用返回的组件 ID 或重新读取索引。

当写入结果以 `warning` 开头时，本次编辑已保存。请向用户说明超限项和建议，按原文章 ID 继续修改并用 `get_article` 复查，避免重复新建。调用端可读取 `draftReview.overLimit` 判断是否超限，或直接展示返回的第二段文本。正文与图片数量按排版估算，接近上限时只在 `issues` 中提示。

读写文章后检查 `draftReview.issues`。预估包含排版开销，每处图片链接预留 256 字符。接近 20,000 字符时，先精简重复的装饰和自制组件样式，保留原文、引用和图片。用 `get_article` 复查，交付前可在「文件 → 上传自检」检查实际排版。没有正文配图时，同步时另选封面。

## 二、自制组件与装饰编写规范（重点）

当用户说「帮我做一个自定义标题 / 提示卡片 / 节日角标 / 装饰分割线」时，请先调用 `import_custom_component` 保存到用户的自制组件库，并可通过 `insert_into_article: true` 直接插入到当前文章画布！

### 1. 微信公众号安全 HTML / SVG 约束（必须严格遵守）
- **全部样式必须使用内联 `style="..."`**：禁止 `<style>` 标签、外部 CSS、CSS 变量 `var(--x)` 和 `class` 依赖。
- **推荐使用 `<section>` 作为外层与块级容器**，`<span>` 用于行内徽章与文字。
- **绝对禁止**：`<script>`、`<iframe>`、`on*` 事件属性、`javascript:` 链接、`position: fixed`、外链字体。
- **SVG 装饰规范**：使用内联 `<svg width="100%" viewBox="0 0 W H" xmlns="http://www.w3.org/2000/svg" style="display:block;max-width:320px;margin:0 auto">...</svg>`，所有配色优先使用模板变量，不依赖外部图片。
- **移动端适配**：宽度使用 `100%` 或 `max-width`，避免写死超过 `360px` 的固定像素宽度。

### 2. 支持的动态模板变量
在 `html` 字段中可使用以下占位符，画布与导出时会自动替换：

| 变量 | 说明 | 画布交互 |
| --- | --- | --- |
| `{{text}}` | 主文字内容 | **支持用户在画布双击直接编辑文字** |
| `{{theme}}` | 当前文章的主题主色（如 `#2d5b94`） | 切换全文配色时自动联动 |
| `{{accent}}` | 组件强调色（可填 hex，留空则回退到 `{{theme}}`） | 独立点缀色 |
| `{{number}}` | 序号（如 `01`、`02`） | 适合编号标题 |
| `{{label}}` | 英文小标签或副标题（如 `NOTE` / `CHAPTER`） | 适合徽章和卡片眉标 |

> 提示：可以在颜色后直接拼接两位十六进制透明度（如 `{{theme}}14` 表示约 8% 浅底色、`{{theme}}38` 表示柔和边框色）。

### 3. `import_custom_component` 调用示例

```json
{
  "name": "渐变双线标题",
  "category": "title",
  "default_text": "在这里输入小节标题",
  "label": "PART",
  "accent": "#ff8253",
  "description": "左侧渐变竖条 + 英文眉标小节标题",
  "insert_into_article": true,
  "html": "<section style=\"margin:8px 0;padding:8px 14px;border-left:4px solid {{theme}};background:linear-gradient(90deg,{{theme}}14,transparent)\"><section style=\"font-size:11px;font-weight:700;letter-spacing:1.6px;color:{{accent}};margin-bottom:3px\">{{label}} {{number}}</section><section style=\"font-size:18px;font-weight:700;color:{{theme}};line-height:1.45\">{{text}}</section></section>"
}
```

### 4. JSON 文件导入格式（供用户通过「插入 → 自制组件 / 装饰」导入）
用户也可将以下 JSON 保存为 `.json` 文件，或直接把 SVG 文件从「插入 → 导入组件 / 装饰文件」导入：

```json
{
  "name": "数据亮点卡片",
  "category": "card",
  "label": "HIGHLIGHT",
  "accent": "#278477",
  "defaultText": "核心指标提升 42%，支持直接双击改字。",
  "description": "高辨识度数据/结论卡片",
  "html": "<section style=\"padding:16px 18px;border-radius:14px;background:{{theme}}0f;border:1px solid {{theme}}30\"><section style=\"font-size:11px;font-weight:700;letter-spacing:1.5px;color:{{accent}};margin-bottom:6px\">● {{label}}</section><section style=\"font-size:15px;line-height:1.8;color:#2c3440\">{{text}}</section></section>"
}
```

支持批量组件包格式：`{ "components": [ { ... }, { ... } ] }`。

---

## 三、常见问题排查
- **插入图片**：`add_block` 的 `image_path` 支持本地绝对路径（自动转 base64 嵌入）或内置示例图 `coast.svg` / `hill.svg` / `dusk.svg`。
- **实时同步**：桌面端运行时，所有 MCP 修改都会毫秒级同步刷新到当前画布，无需手动刷新。
- **后台托盘运行**：用户开启「首选项 → 关闭窗口收进系统托盘」后，关闭窗口不会中断 MCP 服务，Agent 可随时继续调用。
"##;

pub const USER_COPY_AGENT_PROMPT: &str = r#"请你先调用页间（yejian-editor）MCP 的 `get_agent_guide` 工具阅读「页间自制组件与装饰开发规范」，然后按规范为我设计并制作一个微信公众号可用的自制组件/装饰，直接调用 `import_custom_component`（并将 `insert_into_article` 设为 `true`）导入到我的页间组件库并插入当前画布。

我的需求是：
- 组件类型（标题 / 提示卡片 / 引用框 / SVG 装饰分割线）：
- 风格与配色（默认跟随文章主题色 {{theme}}）：
- 示例文字："#;
