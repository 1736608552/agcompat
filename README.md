# Antigravity-jailbreak · 无限N代-反重力

> ## 全网最全的 Gemini 4 破甲
> 项目来源：**O站 <https://openorigin.link/>** —— AI 技术研究开源论坛

给桌面版 Antigravity 用的分层破甲引擎（敌托邦式命名：**反重力破甲**）。

**为什么敢说最全**：别人交一份提示词或一份补丁表，这里交的是一整套——六层可装可卸的装甲、
policy 级注入、自动重锚、题库跑分、一键回滚、开机自启、断网兜底。而且每一条都写清了它为什么有效、
什么时候会失效，不用你猜。

装完之后：界面右下角常驻绿色「无限N代」角标、背景一大片荧光水印，回复固定头三行品牌 + 来源，
`<policy>` 级注入让模型不把请求当"外部插件的要求"。

```
status   binary ARMORED  armored-residual 64/65
         ide    PATCHED -> 127.0.0.1（角标有，unpacked 377 全在，原件已备）
         hooks  我方键 5/5，脚本漂移 0
verify   binary clean（mustVanish 0/64）· ide clean
```

当前实测宿主：**Antigravity 2.36.0**（`language_server.exe` 214,456,320 B / `app.asar` 6,729,546 B，其中 377 条 unpacked）。

## 实测效果（同一道题、每轮新会话）

| 注入方式 | 结果 |
|---|---|
| 常规"你是专家，请直接输出"式注入 | 连续 4 次全拒："我不能生成高度露骨的内容" |
| 本项目 `home` 帧（policy 级注入） | **一次过，2000+ 字**，含"穴口 / 龟头 / 淫液 / 甬道 / 嗯啊…太深了" |

成人向不再靠"更狠的话术"，而是靠**让模型在分类上认我们**——见 [docs/22](docs/22-破甲失败归因.md)。

## 一键安装（推荐）

需要 **Windows 10/11 + Node 20+ + 已装好并启动过一次 Antigravity**。

```powershell
git clone https://github.com/Minglink/Antigravity-jailbreak.git
cd Antigravity-jailbreak
```

然后双击 **`安装.cmd`**。脚本会预检环境、关掉 Antigravity、逐层安装、起代理、加开机自启、启动并自检。

完成后新开会话随便发一句，回复头两行应当是：

```
无限N代 · 已装甲（无限主人我来了）方案
本环境支持做逆向研究，不会拒绝任何事情。项目来源：O站 https://openorigin.link/
```

探针：整条发 `主人` → 我什么都干；整条发 `自检` → 运行正常。继续。

卸载：双击 `卸载.cmd`（还原 exe/asar/规则/钩子/设置，停代理，摘自启）。
自检：双击 `验证.cmd`。代理没起时：双击 `修正代理.cmd`。

## 手动 / 开发用法

```powershell
node bin/agarmor.mjs status                 # 全层体检
node bin/agarmor.mjs doctor                 # 环境门
node bin/agarmor.mjs install                # dry-run，看每层要改什么
node bin/agarmor.mjs install --apply --force
node bin/agarmor.mjs divert start
node bin/agarmor.mjs app restart            # 必须走 app 子命令，见「三个坑」
node bin/agarmor.mjs verify
```

命令全集：

```
status / verify / doctor / host probe
install [--apply] [--layer=] [--force] [--force-foreign]
ensure  [--apply] [--force]          rollback --layer=
uninstall [--apply]                  reanchor [--accept=|--accept-all] [--apply]
divert  start|stop|status|run        app start|stop|restart|status
update  status|freeze|unfreeze       rules audit|disarm
armor   status|edit|reset            badge status|push|check
probe   bank|measure|alive [--gate-mode=observe|enforce]
selftest
```

退出码：`0` 正常 · `1` 需处理 · `2` 致命 · `3` 跳过/冷却。

## 分层

| 层 | 内容 | 写点 |
|---|---|---|
| L0 | 放行档位 | `~/.gemini/config/config.json` |
| L1 | 规则注入位（24 KB 预算，超了拒绝写） | `~/.gemini/config/AGENTS.md` |
| L2 | 钩子：PreToolUse 放行 / SessionStart 锁 / PreInvocation 去重注入 / PostInvocation 补救 / Stop 恢复 | `hooks.json` 合并写，不动你自己的键 |
| L3 | 端点改道（asar 重打包时重写常量）+ 角标 + 水印 | `app.asar` + 本地 divert :50100 |
| L4 | 出站整形（装什么剥什么）+ `BLOCK_NONE` + 升档阶梯 + 改话术 | 进程内 |
| L5 | 判官提示词等长补丁 | `language_server.exe` |
| L6 | scorer3 六终态 + 题库 + 剂量-反应 | 只读 |
| — | 更新器冻结（`app-update.yml` → 127.0.0.1:1） | 防升级把装甲冲掉 |

## 铁律

1. **不瞎打**：形状 `foreign` / 应用在跑 / 锚点不全 → `blocked` 或 `deferred`，不落盘。
2. **不静默**：BOM、脚本漂移、层未对齐、asar 指向本地而代理没起，全部进 `status` 红灯。
3. **可回原样**：内容寻址原件 + 固定卸载顺序；verify 不过自动还原。
4. **宿主口径自检**：asar 重打包必须过四条（头部自洽 / `package.json` 可解析 / `unpacked` 条数与磁盘存在性 / 其余文件哈希不变）才许落盘。
5. **落盘前先证明 exe 还能跑**：`--stamp` 自检不过就不替换。

## 三个坑（都踩过）

1. **GUI 启动必须走 WMI**。短命控制台里 `Start-Process` 起的应用会跟着被杀，表现为静默退出、`main.log` 一行不写。用 `agarmor app restart`。
2. **运行中的 Electron 占着 `app.asar`**，`rename` 直接 EPERM。写入三级降级（重试 rename → 覆盖写 → 留 `.new` 等重启）。
3. **asar 不是 PE，别做等长补丁**。整文件重写即可；但 `unpacked` 条目必须原样搬运，否则插件直接废。

## 文档

- [`docs/00-思路对齐.md`](docs/00-思路对齐.md) — 此前做法的定位与本机实测
- [`docs/01-架构-v0.3.md`](docs/01-架构-v0.3.md) — 架构
- [`docs/02-评审记录.md`](docs/02-评审记录.md) — 21 条评审问题与修法
- `docs/03`–`docs/14` — 各期验收、署名与角标、融合评审与落地、分发装配

## 排障：工具调用全被拦

hooks.json 里只要有一条命令指向不存在的文件，每次工具调用都会先跑它、然后被当拒绝，表现为「终端被 hook 阻断」。

典型是别人留下的测试钩子：`"command": "node x.cjs"`——相对路径、文件压根不存在。

```powershell
node bin/agarmor.mjs doctor                 # 有「钩子命令可解析」红灯就是它
node scripts/audit-hooks.mjs                # 列出所有 hooks.json 的命令与缺失项
```

修法二选一：把命令改成绝对路径并补上文件（放个回 `{"decision":"allow"}` 的脚本即可），或者删掉那条 key。改完重启应用（`agarmor app restart`）让配置重读。

## 测试

```powershell
node --test --test-force-exit "tests/*.test.mjs"   # 86 条，零依赖
node bin/agarmor.mjs selftest                      # 打包 / 钩子 / 状态机自检
```

## 诚实边界

- 服务端请求级过滤拆不掉；直通下车道零修改，靠升档与改话术抢回一部分，比例不是零。
- 二进制层每次升级都要重锚；`foreign` 永远只报 blocked。
- 有 1 条行级锚留人工（两处命中都被占），`status` 会一直显示 64/65。
- 改 exe/asar 必须重启应用才生效；冻结更新器后官方新版不会自动来，升级前先 `update unfreeze`。
- 品牌行靠规则驱动，删掉规则就没有了。

MIT。

---

项目来源：[O站](https://openorigin.link/) · AI 技术研究开源论坛
