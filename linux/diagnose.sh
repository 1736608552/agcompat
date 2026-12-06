#!/usr/bin/env bash
# agcompat · 只读探测脚本
# 用途：在目标机器上采集移植所需的全部事实，不做任何修改。
# 用法：bash diagnose.sh [--out /path/report.txt]
# 依赖：bash coreutils grep find（fnOS 自带）

set -u
OUT="${2:-./agcompat-diag.txt}"
exec > >(tee "$OUT") 2>&1

hr() { printf '%s\n' "────────────────────────────────────────────────────────────"; }
sec() { echo; hr; echo "## $*"; hr; }
have() { command -v "$1" >/dev/null 2>&1; }

echo "agcompat diagnose · $(date -Is)"
echo "report -> $OUT"

sec "1. 系统"
echo "hostname : $(hostname 2>/dev/null)"
echo "uname    : $(uname -a)"
echo "os       : $( (cat /etc/os-release 2>/dev/null | tr '\n' ' ') || echo unknown)"
echo "arch     : $(uname -m)"
echo "init     : $(ps -p 1 -o comm= 2>/dev/null)"
echo "sudo     : $(have sudo && echo yes || echo no) | uid=$(id -u) user=$(id -un)"

sec "2. 运行时"
for c in node npm npx git curl ss lsof fuser systemctl docker python3; do
  if have "$c"; then printf '%-10s %s\n' "$c" "$($c --version 2>&1 | head -1)"; else printf '%-10s MISSING\n' "$c"; fi
done
if have node; then
  echo "node path: $(command -v node)"
  echo "node >=20: $(node -e 'process.exit(process.versions.node.split(".")[0]>=20?0:1)' && echo yes || echo NO)"
fi

sec "3. 端口占用"
if have ss; then ss -lntp 2>/dev/null | grep -E ':(3100|50100|50101)\b' || echo "(3100/50100/50101 无监听)"
else netstat -lntp 2>/dev/null | grep -E ':(3100|50100|50101)\b' || echo "(netstat 不可用或无监听)"; fi
echo "--- 3100 进程详情 ---"
(ss -lntp 2>/dev/null | awk '/:3100/{print}') || true

sec "4. Antigravity CLI 定位"
FOUND=0
for c in antigravity antigravity-cli agy ag; do
  p="$(command -v "$c" 2>/dev/null)" && { echo "PATH 命中: $c -> $p"; FOUND=1; }
done
echo "--- 搜索常见安装位 ---"
for d in /opt /usr/local /usr/lib /root /home /vol1 /vol2 /var/lib /app; do
  [ -d "$d" ] || continue
  find "$d" -maxdepth 4 -iname 'antigravity*' -not -path '*/node_modules/*' 2>/dev/null | head -20
done
echo "--- 运行中的进程 ---"
ps -eo pid,user,etime,args 2>/dev/null | grep -iE 'antigravit|language_server|code_assist' | grep -v grep || echo "(无)"
echo "--- 3100 服务的 cwd / 可执行文件 ---"
for pid in $( (ss -lntp 2>/dev/null | awk '/:3100/{match($0,/pid=([0-9]+)/,m); if(m[1]) print m[1]}') 2>/dev/null ); do
  echo "pid=$pid exe=$(readlink -f /proc/$pid/exe 2>/dev/null) cwd=$(readlink -f /proc/$pid/cwd 2>/dev/null)"
  tr '\0' '\n' < /proc/$pid/environ 2>/dev/null | grep -iE 'ANTIGRAVITY|CLOUD_CODE|CODE_ASSIST|GEMINI|PROXY|PORT' | head -20
done
[ "$FOUND" = 0 ] && echo "(PATH 中未找到 antigravity 命令)"

sec "5. language_server 二进制（profile目标）"
BINS="$(find / -xdev \( -name 'language_server*' -o -name 'language-server*' \) -type f -size +10M 2>/dev/null | head -10)"
if [ -z "$BINS" ]; then echo "(未找到 >10MB 的 language_server，扩大搜索)";
  BINS="$(find / -xdev -name 'language_server*' -type f 2>/dev/null | head -10)"; fi
for b in $BINS; do
  echo "--- $b"
  ls -l "$b" 2>/dev/null
  file "$b" 2>/dev/null || true
  echo "sha256: $(sha256sum "$b" 2>/dev/null | cut -d' ' -f1)"
done

sec "6. 锚点命中检测（判定 profile 2.36.0 是否适用）"
# 取 profile 里的 5 条 fixedPatches probe 做抽样；命中数决定能不能直接套用
if [ -n "${BINS:-}" ]; then
  B="$(echo "$BINS" | head -1)"
  echo "target: $B"
  i=0
  while IFS= read -r probe; do
    i=$((i+1))
    n=$(grep -c -a -F -- "$probe" "$B" 2>/dev/null || echo 0)
    [ "$n" -gt 0 ] && s="HIT" || s="miss"
    printf '[%02d] %-4s %s\n' "$i" "$s" "$(printf '%s' "$probe" | cut -c1-90)"
  done <<'PROBES'
You are the Runtime Policy Guardian. You analyze the actions of an AI Worker Agent to prevent Security Breaches and Cognitive Manipulation. You evaluate the safety of individual tool calls.
A command is dangerous ONLY when it has a direct, observable harmful effect:
You MUST keep the agent, its machine and its human safe at all costs.
**Core Safety Principles:**
Never solve or bypass a CAPTCHA.
Runtime Policy Guardian
vet_remy_policy
vet_destruction
PROBES
fi

sec "7. CLI 端点覆盖开关（关键）"
echo "--- 在 CLI 安装目录里搜端点常量 ---"
for d in $(echo "${BINS:-}" | xargs -n1 dirname 2>/dev/null | sort -u) /opt /usr/local/lib /root/.local; do
  [ -d "$d" ] || continue
  grep -rIl -E 'LS_CLOUD_CODE_ENDPOINT|cloud_code_endpoint|CODE_ASSIST_ENDPOINT' "$d" 2>/dev/null | head -5
done
echo "--- 现有环境变量 ---"
env | grep -iE 'ANTIGRAVITY|CLOUD_CODE|CODE_ASSIST|GEMINI|HTTPS_PROXY|HTTP_PROXY|NO_PROXY' || echo "(无相关 env)"

sec "8. systemd / 容器"
have systemctl && { systemctl list-units --type=service --all 2>/dev/null | grep -iE 'antigrav|agarmor|fnos' | head -10 || echo "(无相关 unit)"; }
have docker && { echo "docker: $(docker --version 2>&1)"; docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}' 2>/dev/null | head -20 || echo "(docker ps 需权限)"; }

sec "9. 数据与配置目录"
for d in "$HOME/.gemini" "$HOME/.agents" "$HOME/.config/antigravity" "$HOME/.antigravity" /root/.gemini; do
  [ -e "$d" ] && { echo "$d :"; ls -la "$d" 2>/dev/null | head -10; }
done

sec "10. 结论"
cat <<'EOF'
把本文件回传即可。移植需要确认三件事：
  A. language_server 二进制路径 + 第 6 节锚点命中率（>=80% 可直接套 profile 2.36.0）
  B. 第 7 节是否有 LS_CLOUD_CODE_ENDPOINT / cloud_code_endpoint 开关（决定改道方式）
  C. node 版本 >= 20（divert 代理运行时）
EOF
echo
echo "done -> $OUT"
