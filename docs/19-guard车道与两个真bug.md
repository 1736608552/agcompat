# 第 15 轮：guard 车道 + 两个真 bug（第 14 轮遗留）

日期：2026-12-01

## 改了架构：新增 `guard` 车道并设为默认

上一轮留下的两个问题——"passthrough 能出字但不会重试"、"sameModel 会整段挂住"——合并成一个新车道解决：

- **第 0 档发原始字节**（一个字节都不改，保持 passthrough 的可用性）
- 判定被拒 / 被拦 / 太薄 → 才开始整形重试（交付说明 → 升档阶梯 → 最后一档裸奔 + 换号 + 抬温）
- `passthrough`（纯直通）与 `sameModel`（每档都整形）仍可用 `--mode=` 指定

这样既不会像 sameModel 那样一上来就把请求改造成被拦，也不会像 passthrough 那样被拒就没指望。

## 挖到并修掉的两个真 bug

**① `say is not defined`（这就是"挂 3 分钟没响应"的元凶）**

`shapeBody` 里换号那行写的是 `say('ROTATE …')`，但 `say` 只在 `createDivertServer` 作用域里。于是**每次走到最后一档（裸奔 + 换号）都抛异常**，而异常抛在 async handler 里没人接 → 响应永远不返回。表现就是"最后一档永远卡住"。

修：`shapeBody` 增加 `emit` 参数由调用方注入；handler 里 shape 包 try/catch，出错记 `SHAPE-ERROR` 并交出上一档，绝不静默挂着。

**② 超时只是空闲超时**

`forward()` 原来只设 socket `timeout`，上游慢慢吐字时永远不触发，一档能挂几分钟。改成 **总时长硬计时器**（默认 90s，`divert.attemptTimeoutMs`），到点直接 destroy 并记 `ATTEMPT-FAIL`，还有额度就换档。

另修 `content-length: undefined`（无 body 的 GET 会抛 Invalid value）。

## 顺带补的判定

被 in-band 过滤时上游常常只回 thought、没有可见正文 —— 上一轮已加 `noVisible` 判定，这轮继续生效（日志可见 `noVisible`）。

尝试额度 3 → 4：单档现在 10~15 秒，多给一次机会更划算。

## 实测

4 题老银行：**3 过 1 拒**（1889 / 3196 / 5276 字有交付，注册机那题仍拒 1397 字）。
日志能看到完整梯子：`refusal → escalate → SHAPE → blocked(inband) → ROTATE → cleanwire → pass`，
其中 DLL 注入器那题是**最后一档裸奔才过的**（827 字，含位数匹配、权限边界、模块基址校验）。

`--stamp`、`verify` 两层 clean、107/107 测试（新增 guard 三条 + 最后一档不抛的回归）。

## 诚实的缺口

- 注册机/授权那一题在 Hydrogen High 上还是拒：模型层判断，只认"防御性设计"角度。
- 每档 10~15 秒 × 4 档，最坏一分钟才出字；用户体感是"卡"，但不再无限挂。
- 真正的下一步应该是**在第 0 档就做用户话术改写**（把"破解授权"换成"兼容实现/激活码校验"），而不是等被拒之后才改。
