# 发布模板、组件和应用

在项目根目录操作。使用 Node.js 20+、Python 3.9+ 和 OpenSSH。发布命令里的 `yejian` 代表自己的 SSH 主机别名，也可用 `user@host` 并追加 `--key "私钥路径"`。服务器需有 Python 3、目录 `/var/www/yejian/releases` 的写入权限和 [Nginx 的 releases 路由](../server/nginx.conf)。首次连接先确认主机公钥指纹。

## 更新模板与组件

1. 在 [extra.json](../resources/extra.json) 中复制一个完整条目，修改唯一的 `id`、名称、分类、配色和示例文案。`sample` 的五项依次是文章标题、小标题、正文、引语、第二个小标题。`layout` 可选 0 至 4，`photo` 可用 coast.svg、hill.svg、dusk.svg。
2. 用 `h2`、`p`、`blockquote`、`hr` 指定标题、正文、引用和分隔线的内联样式。相同样式会在组件面板合并。字号用 em，行高用倍数。包内只放排版数据，新增组件类型或交互需更新 APK。
3. 要重新批量导入 [md-wechat](https://github.com/laogou717/md-wechat) 的 28 个主题，运行 `node scripts/import-themes.mjs`。导入脚本固定上游提交和文件摘要，重建 `catalog.js` 时保留许可。对应文案在 [samples.json](../resources/samples.json)。追加原创条目时可跳过导入。
4. 在 [线上素材清单](https://editer.660304.xyz/releases/resources.json) 查看版本。选择比线上和本地更大的整数，以下以第 2 版为例。

```powershell
node scripts/resources.mjs 2
python scripts/publish.py resources yejian
```

脚本校验格式和容量，将全量包和摘要写入 `dist/releases`。上传时先核对摘要并保存完整资源，再原子替换版本清单。上传中断后可重试第二条命令。修订已经发布的内容时，递增版本号再发。平板点「模板 → 刷新」即可加载，不用重新安装。

## 插画系列与独立写实素材热加载

从 0.4.1 起，素材包包含 [editions.js](../app/src/main/assets/editions.js) 中的系列清单。0.7.0 起共内置 14 套原创矢量插画系列（含红心向党、盛世华诞、中秋雅韵、端午安康、桃李春风、感恩母爱 6 套党建与节日专题）。

从 0.8.0 起，新增**独立高精度矢量（`.svg`）与高清图（`.webp`/`.png`）热加载通道**：把写实级专题素材放入 `resources/art/`，在 [editions.json](../resources/editions.json) 中通过 `emblemFile`、`sceneFile`、`coverFile` 引用后，执行 `node scripts/resources.mjs <版本>` 会自动按内容哈希输出至 `dist/releases/art/` 并写入 `assets` 清单；运行 `python scripts/publish.py resources ...` 时会自动差量校验上传到 `/var/www/yejian/releases/art/`。客户端自动差量下载、校验 SHA-256 并永久离线缓存至本地 `filesDir/art/`，后续新增任意写实专题均无需重装 APK。

## 更新 Android 应用

> **发布约束：**
> 1. **不要构建 Debug APK（`:app:assembleDebug`）**：本地验证、交付与发布一律直接构建已签名的 Release 包（`:app:assembleRelease`），避免产生或误分发 Debug 包。
> 2. **发版必须三端同步更新**：每次发版须同时完成 **GitHub Releases**、**官网展示页（`docs/` → GitHub Pages）** 以及 **自建 OTA 服务器（`https://editer.660304.xyz/releases/`）** 三处同步。界面有可见改动时，需同步更新 [docs/index.html](index.html)、[docs/scripts/main.js](scripts/main.js) 及受影响的 `docs/*.png` 截图；推送到自建 OTA 服务器后需核验 `https://editer.660304.xyz/releases/android.json` 与对应 `yejian-<code >.apk` 可正常访问（`publish.py` 已内置 SSH 瞬断自动重试）。

在 `app/build.gradle.kts` 递增 versionCode 并修改 versionName。应用发布签名已固化为独立永久密钥库，不再依赖构建环境的默认 `debug.keystore`：

- 密钥库位置：`~/.yejian/signing/yejian-release.jks`（PKCS12，别名 `yejian`，有效期至 `2056-11-28`）
- 签名配置：`~/.yejian/signing/keystore.properties`（也可在项目根目录放置 `keystore.properties` 或通过环境变量 `YEJIAN_STORE_FILE`、`YEJIAN_STORE_PASSWORD`、`YEJIAN_KEY_ALIAS`、`YEJIAN_KEY_PASSWORD` 指定）
- 固化证书指纹（SHA-256）：`6b9cee56a1d9f32bdd3f44cba5701bcda595d253accc33c502c3ed6169c07177`
- 构建 `release` 与执行打包脚本时会自动校验该证书指纹，防止误用其他签名导致已安装设备无法覆盖升级。请将 `~/.yejian/signing/` 下的密钥库与配置文件妥善离线备份，切勿提交到仓库或打入源码包。

```powershell
.\gradlew.bat :app:assembleRelease
node scripts/android-release.mjs "填写本次更新内容"
node scripts/github-release.mjs          # 发布到 GitHub Releases（附带 APK、SHA256SUMS.txt 与 android.json）
python scripts/publish.py android yejian # 同步到自建 OTA 服务供平板应用内更新
```

检查 [GitHub Releases](https://github.com/pengyuyan29/yejian/releases) 与 [应用清单](https://editer.660304.xyz/releases/android.json) 的版本号和摘要。应用校验包名、版本号、签名和 SHA-256 后交给系统安装器。发布目录与 GitHub 仓库均可公开访问，素材和更新说明只填写可公开的内容。

## GitHub Actions 自动化流程

- **GitHub Pages 展示站**（`.github/workflows/pages.yml`）：推送到 `main` 分支并改动 `docs/` 时，自动将展示页部署至 <https://pengyuyan29.github.io/yejian/>。展示页自动拉取 GitHub Releases 最新版本与 APK 直链。
- **持续集成 CI**（`.github/workflows/ci.yml`）：推送或提交 PR 时自动运行服务端单元测试、发布脚本语法检查以及 `:app:assembleDebug` 构建验证。
- **云端自动签名发版**（`.github/workflows/release.yml`）：在仓库 `Settings → Secrets and variables → Actions` 配置以下 4 个 Secret 后，推送 `v*` 标签（如 `git tag v0.5.1 && git push origin v0.5.1`）或在 Actions 页面手动触发即可自动构建校验并发布 GitHub Release：
  - `YEJIAN_STORE_FILE_B64`：`yejian-release.jks` 的 Base64 内容（PowerShell 可通过 `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\.yejian\signing\yejian-release.jks"))` 生成）
  - `YEJIAN_STORE_PASSWORD`：密钥库密码
  - `YEJIAN_KEY_ALIAS`：`yejian`
  - `YEJIAN_KEY_PASSWORD`：私钥密码
