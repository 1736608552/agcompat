#!/usr/bin/env bash
# 还原：停服务、撤销 profile、删 drop-in
#
# 用法： sudo bash linux/uninstall.sh --binary /path/language_server [--unit antigravity-webui]

set -uo pipefail
BINARY=""
UNIT=""
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENGINE="$(cd "$HERE/.." && pwd)"

while [ $# -gt 0 ]; do
  case "$1" in
    --binary) BINARY="$2"; shift 2 ;;
    --unit)   UNIT="$2"; shift 2 ;;
    *) shift ;;
  esac
done

ok() { printf '\033[32m✓\033[0m %s\n' "$*"; }
wa() { printf '\033[33m!\033[0m %s\n' "$*"; }

echo "== 1. 停服务 =="
systemctl disable --now agcompat.service 2>/dev/null && ok "agcompat 已停" || wa "agcompat 未在运行"
rm -f /etc/systemd/system/agcompat.service
systemctl daemon-reload 2>/dev/null

echo "== 2. 停进程内代理 =="
node "$ENGINE/bin/agcompat.mjs" divert stop 2>/dev/null && ok "divert 已停" || wa "divert 未在运行"

echo "== 3. 撤销 profile =="
if [ -z "$BINARY" ]; then
  BINARY="$(find / -xdev -name 'language_server*' -type f -size +10M 2>/dev/null | head -1 || true)"
fi
if [ -n "$BINARY" ] && [ -f "$BINARY.pre-patch.bak" ]; then
  cp -f "$BINARY.pre-patch.bak" "$BINARY" && ok "已还原 $BINARY"
elif [ -n "$BINARY" ]; then
  wa "没有备份，跳过：$BINARY"
fi

echo "== 4. 删 drop-in =="
if [ -n "$UNIT" ]; then
  rm -f "/etc/systemd/system/$UNIT.d/agcompat.conf"
  rmdir "/etc/systemd/system/$UNIT.d" 2>/dev/null
  systemctl daemon-reload 2>/dev/null
  systemctl restart "$UNIT" 2>/dev/null
  ok "drop-in 已删，$UNIT 已重启"
else
  wa "未指定 --unit，请手动检查承载 CLI 的服务环境变量"
fi

echo "== 5. 清理 =="
rm -f "$ENGINE/linux/env.sh"
ok "env.sh 已删"
echo
echo "完成。建议重启一次承载 CLI 的服务。"
