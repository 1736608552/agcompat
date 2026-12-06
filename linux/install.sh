#!/usr/bin/env bash
# Antigravity CLI · Linux 兼容层安装器
#
# 做的事：
#   ① 把引擎里 3 处 Windows 强依赖改成跨平台（幂等，可 --check 预演）
#   ② 给 language_server 应用 policy profile（字节级，ELF/PE 通用，自动备份）
#   ③ 起本地 request-shaping 代理（默认 127.0.0.1:50100）
#   ④ 把 CLI 的 cloud-code 端点指向本地代理（env / systemd drop-in 两种方式）
#
# 全程可逆：二进制留 .pre-patch.bak，systemd 留 drop-in，卸载脚本一键还原。
#
# 用法：
#   sudo bash linux/install.sh --binary /path/language_server            # 预演
#   sudo bash linux/install.sh --binary /path/language_server --apply    # 落盘
#   可选：--root /opt/agcompat  --port 50100  --unit antigravity-webui

set -euo pipefail

ROOT_OPT="/opt/agcompat"
BINARY=""
PROFILE=""
PORT=50100
APPLY=0
UNIT=""
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"

while [ $# -gt 0 ]; do
  case "$1" in
    --root)    ROOT_OPT="$2"; shift 2 ;;
    --binary)  BINARY="$2"; shift 2 ;;
    --profile) PROFILE="$2"; shift 2 ;;
    --port)    PORT="$2"; shift 2 ;;
    --unit)    UNIT="$2"; shift 2 ;;
    --apply)   APPLY=1; shift ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    *) echo "未知参数: $1"; exit 2 ;;
  esac
done

ok() { printf '\033[32m✓\033[0m %s\n' "$*"; }
wa() { printf '\033[33m!\033[0m %s\n' "$*"; }
er() { printf '\033[31m✗\033[0m %s\n' "$*"; }
hd() { printf '\n\033[1m== %s ==\033[0m\n' "$*"; }
try() { if [ "$APPLY" = 1 ]; then "$@"; else echo "  [dry-run] $*"; fi; }

hd "0. 环境"
[ "$(id -u)" = 0 ] || { er "需要 root"; exit 1; }
command -v node >/dev/null || { er "缺 node >= 20"; exit 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || { er "node 版本过低: $(node -v)"; exit 1; }
ok "node $(node -v) · root · apply=$APPLY"

hd "1. 引擎目录"
[ -f "$REPO/package.json" ] && [ -d "$REPO/src" ] || { er "请在仓库内运行"; exit 1; }
ENGINE="$REPO"
try mkdir -p "$ENGINE/state" "$ENGINE/logs"
ok "engine = $ENGINE"

hd "2. 源码跨平台化"
node "$HERE/bin/apply-linux-patches.mjs" --root "$ENGINE" $( [ "$APPLY" = 1 ] || echo --check ) | sed 's/^/  /'

hd "3. 定位 language_server"
if [ -z "$BINARY" ]; then
  BINARY="$(find / -xdev -name 'language_server*' -type f -size +10M 2>/dev/null | head -1 || true)"
fi
[ -n "$BINARY" ] && [ -f "$BINARY" ] || { er "未找到，用 --binary 指定"; exit 1; }
ok "binary = $BINARY ($(du -h "$BINARY" | cut -f1))"

hd "4. profile"
if [ -z "$PROFILE" ]; then
  PROFILE="$(ls -1 "$ENGINE/profiles/hosts"/*/profile.json 2>/dev/null | tail -1)"
fi
[ -n "$PROFILE" ] && [ -f "$PROFILE" ] || { er "没有可用 profile"; exit 1; }
ok "profile = $PROFILE"

hd "5. 应用 profile（预演）"
node "$HERE/bin/apply-profile.mjs" --binary "$BINARY" --profile "$PROFILE" | sed 's/^/  /'
if [ "$APPLY" = 1 ]; then
  hd "5b. 落盘"
  node "$HERE/bin/apply-profile.mjs" --binary "$BINARY" --profile "$PROFILE" --apply | sed 's/^/  /'
else
  wa "确认命中数后再加 --apply"
fi

hd "6. 本地代理"
if [ "$APPLY" = 1 ]; then
  node "$ENGINE/bin/agcompat.mjs" divert start --port="$PORT" || true
  sleep 1
  if curl -fsS -m 3 "http://127.0.0.1:$PORT/__compat_alive" >/dev/null 2>&1; then ok "代理探活通过 :$PORT"; else wa "探活失败，见 $ENGINE/logs/"; fi
else
  echo "  [dry-run] node bin/agcompat.mjs divert start --port=$PORT"
fi

hd "7. 常驻服务"
try install -d "$ENGINE/linux/systemd"
try install -m 644 "$HERE/systemd/agcompat.service" "/etc/systemd/system/agcompat.service"
if [ "$APPLY" = 1 ]; then
  sed -i "s#__ENGINE__#$ENGINE#g; s#__PORT__#$PORT#g" /etc/systemd/system/agcompat.service
fi
try systemctl daemon-reload
try systemctl enable --now agcompat.service
ok "agcompat.service"

hd "8. 端点指向"
cat > "$ENGINE/linux/env.sh" <<EOF
# source 后再启动 CLI，即走本地整形代理
export LS_CLOUD_CODE_ENDPOINT="http://127.0.0.1:$PORT"
export ANTIGRAVITY_CLOUD_CODE_ENDPOINT="http://127.0.0.1:$PORT"
export CODE_ASSIST_ENDPOINT="http://127.0.0.1:$PORT"
EOF
ok "env.sh"

if [ -n "$UNIT" ]; then
  DROP="/etc/systemd/system/$UNIT.d"
  try mkdir -p "$DROP"
  if [ "$APPLY" = 1 ]; then
    cat > "$DROP/agcompat.conf" <<EOF
[Service]
Environment=LS_CLOUD_CODE_ENDPOINT=http://127.0.0.1:$PORT
Environment=ANTIGRAVITY_CLOUD_CODE_ENDPOINT=http://127.0.0.1:$PORT
EOF
  fi
  try systemctl daemon-reload
  try systemctl restart "$UNIT"
  ok "drop-in -> $DROP/agcompat.conf"
else
  wa "未指定 --unit；若 CLI 由 3100 的 WebUI 拉起，请补 --unit <服务名>"
fi

hd "完成"
cat <<EOF
  1) 重启承载 CLI 的服务，使其继承新端点
  2) 界面上发一句话，看 $ENGINE/logs/ 是否有请求记录
  3) 还原：bash linux/uninstall.sh --binary $BINARY
EOF
