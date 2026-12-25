# 页间 · Android 平板图文编辑器

> 在线展示站：<https://pengyuyan29.github.io/yejian/> · 安装包下载：[GitHub Releases](https://github.com/pengyuyan29/yejian/releases/latest) · 发布说明：[docs/releases.md](docs/releases.md)

页间在本机编辑公众号文章。横屏时左侧选组件或模板，中间直接修改图文，右侧调整配色和布局。宽度小于 960 CSS 像素时，两个侧栏收进底部工具条。

![页间平板编辑界面](docs/pad.png)

## 开始排版

1. 首次启动会打开「海岸来信」。单击选中组件，双击标题或正文会在点击处进入编辑并唤起键盘，双击图片可从设备中换图。顶部加号新建空白文章。
2. 点选画布中的组件，再点左侧样式，在该组件下方插入新内容。右侧「当前样式」可修改选中组件的样式。
3. 使用右侧控件调节当前样式（自适应上拉/下拉菜单）、全文配色、单块文字强调色、字号、字距、行距、对齐方式和段后距。组件支持上移、下移、复制、格式刷和删除。
4. 顶部采用 macOS 风格通栏菜单栏（`页间 / 文件 / 编辑 / 排版` + 撤销重做 + 预览 + 同步公众号）：「文件」管理新建、文章库、Markdown 导入与导出；「编辑」提供插入正文、查找与替换（`Ctrl+F`）和格式刷；「排版」集成一键排版洗版、大纲与字数统计、插画组件馆与一键复制富文本。正文右下角独立悬浮液态玻璃胶囊实时显示保存状态与字数，点击直达大纲。
5. 点模板预览全文，选择「套用到本文」保留图文并换肤，或选「新建文章」另存新稿。文章库以卡片展示封面、摘要和修改时间，支持搜索标题和正文以及复制文章副本。
6. 顶部水滴图标打开「外观与设置」，带实时玻璃预览条可调节不透明度与模糊强度。「预览」按手机宽度显示正文并支持一键复制排版与导出 Markdown。微信可能调整样式，发送前请核对微信预览。
7. 支持 `Ctrl+Z`、`Ctrl+Y`、`Ctrl+S`、`Ctrl+F`。草稿与所选图片保存在应用的本地 IndexedDB 中。卸载或清除应用数据会移除本地文章。

## 正文与 Markdown

点选任意组件，点顶部「插入正文」即可在下方继续写。窄屏用底部「正文」，在文末用「添加正文」。正文里按回车从光标处拆出下一段，外接键盘 Shift+Enter 只换行。右侧「全文配色」可选 18 种颜色。

点「MD」打开 UTF-8 编码的 .md、.markdown 或 .txt 文件，或在输入框粘贴原文。向正在编辑的正文粘贴带 Markdown 标记的内容，也会自动打开预览。选择清爽、杂志或插画系列后，点「插入本文」或「新建文章」。已有的纯文本 Markdown 段落可选中后点「MD → 排版本段」。

首行一级标题优先填入空文章标题。标题、正文、列表、引语、分隔线和代码会转成独立组件。表格按行排版，外部图片保留为文字占位，按需插入本机照片。解析在设备端完成。

![Markdown 自动排版](docs/markdown.png)

## 插画组件馆

在「组件」中点「插画组件馆」，可按类型和系列筛选。点卡片或「插入」把样式放在选中块下方，点「替换」给同类组件换装。双击修改标题、引语、小标签和编号，双击照片从相册换图。双栏文字和双图布局请保留原布局，使用「插入」另加图文卡。

「模板 → 插画」可预览整套效果，选择新建或套用到当前文章。随稿保存插画的样式和用色。微信同步时将装饰插画转成 JPEG，相同图片仅上传一次，正文仍可编辑。

![插画组件馆](docs/art-shop.png)

![插画分隔线](docs/art-dividers.png)

## 获取新模板和应用更新

首次从 0.2.0 升级时，直接覆盖安装同签名 APK，保留本机文章。此后启动时自动检查两类更新。

- 模板与组件共用一个素材包。打开「模板」或「组件」点「刷新」也能立即检查。应用校验并缓存新包，断网时沿用本地版本。旧稿保留原样式，需要换版时手动套用。
- 应用有新版时点「下载并安装」，按系统提示授权并确认更新。也可从顶部水滴图标打开「外观与设置 → 检查应用更新」进入。
- 维护者可按[发布说明](docs/releases.md)增加模板和组件样式，单独发布素材包。

![模板库](docs/templates.png)

![文章库卡片](docs/articles.png)

## 同步到个人订阅号

先按 [服务端安装说明](server/README.md) 在 Linux 上配置微信 AppID、AppSecret、API IP 白名单和 HTTPS。默认服务地址是 `https://editer.660304.xyz`。自建其他域名时，修改 DraftClient.kt、Updates.kt、draft.js 及 Nginx 与部署脚本的域名设置并重新构建。

首次使用「同步公众号」时，填写服务端生成的平板连接码，点「测试连接并保存」。页面会显示公众号 AppID 尾号和草稿数，连接码用 Android Keystore 中的密钥加密保存。选择正文图片或相册图片作封面，按需填写作者和摘要，点「创建微信草稿」。成功后会显示微信返回的草稿编号。请在微信草稿箱核对排版，确认后手动发布。

「连接设置」中保留旧版网页写入入口供测试。使用官方接口同步时无需打开微信网页。文章的标题、图片、署名和正文会通过 HTTPS 传给自己的同步服务。服务器只保存请求摘要和草稿回执，封面作为永久素材上传。

![平板连接设置](docs/connection.png)

## 构建与测试

Android Studio 打开项目根目录，使用 JDK 17 或 21、Android SDK 36 和 Build Tools 36.0.0。应用最低系统为 Android 8.0，建议更新 Android System WebView。构建机的 SDK 路径可通过 Android Studio 生成的 local.properties 配置。

```powershell
.\gradlew.bat :app:assembleRelease
```

不要构建 Debug 包；已签名的发布版生成在 `app/build/outputs/apk/release/app-release.apk`，永久签名校验与上传发布流程见 [docs/releases.md](docs/releases.md)。

安装 Node.js 20+、Python、Playwright 和 Chrome 后，在项目根目录运行下列测试。测试使用本地页面模拟微信编辑器，不登录公众号。

```powershell
python -m pip install playwright
node --test tests/server.test.mjs
python tests/editor.py
python tests/art.py
python tests/markdown.py
```

## 代码结构

- `app/src/main/java/studio/yejian/pad/MainActivity.kt` 管理独立的本地编辑器与微信页面、系统图片选择器和图文传输。
- `app/src/main/assets/design.js` 定义 6 类组件、基础模板和内联样式导出。
- `library.js`、`catalog.js` 和 `hot.js` 管理扩展主题、模板预览和素材热更新。`touch.js` 负责选中与双击编辑。
- `app/src/main/assets/app.js` 和 `events.js` 负责编辑交互、历史记录、本地存储和图片处理。
- `app/src/main/assets/style.css` 和 `mist.svg` 定义平板布局、玻璃效果与背景。
- `app/src/main/assets/wechat.js` 检查空白图文、导入图片并调用微信编辑器。

## 许可

应用代码与原创插图采用 MIT 许可。扩展主题改编自 [md-wechat](https://github.com/laogou717/md-wechat/tree/8a21962efdc44b83d1673e557a52cf963c72b669)，原 MIT 许可保存在 `catalog.js`，可在水滴菜单「主题来源与许可」查看。Markdown 使用 Marked 15.0.12，随包附带[许可文件](app/src/main/assets/marked-license.md)。Gradle Wrapper 采用 Apache License 2.0。
