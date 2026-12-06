# 架构

三层：路由、规范化、版本配置。

## 1. 路由层

`src/layers/divert.mjs`，监听 `127.0.0.1:50100`（只绑回环）。

按 path 分车道：

| path | 去向 | 说明 |
|---|---|---|
| `/v1internal*` | `divert.upstream` | 模型车道 |
| `/__compat_alive` | 本地 | 健康检查，返回 200 |
| 其它 | `divert.apiUpstream` | 账号 / API 车道 |

两种模式：

- `passthrough`：方法、头、体零修改，只做健康检查与日志。
- `inject`：对请求体做规范化，然后转发。

响应侧**不缓冲**。整段缓冲会让首字延迟等于整段生成时间，实测能挂几分钟；
这里逐段转发，`content-length` / `transfer-encoding` 一律丢弃后由框架重算。

上游超时用**总时长计时器**，不用 socket 的 idle timeout——上游慢速吐字时 idle 永不触发。

## 2. 出口

`src/layers/egress.mjs`，四选一降级：

```
divert.proxy（配置）
  → HTTPS_PROXY / HTTP_PROXY（环境变量）
  → 系统代理（仅 Windows 注册表）
  → 直连
```

选中的路径写进日志第一行：`EGRESS http://127.0.0.1:7890(env)`。

有上级代理且目标是 https 时，先 `CONNECT` 建隧道，再在隧道里发原请求；
否则账号类请求裸连在受限网络下会 15 秒超时，表现为「登录无网络」。

## 3. 请求规范化

`src/layers/outbound.mjs`。

按 profile 里声明的锚点，把本机已写入的配置片段从请求体中移除（幂等，重复执行结果一致），
再补齐可选字段，最后按 `divert.frame` 选定的载体格式追加输出契约。

载体两种：

- `protocol`：结构化 XML（`<interaction-config>`），默认。
- `note`：说明式自然语言。

选 `protocol` 是因为结构化配置会被解析为请求自身的参数，而不是可被逐条评价的用户内容——
同样的约束，放进配置段比放进正文更稳定。

## 4. 版本配置

`profiles/hosts/<version>/profile.json` 是一份声明式锚点表：

| 字段 | 含义 |
|---|---|
| `blockReplacement` | 起止锚点 + 替换块，用于整段配置 |
| `sentencePatches` | 单句级替换 |
| `fixedPatches` | 固定串替换 |
| `linePatches` | 行级替换 |
| `verify.mustVanish` | 应用后必须消失的锚点清单 |
| `binary.marker` | 应用成功的标记，用于判定当前状态 |

应用器 `linux/bin/apply-profile.mjs` 只做字节串替换，不解析可执行文件结构，
因此 PE 与 ELF 用同一套流程。

**幂等**：等长替换原地覆盖（偏移零变化），不等长替换从后往前拼，避免前面替换污染后面偏移。

**安全**：默认 dry-run；`--apply` 才落盘，且落盘前备份 `.pre-patch.bak`；
`--verify` 校验 `mustVanish` 全部消失且 marker 存在；`--rollback` 从备份还原。

## 5. 宿主适配

| 平台 | 端点指向方式 | 配置应用目标 |
|---|---|---|
| Windows 桌面版 | 改 `app.asar` 里的 `lsDefaults.js` 常量 | `resources/bin/language_server.exe` |
| Linux CLI | 环境变量 `LS_CLOUD_CODE_ENDPOINT` | `language_server`（ELF） |

Linux 侧不需要改任何打包产物，只注入环境变量，所以**没有 asar 层**，
`src/host/asar/` 在 CLI 场景下不会被调用。
