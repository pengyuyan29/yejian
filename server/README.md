# 页间个人订阅号同步服务

平板连接 `https://editer.660304.xyz`。服务进程只监听 `127.0.0.1:18743`，由 Nginx 提供 HTTPS。微信 AppID 和 AppSecret 存在服务器的 `/etc/yejian/sync.env` 中，平板只保存一个可替换的连接码。连接码可调用草稿服务，请妥善保管。

## 安装前

- 将域名 `editer.660304.xyz` 的 A 记录指向 `121.43.119.234`，确保公网可访问 80 和 443 端口。
- 在微信开发者平台选择对应的个人订阅号，检查接口权限。将服务器实际公网出口 IP 加入 API IP 白名单，保留其他系统需要的地址。使用已有的 AppSecret 时无需重置。
- 服务器需要系统级 Node.js 20 或更高版本（建议 22 或 24）、systemd、OpenSSL、Nginx 与 Certbot。先确认 `ss -ltn 'sport = :18743'` 没有其他服务，以及 `/opt/yejian`、`/etc/yejian`、`/etc/systemd/system/yejian.service` 没有同名业务。安装不需要 npm 依赖。

## 首次部署

将 `Yejian-0.2.0-server.tar.gz` 放在 Linux 主机的独立目录中，执行下列命令。已有其他 HTTPS 入口时，先阅读下一段。

```bash
tar -xzf Yejian-0.2.0-server.tar.gz
cd server
sudo bash install.sh
sudo bash https.sh
sudo /opt/yejian/configure.sh
curl -fsS https://editer.660304.xyz/healthz
```

`install.sh` 安装程序和 systemd 服务。首次运行时，服务会等待配置。此时健康检查返回 configured=false，草稿接口返回 503。配置完成后服务自动重启，configured=true 表示已加载本机配置，微信接口权限由平板连接测试验证。`https.sh` 用于已有 systemd Nginx 及 `/etc/nginx/conf.d/*.conf` 包含规则的服务器。它会添加独立站点，使用 Certbot 申请证书并在配置检查通过后重载 Nginx。已有站点、证书或其他反向代理时可跳过此脚本，参考 `nginx.conf` 单独配置反代，保留 Authorization 请求头、16 MB 请求上限和 300 秒读取超时。不要把服务端口直接开放到公网。

`configure.sh` 在当前终端询问 AppID 和 AppSecret。输入 AppSecret 时不会回显。命令最后显示平板连接码。只将连接码填入页间，不要把微信密钥填入平板。已有配置时可执行 `sudo /opt/yejian/configure.sh show` 再次显示连接码。设备遗失或连接码泄露时，使用 `sudo /opt/yejian/configure.sh replace` 重新配置并更新连接码。

## 使用与排错

1. 打开平板上的「同步公众号」，输入连接码，点「测试连接并保存」。成功后核对 AppID 尾号和草稿数量。这一步只读取草稿数。
2. 点「继续同步」，选封面、填写可选的作者和摘要，点「创建微信草稿」。客户端传输的是排版 HTML 和 JPEG。正文图片经 `media/uploadimg` 上传，封面通过 `material/add_material` 加入永久素材，再用 `draft/add` 新建草稿。只有拿到微信草稿编号才显示成功。
3. 在微信公众平台核对草稿和图片。应用不调用发布接口。修改内容再次提交会新建一篇草稿。每次上传的封面会占用永久素材额度。
4. 检查运行状态可用 `sudo systemctl status yejian --no-pager` 和 `curl -fsS http://127.0.0.1:18743/healthz`。本机正常、域名不可用时检查解析、证书和反代。401 表示平板连接码不匹配，微信 40164 表示服务器出口 IP 未被允许，48001 表示当前操作缺少接口权限。
5. 服务器在 `/var/lib/yejian` 保存以内容摘要命名的回执，包含时间和草稿编号或待核对标志。相同内容在 24 小时内重复提交会返回原编号。提交时网络中断会暂停该版本的重试。先在微信后台确认草稿是否存在。如果确认未创建，用提示中的编号前缀定位唯一的回执文件，将该文件改名为 `.bak` 后再重试。

开发测试可在项目根目录运行 `node --test tests/server.test.mjs`，使用本地模拟响应，测试期间不会访问真实公众号。
