# agcompat · Antigravity CLI 兼容层

Antigravity 的 CLI 与桌面版共用同一套 `language_server`，但两端的行为约束、端点发现方式、
以及请求整形能力都不一致。本仓库把这一层差异收拢成一个可移植的中间件：

- **请求整形代理**（`src/layers/divert.mjs`）：监听 `127.0.0.1:50100`，按 path 分车道转发，
  对出站请求做规范化（剥除本机已写入的 profile 文本、补齐 `safetySettings`、注入输出契约），
  响应侧流式直通，不缓冲、不改帧。
- **profile 体系**（`profiles/hosts/<version>/profile.json`）：把「宿主版本的提示词布局」
  抽象成声明式锚点表，可生成、可校验、可回滚。
- **profile 应用器**（`linux/bin/apply-profile.mjs`）：纯字节串替换，与可执行文件格式无关，
  PE / ELF 通用。
- **跨平台层**（`linux/`）：Linux 下的探测、安装、常驻、卸载。

> 仓库原始形态只支持 Windows 桌面版（`app.asar` 改道 + PowerShell 安装器）。
> `linux/` 是 Linux + CLI 的移植层，桌面版脚本保留在根目录未改动。

---

## 架构

```
CLI 进程
  │  LS_CLOUD_CODE_ENDPOINT=http://127.0.0.1:50100
  ▼
divert 代理 127.0.0.1:50100
  ├── /v1internal*  ──► daily-cloudcode-pa.googleapis.com   模型车道
  └── 其它           ──► generativelanguage.googleapis.com  账号/API 车道
        │
        ├─ 出站整形：剥 profile 原文 · safetySettings 补齐 · 输出契约注入
        └─ 响应：流式直通（不缓冲），首轮可插一条克隆事件
```

出口路径四选一自动降级：`配置 → 环境变量 → 系统代理 → 直连`，启动时把选中结果写进日志首行
（`EGRESS http://…(env)`）。

---

## Linux 安装

### 前置

- Debian 系（fnOS / Debian 12 / Ubuntu 22.04+）
- Node.js ≥ 20
- root（要写 CLI 安装目录与 systemd）

### 第 1 步：只读探测

```bash
bash linux/diagnose.sh
# 产出 ./agcompat-diag.txt
```

报告里确认三件事：

| 检查项 | 期望 |
|---|---|
| `language_server` 路径 | 有，且 >10MB |
| 锚点命中率 | ≥ 80%（决定能否直接套 `profiles/hosts/2.36.0`） |
| 端点开关 | 存在 `LS_CLOUD_CODE_ENDPOINT` 或 `cloud_code_endpoint` |

### 第 2 步：预演

```bash
sudo bash linux/install.sh --binary /path/to/language_server
```

只打印计划，不落盘。重点看 profile 应用器的 `HIT / miss` 与 `verify PASS`。

### 第 3 步：落盘

```bash
sudo bash linux/install.sh --binary /path/to/language_server --apply
```

做四件事：源码跨平台化 → 备份并应用 profile → 起代理 → 装 `agcompat.service`。

### 第 4 步：端点指向

CLI 由 systemd 拉起时（常见：WebUI 在 3100）：

```bash
sudo bash linux/install.sh --binary /path/to/language_server --apply --unit <服务名>
```

手动跑 CLI 时：

```bash
source linux/env.sh
antigravity
```

### 第 5 步：验证

```bash
curl -s http://127.0.0.1:50100/__agarmor_alive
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

停服务 → 撤销 profile（从 `.pre-patch.bak`）→ 删 drop-in → 清理 env。

单步还原：

```bash
node linux/bin/apply-profile.mjs --binary /path/to/language_server --rollback
```

---

## 常用命令

```bash
node bin/agarmor.mjs status                # 各层对齐状态
node bin/agarmor.mjs divert status         # 代理状态
node bin/agarmor.mjs divert stop           # 停代理
node bin/agarmor.mjs doctor                # 环境自检
node linux/bin/audit-tokens.mjs --root .   # 文案一致性审计
```

---

## 排障

| 现象 | 原因 | 处理 |
|---|---|---|
| `verify FAIL · 残留=N` | 宿主版本变了，锚点失效 | 重新生成 profile（`npm run build:profile`）后重跑 |
| 代理探活失败 | 端口被占 / node 版本低 | `ss -lntp \| grep 50100`；`node -v` |
| 界面一直 Working | 走了整段缓冲车道 | 确认 `divert.mode=inject`（流式） |
| 登录无网络 | 出口被墙 / 走了裸连 | 设 `HTTPS_PROXY`，或 `divert.proxy` 写死代理 |
| 命中率低 | CLI 版本与 profile 不匹配 | 用 `diagnose.sh` 第 6 节结果决定是否 reanchor |

---

## 目录

```
bin/agarmor.mjs            引擎入口（status / divert / verify / doctor）
src/layers/divert.mjs      本地改道代理（分车道 + 流式直通）
src/layers/outbound.mjs    出站整形（剥除 / safetySettings / 输出契约）
src/layers/tame.mjs        措辞映射与升档阶梯
src/layers/frames.mjs      行为约定的不同文体载体
src/layers/scrub.mjs       热词处理
profiles/hosts/<ver>/      版本锚点表
linux/                     Linux 移植层（诊断 / 安装 / 应用器 / 服务 / 卸载）
```

## License

见 `LICENSE`。非商业用途。
