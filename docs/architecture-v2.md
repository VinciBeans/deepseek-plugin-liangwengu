> **发布形态已更新（1.0.1）**：本文写于「两个独立 bundle」阶段。最终发布是**一个包 + 两根 patch 行**（组件 = 行），两根行靠 `config.half` 区分，客户端 `apply(ctx, config)` 逐行分派；`@liangwengu/timeslot` 与 `@liangwengu/balance` 已降为私有内部包，不再单独安装。其余契约（槽位 id、order、路由、文案表、不变量）仍然有效。
# 梁文谷 v2 — 拆分架构设计（设计稿，未实施）

把现插件拆成两个可独立启停的 DSH 组合包：**峰谷时段组件**与**余额组件**。余额组件同时支持 API key 读取路径与 DSH 账号读取路径，账号路径接入官方 `account` 公开接口（官方接口已包含余额数据，见 §2），不复制官方插件内部实现。新版本只支持 DSH 0.2.0+，放弃 0.1.x。

## 0. 决策速览

| 决策点 | 结论 |
| --- | --- |
| 组件数 | 2 个独立 bundle（两个 npm 包、两条 patch 行、两个 ModuleLoader 模块 id），插件管理页各自一个开关 |
| 共享代码 | workspace 私有包 `packages/core`，构建期内联进两个 bundle，bundle 之间零运行时依赖 |
| 峰谷组件 | 纯浏览器 bundle（宿主半侧为空 `apply`），菜单 = **仅官方价目表**（现第一块） |
| 余额组件 | 双半侧 bundle；API key 路径走宿主私有路由；账号路径走浏览器半侧 `ctx.remote.account.getBalance`（官方公开 Remote 接口）；菜单 = **仅本会话综合单价**（现第二块） |
| 余额详情块 | **整体删除**：现第三块 `BalanceSection`（每币种 总额/充值/赠金、更新时间、手动刷新）随拆分移除；快照模型相应简化（§4.1） |
| 余额取数模式 | 行配置 `mode: 'auto' | 'account' | 'apikey'`，默认 `auto`（账号可用且已登录 → 账号；否则回落 API key） |
| 账号路径 | **接入官方接口**：`dsh-deepseek-account` 的 `account` Remote 命名空间已暴露 `getBalance`，无需独立实现 |
| 版本门槛 | `engines.dsh: ">=0.2.0"` + peer `@deepseek-ai/cordis: ">=4.1.0"`（双保险，见 §5）；删除全部 0.1.x 兼容代码 |
| 兼容基线 | 在 0.2.2-rc.5（本机 Desktop）上逐条核对契约；0.2.0 / 0.2.1 按升级指南核对连续性，装机验证列入 §10 |

## 1. 需求 → 架构映射

1. **两个组件独立启用/关闭** → DSH 的启停粒度在 bundle（组合包）与插件行两级，一个 bundle 一行。拆成两个 bundle 即天然获得独立开关：`set_bundle` / 插件管理页各自切换，互不影响。共享代码不能做成第三个运行期依赖包——bundle 依赖 bundle 会让“关掉余额”连带拖垮时段组件；所以共享部分（时段算术、节假日、计价、样式、面板外壳）放进私有 `packages/core`，构建期由 esbuild 打进各自的浏览器 bundle。
2. **余额双路径** → 统一快照模型 + 单一轮询器（§4），两条传输各自的信任边界：API key 只在宿主内解析，账号授权 token 只留在宿主 `account` 服务里，浏览器两条路径都拿不到凭据。
3. **0.2.0+** → 版本门控字段 + 删除 0.1.x 分支；构建 devDependencies 全面升到 0.2.2-rc.5 线。

## 2. 官方账号余额接口调研（设计依据）

本机 Desktop 装机版本：`@deepseek-ai/dsh` = **0.2.2-rc.5**。

| 事实 | 证据 |
| --- | --- |
| 账号服务是具体类 `DeepSeekAccount extends TypertRemoteService`，服务名 `deepseekAccount`，Remote 命名空间 `account` | [dsh-deepseek-account/src/index.ts](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-deepseek-account\src\index.ts>) :106,136 |
| 公开 Remote 方法：`getState` / `getProfile` / `getBalance` / `getNotifications` / `watch`；`getBalance(client): Promise<AccountDetails['balance'] | null>`，null = 未登录或查询期间授权变更 | 同上 :205-249 |
| 余额数据结构：`{ status: 'ready', value: AccountWallet[], bonusWallets: AccountWallet[] } | { status: 'failed' }`，`AccountWallet = { currency: 'CNY'|'USD', balance: string }`（充值钱包与赠金钱包分列，十进制字符串保留服务端精度） | [src/types.ts](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-deepseek-account\src\types.ts>) :61-70 |
| 数据来源为官方账号实现：宿主带 `x-dsh-auth-token` 调 Platform `GET /api/v0/users/get_user_summary`，超时 `balanceTimeoutMs`（默认 30s），失败不会伪造零余额 | README.md :35,47-55；[src/details.ts](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-deepseek-account\src\details.ts>) :55 |
| 官方浏览器消费方式：`inject: [..., 'remote.account', ...]`，调用 `ctx.remote.account.getBalance(metadata)`，返回信封 `{ ok, value }`；metadata = `{ version, locale, timezoneOffsetSeconds }`（version 来自构建注入的 `DSH_CLIENT_VERSION`，locale 取 `ctx.locale`） | [dsh-client-ui-settings-account/src/client/index.ts](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-client-ui-settings-account\src\client\index.ts>) :45,87-91；[client-metadata.ts](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-client-ui-settings-account\src\client\client-metadata.ts>) :16-24 |
| 类型可从 `/types` 子路径 type-only 导入（不加载服务实现）；`/remote`、`/typert` 是生成的公开贡献 | [dsh-deepseek-account/package.json](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-deepseek-account\package.json>) exports；升级指南 v0.2.2-rc.1「账号服务与 Remote 导入」第 2、3 条 |
| 接口连续性：0.2.2-rc.1 把账号组合从抽象 provider 收敛到具体 `deepseekAccount` 服务，`ctx.deepseekAccount` 与 `ctx.remote.account` 的操作**保留名称和参数**——即 0.2.0/0.2.1 上同名操作已存在（由 `dsh-deepseek-account-platform` + `dsh-api-account-controller` 提供） | 升级指南 [v0.2.2-rc.1/account-remote-provider/guide.zh.md](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\docs\upgrade-guide\v0.2.2-rc.1\account-remote-provider\guide.zh.md>) :12 |

**结论**：官方公开接口已包含余额数据（充值钱包 + 赠金钱包），账号路径直接接入 `ctx.remote.account.getBalance`，不需要独立实现；只有当命名空间不可用（组合未挂账号包 / 未登录 / 查询失败）时才由模式策略决定回落或展示不可用。API key 路径是官方接口覆盖不到的（`/user/balance` 走 Bearer key，与账号授权是两条计费线），保留自建宿主路由。

## 3. 组件拆分与仓库布局

```
deepseek-plugin-liangwengu/            # 单仓库三包（不引入 pnpm，见下方决策）
├─ package.json                        # 私有根：编排 build/typecheck/test，不再发布
├─ packages/
│  ├─ core/                            # 私有共享库（"private": true，不是 bundle，无 lib 产物）
│  │  └─ src/
│  │     ├─ time-slot.ts  holidays.ts  pricing.ts      # 峰谷与计价算术
│  │     ├─ snapshot.ts                                 # 双路径统一快照模型 + 映射（§4.1）
│  │     ├─ panel-shell.tsx                             # 面板外壳：定位/焦点/Escape/外点关闭
│  │     ├─ pricing-table.tsx                           # 官方价目表（行只读高亮，无点选）
│  │     ├─ composite-section.tsx                       # 本会话综合单价
│  │     └─ styles.ts  format.ts                        # 样式 token 与显示格式化
│  ├─ timeslot/                        # bundle A：@liangwengu/timeslot
│  │  ├─ index.js            # 空 apply（行占位，零服务）
│  │  ├─ client.tsx          # 峰谷胶囊 + 价目表菜单
│  │  ├─ cordis.patch.yml    # 行 { id: 梁文谷·峰谷时段, name: '@liangwengu/timeslot' }
│  │  ├─ locale/  icon.svg  docs/DETAIL.md
│  │  └─ package.json        # dsh.bundle.patch + dsh.client + engines.dsh
│  └─ balance/                           # bundle B：@liangwengu/balance
│     ├─ index.ts            # 宿主半侧：/api/liangwengu-balance.balance 路由 + apikey 取数
│     ├─ host/balance-api.ts # HTTP + 解析（产出 ApiKeyBalance，包内私有）
│     ├─ client.tsx          # 余额胶囊 + 综合单价菜单 + 双路径轮询器
│     ├─ cordis.patch.yml    # 行 { id: 梁文谷·余额, name: '@liangwengu/balance' }
│     ├─ locale/  icon.svg  docs/DETAIL.md
│     └─ package.json
├─ scripts/build.mjs         # 按包产出：esbuild(node) + esbuild(browser CJS) + tsc d.ts + stamp
└─ test/                     # 跨包夹具与仓库级测试；各包测试在 packages/*/test
```

**core 的接入方式（复核 Q2 定案）**：不引入 pnpm workspace，core 用**相对路径 import**（`../../core/src/pricing`），由 esbuild 在构建期内联。理由：现 CI 全程 `npm install --legacy-peer-deps`，改 pnpm 要连带改 CI、hoisting、8 个 `file:../../deepseek-harness/...` devDep 的写法；而「core 与两包无运行期耦合」本来就靠产物静态扫描（G2）保证，包边界帮不上忙。代价是 core 的 `.d.ts` 随各包产出（`tsc` 会把 core 源码编译进该包 types），属可接受。


- **插件管理**：安装 = 分别 `install_bundle`（或 Plugins > Add plugin）两个目录；插件页出现两张卡/两行，各自启用、禁用、重试、移除互不影响。只装 A 时页面上只有时段胶囊；只装 B 时只有余额胶囊。
- **槽位**：两者都注册进 `conversation.session.header.utilities`。余额 order: `-2`（最左）、峰谷 order: `-1`，导出按钮 0——任一缺席时另一个照常渲染，无相互依赖。
- **模块 id**：ModuleLoader 工厂 id 必须等于包名，两个 bundle 各自注册 `@liangwengu/timeslot` / `@liangwengu/balance`。
- **展示元数据**：按 host-plugin 清单各配 `locale/{en,zh}.json` 的 `meta.title/description/detail` 与独立图标（时段=时钟/峰谷曲线，余额=钱包），两包在插件详情页各自可辨。

## 4. 余额组件双路径设计

### 4.1 统一快照模型（packages/core/snapshot.ts）

两条路径映射到同一形状，展示层不感知来源；余额详情块删除后胶囊只剩一个总额，模型相应简化（`granted / toppedUp` 明细不再建模）：

```ts
type WalletKind = 'apikey' | 'account'
interface BalanceSnapshotV2 {
  readonly source: WalletKind
  readonly isAvailable: boolean
  readonly wallets: readonly { readonly currency: string; readonly total: string }[]
  readonly fetchedAt: number
}
```

- apikey：`GET /user/balance` 的 `total_balance` 原样取用（`granted / topped_up` 字段解析后丢弃；解析器容忍官方新增字段）。
- account：`total = value（充值钱包）+ bonusWallets（赠金钱包）`，十进制字符串相加保留服务端精度；胶囊沿用官方 UI 格式化规则（两位小数、正数向下截断、亚分显示 `<0.01`）。
- 账号路径特有状态：`null`（未登录/授权变更）→ 胶囊「请先登录 DeepSeek 账号」；`{status:'failed'}` → 「账号余额查询失败」，不显示零。

### 4.2 传输与信任边界

| 路径 | 执行位置 | 通道 | 凭据边界 |
| --- | --- | --- | --- |
| apikey | 宿主（`dsh web` 进程） | 私有路由 `POST /api/liangwengu-balance.balance`（Connection 共享 `/api` 载体，Host/Origin 栅栏 + 浏览器鉴权先行） | key 每请求经 credentials 服务按引用解析（回落 `process.env`），永不出宿主；沿用 1.5s 合并窗口 + 失败迁移日志 |
| account | 浏览器半侧 → 官方 Remote 代理 → 宿主 `account` 服务 | `ctx.remote.account.getBalance({version, locale, timezoneOffsetSeconds})`，信封 `{ok, value}` | 授权 token 只存宿主凭据库；浏览器只带同源会话 cookie 走 `/api` 网关 |

账号路径**不新增任何官方接口之外的 HTTP**；metadata 的构造抄官方模式：`version` = 构建注入的 `DSH_CLIENT_VERSION`（esbuild define），`locale` = `ctx.locale.getSnapshot().active`，时区偏移 = `-Date.getTimezoneOffset()*60`。

### 4.3 模式、轮询与配置下发

- 行 `config`（宿主导出 `Config` schema 校验；现手工钳制改为 schemastery）：
  `mode`（auto|account|apikey，默认 auto）、`intervalMs`（apikey 默认 5000）、`accountIntervalMs`（默认 60000，下限 15000——Platform 余额接口默认超时 30s，官方设置页也只在打开时读一次，badge 级轮询取保守节奏）、`lowBalanceThreshold`、`apiKeyEnv`、`baseUrl`。
- auto 判定顺序：`remote.account` 命名空间存在且 `getBalance` 返回非 null → account；否则尝试 apikey；都失败 → 展示两路径各自的失败码原因。胶囊上带来源角标（账号 / key），菜单里说明当前生效路径与回落原因。
- 轮询器一个（引用计数 + 抖动 + 页面隐藏暂停 + 失败保留旧值，沿用现 balance store）；按 `mode` 选择传输与节奏。
- 配置下发：宿主路由响应继续携带生效 knobs；请求体新增 `{ probe: true }`——只回配置快照与构建 stamp，不查上游，供 `mode:'account'`（不产生 apikey 查询）时浏览器取配置。路由对无凭据 profile 报 `no-key`，账号模式下该失败不进入 UI（未用到该路径）。
- 面板外壳：`panel-shell.tsx` 从现 `client/index.tsx` 抽出（fixed 定位 + 视口夹取 + 非模态焦点归还 + Escape/外点关闭），两个 bundle 共用；保持 JS 定位实现（0.2.2-alpha.2 的 CSS 锚点改造是官方组合内部菜单的方向，第三方在 0.2.0 基线上用 JS 定位最稳，风险见 §10）。

### 4.4 宿主半侧骨架（bundle B）

`inject: ['connection']`；`credentials` 经 `ctx.get` 按引用解析（现状保留）。不导入 `dsh-deepseek-account` 包——账号路径整体走浏览器 Remote，宿主半侧零官方账号依赖，天然满足「不依赖官方插件内部实现」。

## 5. 版本门槛：0.2.0+

- 两个 bundle 的 `package.json` 各声明：
  `"engines": { "dsh": ">=0.2.0" }` + `"peerDependencies": { "@deepseek-ai/cordis": ">=4.1.0" }`。
- 机制依据（升级指南 [v0.2.1-alpha.3/plugin-engines-dsh/guide.zh.md](<C:\Users\VinciBeans\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\docs\upgrade-guide\v0.2.1-alpha.3\plugin-engines-dsh\guide.zh.md>)）：v0.2.1-alpha.3 起安装/启动先读 `engines.dsh`（权威），缺失才回退 DSH peer 检查；0.1.x 时代只认 peer。0.2.x 随附 cordis `~4.1.0`，0.1.x 随附 `~4.0.2`——`cordis >=4.1.0` 的 peer 让 0.1.x 的兼容性检查也拒绝安装。两道门合起来：新版本安装到 0.1.x = 拒装；0.2.0/0.2.1 装上后 `engines.dsh` 虽不被读取，也在支持范围内。
- 代码层删 0.1.x 面：移除对 ≤0.2.1 的 `dsh-api-session-controller/types` 兼容 import（`modelSelection` 合并已在 `dsh-agent/types`）、README/兼容表只写 0.2.x、devDependencies 全量对齐 0.2.2-rc.5（含 `@deepseek-ai/cordis: ~4.1.0`）。

## 6. 运行拓扑

```mermaid
flowchart TB
  subgraph Browser["浏览器（DSH Web shell）"]
    TA["@liangwengu/timeslot/client.js<br/>峰谷胶囊（每秒 tick，纯本地）"]
    BA["@liangwengu/balance/client.js<br/>余额胶囊 + 统一轮询器"]
    RM["ctx.remote.account<br/>（官方 account 命名空间）"]
    BA -->|mode=account / auto| RM
  end
  subgraph Node["Node（dsh web 进程）"]
    PA["patch 行 梁文谷·峰谷时段<br/>index.js 空 apply"]
    PB["patch 行 梁文谷·余额<br/>/api/liangwengu-balance.balance"]
    CR["credentials 服务<br/>resolve(apiKeyEnv)"]
    AC["account 服务（官方 dsh-deepseek-account）<br/>getBalance → Platform get_user_summary"]
    PB --> CR
    RM --> AC
  end
  BA -->|"POST（apikey / probe）"| PB
  PB -->|"GET /user/balance（Bearer key）"| DS["api.deepseek.com"]
```

生效时机沿用现状：宿主半侧随 `dsh web` 启动（改动需重启），浏览器半侧刷新即换；构建 stamp 比对机制（前端新、后端旧时菜单提示）原样保留，stamp 按 bundle 独立生成。

## 7. UI 拆分与菜单细则

菜单内容按新归属拆分：**价目表跟随峰谷胶囊，综合单价跟随余额胶囊，其余全部删除**（余额详情块、更新时间、手动刷新、构建 stamp 不一致提示行）。

| | 峰谷胶囊（A） | 余额胶囊（B） |
| --- | --- | --- |
| 胶囊内容 | `● 当前时段：梁文峰 · 剩余 01:23:45` | `余额 ￥110.00`（tone: ok/low/stale/none + 来源角标 账号/key） |
| 菜单（点击展开） | 仅价目表（下述 A 菜单） | 仅综合单价（下述 B 菜单） |
| 会话投影 | `modelSelection`（高亮本会话模型行） | `tokenUsage` + `modelSelection`（计价） |
| 网络 | 无 | apikey 路由 / account Remote |
| 可访问性 | aria-live 播报时段；label「{时段}，剩余 {倒计时}，查看官方定价」 | label「余额 {金额}，查看本会话综合单价」（金额留在可访问名） |

### A 菜单 = PricingTable（core，只读化）

- 块内容：标题「DeepSeek 官方定价」+ 档位 chip（峰期/谷期）；副行「元 / 百万 tokens · {生效时间 | 价目表更新于}」；模型行表（缓存命中 / 未命中 / 输出，按当前档位取价）；调价预告 note（`nextRevision` 组，按当前档位显示新价）。
- 行交互删除：`onPick` 与 `pickedModelId` 整体移除；行从 `button` 改为只读行，`aria-pressed` → `aria-current="true"` 标注本会话模型（`canonicalModelId(modelSelection)`）。计价模型不可切换——综合单价在 B 侧，两 bundle 无共享运行期状态，不建跨菜单点选通道。
- 数据全部 core 本地：`tier`/`revision` 由 A 的每秒 tick 现算（档位边界与调价瞬间自动翻档，沿用现状）。

### B 菜单 = CompositeSection（core，文案微调）

- 块内容：标题「本会话综合单价」；`tokenUsage` 四行（命中率 / 缓存读取 / 未命中输入 / 输出）；综合单价大字（元 / 亿 tokens）；折算注（计价模型名 · 档位 · 折算成本）；调价区间说明 note。
- 计价模型：`sessionModelId → canonicalModelId → FALLBACK_MODEL_ID`，与 A 的高亮算法同源，天然一致。
- 文案修改：删除「可点击上方模型行切换计价模型」（现 CompositeSection.tsx:106）；未价内/未选模型两条文案以 [api-design.md §2.7](./api-design.md) 为唯一冻结源（本文件不再复述措辞）；旧模型别名注保留。
- tick：B 胶囊平时无每秒 tick；面板打开期间挂一个秒对齐 tick（面板局部 effect，关闭即清），使跨档/跨调价瞬间打开的面板实时翻价；关闭时零开销。

### 删除清单

- `BalanceSection.tsx` 及 balance.ts 中仅供详情块的规则（`balanceUpdatedText` / `formatBalanceEntries` / `currencySign` / `isEntryLow` 等）；胶囊规则（`badgeBalanceText` / `balanceTone` / `isBalanceLow`）保留。
- 手动刷新按钮与 `onRefresh`：刷新由轮询器承担（挂载即查 + 间隔 + 抖动 + 可见性暂停）。
- 菜单内构建 stamp 不一致提示行：宿主仍生成 stamp 并随响应下发（诊断留日志），前端不再渲染。

aria 文案、余额格式化、面板行为走 core 共享实现，两包风格一致；文案按 practices 走 client locale 服务（`ctx.locale.register` 各注册各的命名空间，A 禁用不影响 B 的文案）。

## 8. 测试与 CI

| 套件 | 归属 | 内容 |
| --- | --- | --- |
| time-slot / pricing | timeslot | 现有算术与计价测试迁到包内，加载 `packages/timeslot/lib/client.js` |
| menu(渲染) | timeslot | jsdom 渲染**只读价目表**：删点选用例；断言行无 `onClick`、本会话模型行 `aria-current`、档位/调价预告 |
| composite(渲染) | balance | 新增 jsdom 用例：注入 fake `tokenUsage`/`modelSelection` 投影，渲染综合单价菜单，断言四桶行、命中率、元/亿单价、旧别名与未价内文案（无「点击上方模型行」句） |
| balance(api) / host(路由契约) | balance | 现有 apikey 半侧测试 + probe 请求不回源测试 |
| snapshot.test | balance | 双路径映射：apikey 只取 `total_balance`（`granted/topped_up` 容忍并丢弃）；account `total = value + bonusWallets`（字符串精度、CNY/USD、零余额仍 `isAvailable: true`）；failed/null→UI 状态。core 不出产物，测试挂在 balance 的产物上 |
| mode.test | balance | auto 判定与回落：注入 fake `ctx.remote.account`（ok/failed/null/缺命名空间）+ fake fetch，断言来源角标与展示 |
| engines.test | 仓库级 | 断言两个包 `engines.dsh`、peer cordis 范围、`dsh.client`/`dsh.bundle.patch` 完整性 |

CI：三包各自 typecheck + 构建产物 `git diff --exit-code -- packages/*/lib` 防漂移。装机验收（实现期）：Desktop 上分别装 A、B，逐一验证「只开 A / 只开 B / 都开」三态，插件管理页两行独立切换，以及 0.2.2-rc.5 上的账号模式实登验收。

## 9. 迁移与发布

1. 分支上完成三包拆分与测试搬迁；`liangwengu@0.2.x` 发布 deprecation（`npm deprecate`：指向新包）。
2. 发 `@liangwengu/timeslot@0.3.0` 与 `@liangwengu/balance@0.3.0`；README 兼容性章重写为「DSH 0.2.0+（在 0.2.2-rc.5 逐契约核对）；0.1.x 不再支持」。
3. 老用户在 Plugins 页移除旧 `liangwengu` 行，安装两个新 bundle；迁移说明写进两包 DETAIL.md（旧行与新行无冲突，可先并装验证再移除旧包）。

## 10. 风险与实现期待验证

| 风险 | 处置 |
| --- | --- |
| ~~0.2.0/0.2.1 的 `bonusWallets` 字段是否存在~~ **已核实**：0.2.0-rc.2 起类型即必填，线上编解码器与宿主解析都必填（缺字段整条降级 `status:'failed'`） | 不做「缺字段按空数组」的静默兜底（见 api-design §2.4、§8-5）；`status:'failed'` 绝不折算成 0 |
| ~~浏览器侧 `remote.account` 缺失时代理的行为~~ **已核实**：`remote.<ns>` 是真实 Cordis 服务、无 Proxy，缺失即 `undefined`，属性探测不抛 | `probeAccountRemote` 用属性存在性；见 api-design §10-1 |
| 多标签页各自轮询账号余额（Remote 通道无宿主合并） | 账号节奏默认 60s + 抖动；文档写明 N 标签页 = N 查询；如需更强合并，可把账号查询搬进宿主半侧直调 `ctx.deepseekAccount.getBalance`（备选，§4.4 注） |
| 0.2.2-alpha.2 起官方菜单转 CSS 锚点，JS 定位属旧模式 | 面板是插件自有 fixed 元素，非官方 Menu 组件；现实现已在 0.2.2-rc.x 装机验证，保留；关注后续 guide |
| Desktop 组合中账号包被禁用 | auto 模式自动落 apikey；显式 account 模式显示「账号服务未启用」 |
| `@deepseek-ai/dsh-deepseek-account/remote` 在 0.2.0/0.2.1 不存在（当时 Remote 面在 `dsh-api-account-controller/remote`） | 禁止进入任何运行期 import 与 peerDependencies；只用运行期服务名 `ctx.remote.account` 与 `/types` 的 type-only import（api-design §10-5） |

## 附：0.2.x 契约面（逐条装机核对于 0.2.2-rc.5）

| 契约 | 消费方 |
| --- | --- |
| `dsh.client` 声明 + `window.__ModuleLoader__.load({ id: 包名, factory })` | 两 bundle 浏览器半侧 |
| `ctx.slots.inject('conversation.session.header.utilities', …)` + `slots.register({ name, id, order })` | 两胶囊挂载 |
| `PropsRuntime<…>` 的 `useProjection` / `sessionId`；`tokenUsage`（token-meter）、`modelSelection`（agent/types） | 峰谷菜单综合单价 |
| `connection.fetch.register({ path, methods, requestBody, fetch })`；`ctx.get('credentials').resolve(ref)` | 余额 apikey 路由 |
| `ctx.remote.account.getState/getBalance` + `@deepseek-ai/dsh-deepseek-account/types`（type-only） | 余额账号路径 |
| `ctx.locale`（命名空间注册与读取）、主题 token `--dsw-alias-*` | 文案与外观 |
| `engines.dsh` + peer `@deepseek-ai/cordis` | 安装/启动兼容门 |
