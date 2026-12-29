# 页间（Yejian）· Windows 桌面端 & Android 平板公众号编辑器

> 在线官网：<https://pengyuyan29.github.io/yejian/> · 安装包下载：[GitHub Releases](https://github.com/pengyuyan29/yejian/releases) · MCP Agent 指南：[desktop/MCP-AGENT-GUIDE.md](desktop/MCP-AGENT-GUIDE.md)

**页间** 是一款本地优先、全量内置模板与 14 套原创/专题插画的微信公众号图文编辑器，现同时提供 **Windows 原生桌面端（Tauri 2 · 支持 MCP）** 与 **Android 平板端**。

**零私有服务器依赖**：软件开箱即用、全量离线运行；模板与组件支持从本 GitHub 仓库热更新拉取；应用版本支持从 GitHub Releases 自动检查与下载更新；如需「一键同步到微信公众号草稿箱」，只需按本文下方教程在自己的 Linux 服务器 3 分钟部署开源同步服务并在软件「首选项」中填入地址即可。

![页间 Windows 桌面端浅色工作台](docs/desktop-light.png)

![页间 Windows 桌面端午夜黑皮肤](docs/desktop-midnight.png)

---

双端支持「文件 → 上传自检」，可查看正文含排版的预计字符数、图片数与修改建议。同步时相邻同样式正文共用格式。桌面端 MCP 新建文章或导入 Markdown 会自动合并连续的同样式普通段落，读写后返回 `draftReview`。写入超限时，调用端会在工具回复开头收到 `warning` 和处理建议。

## 一、Windows 桌面端核心能力（v1.7.2）

- **一体化融合窄标题栏**：隐藏 Windows 原生标题栏，顶栏菜单与右侧最小化 / 最大化 / 关闭窗口控制无缝融合，空白区支持原生拖拽与双击最大化。
- **首选项、6 套明暗皮肤与自定义背景**：点击左上角 **「页间 → 首选项…」** 可切换 `浅色 / 深色 / 跟随系统`，内置 **海雾琉璃、极简白、暖纸米白、午夜黑、深空曜石、松烟墨绿** 6 套皮肤，支持上传本地背景图、调节模糊度/遮罩与液态玻璃通透度。
- **系统托盘驻留**：在「首选项…」开启 **关闭窗口时收进系统托盘** 后，点关闭按钮可隐藏至托盘并保持后台 MCP 服务运行，点击托盘图标随时唤回。
- **本机 AI Agent 自动发现与一键 MCP 接入**：
  - 点击顶栏 **`● MCP`** 自动发现本机已安装的 Antigravity、Claude Code、Codex、Claude Desktop、Cursor、Windsurf、Gemini CLI、VS Code、Cline、Roo Code、Trae、Kiro、OpenCode、Cherry Studio，支持一键无损写入配置、更新路径与断开，并保留完整的 `stdio` / `Streamable HTTP` 手动配置指引。
  - 顶栏与 MCP 面板实时展示当前在线或已配置的 Agent 名称，调用日志同步标注来源 Agent。
- **自制组件与装饰（MCP + 「插入」菜单）**：
  - 顶部 **「插入」菜单** 提供「自制组件 / 装饰库…」「导入组件 / 装饰文件…（`.json` / `.svg` / `.html`）」「AI 自制组件引导…」。
  - MCP 内置 **19 项工具 + 5 项资源 + 2 项提示词模板**（含 `get_agent_guide`、`import_custom_component` 等），详见 [desktop/MCP-AGENT-GUIDE.md](desktop/MCP-AGENT-GUIDE.md)。
- **全量内置素材 + GitHub 热更新 + 零 C 盘缓存**：
  - 已完整内置全部模板、组件与 14 套写实/矢量插画；支持从本仓库 [`packs/`](packs/) 目录热更新拉取新模板与插画（自动校验 SHA-256）。
  - 所有文章、首选项、自定义背景、更新安装包与 WebView2 缓存均保存在程序同级 `data/` 目录，**不写入 C 盘**。

---

## 二、Android 平板端能力（v1.0.1）

![页间 Android 平板编辑界面](docs/pad.png)

- 轻点选中组件，左侧蓝线标记当前位置。双击文字或点底栏「编辑正文」开始输入。移动、复制、格式刷、删除和保存状态集中在画布下方。
- 宽度小于 960 px 时，点底栏「组件」或「样式」打开侧栏。支持右键和长按菜单、可编辑表格、统一文件选择器、Markdown 离线解析与 14 套主题插画。
- 安装包采用独立永久发布签名（SHA-256：`6b9cee56a1d9f32bdd3f44cba5701bcda595d253accc33c502c3ed6169c07177`），覆盖升级保留本地文章。

---

## 三、自建公众号一键导入服务器部署指南

页间桌面端已彻底切断任何作者私有服务器依赖。若你需要使用 **「一键同步到微信公众号草稿箱」**，可按以下步骤将本仓库 [`server/`](server/) 目录独立部署到你自己的 Linux 服务器（纯 Node.js 20+，**零 npm 依赖**，仅保存请求摘要与草稿回执，微信 `AppSecret` 永远只留在你的服务器 `/etc/yejian/sync.env`）。

### 1. 部署前准备
1. **一台具备固定公网 IP 的 Linux 服务器**（Ubuntu / Debian / CentOS / Rocky 均可），以及一个已将 A 记录解析到该 IP 的域名（例如 `sync.example.com`），开放 `80` 和 `443` 端口。
2. **在微信公众平台配置白名单与密钥**：
   - 登录 [微信公众平台](https://mp.weixin.qq.com/) → **设置与开发 → 开发接口管理 → 基本配置**。
   - 获取 **开发者 ID (AppID)** 与 **开发者密码 (AppSecret)**。
   - 将你的服务器 **公网出口 IP** 添加至 **IP 白名单**（否则调用微信接口会返回 `40164`）。
3. **安装基础环境**：确认服务器已安装 `node`（v20+）、`nginx`、`certbot`、`openssl` 与 `systemd`。

### 2. 一键部署命令

```bash
git clone https://github.com/pengyuyan29/yejian.git
cd yejian/server

# 1) 安装无依赖 Node.js 同步服务到 /opt/yejian 并注册 systemd（仅监听 127.0.0.1:18743）
sudo bash install.sh

# 2) 自动申请 Let's Encrypt HTTPS 证书并配置 Nginx 反代（请替换为你自己的域名）
sudo bash https.sh sync.example.com

# 3) 交互式填入 AppID 与 AppSecret，并生成客户端连接码
sudo /opt/yejian/configure.sh

# 4) 验证健康检查（返回 {"ok":true,"configured":true} 即部署成功）
curl -fsS https://sync.example.com/healthz
```

> 若服务器已有其他 Nginx 站点或反代（如 Caddy / 宝塔 / 1Panel），可跳过 `https.sh`，直接参考 [`server/nginx.conf`](server/nginx.conf) 配置反向代理到 `http://127.0.0.1:18743`，务必保留 `Authorization` 请求头、`client_max_body_size 16m` 与 `proxy_read_timeout 300s`。

常用运维命令：
- 查看已生成的连接码：`sudo /opt/yejian/configure.sh show`
- 更换/吊销旧连接码：`sudo /opt/yejian/configure.sh replace`
- 查看服务状态：`sudo systemctl status yejian --no-pager`

### 3. 在页间客户端填入配置
1. 打开页间桌面端，进入左上角 **「页间 → 首选项… → 公众号一键导入」**（或直接点顶栏最右侧 **同步图标**）。
2. 填入你的 **自建同步服务器地址**（如 `https://sync.example.com`）并点击 **「保存地址」**（存于 `data/preferences.json`，后续升级自动保留）。
3. 点击 **「连接码与测试」**，填入上一步 `configure.sh` 生成的连接码并点击 **「测试连接并保存」**。
4. 看到公众号 AppID 尾号与现有草稿数后，即可一键选择封面、填写作者摘要并创建微信官方草稿（仅写入草稿箱，不会自动发布）。

### 4. 常见错误码排查
- **`401`**：客户端连接码与服务器不匹配，在服务器执行 `sudo /opt/yejian/configure.sh show` 核对。
- **微信 `40164`**：服务器公网出口 IP 未添加到微信公众平台「开发接口管理 → IP 白名单」。
- **微信 `48001`**：当前公众号类型或接口权限不支持草稿箱/素材 API。

更多服务端细节见 [`server/README.md`](server/README.md)。

---

## 四、通过 GitHub 仓库热更新模板与组件

桌面端默认内置全量模板与 14 套插画，并从本仓库 [`packs/`](packs/) 目录自动拉取增量更新（优先 `raw.githubusercontent.com`，自动回退 `cdn.jsdelivr.net` 镜像并校验 SHA-256）：

1. 修改 `resources/extra.json`、`resources/editions.json` 或新增素材到 `resources/art/`。
2. 生成新版本素材包（如版本 `6`）：
   ```powershell
   node scripts/resources.mjs 6
   ```
3. 将 `dist/releases/resources.json`、`dist/releases/library-6.json` 与 `dist/releases/art/*` 同步复制到仓库根目录 `packs/` 并推送到 `main` 分支。
4. 客户端点击「模板 → 刷新」或「首选项 → 从 GitHub 刷新」即可免重装加载最新模板与插画。

---

## 五、从源码构建与测试

### Windows 桌面端（Tauri 2）

```powershell
node desktop/scripts/prepare-web-dist.mjs
$env:CARGO_TARGET_DIR = "$env:TEMP\yejian-tauri-target"
cd desktop\src-tauri
cargo build --release
```

### Android 平板端（仅 Release）

```powershell
.\gradlew.bat :app:assembleRelease
```

### 自动化测试

```powershell
node --test tests/server.test.mjs tests/desktop-mcp.test.mjs tests/native-exe-mcp.test.mjs
python tests/tablet.py
```

---

## 六、许可

应用代码与原创插图采用 MIT 许可；扩展主题改编自 [md-wechat](https://github.com/laogou717/md-wechat)（MIT）；Markdown 解析基于 Marked（MIT）。
