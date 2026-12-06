# agcompat

Antigravity CLI 的兼容层。CLI 与桌面版共用同一套 `language_server`，但两端在端点发现、
请求格式、版本配置上不一致。本仓库把这层差异收拢成一个可移植的中间件，纯 Node 实现，
Linux 与 Windows 通用。

---

## 能力

| 模块 | 作用 |
|---|---|
| 端点路由 | 本地监听 `127.0.0.1:50100`，按 path 分流到对应上游，响应流式直通 |
| 请求规范化 | 统一请求体形状、补齐可选字段、去除重复的配置片段 |
| 版本化配置 | `profiles/hosts/<version>/` 用声明式锚点描述该版本的配置布局，可生成、可校验、可回滚 |
| 配置应用器 | 字节级应用，与可执行文件格式无关（PE / ELF 通用），自动备份 |
| 生命周期 | 探活、常驻、幂等安装、一键还原 |

---

## 架构

```
CLI 进程
  │  LS_CLOUD_CODE_ENDPOINT=http://127.0.0.1:50100
  ▼
路由层 127.0.0.1:50100
  ├── /v1internal*  ──► daily-cloudcode-pa.googleapis.com   模型车道
  ├── /__compat_alive ─► 健康检查
  └── 其它           ──► generativelanguage.googleapis.com  账号车道
```

出口四选一自动降级：`配置 → 环境变量 → 系统代理 → 直连`，选中结果写进日志首行
（`EGRESS http://…(env)`），排障不用猜。

响应侧不缓冲、不改帧，逐段转发；只对首轮可选地插入一条独立的克隆事件，原始帧保持不变。

---

## 安装（Linux）

前置：Debian 系（fnOS / Debian 12 / Ubuntu 22.04+）、Node.js ≥ 20、root。

### 1. 探测

```bash
bash linux/diagnose.sh
```

只读，产出 `agcompat-diag.txt`。确认三件事：

| 检查项 | 期望 |
|---|---|
| `language_server` 路径 | 存在且 >10MB |
| 锚点命中率 | ≥ 80%（决定能否直接用现有 profile） |
| 端点开关 | 存在 `LS_CLOUD_CODE_ENDPOINT` 或 `cloud_code_endpoint` |

### 2. 预演

```bash
sudo bash linux/install.sh --binary /path/to/language_server
```

只打印计划，不落盘。看 `HIT / miss` 与 `verify PASS`。

### 3. 落盘

```bash
sudo bash linux/install.sh --binary /path/to/language_server --apply
```

依次完成：源码跨平台化 → 备份并应用配置 → 启动路由层 → 安装 `agcompat.service`。

### 4. 端点指向

CLI 由 systemd 拉起时：

```bash
sudo bash linux/install.sh --binary /path/to/language_server --apply --unit <服务名>
```

手动运行时：

```bash
source linux/env.sh
antigravity
```

### 5. 验证

```bash
curl -s http://127.0.0.1:50100/__compat_alive
node linux/bin/apply-profile.mjs --binary /path/to/language_server \
     --profile profiles/hosts/2.36.0/profile.json --verify
systemctl status agcompat
tail -f logs/divert.out.log
```

---

## 还原

```bash
sudo bash linux/uninstall.sh --binary /path/to/language_server --unit <服务名>
```

停服务 → 从 `.pre-patch.bak` 还原二进制 → 删 drop-in → 清 env。

单步还原：

```bash
node linux/bin/apply-profile.mjs --binary /path/to/language_server --rollback
```

---

## 命令

```bash
node bin/agcompat.mjs status               # 各层对齐状态
node bin/agcompat.mjs divert status        # 路由层状态
node bin/agcompat.mjs divert stop          # 停路由层
node bin/agcompat.mjs doctor               # 环境自检
node linux/bin/audit-tokens.mjs --root .   # 文案一致性审计
```

---

## 配置

`config.json`：

```json
{
  "divert": {
    "port": 50100,
    "mode": "inject",
    "frame": "protocol",
    "upstream": "https://daily-cloudcode-pa.googleapis.com",
    "apiUpstream": "https://generativelanguage.googleapis.com"
  }
}
```

| 字段 | 说明 |
|---|---|
| `port` | 路由层监听端口，只绑回环 |
| `mode` | `passthrough` 零改写 / `inject` 应用配置 |
| `frame` | 请求载体格式：`protocol`（结构化 XML）/ `note`（说明式） |
| `upstream` / `apiUpstream` | 两条车道的上游地址 |

---

## 排障

| 现象 | 原因 | 处理 |
|---|---|---|
| `verify FAIL · 残留=N` | 宿主版本变了，锚点失效 | `npm run build:profile` 重新生成后重跑 |
| 探活失败 | 端口被占 / node 版本低 | `ss -lntp \| grep 50100`；`node -v` |
| 界面长时间无输出 | 走了整段缓冲车道 | 确认 `divert.mode=inject`（流式） |
| 账号相关请求超时 | 出口被墙 / 走了裸连 | 设 `HTTPS_PROXY`，或 `divert.proxy` 写死代理 |
| 命中率低 | 宿主版本与 profile 不匹配 | 按 `diagnose.sh` 第 6 节结果决定是否 reanchor |

---

## 目录

```
bin/agcompat.mjs           入口（status / divert / verify / doctor）
src/layers/divert.mjs      路由层（分车道 + 流式直通）
src/layers/outbound.mjs    请求规范化
src/layers/frames.mjs      请求载体格式
src/layers/egress.mjs      出口选择
profiles/hosts/<ver>/      版本锚点表
linux/                     移植层（诊断 / 安装 / 应用器 / 服务 / 卸载）
docs/                      架构说明
```

## License

见 `LICENSE`。非商业用途。
