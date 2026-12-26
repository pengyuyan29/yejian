# 页间桌面端（v1.2.0 · Tauri 2）

基于 **Tauri 2** 构建的 Windows 原生桌面软件，1:1 复刻 Android 平板版「页间」三栏界面与全部公众号排版功能。所有文章、首选项、自定义背景与更新缓存均保存在程序同级 `data/` 目录（便携存储，不占用 C 盘）。

## 核心特性

- **一体化融合顶栏**：隐藏 Windows 系统标题栏，顶栏菜单与右侧最小化 / 最大化 / 关闭窗口控制无缝融合，空白区支持原生拖拽与双击最大化。
- **首选项、6 款明暗皮肤与自定义背景**：在左上角「页间」Logo 菜单中打开 **「首选项…」**，支持浅色 / 深色 / 跟随系统切换，内置 **海雾琉璃、极简白、暖纸米白、午夜黑、深空曜石、松烟墨绿** 6 套皮肤，支持上传本地自定义背景图与纯色/渐变背景，并可调节背景模糊度、遮罩与液态玻璃通透度。
- **系统托盘后台驻留**：在「首选项…」中可设置点击关闭按钮时 **收进系统托盘**，保持 MCP 服务在后台持续运行，随时点击托盘图标唤回窗口或右键退出。
- **自制组件与装饰（含 AI Agent 引导与导入入口）**：
  - 在顶部 **「插入」菜单** 中直接提供「自制组件 / 装饰库…」「导入组件 / 装饰文件…（JSON / SVG / HTML）」「AI 自制组件引导…」入口。
  - MCP 内置 `get_agent_guide`、`list_custom_components`、`import_custom_component`、`delete_custom_component`（共 19 项工具 + 5 项资源 + 2 项提示词模板），详见 [MCP-AGENT-GUIDE.md](MCP-AGENT-GUIDE.md)。
- **本机 Agent 自动发现与一键 MCP 接入**：自动扫描 14 款常见本机 AI 客户端一键写入配置，顶栏与 MCP 面板实时显示当前接入的 Agent 名称，同时保留完整的 `stdio` / `Streamable HTTP` 手动接入指引。
- **GitHub 自动检查更新**：应用打开后自动查询 `pengyuyan29/yejian` GitHub Releases，发现新版本时支持在应用内下载安装包、核验 SHA-256 并覆盖升级（升级保留本机文章与连接设置）。

## 安装与运行

- **Windows 安装包（推荐）**：从 [GitHub Releases](https://github.com/pengyuyan29/yejian/releases) 下载 `Yejian-Desktop-1.2.0-Setup.exe`（本地输出位于 `desktop/dist/页间-安装包.exe`），默认安装至 `F:\Yejian`，可自选路径。
- **便携绿色版**：下载 `Yejian-Desktop-1.2.0-Portable.zip` 解压至任意常规目录即可双击 `页间.exe` 运行。

## 从源码构建

```powershell
node desktop/scripts/prepare-web-dist.mjs
$env:CARGO_TARGET_DIR = "$env:TEMP\yejian-tauri-target"
cd desktop\src-tauri
cargo build --release
```
