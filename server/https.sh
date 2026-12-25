#!/bin/bash
# 已安装 Nginx 与 Certbot 的 Linux 主机。只管理页间的独立站点配置。
set -euo pipefail
cd "$(dirname "$0")"
[[ $EUID -eq 0 ]] || { echo '请使用 sudo 运行'; exit 1; }
host=editer.660304.xyz
command -v certbot >/dev/null
command -v nginx >/dev/null
getent ahostsv4 "$host" | grep -F '121.43.119.234 ' >/dev/null || { echo '请先核对域名 A 记录'; exit 1; }
target=/etc/nginx/conf.d/yejian.conf
[[ -d /etc/nginx/conf.d && ! -e $target && ! -L $target ]] || { echo '请先核对 Nginx 配置目录或已有页间站点'; exit 1; }
config=$(nginx -T 2>/dev/null)
grep -F '/etc/nginx/conf.d/*.conf' <<< "$config" >/dev/null || { echo 'Nginx 未使用预期的 conf.d 路径'; exit 1; }
if grep -F "$host" <<< "$config" >/dev/null; then echo '域名已有配置，请人工核对'; exit 1; fi
install -d -m 755 /var/www/yejian-acme
trap 'if [[ -f "$target" ]]; then mv "$target" "$target.failed.$(date +%s)"; nginx -t && systemctl reload nginx; fi' ERR
cat >"$target" <<'NGINX'
server {
    listen 80;
    server_name editer.660304.xyz;
    location ^~ /.well-known/acme-challenge/ { root /var/www/yejian-acme; }
    location / { return 404; }
}
NGINX
nginx -t
systemctl reload nginx
if [[ ! -s /etc/letsencrypt/live/editer.660304.xyz/fullchain.pem ]]; then
    certbot certonly --webroot -w /var/www/yejian-acme --cert-name "$host" -d "$host" --deploy-hook 'nginx -t && systemctl reload nginx'
fi
install -m 644 nginx.conf "$target"
nginx -t
systemctl reload nginx
trap - ERR
echo '页间 HTTPS 站点配置完成。'
