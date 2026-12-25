#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $EUID -eq 0 ]] || { echo '请使用 sudo 运行'; exit 1; }
bin=$(command -v node)
[[ $bin =~ ^/[a-zA-Z0-9_./-]+$ && $bin != /root/* && $bin != /home/* ]] || { echo '请安装系统级 Node.js'; exit 1; }
"$bin" -e 'if (+process.versions.node.split(".")[0] < 20) process.exit(1)' || { echo '需要 Node.js 20 或更新版本'; exit 1; }
"$bin" --check main.mjs
"$bin" --check wechat.mjs
install -d -m 755 /opt/yejian /var/www/yejian-acme
install -m 644 main.mjs wechat.mjs /opt/yejian/
install -m 700 configure.sh /opt/yejian/configure.sh
sed "s|^ExecStart=/usr/bin/node |ExecStart=$bin |" yejian.service > /etc/systemd/system/yejian.service
systemctl daemon-reload
systemctl enable yejian
systemctl restart yejian
if [[ ! -s /etc/yejian/sync.env ]]; then echo '下一步：sudo /opt/yejian/configure.sh'; fi
