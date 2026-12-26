# 页间桌面端（v1.1.0 · Tauri 2）

基于 **Tauri 2** 构建的 Windows 原生桌面软件，1:1 复刻 Android 平板版「页间」三栏界面与全部公众号排版功能。支持无边框融合顶栏、本机 AI Agent 自动发现与一键 MCP 接入、实时显示当前已接入 Agent 名称，以及应用启动自动从 GitHub Releases 检查并拉取更新。所有文章与更新缓存均保存在程序同级 `data/` 目录（便携存储，不占用 C 盘）。

## 核心特性

- **一体化融合顶栏**：隐藏系统标题栏，顶栏菜单与右侧最小化 / 最大化 / 关闭窗口控制无缝融合，空白区支持原生拖拽与双击最大化。
- **本机 Agent 自动发现与一键接入**：自动扫描 Antigravity、Claude Code、Codex、Claude Desktop、Cursor、Windsurf、Gemini CLI、VS Code、Cline、Roo Code、Trae、Kiro、OpenCode、Cherry Studio，支持一键写入配置、路径变更更新与断开，同时保留完整的 `stdio` / `Streamable HTTP` 手动接入指引。
- **实时显示当前接入 Agent**：顶栏与 MCP 面板实时展示当前已配置及在线连接的 Agent 名称（通过 MCP `initialize` `clientInfo` 自动识别），调用记录逐条标注来源 Agent。
- **GitHub 自动检查更新**：应用打开后自动查询 `pengyuyan29/yejian` GitHub Releases，发现新版本时弹出更新弹窗，支持在应用内下载安装包、核验 SHA-256 并覆盖升级（升级保留本机文章与连接设置）。

## 安装与运行

- **Windows 安装包（推荐）**：从 [GitHub Releases](https://github.com/pengyuyan29/yejian/releases) 下载 `Yejian-Desktop-1.1.0-Setup.exe`（本地输出位于 `desktop/dist/页间-安装包.exe`），默认安装至 `F:\Yejian`，可自选路径。
- **便携绿色版**：下载 `Yejian-Desktop-1.1.0-Portable.zip` 解压至任意常规目录即可双击 `页间.exe` 运行。

## 手动 MCP 接入配置

点击软件顶栏右侧 **`● MCP`** 按钮可自动扫描并一键接入，也可手动复制以下配置：

### stdio 模式

```json
{
  "mcpServers": {
    "yejian-editor": {
      "command": "F:\\Yejian\\页间.exe",
      "args": ["--mcp"]
    }
  }
}
```

### Streamable HTTP 模式（软件运行时）

```json
{
  "mcpServers": {
    "yejian-editor": {
      "url": "http://127.0.0.1:28491/mcp"
    }
  }
}
```

## 从源码构建

```powershell
node desktop/scripts/prepare-web-dist.mjs
$env:CARGO_TARGET_DIR = "$env:TEMP\yejian-tauri-target"
cd desktop\src-tauri
cargo build --release
```
