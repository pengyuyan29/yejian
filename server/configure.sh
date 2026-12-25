#!/bin/bash
set -euo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo '请使用 sudo 运行'; exit 1; }
install -d -m 700 /etc/yejian
file=/etc/yejian/sync.env
if [[ -s "$file" && ${1:-} == show ]]; then
    sed -n 's/^YEJIAN_KEY=/平板连接码：/p' "$file"
    exit 0
fi
if [[ -s "$file" && ${1:-} != replace ]]; then
    echo '已存在配置。可使用 show 查看连接码，或用 replace 重填配置并更换连接码。'
    exit 0
fi
read -r -p '个人订阅号的 AppID：' id
read -rs -p 'AppSecret（隐藏输入）：' secret
printf '\n'
[[ $id =~ ^wx[a-zA-Z0-9]{16}$ && $secret =~ ^[a-zA-Z0-9_-]{24,128}$ ]] || { echo '格式不正确，未保存'; exit 1; }
key=$(openssl rand -hex 20)
tmp=$(mktemp /etc/yejian/new.XXXXXX)
printf 'WX_APP_ID=%s\nWX_APP_SECRET=%s\nYEJIAN_KEY=%s\n' "$id" "$secret" "$key" > "$tmp"
mv -f "$tmp" "$file"
unset secret
systemctl enable yejian.service
systemctl restart yejian.service
printf '平板连接码：%s\n请仅在页间中输入，不要发到聊天里。\n' "$key"
