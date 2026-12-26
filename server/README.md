# 页间公众号草稿箱自建同步服务

页间不依赖任何作者私有服务器。如需使用「一键同步到微信公众号草稿箱」，你可以在自己的 Linux 服务器上 3 分钟独立部署本服务。

服务进程仅监听本机 `127.0.0.1:18743`，由 Nginx 提供 HTTPS。微信 AppID 与 AppSecret 仅保存在你的服务器 `/etc/yejian/sync.env` 中，页间客户端只保存你的服务器地址与一个可随时重置的加密连接码。

## 一、准备条件

1. **一台带公网固定 IP 的 Linux 服务器**（Ubuntu / Debian / CentOS / Rocky 均可）及一个已解析到该 IP 的域名（例如 `sync.example.com`），放行 `80` 和 `443` 端口。
2. **微信公众号后台配置**：
   - 登录 [微信公众平台](https://mp.weixin.qq.com/) → **设置与开发 → 开发接口管理 → 基本配置**。
   - 获取 **开发者 ID (AppID)** 与 **开发者密码 (AppSecret)**。
   - 将你的服务器**公网出口 IP** 添加到 **IP 白名单**（否则微信会返回 `40164` 错误）。
3. **服务器基础环境**：Node.js 20+（零 npm 外部依赖）、`systemd`、`openssl`、`nginx`、`certbot`。

## 二、一键部署步骤

将仓库的 `server/` 目录上传或克隆到你的服务器，执行：

```bash
git clone https://github.com/pengyuyan29/yejian.git
cd yejian/server
sudo bash install.sh
sudo bash https.sh sync.example.com
sudo /opt/yejian/configure.sh
curl -fsS https://sync.example.com/healthz
```

- `install.sh`：将无依赖 Node.js 同步服务安装到 `/opt/yejian` 并注册 `yejian.service`。
- `https.sh <你的域名>`：通过 Certbot 自动申请 Let's Encrypt HTTPS 证书并写入 Nginx 反代配置（若已有反向代理，可参考 `nginx.conf` 手动配置，确保透传 `Authorization` 头、`client_max_body_size 16m` 与 `proxy_read_timeout 300s`）。
- `/opt/yejian/configure.sh`：交互式录入 `AppID` 和 `AppSecret`（隐藏回显），自动生成**客户端连接码**。
  - 查看已有连接码：`sudo /opt/yejian/configure.sh show`
  - 更换/重置连接码：`sudo /opt/yejian/configure.sh replace`

## 三、在页间客户端填入配置

1. 打开页间桌面端（`v1.3.0+`），点击顶栏最右侧 **同步图标**（或在左上角 **页间 → 首选项… → 公众号同步服务**）。
2. 填写 **自建同步服务器地址**（例如 `https://sync.example.com`）与上一步生成的 **连接码**。
3. 点击 **「测试连接并保存」**，看到公众号 AppID 尾号与现有草稿数即配置成功。
4. 返回同步弹窗，选择封面图、选填作者与摘要，点击 **「创建微信草稿」** 即可一键推送到微信公众平台草稿箱（仅保存为草稿，不会自动群发）。

## 四、常见错误排查

| 状态 / 错误码 | 原因与解决方法 |
| --- | --- |
| `401` | 连接码不匹配，请在服务器执行 `sudo /opt/yejian/configure.sh show` 核对 |
| 微信 `40164` | 服务器公网出口 IP 未加入公众号后台「开发接口管理 → IP 白名单」 |
| 微信 `48001` | 当前公众号缺少草稿箱 / 素材接口权限 |
| `configured: false` | 尚未运行 `sudo /opt/yejian/configure.sh` 完成配置 |
| 查看服务状态 | `sudo systemctl status yejian --no-pager` 与 `curl -fsS http://127.0.0.1:18743/healthz` |

开发测试可在项目根目录运行 `node --test tests/server.test.mjs`（本地模拟响应，不会访问真实微信接口）。
