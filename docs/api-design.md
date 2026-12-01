> **发布形态已更新（1.0.1）**：本文写于「两个独立 bundle」阶段。最终发布是**一个包 + 两根 patch 行**（组件 = 行），两根行靠 `config.half` 区分，客户端 `apply(ctx, config)` 逐行分派；`@liangwengu/timeslot` 与 `@liangwengu/balance` 已降为私有内部包，不再单独安装。其余契约（槽位 id、order、路由、文案表、不变量）仍然有效。
# 梁文谷 v2 — API 契约设计（冻结后开始实施，本轮不写实现代码）

本文是两个 bundle 与共享 core 的**全部对外接口**。实施期代码只实现本文签名；新增/修改任何导出必须先改本文（契约先行）。测试只加载构建产物、只依赖 §9 的测试面。

运行时边界条件（98 条）与判定见 [docs/edge-cases.md](./edge-cases.md)；其中 17 条契约增补 D-1…D-17 已全部采纳并写回本文，正文以 `D-n` 标注来源，该文档只作决策索引，不再单独演进。

## 0. 使用规则

1. 跨模块 import 只允许出现在 §1 依赖图允许的边上；实现中出现新边 = 契约违规。
2. 本文签名是实现与验收测试的唯一依据；实现内部私有函数不受本文约束。
3. 每个 lib 产物的公开导出集合 = 该模块导出 + §9 测试面再导出，不得更多（防 API 漂移）。

## 1. 依赖规则与模块图

```
packages/core (私有库，构建期内联，无 DSH 运行时依赖)
  react ─(peer/type)─┘        仅 panel-shell / PricingTable / CompositeSection 用 react
packages/timeslot/client.tsx ──► core: time-slot, holidays, pricing, panel-shell, PricingTable, styles, format
packages/balance/host.ts      ──► 包内 host/balance-api（HTTP + 解析 → ApiKeyBalance）
                              └─► core: snapshot（fromApiKeyBalance，把 ApiKeyBalance 映射成 BalanceSnapshot）
packages/balance/client.tsx   ──► core: pricing, time-slot(档位标签), panel-shell, CompositeSection, snapshot, styles, format
                              └─► 包内 client: store, wire, account, mode, balance-view
```

宿主半侧允许 import core 的纯函数（`snapshot`），因为 core 无 `@deepseek-ai/*`、无 cordis，内联进 `lib/index.js` 后仍是零运行时依赖；不用包边界换一次映射逻辑的重复实现。

方向规则（高内聚低耦合的硬约束）：

| 规则 | 内容 |
| --- | --- |
| D1 | core 不 import 任何 `@deepseek-ai/*`（含 type-only；账号类型在 core 内以结构化类型重复声明，见 §2.4） |
| D2 | core 不 import cordis；对 DSH 服务的一切接触只发生在两个 bundle 的 client/host 适配层 |
| D3 | balance 与 timeslot 互不 import；共享逻辑在 core，各 bundle 只放自己的传输/装配 |
| D4 | 传输（Transport）是接口不是实现：store 只认 §3.2 的 `Transport`，不知道 fetch 也不知道 remote |
| D5 | 宿主半侧零官方账号依赖（账号路径整体走浏览器 Remote） |
| D6 | 对 `dsh-deepseek-account` 的 type-only import 只允许出现在 `balance/src/client/account.ts` 一处 |

## 2. packages/core 公开 API

### 2.1 core/time-slot（现 src/client/time-slot.ts 原样迁移）

```ts
// 档位类型 PriceTier 由 §2.3 定义（time-slot 反向 import pricing），此处不另立名字。
export function tierOf(now: Date): PriceTier
export function getSlotLabel(now: Date): string            // 「当前时段：梁文峰/梁文谷」
export function getSlotRemaining(now: Date): number        // 秒
export function formatCountdown(remainingSeconds: number): string
export function getBeijingSeconds(now: Date): number
export function getBeijingWeekday(now: Date): number
```

扫描上限：`getSlotRemaining` 向后最多扫描 32 天求下一峰期起点；节假日表覆盖整月（窗口内找不到下一峰期）时返回 0，展示 `00:00:00`，不抛（T7）。

### 2.2 core/holidays（现 holidays.ts 原样迁移）

```ts
export const HOLIDAY_SOURCE_URL: string
export const HOLIDAY_SPANS: readonly HolidaySpan[]
export function isStatutoryHoliday(date: BeijingDate): boolean
/** 数据新鲜度提示（D-2）：表内最末覆盖日 + graceDays（默认 180）早于 now → 返回面板脚注文案，否则 null。 */
export function holidayStalenessNote(now: Date, graceDays?: number): string | null
```

D-2 的核实项已闭合：2027 年放假安排已公布并入库（`HOLIDAY_SOURCE_URL` 现指向 2027 公告，国办发明电〔2026〕10 号），`HOLIDAY_SPANS` 覆盖至 2027-10-07；此后每年按 CONTRIBUTING 的年度更新仪式续表，超期由 `holidayStalenessNote` 在面板内提示，不做运行期联网取数。

### 2.3 core/pricing（现 pricing.ts 迁移 + 形态收窄）

本次顺带做一次**行为不变**的形态收窄（三处，见下），不重设计计价格式：`peak = offPeak × 2`、四桶口径、`0` 与 `—` 的门禁全部照旧。

```ts
export type PriceTier = 'peak' | 'offPeak'
export interface TierRate { readonly cacheHit: number; readonly cacheMiss: number; readonly output: number }
export interface RateRevision { readonly effectiveFrom: number; readonly offPeak: TierRate; readonly peak: TierRate }
/** 只剩 revisions：展示名不进定价对象。 */
export interface ModelPricing { readonly revisions: readonly [RateRevision, ...RateRevision[]] }
/** label 与 pricing 平级：模型叫什么不是定价数据。 */
export interface OfficialModel { readonly id: string; readonly label: string; readonly pricing: ModelPricing }
export const OFFICIAL_MODELS: readonly [OfficialModel, ...OfficialModel[]]
export const FALLBACK_MODEL_ID: string
export const PRICING_SOURCE_URL: string
export const PRICING_UPDATED_AT: string
export const LEGACY_MODEL_ALIASES: Readonly<Record<string, string>>
export function tierLabel(tier: PriceTier): string          // 「高峰时段」/「空闲时段」（文案冻结）
export function activeRevision(pricing: ModelPricing, atMs: number): RateRevision
export function nextRevision(pricing: ModelPricing, atMs: number): RateRevision | null
export function canonicalModelId(modelId: string | null | undefined): string | undefined
export function lookupPricing(modelId: string | null | undefined): OfficialModel | undefined
export function rateAt(revision: RateRevision, tier: PriceTier): TierRate
export function billedInputTokens(buckets: TokenBuckets): number
export function totalTokens(buckets: TokenBuckets): number
export function cacheHitRate(buckets: TokenBuckets): number | null
export function compositePerYiTokens(buckets: TokenBuckets, rate: TierRate): number
export function costYuan(buckets: TokenBuckets, rate: TierRate): number
export function formatMoney(value: number): string
export function formatRate(value: number): string
export function formatHitRate(rate: number): string
export function formatCompactTokens(value: number): string
export function formatBeijingDateTime(epochMs: number): string
/** 会话用量的四个互斥桶（provider 口径，单位 token）。 */
export interface TokenBuckets {
  readonly uncachedInputTokens: number   // 缓存未命中输入
  readonly cacheReadTokens: number       // 缓存命中读取
  readonly cacheWriteTokens: number      // 缓存写入：官方无独立价，按未命中价计
  readonly outputTokens: number          // 输出
}
```

三条收窄（行为不变，理由见 [review §8.3](./review-design-v1.md)）：

1. **`label` 出 `pricing`**：`OfficialModel.label`，`ModelPricing` 只留 `revisions`。消除 `entry.pricing.name` 这类「在定价对象里取展示名」。
2. **`rateAt` 不碰时间**：签名从 `(pricing, atMs, tier)` 收成 `(revision, tier)`。需要按时刻取费率的调用方先 `activeRevision(pricing, atMs)`，不再出现「手里已有 revision 却丢掉重算」。
3. **空值统一 `null`**：`nextRevision` 用 `null`（原 `undefined`）。迁移时**逐个**把 `!== undefined` 判断改成 `!== null`——`if (next)` 两种都安全，`!== undefined` 在 `null` 下会静默漏判。

早期草稿那种「按 `revision + tier + kind` 取单个费率、`TokenUsageBuckets{inputCached,cached,…}`、`cacheHitRate` 去 `null`、`compositePerYiTokens → null`」的形态**作废**：它把三个费率拆成三次调用、丢了缓存写入桶、合并了「命中率 0%」与「无输入」，并漏掉 `billedInputTokens`。

四桶语义即上式注释：`billedInputTokens` = 三个输入桶之和，`totalTokens` = 再加输出，`cacheHitRate` = `cacheReadTokens / billedInputTokens`（分母为 0 → `null`）。

空用量与 `—` 的归属（T15）：`compositePerYiTokens` 在 `totalTokens === 0` 时返回 `0`，**不返回 null**；展示层用 `totalTokens(usage) === 0` 门禁改走 `—`（现 `CompositeSection` 的 `billed` 布尔即此职责）。`cacheHitRate` 的 `null` 是「没有任何 prompt 侧用量」，与「命中率 0%」严格区分，不得合并。

### 2.4 core/snapshot（新；双路径统一模型，纯函数，零依赖）

```ts
export type WalletSource = 'apikey' | 'account'

/** 统一余额条目：详情块已删，只剩币种 + 总额。 */
export interface WalletEntry { readonly currency: string; readonly total: string }

export interface BalanceSnapshot {
  readonly source: WalletSource
  /**
   * 「上游说这笔余额可用」——不是「有余额」。
   * apikey 路径 = 上游 `is_available` 字段；account 路径恒 `true`（查询成功即 true）。
   * 账号零余额、赠金用尽都是 `true` + `total: "0.00"`，绝不解释成「余额不可用」。
   */
  readonly isAvailable: boolean
  readonly entries: readonly WalletEntry[]
  readonly fetchedAt: number
}

/** 官方 account.getBalance 载荷的结构化重述（D1：不 import 官方包）。 */
export interface AccountWalletLike { readonly currency: string; readonly balance: string }
export type AccountBalanceDetail =
  | { readonly status: 'ready'; readonly value: readonly AccountWalletLike[]; readonly bonusWallets: readonly AccountWalletLike[] }
  | { readonly status: 'failed' }

/** GET /user/balance 解析结果（§3.1 产物）。 */
export interface ApiKeyBalance { readonly isAvailable: boolean; readonly entries: readonly { readonly currency: string; readonly totalBalance: string }[] }

/** 十进制字符串精确相加（'0E-16' 等科学计数法容忍；不引入 bignum 依赖）。 */
export function addDecimalStrings(a: string, b: string): string
export function isPositiveDecimal(s: string): boolean

export function fromApiKeyBalance(raw: ApiKeyBalance, fetchedAt: number): BalanceSnapshot
/**
 * 仅接受 status:'ready'；value→充值、bonusWallets→赠金，按币种合并进 total。
 * `bonusWallets` 在官方类型与线上编解码器里都是必填，缺字段只可能来自畸形数据 → 抛错让调用方归 `malformed`，不做「视为空数组」的静默兜底。
 * `status:'failed'` 由账号传输层映射为 `account-failed`，**绝不折算成 0**。
 */
export function fromAccountDetail(detail: Extract<AccountBalanceDetail, { status: 'ready' }>, fetchedAt: number): BalanceSnapshot

/** `!isAvailable`（上游声明不可用）或任一币种 < threshold（负数同算）——沿用现语义。 */
export function isBalanceLow(snapshot: BalanceSnapshot, threshold: number): boolean
```

`isAvailable` 的归属（B4 修订）：它只回答「上游是否声明可用」。把它定义成「任一币种非零」会让账号零余额显示成「余额不可用」，与 §3.5「`—` 只表示从未查询成功」自相矛盾；早期草稿的 `isNonZeroDecimal` 因此作废，不再出现在导出面。需要「有没有钱」的场合用 `isBalanceLow` 与 tone。

负数语义冻结（D-9）：`addDecimalStrings` 支持带符号相加，结果可为负（形如 `-12.34`），不钳位、不取绝对值、不四舍五入；`isPositiveDecimal('0E-16')` 为 false。account 路径出现负数（欠费、退款冲账）按原样合并展示，`isBalanceLow` 视负数为低余额（tone `low`）。

### 2.5 core/panel-shell（从现 client/index.tsx 抽出，行为契约即验收标准）

```tsx
export interface PanelShellProps {
  readonly open: boolean
  /** dialog 可访问名。 */
  readonly label: string
  readonly anchorRef: React.RefObject<HTMLElement | null>
  readonly onClose: () => void
  readonly children: React.ReactNode
}
/** !open 时渲染 null。fixed 定位、视口夹取、底部翻转到锚点上方——与现实现一致。 */
export function PanelShell(props: PanelShellProps): JSX.Element | null
```

行为契约（验收逐条对应现 index.tsx 的三段 effect）：测量前 `visibility: hidden`；打开后焦点入面板、关闭归还锚点元素；非模态（不锁焦点）；Escape 与外部 pointerdown 触发 `onClose`；resize/scroll 重定位；组件卸载清理全部监听。

两条增补：

- 面板自身可滚（D-4）：面板类带 `max-height: calc(100vh - 24px)` 与 `overflow: auto`，视口高 300px 时表体滚动可见，不被裁切。
- 锚点脱离文档（D-5）：`anchorRef.current` 为 null 或 `!isConnected`（会话标题被删、侧栏换掉宿主节点）→ 触发一次 `onClose`，不留悬浮面板。

### 2.6 core/PricingTable（只读化，删 onPick）

```tsx
export interface PricingTableProps {
  readonly revision: RateRevision
  readonly tier: PriceTier
  readonly activeModelId: string
  /** 节假日表新鲜度脚注（§2.2 holidayStalenessNote 的产物，D-2）；null/undefined 不渲染该行。 */
  readonly holidayNote?: string | null
}
export function PricingTable(props: PricingTableProps): JSX.Element   // memo；行无 onClick，本会话行 aria-current="true"
```

### 2.7 core/CompositeSection（自算计价，文案更新）

```tsx
export interface CompositeSectionProps {
  /** slot props 的 useProjection('tokenUsage') 值；未就绪时传 undefined。 */
  readonly usage: TokenBuckets | undefined
  readonly sessionModelId: string | null
  readonly now: Date
}
export function CompositeSection(props: CompositeSectionProps): JSX.Element  // memo；内部完成 canonical→FALLBACK 链 + activeRevision + rateAt
```

内部固定：计价模型链 `canonicalModelId(sessionModelId) ?? FALLBACK_MODEL_ID`；删除「可点击上方模型行切换计价模型」句（该入口已随菜单精简移除，任何文案不得再指向它）。

两条兜底文案冻结（B3 统一，D-3）：`{id}` = 本会话模型 id，`{name}` = 实际计价模型的 `OfficialModel.label`（现为 `V4.1-Flash`；`ModelPricing` 收窄后不再持有名字），**均取自运行期数据，不得硬编码模型名**。

- 会话模型未价内（`canonicalModelId` 有值、`lookupPricing` 返回 `undefined`）：`当前模型 {id} 不在官方价目表中，已按 {name} 单价估算`
- 会话未选模型（`sessionModelId` 为 null/undefined）：`本会话尚未选择模型，已按 {name} 单价估算`

早期草稿的「本会话模型未收录官方价目表，按「深度求索 Flash」折算」作废：它丢了 `{id}`（用户不知道是哪个模型未价内），且把模型名写死成品牌名，与实际 `pricing.name` 不一致。[architecture-v2.md §7](./architecture-v2.md) 与 [edge-cases.md T12/T13](./edge-cases.md) 两份引用以本节为准。

旧别名（`LEGACY_MODEL_ALIASES` 命中）提示保留现文案。

### 2.8 core/styles 与 core/format

```ts
export const STYLE: string                       // 两 bundle 共用类（dsh-lwgu-* 前缀不变）；面板滚动类（D-4）只在此定义一份
export function formatWalletAmount(total: string, currency: string): string
// 官方 Platform Web 规则：CNY→￥ / USD→$，两位小数千分位；正数截断到分；亚分正数 → <0.01
// 负数（D-9）：负号在币种符号前，形如 -￥12.34；负数不适用「亚分 → <0.01」，-0.004 → -￥0.00
```

## 3. packages/balance 公开 API

### 3.1 host 半侧（包入口 `.`）

```ts
export const inject: readonly ['connection']
/** schemastery schema；行 config 校验即此 schema（默认值 = 括号内）。 */
export const Config: Schema<PluginConfig>
export interface PluginConfig {
  half?: 'timeslot' | 'balance'                   // 本行是哪个组件；缺省按 'balance'
  mode?: 'auto' | 'account' | 'apikey'            // 默认 'auto'
  intervalMs?: number                             // 默认 5000，钳 [1000, 3_600_000]
  accountIntervalMs?: number                      // 默认 60000，钳 [15000, 3_600_000]
  accountRetryMs?: number                         // 默认 600000，钳 [60000, 3_600_000]（D-11：account 登出/不可用后的复探 TTL）
  lowBalanceThreshold?: number                    // 默认 10，>=0
  apiKeyEnv?: string                              // 默认 'DEEPSEEK_API_KEY'
  baseUrl?: string                                // 默认 'https://api.deepseek.com'
}
/** 按行分派：`half: 'timeslot'` 的行走空操作，其余走余额宿主半侧。 */
export function apply(ctx: HostCtx, config?: PluginConfig): Promise<void> | void
/** 纯函数：默认值填充 + 钳位 + 非法值兜底（非法 mode → 'auto'，恰好一次 warn）。G3.13/M10 的断言对象。 */
export function resolveConfig(raw: unknown): PluginConfig
```

`resolveConfig` 是配置校验的**唯一**真相：`Config` schema 只负责插件管理页的表单渲染与早期拦截，两者的默认值与钳位区间必须一致（同表两列）。`Config` 的 `Schema` 来自 cordis 生态（`schemastery`）；若当前依赖树无法零新增地取得，则以 `ctx.config` 手写校验 + `resolveConfig` 兜底，并把该决定记进 §10-9，不得为了一个 `Schema` 引入未审计的第三方包。

`host/balance-api.ts` 包内私有（现 balance-api.ts 迁移，仅解析签名收窄到 §2.4 的 `ApiKeyBalance`）：

```ts
export const PUBLIC_BASE_URL: string
export class BalanceError extends Error { readonly code: 'no-key' | 'unauthorized' | 'network' | 'api' | 'invalid-response' }
export function fetchBalance(baseUrl: string, apiKey: string, timeoutMs?: number, doFetch?: typeof fetch): Promise<ApiKeyBalance>
export function parseBalanceResponse(raw: unknown): ApiKeyBalance
```

### 3.2 路由 wire 契约（权威，宿主与浏览器共用类型在 client/wire.ts）

```
POST /api/liangwengu-balance.balance        （Connection /api 载体；永远 HTTP 200）
请求体：{ "probe": true }  → 只回配置快照，不查上游
请求体：空 / {}            → apikey 查询（1.5s 合并窗口）
```

```jsonc
{ "ok": true,  "build": "<stamp>", "config": { "mode": "auto", "pollIntervalMs": 5000, "accountPollIntervalMs": 60000, "accountRetryMs": 600000, "lowBalanceThreshold": 10 } }
{ "ok": true,  "build": "<stamp>", "config": {…}, "value": { "source": "apikey", "isAvailable": true, "entries": [{ "currency": "CNY", "total": "110.00" }], "fetchedAt": 1730000000000 } }
{ "ok": false, "build": "<stamp>", "config": {…}, "error": { "code": "no-key", "message": "…" } }
```

宿主侧 code 表：`no-key | unauthorized | network | api | invalid-response | disabled`（`disabled` = mode 为 'account' 时收到查询请求，防御性）。`config` 字段在 ok 与 failure 中都携带（配置热跟随不变）。

```ts
// client/wire.ts
export const BALANCE_PATH = '/api/liangwengu-balance.balance'
export interface RouteConfig { readonly mode: ModeSetting; readonly pollIntervalMs: number; readonly accountPollIntervalMs: number; readonly accountRetryMs: number; readonly lowBalanceThreshold: number }
export interface RouteResponse {
  readonly ok: boolean; readonly build?: string; readonly config?: RouteConfig
  readonly value?: BalanceSnapshot
  readonly error?: { readonly code: string; readonly message?: string }
}
/** probe + 查询都经此 Transport；probe 失败不致命（配置走默认值）。 */
export function createApikeyTransport(deps: { post: (path: string, body: unknown) => Promise<RouteResponse> }): Transport & { probeConfig(): Promise<RouteConfig | null> }
```

浏览器侧 code 表（D-10，`TransportFailure.code` 在 apikey 路径的全部取值，写死）：

| code | 触发 | badge / note |
| --- | --- | --- |
| `no-key` `unauthorized` `network` `api` `invalid-response` `disabled` | 宿主回 `ok:false`，code 原样透传 | 见 §3.5 文案表 |
| `host-missing` | HTTP 404：路由未注册（宿主未重启、包未装） | note 必含「重启 dsh web 后生效」（原 `buildMismatchText` 的文案职责移到此） |
| `transport` | 非 2xx、fetch 抛错、响应非 JSON、信封缺 `ok` | 「查询失败」 |
| `malformed` | `ok:true` 缺 `value`；`entries[].total` 非字符串（W1） | 「查询失败」，绝不做数字往返 |

宿主 code 与浏览器 code 不重叠：`host-missing` / `transport` / `malformed` 只可能由浏览器侧产生，store 与文案层据此分流。

### 3.3 client 半侧传输与模式

```ts
// client/transport.ts —— store 唯一的取数抽象（D4）
export interface TransportFailure { readonly code: string; readonly message?: string }
export interface Transport {
  readonly source: WalletSource
  /** 成功返回快照；失败必 throw TransportFailure（store 不 catch 未知形状）。 */
  fetch(now: number): Promise<BalanceSnapshot>
}
```

```ts
// client/account.ts —— 官方 Remote 唯一适配层（D6）
// AccountClientMetadata 以 3 字段结构化重述（官方包不进 dependencies，服务名才是跨版本稳定的契约）；
// 若将来把官方包加进 devDependencies，只允许在此文件改回 type-only import。
export interface AccountClientMetadata { readonly version: string; readonly locale: string; readonly timezoneOffsetSeconds: number }
export interface AccountRemoteFailure { readonly code: string; readonly message?: string }
/** 官方信封是 RemoteResult：ok:false 必带 error（dsh-typert-protocol/types.ts:130-132）。 */
export type AccountRemoteResult =
  | { readonly ok: true; readonly value: AccountBalanceDetail | null }
  | { readonly ok: false; readonly error: AccountRemoteFailure }
export interface AccountRemoteLike { getBalance(m: AccountClientMetadata): Promise<AccountRemoteResult> }
export const ACCOUNT_CODES: { readonly signedOut: 'signed-out'; readonly failed: 'account-failed'; readonly remote: 'remote-unavailable' }
export function accountClientMetadata(locale: string, version: string | undefined): AccountClientMetadata
/** 探测 remote.account 命名空间：属性存在性即可（官方 remote.<ns> 是真实服务、无 Proxy，未装载即 undefined）；绝不 throw。 */
export function probeAccountRemote(remote: unknown): boolean
/** 映射：value=null→signedOut；status:'failed'→failed；ok:false→failed；ready→快照。 */
export function createAccountTransport(deps: { remote: AccountRemoteLike; metadata: () => AccountClientMetadata; now?: () => number }): Transport
```

账号路径失败面冻结（B1 修订，D-13、D-14）：

1. **`ok:false` 一律归 `ACCOUNT_CODES.failed`（`account-failed`）**，不归 `remote-unavailable`。官方把方法体抛出的任何非 RemoteError 异常折成 `ok:false / gateway/internal`（`dsh-api-gateway/src/index.ts:1516-1528`），而账号服务在命名空间完全健康时也会抛（凭证记录 type 不对 → `PlatformAuthError('storage')`，`dsh-deepseek-account/src/index.ts:437-447`）；metadata 走 `z.strictObject`，多一个字段即 `gateway/bad-request`。把这些判成「宿主未提供账号服务」会误伤健康账号。`error.code` 原样放进 `TransportFailure.message` 供诊断。
2. **`remote-unavailable` 只由装配层产生**：`probeAccountRemote(ctx.remote) === false` → `account: null`；store 在显式 `mode: 'account'` 且无 transport 时以该 code 收尾。运行期**不再**按 `!ok` 次数推断命名空间不可用。
3. **只有 `ok:true + value:null` 才算登出**（`signed-out`），其余 `ok:false` 都带 `error`。
4. `deps.metadata()` 与 `deps.remote.getBalance()` 整体包 try/catch：`metadata()` 抛出（缺 `DSH_CLIENT_VERSION`、`ctx.locale` 未注册、时区读取异常）归 `ACCOUNT_CODES.failed`（`account-failed`，可重试），**不归 `remote`**——命名空间明明存在，说「宿主未提供账号服务」是错误诊断。本函数**只 throw `TransportFailure`**（§8 不变量 6），装配层不再包第二层。冷却与 TTL 复探属 store 职责，见 §3.4。

```ts
// client/mode.ts —— 纯函数，auto 判定唯一归属地
export type ModeSetting = 'auto' | 'account' | 'apikey'
export type ModeReason = 'explicit' | 'account-signed-out' | 'account-failed' | 'account-unavailable'
/** store 每个轮询周期调用；决定本周期取数路径。auto：account 可用、未判定登出且不在失败冷却 → account，否则 apikey；显式模式无回落。 */
export function resolveMode(cfg: ModeSetting, account: {
  readonly available: boolean
  readonly signedOut: boolean
  /** account 连续失败冷却中（D-12，冷却 TTL 60s 由 store 算好传入）。 */
  readonly failedCooldown: boolean
}): { readonly source: WalletSource; readonly reason: ModeReason }
```

### 3.4 轮询 store（client/store.ts；传输无关）

```ts
export interface StoreConfig { readonly mode: ModeSetting; readonly intervalMs: number; readonly accountIntervalMs: number; readonly accountRetryMs: number; readonly lowBalanceThreshold: number }

export interface BalanceState {
  /** 本周期生效路径；从未成功 = null。 */
  readonly source: WalletSource | null
  readonly mode: ModeSetting
  readonly reason: ModeReason
  readonly entries: readonly WalletEntry[] | undefined   // 失败保留旧值（stale 语义不变）
  readonly isAvailable: boolean | undefined
  readonly fetchedAt: number | undefined
  readonly loading: boolean
  readonly failureCount: number
  readonly lastError: TransportFailure | undefined
  /** 已判定账号侧登出（D-11：置位后按 accountRetryMs TTL 复探，复探成功即清位）。 */
  readonly signedOut: boolean
  /** 已判定 account 命名空间不可用（D-13：连续 2 次 remote 失败置位，按 accountRetryMs 复探）。 */
  readonly accountAvailable: boolean
  /** 最近一次 account 侧判定时刻（D-11：TTL 复探依据；从未判定 = undefined）。 */
  readonly accountCheckedAt: number | undefined
  /** 生效节奏（active source 决定取 intervalMs 还是 accountIntervalMs）。 */
  readonly intervalMs: number
  readonly lowBalanceThreshold: number
  /** 配置快照已从宿主取回（false 时展示默认值）。 */
  readonly configReady: boolean
}

export interface BalanceStore {
  getSnapshot(): BalanceState
  subscribe(listener: () => void): () => void
  acquire(): () => void      // 引用计数；0→1 立即 probe + 查询（距上次成功 <5s 则跳过查询，D-16）；最后释放停表
}

export function createBalanceStore(opts: {
  apikey: Transport & { probeConfig(): Promise<RouteConfig | null> }
  /** null = 命名空间不可用（D2：装配层用 probeAccountRemote 决定）。 */
  account: Transport | null
  config?: Partial<StoreConfig>       // 宿主行配置的浏览器侧初值（默认值同 §3.1）
  now?: () => number
  random?: () => number
}): BalanceStore
```

调度契约（现规则迁移，逐条保留）：健康 = 生效 interval；连续失败 = `nextPollDelayMs(failureCount, interval)`（公式不变）；±10% 抖动（`jitteredDelayMs` 不变）；文档隐藏停表、可见即查；失败日志迁移去重不在此层（宿主 apikey 路径保留，浏览器 console 不打）。**公开面删除 `refresh()`**（手动刷新按钮已删）。

account 侧状态机增补（D-11、D-12、D-13、D-16，全部在 store 内部，公开面不新增旋钮）：

1. **登出复探**：`signedOut` 置位后不再每周期打 account（`resolveMode` 收到 `signedOut: true` → 走 apikey，`reason: 'account-signed-out'`；账号模式无 apikey 可用时显示 `signed-out` 文案）；`now - accountCheckedAt >= accountRetryMs` 时才复探一次，成功即清位并回到正常节奏。
2. **失败冷却**：连续 2 次 `account-failed` → `failedCooldown = true`，`accountCooldownUntil = now + 60_000`；冷却期内 `resolveMode` 收到 `failedCooldown: true` → 走 apikey（`reason: 'account-failed'`）。到期清失败计数并复探一次。
3. **命名空间不可用**：只由装配期探测决定（`probeAccountRemote === false` → `account: null`、`accountAvailable = false`）。`resolveMode` 收到 `available: false` → `reason: 'account-unavailable'`，显示 `remote-unavailable` 文案。**运行期 `ok:false` 不再降级为「不可用」**（B1：那会把健康账号误判并冷却 10 分钟）；`ok:false` 一律走第 2 条的 60s 短冷却，`accountAvailable` 保持 true。
4. 冷却与 TTL 只改**取数路径选择**，不改 `entries` 的 stale 语义：切到 apikey 期间 account 的旧值保留在 store 中不清空，也不展示（展示只跟随本周期生效 source）。
5. **新鲜窗口（D-16）**：`acquire()` 的 0→1 立即查询，若 `|now - fetchedAt| < 5_000`（绝对差，负数同算）则跳过本次上游查询，只 probe 配置——避免面板连开/连关打上游。
6. 冷却中、TTL 未到 → 该周期不调用 account `fetch`；测试断言用 `reason` 与 `accountCheckedAt`，不新增公开字段。

### 3.5 胶囊展示规则（client/balance-view.ts，纯函数）

```ts
export function badgeBalanceText(state: BalanceState): string   // — / ￥110.00 / 无余额记录 / 余额不可用 / 未登录 / 密钥无效 / 查询失败
export function balanceTone(state: BalanceState): 'ok' | 'low' | 'stale' | 'none'
export function sourceBadgeText(state: BalanceState): string    // 「账号」/「API key」/「未启用」
export function nextPollDelayMs(failureCount: number, intervalMs: number): number   // 现实现迁移
export function jitteredDelayMs(delayMs: number, random?: () => number): number
```

胶囊文案表（D-7、D-8，冻结；`—` 只表示「从未查询成功」）：

| 状态 | badge 文本 | 面板 note |
| --- | --- | --- |
| 首帧 / 查询中（`loading` 且有旧值或从未成功） | `查询中…` | 无 |
| 从未查询成功（`entries` 为 undefined 且非 loading） | `—` | 无 |
| 成功且有条目 | `￥110.00`（多币种并列展示，W5：不折叠、不换算） | 无 |
| 成功且 `entries: []` + `isAvailable: true` | `无余额记录` | 无（D-8：与「余额不可用」严格区分） |
| `isAvailable: false` | `余额不可用` | 无 |
| `unauthorized` | `密钥无效` | 「检查 API key 与宿主配置」（D-7：不得显示泛化「查询失败」） |
| `no-key` | `未配置密钥` | 「未配置 API key」（B5：保留具体性，不降级成「查询失败」） |
| `disabled` | `查询失败` | 「余额查询已被禁用」（宿主 mode 防御分支，§3.2） |
| `network` / `api` / `invalid-response` / `transport` / `malformed` | `查询失败` | 透传 `TransportFailure.message` |
| `host-missing` | `查询失败` | 「未找到宿主路由，重启 dsh web 后生效」 |
| `signed-out` | `未登录` | 「登录 DeepSeek 账号后自动恢复」 |
| `account-failed` | `查询失败` | 「账号余额读取失败」 |
| `remote-unavailable` | `查询失败` | 「宿主未提供账号服务」 |

`auto` 模式双失败（account 与 apikey 同周期都失败）取**本周期生效 source** 的失败文案（D-7：account 冷却中走 apikey，就显示 apikey 的失败原因，不显示 account 的）。

`balanceTone` 判定（B5 补全）：`loading` 且无数据 → `none`；有数据且 `isBalanceLow` → `low`（含负数与 `isAvailable: false`）；有数据且 `failureCount > 0` → `stale`；有数据 → `ok`；`entries: []` → `none`。金额后缀 `⚠` 取消——降级信息由 tone 与来源角标承载，胶囊只放金额与必要的短文案。

删除：`balanceUpdatedText` / `formatBalanceEntries` / `currencySign` / `isEntryLow` / `balanceEmptyText` / `buildMismatchText`（随详情块与 stamp 提示行删除）。

## 4. packages/timeslot 公开 API

```ts
// client.tsx
export const inject: readonly ['slots']
export function apply(ctx: ClientContext): void
/** 槽位注册（契约）：slot = conversation.session.header.utilities，entry id = '梁文谷·峰谷时段'，order = -1。 */
export function TimeSlotIndicator(props: PropsRuntime<'conversation.session.header.utilities'>): JSX.Element
```

`TimeSlotIndicator` = 胶囊（每秒秒对齐 tick，现状保留）+ `PanelShell` + `PricingTable`（props 见 §2.6）。type-only 投影依赖：`dsh-client-ui-renderer/client`、`dsh-client-ui-conversation/client`、`dsh-client-ui-session/client`、`dsh-agent/types`（modelSelection）。`tokenUsage` 依赖移出此包。

三条增补：

- **隐藏页停表（D-1）**：胶囊未打开时，`document.hidden` 为真 → 清掉秒级 timer；恢复可见时在**秒边界**重启（对齐现状 tick，不出现 0.6s 相位漂移）。跨隐藏时段的时长不进任何累计量。
- **节假日新鲜度（D-2）**：面板打开时算一次 `holidayStalenessNote(now)`，结果传 `PricingTable` 的 `holidayNote`（§2.6）。表未过期 → 传 null，不渲染脚注。
- **播报权（D-6，必须）**：全插件**只有**时段胶囊的时段 label 挂 `aria-live="polite"`（峰/谷切换播报一次）；倒计时文本用 `aria-describedby` 关联该 label，不单独设 live region。余额胶囊不得新增任何 live region（§5）。构建产物静态检查 + jsdom 断言：`aria-live` 只出现在 timeslot 包（§8 不变量 7）。

## 5. balance 胶囊组件契约（client.tsx）

```ts
export const inject: readonly ['slots']
export function apply(ctx: ClientContext): void
/** 槽位注册（契约）：slot = conversation.session.header.utilities，entry id = '梁文谷·余额'，order = -2。 */
export function BalanceIndicator(props: PropsRuntime<'conversation.session.header.utilities'>): JSX.Element
```

装配职责（唯一允许 import cordis 服务的层）：模块级 `const store = createBalanceStore(...)`；`account` 传输装配 = `probeAccountRemote(ctx.remote) ? createAccountTransport({ remote: ctx.remote.account, metadata: () => accountClientMetadata(ctx.locale.getSnapshot().active, process.env.DSH_CLIENT_VERSION) }) : null`；胶囊订阅 store；面板 = `PanelShell` + `CompositeSection`（`useProjection('tokenUsage'/'modelSelection')`，面板打开期间的秒对齐局部 tick）。

两条增补：

- **装配期不抛（D-14）**：`ctx.locale` 缺失、`metadata()` 取不到版本等一律由 `createAccountTransport` 内部的 try/catch 归为 `account-failed`（§3.3 第 4 条，**不是** `remote-unavailable`）；装配层唯一允许的降级是命名空间不存在 → `account: null`。`apply(ctx)` 绝不因 account 装配抛错，抛错只发生在 slots 注册本身（现状 `register` catch 语义不变）。
- **播报权（D-6）**：余额胶囊只出静态 `aria-label`（随文本变化更新，无 `aria-live`）；语音播报权归时段胶囊独占（§4），避免每 5s 打断屏幕阅读器。

## 6. 注册标识符总表（写死，patch/清单/测试共用）

一个包、两个组件（两行）。安装面只有一个包 `liangwengu`；「独立启停」是插件页里两行的各自开关，不再有第二个 bundle。

| 项 | 峰谷时段组件 | 余额组件 |
| --- | --- | --- |
| npm 包名 / 两行 `name` | `liangwengu`（同） | `liangwengu`（同） |
| patch 行 `id` | `梁文谷·峰谷时段` | `梁文谷·余额` |
| 行 `config.half` | `'timeslot'` | `'balance'` |
| ModuleLoader 模块 id | `liangwengu`（同一个模块，按行 config 分派） | 同 |
| slot entry id | `梁文谷·峰谷时段` | `梁文谷·余额` |
| slot / order | `conversation.session.header.utilities` / `-1` | 同 slot / `-2` |
| 宿主行为 | 无（`apply` 空操作） | `POST /api/liangwengu-balance.balance` |
| locale 命名空间 | `liangwengu`（一个包一套字典） | 同 |
| 行 `Config` | §3.1（含 `half`） | 同 |
| `engines.dsh` / peer | `">=0.2.0"` / `@deepseek-ai/cordis: ">=4.1.0"` |

客户端模块按包名记忆化，但 `apply` 收到的是**本行**的 config（`dsh-cordis-client-runner` 的 `apply(ctx, config?)`），所以同一个模块能装出两个互不依赖的组件。缺 `half` 的行按余额行处理（唯一有宿主行为的一侧）；非法 `half` 在客户端不挂任何胶囊——宁可空着，也不重复注册。

locale 注册：client 半侧 `apply` 内经 `ctx.locale` 注册本命名空间字典（en/zh），组件文案全部取该命名空间 key（签名以装机核实为准，登记于 §10 验证清单）。

## 7. 构建 API（scripts/build.mjs 的输入/输出契约）

```
build(pkg) 对每个 bundle 包产出：
  lib/index.js       esbuild(node, ESM, bundle, 无 externals)
  lib/client.js      esbuild(browser, CJS, jsx automatic, externals: react, react/jsx-runtime, react-dom, @deepseek-ai/*)
                     + define __LWGU_STAMP__
  lib/types/**       tsc -p tsconfig.build.json（每包一份）
```

`DSH_CLIENT_VERSION` 的取值（Q1 定案）：它是**宿主 DSH 客户端版本**，不是插件版本——官方 `accountClientMetadata` 要求非空且缺失即抛（`dsh-client-ui-settings-account/src/client/client-metadata.ts:16-24`）。但它**不是构建参数**：`lib/**` 入库且 CI 校验「产物与新建一致」，任何由构建机决定的值都会让门禁因无关原因变红。因此它是仓库里的一个常量（`packages/balance/src/client/dsh-version.ts`），在新 DSH 版本上完成契约核对时**随该次核对一起提交**。装配层仍按 D-14 防御：取不到就 `account: null`。

stamp = 该包 `src/**` + core 的源码指纹（sha256 前 8 位十六进制，与现存 `__LWGU_STAMP__` 口径一致，测试断言 `/^[0-9a-f]{8}$/`），两包各自独立；CI `git diff --exit-code -- packages/*/lib` 防漂移。core 包不发布、无 lib 提交（构建产物只进两个 bundle 的 lib）。

## 8. 组件间不变量（跨包契约，验收断言对象）

1. 计价一致性：B 菜单计价模型 = A 菜单 `aria-current` 行模型（同一 §2.7 算法，测试共用夹具断言）。
2. wire 一致性：宿主响应 `entries[].total` 是十进制字符串；浏览器不做数字往返。
3. key 不出宿主 / 授权 token 不出宿主：浏览器两条路径的产物中无凭据字段（测试对响应/快照做白名单断言）。
4. 独立启停：两包 lib 的 import 图不含对方包名（构建产物静态检查测试）。
5. 账号字段防御（B 修订）：`status: 'failed'` 与任何 `ok:false` **绝不折算成 0**；`bonusWallets` 在官方类型与编解码器里必填，缺字段按畸形数据处理（抛错 → `malformed`），不做「视为空数组」的静默兜底。
6. 传输失败形状：两条 Transport 的 `fetch` **只 throw `TransportFailure`**，含 `metadata()` 内部异常（D-14）；装配层与 store 不 catch 其他异常类型。
7. 播报权独占：`aria-live` 只出现在 timeslot 包的构建产物（构建产物静态检查 + jsdom，D-6）。
8. 面板可滚：jsdom 视口高 300px 时面板类带 `max-height` / `overflow: auto`（D-4），静态检查共用类文件只定义一份（§2.8）。

## 9. 测试面（各 lib 为测试再导出的封闭集合）

| 产物 | 再导出 |
| --- | --- |
| `timeslot/lib/client.js` | §2.1 全部 + §2.2 全部 + §2.3 全部 + `PricingTable` |
| `balance/lib/client.js` | `BALANCE_PATH` `RouteResponse` 类型（type）+ `createApikeyTransport` `createAccountTransport` `accountClientMetadata` `probeAccountRemote` `ACCOUNT_CODES` `resolveMode` `createBalanceStore` `nextPollDelayMs` `jitteredDelayMs` `badgeBalanceText` `balanceTone` `sourceBadgeText` + core 的 `addDecimalStrings` `isPositiveDecimal` `fromApiKeyBalance` `fromAccountDetail` `isBalanceLow` `formatWalletAmount` + `CompositeSection` `PricingTable`（复用夹具）|
| `balance/lib/index.js` | `apply` `inject` `Config` `resolveConfig` `BALANCE_PATH` `PUBLIC_BASE_URL` |

本表是**测试额外需要的再导出**，不是产物的全部导出：挂载必需的 `apply`/`inject`/`TimeSlotIndicator`/`BalanceIndicator` 与构建期注入的 `BUILD_STAMP` 属模块自身导出（§0 规则 3 的「模块导出 ∪ 本表」），不进本表也不受它约束。

桩：`react-stub.mjs`（不渲染用例）、fake `ctx.remote`、fake `post`、jsdom（渲染用例）。`mode.test` 注入 fake remote 的四态（ok+ready / ok+failed / ok+null / !ok），断言 `resolveMode` 与 `badgeBalanceText/sourceBadgeText` 组合。

本轮新增的 8 条夹具（写回自 D 项，实施时随包落地，缺一不视为完成）：

1. `test/mode.test.mjs`：`signedOut` 置位 + `accountRetryMs` 到期复探（D-11）。
2. `test/mode.test.mjs`：连续 2×`account-failed` 的冷却与恢复（D-12）；**`ok:false` 不把 `accountAvailable` 打掉**（B1 回归夹具：注入 `gateway/internal` 与 `bad-request`，断言仍走 account 且 reason 不变）。
3. `test/snapshot.test.mjs`：`'0E-16'` 与负数的 `addDecimalStrings` / `formatWalletAmount`；账号零余额 → `isAvailable: true` + `total: "0.00"`（B4，D-9、W1）。
4. `test/wire.test.mjs`：404、非 2xx、`ok` 缺 `value`、`total` 为 number → 浏览器 code 与 badge 文案（D-10、W1）。
5. `test/balance.test.mjs` + `test/panel-balance.test.mjs`：`entries: []` + `isAvailable: true` 文案；auto 双失败取 apikey 文案（D-8、D-7）。
6. `test/panel-balance.test.mjs`：锚点脱离文档 → `onClose`；面板 `max-height`/`overflow`（D-5、D-4）。
7. `test/time-slot.test.mjs`：整月表无下一峰期 → 不抛 + `00:00:00`（T7）；`document.hidden` 停表（jsdom，D-1）。
8. `test/panel-balance.test.mjs`：`sessionModelId` 未价内文案；`totalTokens = 0` → `—`（D-3、T15）。

## 10. 冻结与装机核实清单

接口按本文冻结进入实现。以下 #1–#6 已在 0.2.2-rc.5 装机源码与 npm registry 上核实完毕，实施期只需按结论写代码，不再作为未知项；#7 仍须实测，#8 是文档交付项。

1. **`probeAccountRemote`**：属性存在性检查即可。`remote.<ns>` 是真实 Cordis 服务、**无 JavaScript Proxy**（`dsh-api-gateway/src/client/index.ts:1-5`），未装载时 `ctx.remote.account` 就是 `undefined`，取其属性不会抛。`inject: ['remote.account']` 另行保证调用前服务已就绪。
2. **`ctx.locale`**：`ctx.locale.register('<namespace>', { en, zh })` + `ctx.locale.bind('<namespace>')` 取 `t` + `ctx.locale.getSnapshot().active` 取当前语言（官方用法见 `dsh-client-ui-settings-account/src/client/index.ts:49-50,82`）。两包各注册各的命名空间（§6）。
3. **槽位 props**：`PropsRuntime<'conversation.session.header.utilities'>` 提供 `useSession` / `sessionId` / `useProjection` / `useAccess`（`dsh-client-ui-session/src/client/index.ts:166-175`；槽位定义 `dsh-client-ui-conversation/src/client/contract/slots.ts:259-264`）。**`tokenUsage` / `modelSelection` 不是 props 字段**，而是经 `useProjection('<key>')` 读取的会话投影键。
4. **账号信封失败形状**：`{ ok: false, error: { code, message, details } }`，码域含 `gateway/internal`、`gateway/bad-request`、`gateway/cancelled`（`dsh-typert-protocol/src/types.ts:103-132`）。据此确立 B1 的分流规则（§3.3）。
5. **0.2.0/0.2.1 的导出面**：`dsh-deepseek-account/types` 存在；**`dsh-deepseek-account/remote` 不存在**（当时 exports 只有 `.` 与 `./types`，Remote 面在 `dsh-api-account-controller/remote`）。因此：`@deepseek-ai/dsh-deepseek-account/remote` **禁止**进入任何运行期 import 或 peerDependencies；浏览器半侧只经运行期服务名 `ctx.remote.account` 访问（天然跨版本连续）。另：0.2.0/0.2.1 实际只有 rc 线（`0.2.0-rc.x` / `0.2.1-rc.x`），文档中的版本口径按此表述。
6. **官方「隐藏余额」位（D-17）**：**不存在**。`AccountDetails.balance` 只有 `{status:'ready', value, bonusWallets}` 与 `{status:'failed'}`（`dsh-deepseek-account/src/types.ts:66-70`），全包无 `hidden`/`private`/`mask` 字段；维持 §2.4 的 `isAvailable` 判定，无需映射。
7. **两条余额上游的限流口径**：源码与文档均无数字口径（官方客户端只在打开设置页/收到 watch 帧时读一次），只能实测。有实测证据前保持 `intervalMs` / `accountIntervalMs` 的现默认值，不放宽。
8. **D-15 已知取舍写进 `DETAIL.md` / `README.md`**：跨标签页不合并请求；启停需刷新页面并重启宿主；单租户；插件的 `fetch` 不走 DSH 代理配置；**旧行配置不迁移**（升级到两包后 `mode`/`intervalMs`/`apiKeyEnv` 等回到默认值，需重填）。
9. **`Config` 的 `Schema` 来源**：实现时确认能否零新增依赖取得 `schemastery`；不能则退化为 `ctx.config` 手写校验 + `resolveConfig`（§3.1），并把结论写回此处。无论哪条，`resolveConfig` 的默认值与钳位必须与表单 schema 同表。

另附两条已核实、但属「不要写错」的边界：

- Remote 面无凭据方法：生成物里没有 `resolveToken` / `rejectToken` / `getPlatformSession` / `getDeviceIdentity`。但 `PlatformSession` 会经宿主内部通道给嵌入式 Platform 页（`dsh-deepseek-account/src/index.ts:423-435`），所以「account 路径拿不到凭据」成立，「浏览器进程里绝对没有 token」不成立。
- 宿主余额请求：`GET /api/v0/users/get_user_summary` + `x-dsh-auth-token`（`src/details.ts:55`、`src/protocol.ts:165-167`），超时默认 30s（`src/index.ts:84`），失败一律 `status:'failed'`、**从不伪造 0**（`src/details.ts:68,74-78`）。

实施顺序（每步只依赖本文签名与上一步产物）：core 抽取 → `packages/balance`（host → wire/store/mode/account → client 装配）→ `packages/timeslot` → 双包装机验收。

本契约冻结状态：98 条边界的 17 条契约增补 D-1…D-17 已全部写回上文（正文标 `D-n`），[docs/edge-cases.md](./edge-cases.md) 只作决策索引。契约进入实现期，签名不再变动——实现期只允许填 §10 核实清单的实现细节；新增名字必须落进本文已有 §，否则视为契约变更。
