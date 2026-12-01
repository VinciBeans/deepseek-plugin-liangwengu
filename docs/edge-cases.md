# 梁文谷 v2 — 运行时边界条件分析

对象：[docs/api-design.md](api-design.md) 冻结的两包架构（`@liangwengu/timeslot` / `@liangwengu/balance`）。
目的：实施前把「运行期会遇到什么、谁负责处理、契约是否已覆盖」摊开，逐条落到 API 的 §编号。

判定标记：

- **已覆盖** — 现实现或契约已定义行为，实施按 §执行，附测试点。
- **记录** — 已知取舍，不写机制，只写进文档/DETAIL 说明。
- **D-n** — 契约缺口，须在实施前增补进 `api-design.md`（汇总见 [§11](#11-契约增补清单d-1d-17)）。

---

## 1. 时钟与时区（峰谷胶囊）

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| T1 | 浏览器时钟漂移 | 时段与倒计时完全取浏览器 `Date`（[time-slot.ts:63](../src/client/time-slot.ts#L63)），机器时钟偏 10 分钟 → 胶囊显示与官方计费口径不一致，且无任何告警 | 接受：插件无权威时间源（account 路径的 `fetchedAt` 是宿主时钟，两者不同域，不可互为校验）。文档写明「时段按本机时钟判定」 | 记录 |
| T2 | 系统休眠后恢复 | `setTimeout` 迟到，唤醒瞬间一次 tick 即纠正 label/倒计时 | 无需处理，tick 是绝对时间算术 | 已覆盖 |
| T3 | 后台标签页节流 | 现实现对 A 胶囊的每秒 tick **没有 visibility 门禁**（[index.tsx:108-123](../src/client/index.tsx#L108-L123)）：隐藏页仍每秒重渲染，浏览器节流后表现为「唤醒瞬间标签跳变」，同时白耗 CPU/电池 | A 胶囊 tick 在 `document.hidden` 停表，可见时按秒边界对齐立即恢复（与余额 store 的隐藏停表规则 [balance.ts:232-235](../src/client/balance.ts#L232-L235) 对称）。面板打开时页面隐藏 → 面板保持打开 | **D-1**（§4） |
| T4 | 时段边界亚秒抖动 | 09:00:00.000 瞬间切换 | tick 对齐整秒且不早于边界（`Math.max(50, 1000 - ms)`，[index.tsx:114](../src/client/index.tsx#L114)）；一次 tick 内 label 与 tier 同步翻转 | 已覆盖 |
| T5 | 浏览器时区非 Asia/Shanghai | 无后果 | 全部按 epoch + `BEIJING_OFFSET_MS` 算术，不读 `Intl`/本地时区（[time-slot.ts:44-71](../src/client/time-slot.ts#L44-L71)）；测试夹具锁 | 已覆盖 |
| T6 | 中国调整 UTC+8 / 恢复 DST | 算术偏移量失效 | 常量单点（[pricing.ts:192](../src/client/pricing.ts#L192)），1991 年以来无 DST，属插件级更新 | 记录 |
| T7 | 节假日表覆盖过宽 | 若表覆盖连续 32 天以上，`getNextPeakStartMs` 扫描耗尽后返回当前时刻（[time-slot.ts:116-129](../src/client/time-slot.ts#L116-L129)）→ 倒计时恒为 `00:00:00`、时段永不翻转 | 保留哨兵值 + 年度更新流程检查；测试锁「表覆盖整月时不抛异常」 | 已覆盖 |
| T8 | 下一年安排未公布（数据到期） | 表是逐年公告数据（[holidays.ts:17-19](../src/client/holidays.ts#L17-L19)）。未覆盖日期按裸规则判定：如 2027-01-01（周五）会被判为**峰期**，官方若放假则是谷期 → 显示错误时段，且用户无从察觉 | 建议诚实降级：面板内一行提示「节假日数据覆盖至 2026-10-07，次年安排公布后需更新插件」（与已有「价目表更新于 2026-11-13」[PricingTable.tsx:67-70](../src/client/PricingTable.tsx#L67-L70) 同形）。**顺带行动项**：2026 年安排是 2025-11-04 公布的，今天是 2026-11-30 — 实施时应核实 2027 年通知是否已出，已出则直接追加区间 | **D-2**（§2.6/§4） |

## 2. 计价数据与会话投影（B 胶囊面板 / A 胶囊价目表）

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| T9 | 面板打开期间跨过时段边界 | tier 从峰翻谷，价目表与综合单价须同步翻转 | B 面板「打开期间秒对齐 tick」（§5）驱动；`PricingTable` 的 memo 依赖 `at = revision.effectiveFrom` + `tier`（[PricingTable.tsx:42-48](../src/client/PricingTable.tsx#L42-L48)），tier 变即重建 | 已覆盖 |
| T10 | 面板打开期间跨过预定调价点 | 表格与折算须换价 | `activeRevision` 是阶跃函数，tick 触发即换；跨调价点的整段会话折算保留既有声明文案（[CompositeSection.tsx:93-97](../src/client/CompositeSection.tsx#L93-L97)） | 已覆盖 |
| T11 | 会话模型是已下线旧名 | `deepseek-v4-flash` 等按 Flash 计价 | 别名表 + note 保留（§2.7） | 已覆盖 |
| T12 | 会话模型不在官方价目表 | 落到 `FALLBACK_MODEL_ID`；原 note 结尾「可点击上方模型行切换计价模型」指向已删除的交互（[CompositeSection.tsx:103-108](../src/client/CompositeSection.tsx#L103-L108)） | 冻结新文案，唯一来源为 api-design §2.7：`当前模型 {id} 不在官方价目表中，已按 {name} 单价估算`（`{name}` 取 `pricing.name`，不硬编码） | **D-3**（§2.7） |
| T13 | 会话未选择模型（`modelSelection` 无 next 且无 lastUsed → `sessionModelId === null`） | 现实现按 Flash 计价，且「未价内」note 因 `sessionModelId !== null` 条件而**不显示** → 面板静默按 Flash 折算，用户无从知道计价模型不是本会话模型 | 补一条 null 文案，唯一来源 api-design §2.7：`本会话尚未选择模型，已按 {name} 单价估算` | **D-3**（§2.7） |
| T14 | `tokenUsage` 投影未就绪（新会话首帧） | `usage === undefined` | 显示「当前会话暂无 token 用量数据。」+ 综合单价 `—`（[CompositeSection.tsx:61-62](../src/client/CompositeSection.tsx#L61-L62)） | 已覆盖 |
| T15 | 会话存在但计费为 0（`totalTokens === 0`） | 除零风险 | `compositePerYiTokens` 显式返回 0 且 `billed` 门禁走 `—`；`cacheHitRate` 返回 null → `—`（[pricing.ts:229-266](../src/client/pricing.ts#L229-L266)） | 已覆盖 |
| T16 | 会话模型属于第三方（非 DeepSeek 官方定价） | 按 Flash 折算，数值与实际账单无关 | note（D-3 文案）承担声明；不伪造 | 已覆盖 |

## 3. 面板 UI（A / B 各自的 PanelShell）

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| U1 | 视口高 < 面板高（小窗/低分屏） | 现实现只做 left/top 夹取（[index.tsx:134-150](../src/client/index.tsx#L134-L150)），top 夹到 12px 后面板底部溢出被裁，「综合单价」行读不到 | PanelShell 样式增补 `max-height: calc(100vh - 24px)` + `overflow: auto`，写入 §2.8 `STYLE` 契约 | **D-4**（§2.5/§2.8） |
| U2 | 锚点所在容器滚动 | 面板脱位 | 已用捕获阶段 `scroll` 重定位（[index.tsx:153](../src/client/index.tsx#L153)） | 已覆盖 |
| U3 | 锚点被移除（utilities 行响应式折叠/槽位被平台隐藏） | `place()` 不检查锚点在档 → `getBoundingClientRect()` 全 0 → 面板被夹到 (12, 12) 悬浮在页面左上 | PanelShell 契约补一条：锚点不在 `document` 内 → 触发 `onClose`（与焦点归还的 `document.contains` 检查同思路，[index.tsx:175](../src/client/index.tsx#L175)） | **D-5**（§2.5） |
| U4 | 焦点归还目标已卸载 | `focus()` 抛/焦点丢失 | 已有 `document.contains(target)` 守卫 | 已覆盖 |
| U5 | A 面板与 B 面板同时打开 | 两面板各自监听外部 `pointerdown`，点 B 锚点 → A 关 + B 开，不会共存 | 记录为预期行为（非模态互斥） | 记录 |
| U6 | 两面板同时开时按 Escape | 各自 `onClose`，同时关闭 | 无冲突 | 记录 |
| U7 | 屏幕阅读器播报洪水 | A 胶囊每秒重渲染，`aria-live` 文本只在 label 变化时变 → 每个边界播报一次（可取）；B 胶囊若也挂每秒/每 5 秒变化的 live 区域，会把 A 的播报淹没（余额每 5s/60s 刷新） | 契约约束：**播报权只归 A 胶囊的时段 label**；B 胶囊不得新增 live 区域，余额状态变化经胶囊 `aria-label` 承载（读取按需） | **D-6**（§4/§5） |
| U8 | 深/浅主题中途切换 | 面板配色滞后 | 全部走 DSH CSS token（`styles.ts` 现状） | 已覆盖 |
| U9 | 浏览器缩放 / 高 DPI | 夹取用实测 `offsetWidth/Height`，无硬编码像素依赖 | 已覆盖 | 已覆盖 |
| U10 | 面板打开时插件被禁用/页面热重载 | 组件卸载 | 监听全清理（契约 §2.5 验收项） | 已覆盖 |
| U11 | 面板与 DSH 自身弹层（token 统计对话框等）叠加 | 两个非模态层互相以外部点击关闭 | 记录：面板非模态、不抢焦点，行为与 DSH 自研统计对话框一致 | 记录 |

## 4. API key 路径（宿主 `/api` 路由）

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| K1 | 无密钥（credential 未存、env 未导出） | 现文案「未配置密钥」，key 缺失是配置事实不是网络故障 | 保留（§3.1 `no-key`）；resolve 顺序 = credentials → `process.env`（[index.ts:130-142](../src/index.ts#L130-L142)） | 已覆盖 |
| K2 | 密钥在 Models 页轮换 | 需下一轮生效 | 每请求 resolve，无缓存 | 已覆盖 |
| K3 | credentials 返回 `{ value: '' }` | 空串当命中 → 401 风暴 | 已有 `value.length > 0` 守卫后落到 env | 已覆盖 |
| K4 | 401/403（密钥被上游拒绝） | 与「无密钥」是两件事：badge 都显示泛化「查询失败」时用户会去查配置项而密钥其实存在 | 展示层映射分开：`unauthorized` → 「密钥无效」（§3.5 文案表，签名不变） | **D-7**（§3.5） |
| K5 | 上游 429 限流 | 多标签同拍会撞限流 | 归 `api` code → `nextPollDelayMs` 退避（5s→10s→20s→30s 封顶，[balance.ts:100-104](../src/client/balance.ts#L100-L104)）+ ±10% 抖动 + 宿主 1.5s 合并窗口（[index.ts:61](../src/index.ts#L61)） | 已覆盖 |
| K6 | 上游挂死：10s 超时 > 5s 节奏 | 请求堆积 | `inFlight` 单飞门禁（[balance.ts:195-197](../src/client/balance.ts#L195-L197)）+ `AbortSignal.timeout`（[balance-api.ts:74](../src/balance-api.ts#L74)） | 已覆盖 |
| K7 | `baseUrl` 配成 `api.deepseek.com`（缺 scheme）/ 尾斜杠 | fetch 抛 → 归 `network`，用户看到「无法连接」而非「配置写错」 | schema 不做正则（宿主 `resolveConfig` 兜底 + code 承担解释）；文档给出示例值 | 记录 |
| K8 | 企业代理/离线环境 | Node 侧 `global fetch` 不读 `HTTP_PROXY`，DSH 的 http-proxy 服务不参与插件请求 → 表现同「无法连接」 | DETAIL 写明：上游不可达时 badge 为「查询失败」，插件不走 DSH 代理配置 | 记录 |
| K9 | `is_available: false` | 余额不可用（事实，非错误） | `isAvailable=false` → tone `low` + 文案「余额不可用」 | 已覆盖 |
| K10 | `is_available: true` 且 `balance_infos: []` | `entries` 空 → 现 `badgeBalanceText` 落到 `failureCount === 0 && !loading` 分支 → 显示 `—`，而 `—` 的既有含义是「从未成功查询」→ 语义碰撞 | 定义「成功但无钱包」文案（建议「无余额记录」，tone `none`），`—` 仅留给「尚未查询」 | **D-8**（§3.5） |
| K11 | 网关/登录页劫持返回 HTML | JSON 解析抛 | 归 `invalid-response`，不伪造 0（[balance-api.ts:87-92](../src/balance-api.ts#L87-L92)） | 已覆盖 |
| K12 | 上游字段类型漂移（`total_balance` 变 number） | 现解析要求 string，抛 `invalid-response` | 保留严格解析：格式异常就报异常，不做数字→字符串隐式转换 | 已覆盖 |
| K13 | 金额字符串形态：`'0E-16'`、`'-0.5'`、`'1e2'`、亚分 `'0.004'` | 相加/比较/展示三处都要稳 | `addDecimalStrings` 容忍科学计数（§2.4）+ 展示规则（§2.8：两位截断、亚分正数 `<0.01`）。**缺口**：负数与 `isAvailable` 判定 —— 现定义「account 路径 = 任一币种 total > 0」（§2.4），负余额（信用/更正）会被判为「余额不可用」，与 `is_available` 语义不符 | **D-9**（§2.4/§2.8） |
| K14 | 客户端收到 `ok:true` 但无 `value`／信封非 JSON／HTTP 404／HTTP 401 | 客户端本地故障码 | §3.2 只登记了**宿主** code 表（`no-key…disabled`），浏览器侧码（现实现有 `host-missing` / `transport`，[balance.ts:134-148](../src/client/balance.ts#L134-L148)）在 v2 契约里没有归属，而 badge 文案要按它分派 | **D-10**（§3.3 新增浏览器侧 code 表） |
| K15 | 启用余额包后未重启宿主 → 路由 404 | 首装/启停的高频路径，现文案「宿主半侧没有加载余额路由…重启 dsh web 后生效」随详情块删除而消失 | 文案随 D-10 迁到 badge/面板 note，不丢 | **D-10** |

## 5. 账号路径（官方 `ctx.remote.account.getBalance`）

官方实现事实（装机内 asar）：`getBalance(client)` 在未登录/授权变更时返回 `null`（`dsh-deepseek-account/src/index.ts:247`），载荷是 `{status:'ready', value, bonusWallets}` 或 `{status:'failed'}`（`src/types.ts:61-70`），上游是 `GET /api/v0/users/get_user_summary`，默认超时 30s（`balanceTimeoutMs`，`src/details.ts:55`）。浏览器消费范式见 `dsh-client-ui-settings-account/src/client/index.ts:45,87-91`。

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| A1 | `remote.account` 命名空间缺失（headless profile、account 包被禁用、0.2.0 未含该包） | 探测方式未知（属性存在性 vs 代理访问抛错）→ 若探测本身抛错会炸掉装配 | `probeAccountRemote` 绝不 throw + 装配包 try/catch；`accountAvailable=false` → auto 回落 apikey，显式 `account` 显示「账号服务未启用」。探测方式属 §10 核实项 #1 | 已覆盖（§3.3）+ 装机核实 |
| A2 | 未登录 → `value === null` | 需与「查询失败」区分 | `ACCOUNT_CODES.signed-out` → badge「未登录」；auto 回落 apikey（§3.3 映射已定） | 已覆盖 |
| A3 | **登出粘性**：`signedOut` 一旦为 true，auto 永久走 apikey | 用户随后登录 → 胶囊仍显示 API key 余额，**永不**回到账号路径，直到刷新页面。这是账号路径最容易踩的行为洞 | `signedOut` 必须带 TTL 复探：契约加配置 `accountRetryMs`（默认 600_000，钳 [60_000, 3_600_000]）+ `BalanceState.accountCheckedAt`，store 在 TTL 到期后把 `signedOut` 复位再交 `resolveMode`。`resolveMode` 签名不变 | **D-11**（§3.1/§3.4） |
| A4 | 授权中途过期（官方清 grant 并广播 `deepseek-account/session-expired`） | 后续 `getBalance` 返回 `null` | 与 A2 同路径：ready → signed-out 迁移，badge 从金额变「未登录」，auto 回落 apikey，TTL 后复探 | 已覆盖（依赖 D-11） |
| A5 | 运行中切换授权（多 grant） | 官方语义同样返回 `null` | 同 A2；不缓存跨授权数据（每周期新建 metadata） | 已覆盖 |
| A6 | `{status:'failed'}`（上游失败/30s 超时） | 契约里 `resolveMode` 的输入只有 `available`/`signedOut`，`failed` 不在其中 → 连续失败仍每 60s 撞账号路径，不影响 apikey 可用性时用户白等 | 明确冷却语义：连续 N 次（建议 2）`account-failed` → 置 `failedCooldown`（TTL 60s）→ `resolveMode` 输入增该字段，reason 复用已存在的 `'account-failed'` 回落 apikey | **D-12**（§3.3/§3.4） |
| A7 | Remote 信封 `!ok`（连接断开/生成期重建/宿主内部抛错） | 是「通道或该次调用失败」，**不等于**「账号服务不可用」：官方把方法体任何抛出折成 `ok:false/gateway/internal`，账号服务健康时也会抛（凭证记录异常）；metadata 走 strictObject，多字段即 `bad-request` | **已改写（复核 B1）**：`ok:false` 一律归 `account-failed` 走 60s 冷却；`remote-unavailable` 只由装配期命名空间探测缺失产生（api-design §3.3） | **D-13**（§3.3/§3.4） |
| A8 | 30s 上游超时 vs 60s 节奏 | 一次调用吃掉半周期，可见性变化触发的补查会撞在途 | store 单飞（`inFlight`）+ 隐藏停表规则照搬到账号路径 | 已覆盖 |
| A9 | `balanceTimeoutMs` 官方默认 30s 不可配 | 慢网下 badge 长期 `loading` | 接受（不改官方服务）；`loading` 期间 badge 保留旧值 + tone `stale` | 记录 |
| A10 | metadata 的 `version` 为空（构建未注入 `DSH_CLIENT_VERSION`） | 官方 metadata 构造对空版本不容忍（`dsh-client-ui-settings-account/src/client/client-metadata.ts:16-24`）→ `metadata()` 调用抛，store 约定「throw 必为 `TransportFailure`」被打破 | 装配层对 `metadata()` 调用包 try/catch → 归 `ACCOUNT_CODES.failed`（`account-failed`，可重试；说「宿主未提供账号服务」是错误诊断，见复核 B1）；构建侧 `define` 已保证（§7），双保险 | **D-14**（§3.3/§5） |
| A11 | UI 语言中途切换 | metadata 的 `locale` 陈旧 | `metadata` 是 `() => accountClientMetadata(ctx.locale.getSnapshot().active, …)`，每调用取快照（§5 装配已定） | 已覆盖 |
| A12 | 官方余额隐私位（Platform 的余额隐藏开关） | 官方账号 UI 有自己的显示开关；插件余额不受它约束，共享屏幕/投屏时泄露余额 | 列为 §10 核实项 #6：查官方 client 侧是否暴露该位（如 `settings-account` 的隐私/隐藏设置投影）。若存在且可读，接入为「隐藏时显示 `•••`」；不存在则记为已知取舍 | 待核实（需用户决策） |
| A13 | 多标签页 / 桌面多窗口在账号路径 | 浏览器侧 1.5s 合并窗口只作用于 apikey（宿主路由），`remote` 调用每 tab/每窗口各一次 → N tab × 每 60s | 接受为已知取舍（60s + ±10% 抖动，官方服务端每秒量级无压力），跨 tab 去重需广播，明确不做 | 记录（D-15 注记） |
| A14 | 探针与查询之间的登录态变化（先 `null` 后 `ready`） | 展示抖动（未登录 → 金额） | 每周期独立判定 + TTL 复探，抖动幅度 ≤ 一个节奏，可接受 | 已覆盖 |

## 6. 模式、配置与热更新

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| M1 | `mode` 在 patch 里改 + 宿主重启 | 浏览器须跟随 | `config` 在 ok 与 failure 中都携带，下一周期生效（§3.2） | 已覆盖 |
| M2 | 宿主重启/HMR 空窗期请求 | 404 / 502 | D-10 的 `transport`/`host-missing` → 退避，恢复后自愈 | 已覆盖（依赖 D-10） |
| M3 | `mode:'account'` 且账号不可用（无命名空间/未登录） | 无回落（显式模式无回落是设计决定） | badge「账号服务未启用」/「未登录」+ 面板 note 指向配置 | 已覆盖 |
| M4 | `mode:'apikey'` 且无密钥 | badge「未配置密钥」 | 已覆盖（K1） | 已覆盖 |
| M5 | auto 双失败（无密钥 + 未登录） | badge 显示哪条？ | 明确取**本周期生效 source** 的 `lastError`（auto 此时是 apikey）→「未配置密钥」；`sourceBadgeText` 显示「API key」。写进文案表，避免实现期二选一 | **D-7**（§3.5） |
| M6 | `intervalMs` 钳到 1000、`accountIntervalMs` 钳到 15000 | 极小节奏放大上游压力 | 钳位区间已在 §3.1；抖动 + 合并窗口在上游侧 | 已覆盖 |
| M7 | probe 成功但响应无 `config`（旧宿主/半升级） | 节奏与阈值取不到 | `configReady=false` → 用默认值，不报错（§3.4） | 已覆盖 |
| M8 | probe 失败（404/网络） | 配置全默认 | probe 失败非致命（§3.2 已定），查询继续携带 `config` 时再热跟随 | 已覆盖 |
| M9 | `lowBalanceThreshold` 热改 | tone 立即变 | 随响应携带 → 纯展示函数，立即生效 | 已覆盖 |
| M10 | `mode` 写成非法值（schema 之外的手工注入） | 未定义行为 | 宿主 `resolveConfig` 兜底为 `'auto'`（与现 [index.ts:112-121](../src/index.ts#L112-L121) 同风格），并记一次 warn | 记录（实现约束） |

## 7. store 生命周期与调度

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| S1 | 会话切换（`sessionId` 变）→ slot 组件卸载重挂 | 引用计数 1→0→1，每次「立即 probe + 查询」→ 快速切换会话打上游（apikey 有 1.5s 合并吸收；账号路径**无合并**，见 A13） | acquire 的 0→1 立即查加「新鲜窗口」：距上次成功 < 5s 则只排程不立查 | **D-16**（§3.4） |
| S2 | 同页多消费者（胶囊 + 面板） | 双 store 双轮询 | 模块级单 store + 引用计数（§5），面板共用 | 已覆盖 |
| S3 | 页面长时间隐藏（数天）后显示 | 立即补查一次，`failureCount` 保留（恢复后节奏仍按退避档位） | 现规则照搬 | 已覆盖 |
| S4 | 隐藏期间上游恢复 | 不可见时不查（省电），显示即刷新 | 已覆盖 | 已覆盖 |
| S5 | 页面卸载 / 路由整页跳转 | 定时器随文档销毁 | 无跨文档泄漏 | 已覆盖 |
| S6 | 首帧（页面刚加载） | badge「查询中…」 | `loading` 初值 + 首次 acquire 立查，秒级替换 | 已覆盖 |
| S7 | 快速连续 acquire/release（StrictMode 式双挂载、虚拟列表抖动） | 重复启停 | 释放函数幂等（现 `released` 标志，[balance.ts:258-265](../src/client/balance.ts#L258-L265)） | 已覆盖 |
| S8 | 系统时钟回拨：`fetchedAt` 落在未来 | 新鲜窗口判定失真（负差值） | 新鲜窗口用绝对值比较（实现约束）；`stale` 判定不依赖时间差（依赖 `failureCount`），无额外风险 | 记录 |
| S9 | 两半构建不一致（宿主旧、浏览器新） | v2 已删 stamp 提示行 → 只表现为失败；404 场景由 D-10 文案覆盖，非 404 的 stamp 漂移无提示 | 接受：构建一致性由 CI `git diff --exit-code -- packages/*/lib` + 同包同 stamp 保证（§7） | 记录 |

## 8. 宿主半侧与安装 / 启停生命周期

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| H1 | 只启用 timeslot | 只有时段胶囊（order -1）；无余额、无宿主路由 | 已覆盖（§6 标识符表；order 只影响并排顺序） | 已覆盖 |
| H2 | 只启用 balance | 只有余额胶囊（order -2）；其面板的 tier 由 core 自算 → 价目表/单价仍按当前时段 | 已覆盖（core 共享算法，§8-1） | 已覆盖 |
| H3 | 两个都启用 | 两胶囊并排（余额在左，时段在右），互不共享运行期状态 | 已覆盖（§8-4 独立启停） | 已覆盖 |
| H4 | **启停的生效边界**：禁用余额包 | 浏览器半在**页面刷新前**仍在（已加载模块代际），宿主半在**宿主重启前**路由仍在 → 胶囊继续显示并轮询 | 写进 DETAIL：启用/禁用余额包 = 刷新页面 + 重启 `dsh web` 才完全生效 | 记录（D-15 文档注记） |
| H5 | 无 `connection` 服务（headless profile） | 路由无法注册 | 宿主早退 + 一次 error 日志（现 [index.ts:219-222](../src/index.ts#L219-L222)），插件纤维护活 | 已覆盖 |
| H6 | 路由注册抛（路径重复/契约变更） | 余额整条链路停用 | 宿主 catch + error 日志（现 [index.ts:241-245](../src/index.ts#L241-L245)），浏览器侧表现为 404 → D-10 文案 | 已覆盖 |
| H7 | 与旧版 `liangwengu` 并存（迁移期） | 路由名与 slot entry id 都不同（`/api/liangwengu-balance.balance` vs `/api/liangwengu.balance`；`梁文谷·峰谷时段` vs `梁文谷`）→ 合法共存，表现为**两枚胶囊并排** | 共存不崩溃；DETAIL 建议迁移时卸载旧包（避免用户以为重复计数） | 记录 |
| H8 | `/api` 载体鉴权/Host 栅栏先于插件 handler | 浏览器未认证 → 载体直接 401 | 归 D-10 的 `transport`，不泄漏 key（key 从不出宿主） | 已覆盖 |
| H9 | 两个 profile 并行运行 | 各自进程内注册路由/槽位 | 天然隔离 | 记录 |
| H10 | DSH 0.1.x 安装 v2 | `engines.dsh: ">=0.2.0"` + peer `cordis >=4.1.0` 双门禁拒绝 | 已覆盖（§6） | 已覆盖 |
| H11 | 上游余额端点文档口径 | 官方 `get-user-balance` 有频率说明；退避与合并窗口的量级需装机复核（§10） | 列为核实项 #7（限流阈值证据） | 待核实 |

## 9. wire 与数值边界

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| W1 | 宿主把 `total` 序列化成 number（§8-2 要求十进制字符串） | 浏览器数字往返 → 精度漂移 | 客户端解析校验 `typeof total === 'string'`，不合规归协议失败码（D-10 表内），不做隐式 `String()` | **D-10**（§3.2 加一句客户端校验） |
| W2 | 未知币种（非 CNY/USD） | 符号缺失 | `formatWalletAmount` 保留「`EUR 12.00`」式裸码回退（现 `currencySign` 规则迁移，[balance.ts:274-280](../src/client/balance.ts#L274-L280)） | 记录（实现约束） |
| W3 | 同币种多钱包（充值 + 赠金同 CNY） | 重复行/相加错序 | §2.4 按币种合并（`addDecimalStrings`），`entries` 每币种一条 | 已覆盖 |
| W4 | 巨额（`'9999999999.99'`）→ badge 变宽挤压 header | 布局挤压 | 官方契约最多 CNY/USD 两条（W5），宽度可控；样式 `white-space: nowrap` + 省略号兜底 | 记录（实现约束） |
| W5 | 币种条目数 > 2（官方未来扩币种） | badge 文本线性变长 | 显示全部条目（与现实现一致，[balance.ts:287-289](../src/client/balance.ts#L287-L289)），不引入「+N」折叠机制 | 记录 |
| W6 | `'0E-16' + '10.50'` / 亚分 / 负数 | 展示与 tone 判定 | `addDecimalStrings` + 展示规则；负数语义随 D-9 一并冻结 | **D-9** |
| W7 | 千分位与官方 Platform 口径 | 用户拿 badge 与官网账单对不上 | §2.8 规则（两位小数千分位、正数截断到分、亚分 `<0.01`）为权威；测试夹具按官网示例锁 | 已覆盖 |

## 10. 部署形态与可访问性

| 编号 | 边界 | 触发与后果 | v2 处置 | 判定 |
| --- | --- | --- | --- | --- |
| P1 | 多人共用一个 DSH 部署（`dsh web` 在服务器） | 所有浏览器读同一宿主密钥/同一 DSH 账号余额 → 余额不属于观看者本人 | 单租户假设写进 DETAIL，并声明「余额反映宿主的密钥/账号，不是登录浏览器用户的」 | 记录（D-15 文档注记） |
| P2 | 桌面 Electron 多窗口 | 每窗口一个 store → 每窗口各轮询 | 见 A13/A14，接受 | 记录 |
| P3 | 键盘用户 Tab 环游 | 面板非模态，可 Tab 出面板 | 契约 §2.5（不锁焦点）+ 打开即入面板 | 已覆盖 |
| P4 | 屏幕阅读器读胶囊 | 每秒改名会让 SR 反复打断 | A 胶囊 `aria-label` 含时段+余额、倒计时走 `aria-describedby`、label 变化经 live 区播报一次（现 [index.tsx:238-258](../src/client/index.tsx#L238-L258)）；B 胶囊遵循 D-6 约束 | 已覆盖 + D-6 |
| P5 | 数字/货币格式随 locale 变化 | 中英界面货币不一致 | 货币符号固定 `￥`/`$`（官方规则），文案走 locale 字典（§6）；数字格式不本地化 | 记录 |

---

## 11. 契约增补清单（D-1…D-17）

**已闭合**：D-1…D-17 全部采纳，已写回 [api-design.md](./api-design.md) 对应 §（正文以 `D-n` 标注来源）。本表保留为决策来源索引，不再单独演进；后续变更只改 `api-design.md`。

采纳后需写回 `api-design.md` 的对应 §。分三档：**必须**（不改就会写出错误行为）、**建议**（小成本避免可预见的坏体验）、**文档**（只写说明，不加机制）。

| 编号 | 目标 § | 内容 | 档位 |
| --- | --- | --- | --- |
| D-1 | §4 | A 胶囊每秒 tick 的 `document.hidden` 停表 / 可见即按秒边界恢复 | 建议 |
| D-2 | §2.6、§4 | 节假日表覆盖末日过旧时面板显示「数据覆盖至 {末日}，次年安排公布后需更新」；实施时先核实 2027 年安排是否已公布 | 建议 |
| D-3 | §2.7 | 冻结两条文案：模型未价内（去掉「点击上方模型行」）、会话未选模型 | 建议 |
| D-4 | §2.5、§2.8 | 面板 `max-height: calc(100vh - 24px)` + `overflow: auto` | 建议 |
| D-5 | §2.5 | 锚点离开文档 → 关闭面板 | 建议 |
| D-6 | §4、§5 | 播报权只归 A 胶囊时段 label；B 胶囊不得新增 live 区域 | 必须 |
| D-7 | §3.5 | badge/note 文案表：`unauthorized`→「密钥无效」；auto 双失败取本周期 source 的错误 | 必须 |
| D-8 | §3.5 | 「成功但无钱包」文案（建议「无余额记录」），`—` 只留给「尚未查询」 | 必须 |
| D-9 | §2.4、§2.8 | account 路径 `isAvailable` = 任一币种 `total ≠ 0`（含负）；负数金额展示与相加规则冻结 | 必须 |
| D-10 | §3.2、§3.3 | 登记**浏览器侧** code 表：`host-missing`(404) / `transport`(非 2xx、网络、信封畸形) / `malformed`(ok 缺 value、`total` 非 string)；并保留 404 的「重启 dsh web」文案 | 必须 |
| D-11 | §3.1、§3.4 | `accountRetryMs`（默认 600000，钳 [60000, 3600000]）+ `BalanceState.accountCheckedAt`；`signedOut` 带 TTL 复探 | 必须 |
| D-12 | §3.3、§3.4 | 连续 2 次 `account-failed` → 冷却（TTL 60s）回落 apikey；`resolveMode` 输入增 `failedCooldown` | 必须 |
| D-13 | §3.3、§3.4 | **复核 B1 改写**：`ok:false` → `account-failed`（60s 冷却）；`remote-unavailable` 仅由装配期 `probeAccountRemote === false` 产生；`accountAvailable` 不再被运行期 `!ok` 打掉 | 必须 |
| D-14 | §3.3、§5 | 装配层对 `metadata()` 调用包 try/catch → 归 `account-failed`（非 `remote`），保证「throw 必为 `TransportFailure`」不变量 | 建议 |
| D-15 | DETAIL/README | 已知取舍注记：账号路径无跨 tab 合并；启停需刷新页面 + 重启宿主；单租户部署；插件不走 DSH 代理配置 | 文档 |
| D-16 | §3.4 | acquire 0→1 的立即查询加 5s 新鲜窗口（绝对值比较） | 建议 |
| D-17 | §10 | 追加核实项：#6 官方余额隐私/隐藏位；#7 官方余额端点限流口径 | 文档 |

实施后 `api-design.md` §9 测试面须补的夹具断言：

1. `mode.test`：`signedOut=true` 且 `accountRetryMs` 到期 → 恢复 account 路径（D-11）。
2. `mode.test`：连续 2 次 `account-failed` 的冷却与恢复（D-12）；`ok:false`（`gateway/internal` 等）**不得**打掉 `accountAvailable`（B1 回归）。
3. `snapshot.test`：负数与 `'0E-16'` 的 `isAvailable` / `addDecimalStrings` / `formatWalletAmount`（D-9）。
4. `wire.test`：404、非 2xx、`ok` 缺 `value`、`total` 为 number 四类 → 对应 code 与 badge 文案（D-10、W1）。
5. `view.test`：`entries: []` + `isAvailable: true` 的 badge 文案（D-8）；auto 双失败取 apikey 错误（D-7）。
6. `panel-shell.test`：锚点移出文档 → `onClose`（D-5）；视口高 300px 面板可滚（D-4）。
7. `time-slot.test`：表覆盖整月 → 不抛、`00:00:00`（T7）；`document.hidden` 停表（D-1，jsdom）。
8. `composite.test`：`sessionModelId` 为 null 与未价内两条文案（D-3）；`totalTokens=0` → `—`（T15）。

## 12. 明确不处理（写进文档的取舍）

- 浏览器时钟漂移（T1）、中国时区政策变化（T6）：插件级/机器级更新，无运行期对策。
- 上游 30s 超时不可配（A9）：不侵入官方服务配置。
- 跨 tab / 跨窗口的账号路径调用去重（A13、P2）：需要广播层，与轻量目标冲突。
- 多租户部署下的「余额归属」（P1）：声明即边界。
- 旧别名模型、未价内模型的精确账单折算：官方价目表只覆盖两枚官方模型，声明文案承担不确定性（T11、T16）。
- 调价点前后的分段折算：整段会话按当前价折算，既有 note 声明（T10）。
