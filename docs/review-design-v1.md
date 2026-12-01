# 梁文谷 v2 — 设计复核（实施前）

复核对象：[architecture-v2.md](./architecture-v2.md)、[api-design.md](./api-design.md)、[edge-cases.md](./edge-cases.md)、[test-design.md](./test-design.md)。
方法：四份文档交叉对撞 + 逐条核对现有源码（`src/**`、`test/**`、`scripts/build.mjs`、CI）+ 对官方 0.2.2-rc.5 装机源码（asar 内 `@deepseek-ai/*`）逐条取证 + npm registry 上 0.2.0/0.2.1 已发布产物核实。

结论：架构方向成立（bundle 粒度 = 开关、core 构建期内联、双信任边界），但**契约有 5 处阻断级缺陷、8 处待裁决、11 处记录级偏差**。照现状开工，会在第 2 步（`packages/balance`）和装机验收阶段返工。

**状态：已按复核改契约（§7 跟踪表）**——B1–B5 全部改入 [api-design.md](./api-design.md)，Q1/Q2/Q5/Q6/Q7/Q8 已定案，§10 核实项 #1–#6 已填空。剩余 Q3/Q4 属实施期第 0 步（tsc spike、`Config` schema 来源）。

---

## 1. 阻断级（开工前必须改，否则必然返工）

### B1 `ok:false` 语义判错 → 账号路径会把健康账号误判并冷却 10 分钟

设计（[api-design.md §3.4](./api-design.md) 第 3 条 + [edge-cases.md A7](./edge-cases.md)）：连续 2 次信封 `ok:false` → `accountAvailable = false`，按 `accountRetryMs`（默认 10 分钟）复探，文案「宿主未提供账号服务」。

实测官方语义（三处独立证据）：

- 浏览器侧不是裸 `{ok, value}`，是 `RemoteResult<T> = {ok:true, value} | {ok:false, error: RemoteFailure{code,message,details}}`（`dsh-typert-protocol/src/types.ts:130-132`）；失败码由所有 owner 合并，含 `gateway/internal`、`gateway/bad-request`、`gateway/cancelled`（`:103-113`）。
- **宿主把方法体抛出的任何非 RemoteError 异常折成 `ok:false / gateway/internal`**（`dsh-api-gateway/src/index.ts:1516-1528` 的 `rpcFailure`）。
- 账号服务在命名空间完全健康时也会抛：`readCurrentGrant()` 在凭证记录 kind 不对/解析失败时 `throw new PlatformAuthError('storage')`（`dsh-deepseek-account/src/index.ts:437-447`），`getBalance → getDetail → readCurrentGrant` 可达（`:346-350`）。另外 metadata 走 `z.strictObject({version, locale, timezoneOffsetSeconds})`（同包 `lib/typert.remote-client.js:214-218`），多传一个字段就是 `gateway/bad-request`。

后果：一次存储抖动或多传一个字段 → 2 个周期后 `accountAvailable=false` → 10 分钟内走 apikey，并在账号模式无 key 时显示「宿主未提供账号服务」——错误文案且不可自愈。

修法（需改代码，不改整体方案）：

1. `AccountRemoteLike` 声明 `{ok:false; error:{code:string}}`；
2. `ok:false` 按 `error.code` 分流：`gateway/internal` / `gateway/bad-request` / 域码 → `account-failed`（走 §3.4 的 60s 短冷却）；**`remote-unavailable` 只在 `ctx.remote.account === undefined` 时成立**；
3. 该判定有官方依据：`remote.<ns>` 是真实 Cordis 服务、**无 JavaScript Proxy**（`dsh-api-gateway/src/client/index.ts:1-5`），未装载时就是 `undefined`，属性存在性检查不会抛——§10 #1 现在就能定案。

### B2 §2.3 写「原样迁移，不减项」，实际 15 个签名/结构对不上

`pricing.ts` 现实现与契约逐项比对：

| 契约 | 现实现 | 差异性质 |
| --- | --- | --- |
| `Tier = 'peak'\|'valley'` | `PriceTier = 'peak'\|'offPeak'`（[pricing.ts:27](src/client/pricing.ts#L27)） | `offPeak` 同时是 `RateRevision` 的**数据键**（`:54`）、`rateAt` 入参、测试夹具键；改字面量要连带改价格表 |
| `OfficialModel{id,label,pricing: PriceRevision[]}` | `{id, pricing:{name, revisions}}`（`:66`） | 结构不同 |
| `PriceRevision` | 现名 `RateRevision`，`{effectiveFrom, offPeak, peak}`（`:45`） | 结构 + 取名 |
| `activeRevision(pricing: PriceRevision[], atMs)` | `(pricing: ModelPricing, atMs)`（`:161`） | 入参整型不同 |
| `nextRevision(...): PriceRevision\|null` | `: RateRevision\|undefined`（`:176`） | 空值语义 |
| `rateAt(revision, tier, kind): number` | `(pricing, atMs, tier): TierRate`（`:187`） | **参数个数与返回形态都不同** |
| `costYuan(usage, revision, tier)` | `(buckets, rate)`（`:243`） | 同上 |
| `compositePerYiTokens(...): number\|null` | `: number`，空用量返回 `0`（`:262`，测试断言 `0`：`test/pricing.test.mjs:154`） | 空值语义 |
| `cacheHitRate(...): number` | `number \| null`（`:229`） | 去掉 null 后「无输入 token」与「命中率 0%」不可区分 |
| `TokenUsageBuckets{inputCached,inputUncached,output,cached}` | `TokenBuckets{uncachedInputTokens,cacheReadTokens,cacheWriteTokens,outputTokens}`（`:207`） | 字段重命名 + **`inputCached` 与 `cached` 语义重叠、cache-write 无对应字段**，而 `costYuan` 把 cache-write 按未命中计价（`:243-251`） |
| `lookupPricing(modelId): OfficialModel\|null` | `(modelId: string\|null\|undefined): ModelPricing\|undefined`（`:149`） | 三处不同 |
| `billedInputTokens` | 现导出（`:215`） | 契约漏列，与「不减项」冲突 |

这不只是「改名工作量大」：`TokenUsageBuckets` 的字段语义没定义，综合单价就可能静默错位（G8.4 只验手算值，验不出字段错位）。**先定四字段语义 + 一条手算夹具，再动 core**。

### B3 「未价内/未选模型」文案有三份互斥的冻结文本

- [api-design.md §2.7](./api-design.md)：`本会话模型未收录官方价目表，按「深度求索 Flash」折算` / `本会话未选择模型，按「深度求索 Flash」折算`
- [architecture-v2.md §7 L172](./architecture-v2.md)：保留现实现前半句 `当前模型 {id} 不在官方价目表中，已改用 {name} 计价`
- [edge-cases.md T12/T13](./edge-cases.md)：`当前模型 {id} 不在官方价目表中，已按 {V4.1-Flash} 单价估算。` / `本会话尚未选择模型，按 {V4.1-Flash} 单价估算。`

现实现（[CompositeSection.tsx:105-106](src/client/CompositeSection.tsx#L105-L106)）用的是**动态** `{activeEntry.pricing.name}`（值 `V4.1-Flash`）。api-design 版丢了 `{id}`（用户不知道是哪个模型未价内）且硬编码「深度求索 Flash」（与 `OFFICIAL_MODELS[].label` 不一致）。

建议：只留 api-design §2.7 一份，改成带两个占位符的动态文案；另两处改成引用。

### B4 `isAvailable` 语义被重载：账号零余额会显示「余额不可用」

[api-design.md §2.4](./api-design.md) 定义：apikey 路径 `isAvailable = is_available`；**account 路径 `= 任一币种 total ≠ 0`**。而 §3.5 文案表用 `isAvailable: false` 表示「余额不可用」。于是账号刚注册/赠金用尽（两个钱包都是 `0.00`）→ 查询成功、余额为 0 → 胶囊显示「余额不可用」。这违背 §3.5 自己立的规矩「`—` 只表示从未查询成功」。

同时 `entries: [] + isAvailable: false` 落不进任何一行（「无余额记录」要求 `isAvailable: true`）。

建议：`isAvailable` 只表示「查询成功」，account 路径恒 `true`，零余额显示 `￥0.00`（配 tone）；`isAvailable: false` 仅保留给 apikey 上游字段。若确实要区分「有余额/无余额」，另加 `hasFunds`，不要重载。

### B5 胶囊文案表四个空格，且与测试设计冲突

| 空格 | 现实现 | 契约 |
| --- | --- | --- |
| `loading` 首帧 | `查询中…`（[balance.ts:332](src/client/balance.ts#L332)），[edge S6](./edge-cases.md) 标「已覆盖」 | §3.5 表**无此行** |
| `no-key` | badge `未配置密钥`（`:330`） | badge `查询失败` + note「未配置 API key」→ 胶囊失去具体性 |
| stale 后缀 | 金额后加 ` ⚠`（`:327`），测试断言（`test/balance.test.mjs:133/172`） | 未提，`tone=stale` 已表达 |
| `isAvailable:false` 的 tone | 有数据时 `low`（`:298-301` 直接 return true），无数据时 `none` | 未定义 |

且 [test-design.md G10.13](./test-design.md) 断言 badge 文案「未配置密钥」，与 §3.5 的「查询失败」直接矛盾。四处必须一次裁决。

---

## 2. 待裁决（影响实施顺序或工作量，不阻断方向）

| # | 问题 | 证据 | 建议 |
| --- | --- | --- | --- |
| Q1 | `DSH_CLIENT_VERSION` 取什么 | §7 写「= 包版本」；官方语义是 **DSH 客户端版本**，且空/缺会**抛错**（`dsh-client-ui-settings-account/src/client/client-metadata.ts:16-24`：`this client build carries no DSH_CLIENT_VERSION`） | 取宿主 DSH 版本，构建期作为**必填**参数注入；缺失让装配层降级到 `account: null`（D-14 已有归口） |
| Q2 | core 怎么被引用 | 现 CI 是 `npm install --legacy-peer-deps`（`ci.yml:81`），无 pnpm workspace | 相对路径 import + 静态扫检查（G2）比 `workspace:*` 改动小得多；选后者就必须同时接受 pnpm 迁移 |
| Q3 | `tsconfig.build.json` 直接复用 | `rootDir: "src"` + `outDir: "lib/types"`（`tsconfig.build.json:5-8`）：引 core 源码即 TS6059；根 `tsconfig.json:16-18` 的 cordis `paths` 是相对路径修复，每包要各自重写 | 先做一个 core→bundle 的 tsc spike 验证通路，再排期 |
| Q4 | `Config` 的 Schema 来源 / `resolveConfig` 归属 | 依赖里无 schemastery（`package.json:38-54`）；[test-design G3.13](./test-design.md) 要测 `resolveConfig`，但 §3.1/§9 没有它 | 补进契约导出面，否则 G14.3 必红 |
| Q5 | `isBalanceLow(snapshot, threshold)` 多币种怎么比 | CNY 与 USD 不能相加；阈值是裸数值 | 定为「任一币种 < 阈值即 low」（保留现语义），并把「`isAvailable:false` 也算 low」写回或显式删掉 |
| Q6 | `bonusWallets` 是否可能缺失 | **不属实**：类型必填（`dsh-deepseek-account/src/types.ts:66-70`）、线上编解码器必填（`lib/typert.remote-client.js:36-39`）、宿主 `summary` 解析要求 `bonus_wallets` 必填（`src/details.ts:17`，缺则整条降级 `status:'failed'`） | 保留一行防御无害，但删掉「0.2.0 字段防御」的**理由**；不变量 5 的措辞改为「`status:'failed'` 绝不折算成 0」 |
| Q7 | `§10` 核实项现在能填 6 条 | 见 §4 | 现在填掉 #1–#6，实施期只剩 #7（限流实测）与 #8（文档） |
| Q8 | RPC 头两个版本写错 | `dsh-deepseek-account/remote` 在 0.2.0/0.2.1 **不存在**（exports 只有 `.`、`./types`），当时 Remote 面在 `dsh-api-account-controller/remote`；且 0.2.0/0.2.1 只有 rc 线 | 文档改口径；**禁止**把 `dsh-deepseek-account/remote` 写进 peer 或运行期 import（与 D5「宿主零账号依赖」一致） |

---

## 3. 记录级（改文档即可，不影响开工）

1. **`aria-live` 是行为改动不是迁移**：现挂在独立 span（[index.tsx:258](src/client/index.tsx#L258)），D-6 改成 label 自带 live + 倒计时 `aria-describedby`。
2. **`aria-pressed` → `aria-current` 要改三处**：`PricingTable.tsx:84`（属性）与 `styles.ts:136`（高亮样式），文档只提了测试断言。
3. **删除清单漏项**：`balanceErrorText`（`balance.ts:352`）、`DEFAULT_LOW_BALANCE_THRESHOLD`（`:84`）、`hostBuild` 字段、`BalancePollResult.pollIntervalMs`。
4. **「保留胶囊规则」与「删 helper」冲突**：`badgeBalanceText` 内部调 `formatBalanceEntries`（`:327`）、`isBalanceLow` 内部调 `isEntryLow`（`:300`）；删 helper 必须同时改写这两处。
5. **§9 再导出表漏挂载名**（`apply`/`inject`/`TimeSlotIndicator`/`BalanceIndicator`/`BUILD_STAMP`），而 G14.3 写「= §9 表逐格相等」→ 把 G14.3 改成「模块导出 ∪ §9 表」。
6. **`tierLabel` 文案未冻结**：现「高峰时段/空闲时段」（`pricing.ts:31`，测试断言 `test/menu.test.mjs:325`），arch §7 说 chip 写「峰期/谷期」。
7. **CI 矩阵仍含 0.1.x tag**（`ci.yml:25-44`），cordis devDep 仍是 4.0.2 → 拆分提交里一并删矩阵项、升 peer。
8. **路由常量双份硬编码**（`src/index.ts:52`、`src/client/balance.ts:22`，且 D4 禁止互 import）→ 加一条构建期断言两产物常量相等。
9. **`lib/**` 门禁写法有两个坑**：`git diff --exit-code` 看不见未跟踪的新 `packages/*/lib/**`；且仓库无 `.gitattributes`、`tsconfig.build.json` 无 `newLine`，换台机器提交就会永久假红。建议单独 commit 加 `.gitattributes` + `--renormalize`，`tsconfig` 设 `newLine: "lf"`，门禁用 `git add -A -- 'packages/*/lib' && git diff --cached --exit-code`。
10. **升级路径的配置不迁移**：旧行 `liangwengu` 的 `mode`/`intervalMs`/`apiKeyEnv` 不会带到新两行，用户重装后静默回默认值 → DETAIL/README 必须写明。
11. **`PropsRuntime` 措辞**：`tokenUsage`/`modelSelection` 不是 props 字段而是投影键（`useProjection('tokenUsage')`，`dsh-client-ui-chat/.../StatsPills.tsx:299`）；`sessionId`/`useSession`/`useProjection`/`useAccess` 才是座位 props（`dsh-client-ui-session/src/client/index.ts:166-175`）。

---

## 4. §10 核实项：现在能定案 6 条

| # | 项 | 结论 |
| --- | --- | --- |
| 1 | `probeAccountRemote` 探测方式 | 属性存在性即可，无 Proxy（`dsh-api-gateway/src/client/index.ts:1-5`）→ 未装载即 `undefined`，不抛 |
| 2 | `ctx.locale` 签名 | `register(ns, {en, zh})` + `bind(ns)` + `getSnapshot().active`（官方 `dsh-client-ui-settings-account/src/client/index.ts:49-50,82`） |
| 3 | 槽位 props | `useSession`/`sessionId`/`useProjection`/`useAccess`（`dsh-client-ui-session/src/client/index.ts:166-175`）；槽位定义 `dsh-client-ui-conversation/src/client/contract/slots.ts:259-264` |
| 4 | 信封失败形状 | `{ok:false, error:{code,message,details}}`，码域含 `gateway/*`（见 B1） |
| 5 | `/types` 与 `/remote` 在 0.2.0/0.2.1 | `/types` 有；`/remote` **无**（见 Q8） |
| 6 | 官方「隐藏余额」位 | 无（`dsh-deepseek-account/src/types.ts:66-70` 只有 ready/failed；全包无 `hidden`/`private`/`mask`）→ 维持 §2.4 判定 |
| 7 | 两条上游限流口径 | 仍无法核实（源码无数字口径），维持保守默认值 |
| 8 | D-15 文档交付 | 非事实项，照做 |

顺带确认（都属实，不需要改）：`deepseekAccount` 服务名与 `account` 命名空间（`src/index.ts:136`）、`getBalance(client)` 签名与 `null` 语义（`:241-249`，实现 `:346-365`）、`AccountClientMetadata` 三字段与 `-getTimezoneOffset()*60`、后端 `GET /api/v0/users/get_user_summary` + `x-dsh-auth-token` + 30s 默认 + 失败不伪造 0（`src/details.ts:55,68,74-78`、`src/protocol.ts:165-167`、`src/index.ts:84`）、Remote 面无凭据方法（生成物里无 `resolveToken`/`rejectToken`/`getPlatformSession`/`getDeviceIdentity`）、`__ModuleLoader__.load({id})` 的 id 必须等于包名（`dsh-client-modules/src/client/manifest.ts:362-374`、`system.ts:224`）、`dsh.bundle.patch` 一行一 bundle 的粒度（`host-plugin.md:2,20-27`）。

一处能力警告：`PlatformSession` 会经宿主内部通道给嵌入式 Platform 页（`dsh-deepseek-account/src/index.ts:423-435`）——「账号路径拿不到凭据」成立，但别写成「浏览器进程里绝对没有 token」。

---

## 5. 本轮已修（口径不一致，无争议）

1. 边界条目计数：4 处「74 条」→ 98 条（实际 98 个编号：T16 U11 K15 A14 M10 S9 H11 W7 P5）。
2. `test-design.md` §2 去掉 `packages/core/test/panel-shell.test.mjs`——core 不出 lib 产物（§7），该套件无产物可加载；改为同一夹具在两个 bundle 的产物上各跑一遍。
3. `test-design.md` §2 同一处同步说明理由，避免实施时又照抄回 core。

## 6. 建议动作顺序（已执行 1–3，剩 4）

1. ~~裁决 B3/B4/B5 文案与 `isAvailable` 语义~~ → 已改入 api-design，另两份改成引用。
2. ~~裁决 Q1/Q2/Q5/Q6，填 §10 #1–#6~~ → 已完成。
3. ~~按新结论改 B1 + B2~~ → 已完成，`packages/balance` 可以开工。
4. 剩 Q3/Q4 作为实施第 0 步：core→bundle 的 `tsc` spike（验证 `rootDir`/TS6059 与每包 cordis `paths`）+ `Config` 的 schema 来源结论写回 §10-9。
5. 再按 [api-design.md §10](./api-design.md) 的实施顺序：core 抽取 → balance → timeslot → 双包装机验收。

## 7. 复核 → 契约改动跟踪表

| 编号 | 结论/改动 | 落在 |
| --- | --- | --- |
| B1 | `ok:false` 不再等于「命名空间不可用」：一律 `account-failed` 走 60s 冷却；`remote-unavailable` 只由装配期 `probeAccountRemote === false` 产生；`AccountRemoteLike` 补 `{ok:false, error}` | api-design §3.3（4 条冻结）、§3.4-3、§8-6；edge A7/D-13；test-design G3.11 |
| B2 | 采用**第三形状**（现实现的骨架 + 三处收窄，见 §8.5）：`OfficialModel.label` 出 `pricing`、`rateAt(revision, tier)` 去时间、`nextRevision → null`；`TokenBuckets` 四字段、`cacheHitRate: null`、`billedInputTokens`、`compositePerYiTokens: 0` + 门禁全部保留。早期契约的 `PriceRevision`/`kind` 展平/`TokenUsageBuckets` 与 `isNonZeroDecimal` 一并作废。已改源码并重出 `lib/**`，五套测试全绿 | api-design §2.3、§2.6、§2.7；review §8 |
| B3 | 文案只留 api-design §2.7 一份，带 `{id}`/`{name}` 两个运行期占位符；另两份改为引用 | api-design §2.7；arch §7；edge T12/T13 |
| B4 | `isAvailable` 只表示「上游声明可用」：account 路径恒 `true`，零余额显示 `￥0.00`；作废 `isNonZeroDecimal`（导出面同步删除） | api-design §2.4、§8-5、§9 表；edge 无 |
| B5 | 文案表补 `查询中…` 行、`no-key` 改回 `未配置密钥`、取消 `⚠` 后缀、补 `balanceTone` 五态判定 | api-design §3.5；test-design G10.1/G10.2 |
| Q1 | `DSH_CLIENT_VERSION` = 宿主 DSH 版本，构建期必填入参，缺失即构建失败；装配层仍可降级 `account: null` | api-design §7 |
| Q2 | 不引入 pnpm：core 用相对路径 import + 构建期内联，仓库保持 npm | arch §3（含理由）、api-design §1 依赖图 |
| Q4 | 新增 `resolveConfig(raw)` 为配置校验唯一真相，`Config` schema 只做表单；`Config` 与 `resolveConfig` 进 §9 导出表 | api-design §3.1、§9、§10-9 |
| Q5 | `isBalanceLow(snapshot, threshold)`：`!isAvailable` 或任一币种 < 阈值（负数同算），沿用现语义 | api-design §2.4 |
| Q6 | `bonusWallets` 必填已核实，删掉「按空数组」的静默兜底与错误理由；`status:'failed'` 绝不折算 0 | api-design §2.4、§8-5；arch §10 风险表 |
| Q7 | §10 #1–#6 已填成结论；#7 仍须实测，#8 补「旧行配置不迁移」 | api-design §10 |
| Q8 | 0.2.0/0.2.1 为 rc 线；`dsh-deepseek-account/remote` 那时不存在 → 禁止进运行期 import/peer | api-design §10-5；arch §10 风险表 |
| R4 | 删 `formatBalanceEntries`/`isEntryLow` 时，其内联职责必须保留，否则改行为 | test-design §6.2 |
| R5 | 删除清单补 `balanceErrorText`/`balanceEmptyText`/`onRefresh` 等 | test-design §6.2 |
| R6 | §9 是「测试再导出」，§0 规则 3 改为「模块导出 ∪ §9」；G14.3 同步 | api-design §9 表下注、§0；test-design G14.3 |
| R7–R11 | 未改（构建/CI 类）：`.gitattributes`+`newLine: lf`、`git diff --cached` 覆盖未跟踪、CI 删 0.1.x 矩阵、双份路由常量一致性断言、`PropsRuntime` 措辞 | 实施期第 0 步一并处理；见 §3 记录级 1–11 |

## 8. 附：计价 API 两种形状对比（B2 备选）

B2 有两个方向：(a) 契约对齐现实现（已采用）；(b) 按早期契约重写 `pricing.ts`。下面把两种形状摊平，逐维判断，结论是 **两者都不该原样采用**，但因为实施取舍不同，本轮先做 (a)。

### 8.1 两种形状

**现实现**（`src/client/pricing.ts`）：

```ts
type PriceTier = 'peak' | 'offPeak'
interface TierRate   { cacheHit; cacheMiss; output }                 // 三个费率
interface RateRevision { effectiveFrom; offPeak: TierRate; peak: TierRate }  // 一次调价 = 两档快照
interface ModelPricing { name; revisions: [RateRevision, ...RateRevision[]] }
interface OfficialModel { id; pricing: ModelPricing }
activeRevision(pricing, atMs): RateRevision
nextRevision(pricing, atMs): RateRevision | undefined
rateAt(pricing, atMs, tier): TierRate          // 时间 → revision → 档位，三步合一
costYuan(buckets, rate: TierRate): number
compositePerYiTokens(buckets, rate: TierRate): number
```

**早期契约**（本次复核前冻结的那版）：

```ts
interface OfficialModel { id; label; pricing: readonly PriceRevision[] }   // label 与 pricing 分开
interface PriceRevision { /* 未定义，原文就是这句注释 */ }
activeRevision(pricing: readonly PriceRevision[], atMs): PriceRevision
nextRevision(pricing: readonly PriceRevision[], atMs): PriceRevision | null
rateAt(revision, tier, kind: 'cached' | 'uncached' | 'output'): number     // 展平成单个数字
costYuan(usage, revision, tier): number
compositePerYiTokens(usage, revision, tier): number | null
cacheHitRate(usage): number                     // 去掉 null
TokenUsageBuckets { inputCached; inputUncached; output; cached }           // 字段重命名
```

### 8.2 逐维判断

| 维度 | 现实现 | 早期契约 | 谁更好 |
| --- | --- | --- | --- |
| 三档费率怎么拿 | `rateAt` 返回 `TierRate`（三个数一次给全） | `rateAt(…, kind)` 一次一个数 | **现实现**：`costYuan` 需要全部三个费率，展平后要么调三次、要么在 `costYuan` 内部再拼回去 |
| 时间求解的归属 | `rateAt` 内部做 `activeRevision` | 调用方先 `activeRevision` 再 `rateAt` | **契约**（但不够彻底，见 8.3） |
| `label` 的位置 | 埋在 `ModelPricing.name`，属于定价对象 | `OfficialModel.label`，与 pricing 平级 | **契约**：展示名不是定价数据 |
| 计量桶命名 | `uncachedInputTokens/cacheReadTokens/cacheWriteTokens/outputTokens` | `inputCached/inputUncached/output/cached` | **现实现**：契约版 `cached` 与 `inputCached` 无法区分，且缓存写入桶没有字段——而 `costYuan` 明确按未命中价收它 |
| 「没有 prompt 用量」 | `cacheHitRate` 返回 `null` | 返回 `number` | **现实现**：去 null 后「命中率 0%」与「没有输入」不可区分，面板会显示 `0%` 而不是 `—` |
| 空用量的综合单价 | 返回 `0`，由调用方用 `totalTokens === 0` 门禁改走 `—` | 返回 `null` | **契约**更诚实（少一个能忘的门禁），但需连带改 3 个调用点与夹具；现实现靠 `billed` 布尔，已有一处集中判断 |
| 计价 model 查询空值 | `lookupPricing → undefined` | `→ null` | 平；`undefined` 对 `find` 系返回值更贴切，且现有调用点统一用 `=== undefined` |
| 公开辅助函数 | 有 `billedInputTokens` | 漏了它（`cacheHitRate`/`totalTokens` 内部要用） | **现实现**：契约砍掉了一个调用方真需要的函数 |
| 类型可读性 | `PriceTier` / `RateRevision` | `Tier` / `PriceRevision` | 契约略好（少一层前缀），但改名要动价格表的键（见 8.4） |
| 规格完整度 | 完整 | `PriceRevision` 只写了「现结构不变」——**契约自身未定义**，`rateAt(revision, tier, kind)` 因此歧义（revision 到底含不含两档） | **现实现** |

### 8.3 现实现三个真缺陷（值得改，但不该并进拆分）

1. **`rateAt` 把时间塞进了取费率**：`rateAt(pricing, atMs, tier)` 一个函数干三件事（找 revision、选档、取费率），且给「已经持有 revision」的调用方制造了无谓的重复推导。实证：`CompositeSection` 的 props 里已有 `revision`，却必须写成 `rateAt(activeEntry.pricing, revision.effectiveFrom, tier)`（[CompositeSection.tsx:46](../src/client/CompositeSection.tsx#L46)）——把手里已有的东西丢掉再算回来。
2. **`name` 埋在 `pricing` 里**：`OfficialModel.pricing.name` 让「模型叫什么」成为定价对象的字段，`PricingTable` 与 `CompositeSection` 共 4 处要写成 `entry.pricing.name`（[:46](../src/client/PricingTable.tsx#L46)、[:55](../src/client/PricingTable.tsx#L55)、[CompositeSection.tsx:90](../src/client/CompositeSection.tsx#L90)、[:105](../src/client/CompositeSection.tsx#L105)）。
3. **`undefined` 与 `null` 混用**：`nextRevision` 用 `undefined`、别的空值语义用 `null`（`BalanceSnapshot` 侧）——跨模块读代码时要记两套。

### 8.4 为什么两类改动都不该塞进这次拆分

- **拆分的验收判据是「行为完全不变」**（不变量：只拆不改）。把计价 API 重写混进去后，任何一条测试变红都分不清是「拆包搬错文件」还是「改了计价语义」，diff 里也看不出「移动」与「改写」的边界。
- **要改的字面量正好是转录护栏所在**：`offPeak` 是 `RateRevision` 的**数据键**（`pricing.ts:52,108,115`），改 `valley` 必须动价格表本身；而守卫「峰期 = 谷期 × 2」的断言就在同一张表上（`test/pricing.test.mjs:64`）。在改表的同时改守它的断言，是转录错误最容易漏过去的时机。改名波及：`pricing.ts` 5 处 + `pricing.test.mjs` 约 8 条 + `menu.test.mjs` 3 条。
- **文档要再冻一次**：§2.3、test-design G8.1–G8.4 的期望值全挂在这个形状上。

### 8.5 结论与执行状态

**已执行**（用户裁决「现在就按第三种形状改，再开始拆分」）：`label` 出 `pricing`、`rateAt` 去时间、`nextRevision` 空值统一 `null`。落地范围：`pricing.ts` + 两个组件 + 两套测试 + 重出 `lib/**`，五套测试全绿。

风险控制：这三条**都没碰价格表的字面量**——`offPeak`/`peak` 数据键、费率数值、`peak = offPeak × 2` 那条护栏断言（`test/pricing.test.mjs:64`）原样未动。所以 8.4 担心的「改表同时改守表的断言」并未发生；唯一可能失败的环节（`rateAt` 调用点漏改）由 tsc 与 `menu.test` 的逐字费率断言覆盖。

保留未动（与早期契约的分歧点）：`TokenBuckets` 四字段、`cacheHitRate: number | null`、`billedInputTokens`、`compositePerYiTokens: number` + `totalTokens === 0` 门禁。

剩下可选的第四步（收益低于前三条，**建议不做**或留到拆分之后）：`Tier`/`RateRevision` 更短命名。它要动 `offPeak` 数据键，正好落在 8.4 描述的护栏风险里。

## 9. 对抗性审查（strata，实施后）

对立方审查跑在实现完成之后，范围是 `packages/core`、`packages/balance`、`scripts/build.mjs` 与全部测试。它没跑变异实验，也明确列了「未查」清单（timeslot 侧、locale、CI、凭据扫描）——那部分不要当成已验收。

### 已修（各带回归用例）

| # | 严重度 | 发现 | 修法 |
| --- | --- | --- | --- |
| 1 | 重要 | 探活配置整表替换：宿主少回一个键 → `intervalMs: undefined` → `setTimeout(fn, undefined)` 立即触发，TTL 与 `undefined` 比较而全部失效（热轮询 + 打穿上游） | `foldRouteConfig`：与默认值合并 + 按 §3.1 区间逐项钳制，mode 只接受三值 |
| 2 | 重要 | `isFailure` 鸭子类型：任意字符串 `code`（`gateway/internal` 等）都能进 `lastError` 并上屏 | 码表白名单；未知抛出一律归一为 `api` + 通用文案 |
| 3 | 重要 | 指数无上限：`1e+1000000` 造兆级字符串，`1e1000000000` 抛 `RangeError` 逃出解析器 | 算术与显示两份解析都限幅 `|exp| ≤ 20`；显示层降级为原文 |
| 4 | 重要 | `isBalanceLow` 在 React 渲染里抛错：一个不可解析的 `total` 会让整个 header 槽（余额+时段）卸载 | 逐项 try/catch，不可解析视为「不低」 |
| 5 | 次要 | 时钟回拨：`signedOut`/冷却用有符号差 → 回拨后永不满足，账号路径停摆；`retryAt` 可超 TTL | 改绝对值差；`retryAt` 钳到 TTL 上限 |
| 6 | 次要 | 0→1 挂载撞上在途请求被 `inFlight` 吞掉，D-16 的「立即查询」落空 | 结束后 100ms 补一次 |
| 7 | 次要 | §9 点名的 `view.test`/`panel-shell.test`/`composite.test` 不存在；§2.7 的 `{name}` 指向已删除的 `pricing.name` | 契约改为实名测试文件；`{name}` 改指 `OfficialModel.label` |
| 8 | — | 我自己在收尾期发现：`npm pack` 仍打包已删模块的 `BalanceSection.d.ts`（tsc 不清理旧产物） | 构建前清空 `lib/types` |
| 9 | — | 我自己发现：wire 只校验 `total` 是字符串，`""`/`"abc"` 会原样上屏 | 一并校验十进制形状；用上一版产物反向跑新断言验证非恒真 |

### 明确未验收（审查自己列的空白）

- **变异实验一条没跑**：冷却判断、`ok:false` 分流、`aria-live` 独占、`bonusWallets` 抛错、包络键映射，都还没有「改坏必红」的证据。其中 D-4/D-5 与 wire 的十进制校验我在收尾期自己做过变异或反向跑。
- 未读：timeslot 两个源文件、`PanelShell`/`PricingTable`/`CompositeSection`、`host/balance-api.ts`、`account.ts`、`index.ts`、两份 manifest、patch、locale、CI。
- 未做：凭据白名单扫描、`engines.dsh` 对 0.1.x 的实测阻断、`files`/`exports` 完整性、两包 `lib/types/core/**` 一致性。
- 认为「上线后最可能炸」的三件（热轮询、脏余额字符串、兆级字符串）里，前两件已修，第三件已限幅。