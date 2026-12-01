# 梁文谷 v2 — 测试设计（从设计目标出发）

基线：[architecture-v2.md](./architecture-v2.md)（目标与布局）、[api-design.md](./api-design.md)（冻结契约：§8 不变量、§9 测试面、§10 核实项）、[edge-cases.md](./edge-cases.md)（98 条边界与 D-1…D-17 决策）。

接口面的用例枚举 [api-design.md §9](./api-design.md) 已经写完，本文不重抄。本文只做目标维度的事：把 14 条设计目标各自翻译成**可判定的验收判据**，为每条判据指派用例与测试层，把 98 条边界逐条挂到目标上，并审计缺口与冗余——现有测试里哪些该迁、哪些该删、哪些目标今天根本没有测试。实施前以本文为验收口径。

## 0. 使用规则

1. 每个用例必须挂一个目标 id（`G-n`）。挂不上的用例按 §6.2 处理：删掉，或者说明它守的是 §8 的哪条不变量。
2. 只有正向断言的目标算未验收。每条 G 需要一对证据：正向用例（证明行为对）+ 破防探针（§5，证明测试真会红）。探针没跑过的目标条目不写「已验收」。
3. 用例只引用契约导出与 §9 再导出表里的名字。测试需要一个新名字 = 契约变更，先改 `api-design.md` 对应 §，再写测试。
4. 期望值写契约的行文，不重抄规则细节。表里写「§3.5 行 `unauthorized`」而不是复制文案；数值夹具取 §2.3 官方夹具与官网示例，避免测试变成第二份规则文档。
5. 分层纪律（§2）：L0 能判定的不上 L1，L1 能判定的不上 L3/L4。上到 L3/L4 的每条必须写明「为什么低层判不了」；写不出的降级。
6. 探针是一次性变异：跑完 `git restore`，不进提交。§5 表格与实现提交同批评审，作为测试有效性的证据留存。
7. L1 用例自带 15s watchdog（现 [test/menu.test.mjs](../test/menu.test.mjs) 范式）。断言只打 DOM 可观测面（`textContent`、`aria-*`、计算样式），不断言私有类名与内部状态——重构后仍成立的才算契约断言。

## 1. 设计目标

14 条目标来自 architecture §0 决策速览与 §1 需求映射，逐条压成一句可判真伪的判据。「主层」= 主要判定发生在哪一层（§2）。

| id | 目标陈述 | 验收判据（可判定） | 契约锚点 | 主层 |
|---|---|---|---|---|
| G1 | 两个 bundle = 两个开关，互不依赖 | 只装 A → 时段胶囊在、页面无余额文本；只装 B → 余额胶囊在、面板档位由 core 自算；都装 → 两胶囊并排且余额在左；两包构建产物的 import 图互不含对方包名 | arch §0 行1、§6 标识符表、§8-4、H1/H2/H3 | L1+L2 |
| G2 | core 构建期内联，零运行时耦合 | 两 lib 产物内查无 `@liangwengu/core` 的 import/require；`packages/core` 标 `private` 且仓库无 `core/lib`；core 源码查无 `@deepseek-ai/` | arch §0 行2、§3 布局、D1/D2、§7 | L2 |
| G3 | 余额双路径 + `auto` 选路确定性 | 三值 `mode` × 账号状态（可用/未登录/连续 2 次 `account-failed` 冷却/`ok:false` 只冷却不降级/命名空间缺失）→ `(source, reason)` 完全确定；显式模式无回落；TTL 到期复探可恢复 | §3.3 `resolveMode`、§3.4、D-11/12/13、M3/M4/M5/M10、A2/A3/A6/A7 | L0+L1 |
| G4 | 账号路径只接官方暴露接口，不依赖官方内部实现 | 浏览器产物中 `fetch` 的目标常量只有 `BALANCE_PATH`；查无 `get_user_summary`、`x-dsh-auth-token`；官方类型 type-only import 全仓恰 1 处；fake remote 只需 `getBalance` 一个方法即可跑通账号用例 | arch §2 结论、§4.2、D4、A1 | L2+L3 |
| G5 | 凭据不出宿主 | 宿主响应与 snapshot 对象 key 集合 ⊆ 白名单（无 key/token/authorization）；密钥逐请求 resolve（轮换 env 下一请求生效、空串落 env）；两浏览器产物查无 `Authorization`/`Bearer`；上游 URL 常量只在宿主产物 | §8-3、§4.2、§3.2 wire、K2/K3/H8 | L1+L2 |
| G6 | 只支持 DSH 0.2.0+ | 两包 `engines.dsh === '>=0.2.0'` 且 peer cordis `'>=4.1.0'`；源码查无 0.1.x 兼容分支与旧 slot 名；0.1.x 安装被拒（装机）；0.2.2-rc.5 契约逐条核实记录在案 | §6 末行、arch §0 行10、H10 | L2+L4 |
| G7 | 菜单细则与删除清单落地 | A 面板价目行无 `onClick`、本会话行 `aria-current="true"`；B 面板 = CompositeSection；「点击…切换计价模型」提示句在两 lib 产物 0 命中；`BalanceSection` 及其 helper、手动刷新、菜单 stamp 提示行不在产物 | arch §7 删除清单、§2.6/§2.7、§9 场景 4-8 | L1+L2 |
| G8 | 计价一致性（不变量 1） | 同（时刻, 模型）下 B 菜单计价模型 === A 菜单 `aria-current` 行模型，两包共用同一夹具；A 禁用时 B 自算档位与 A 显示档位等价 | §8-1、H2 | L1 |
| G9 | 时段与计价显示正确 | 档位判定含法定节假日/调休/边界端点，且与独立转录的公告数据双写互验；倒计时格式与 `00:00:00` 退化；调价预告；价目数值等于官方夹具；D-2 陈旧提示只在过期时出现；`TZ` 非 Asia/Shanghai 时结果不变 | §2.1/§2.2/§2.3、T1-T10 | L0+L1 |
| G10 | 余额显示语义与降级保真 | §3.5 文案表逐行；`—` 只表从未查询成功；tone 四态（含负数 → `low`、`entries: []` → `none`）；来源角标；金额全程十进制字符串（无 number 往返）；多币种并列不折叠不换算；退避/抖动数值等于公式 | §3.5、§2.4、§2.8、§8-2/5/6、K4/K9/K10/K13、W1-W7、D-7/8/9 | L0+L1 |
| G11 | 降级不崩 | `apply(ctx)` 对账号装配全失败场景不抛；`metadata()` 抛 → 归 `account-failed`（B1 修订）；两条 transport 只 throw `TransportFailure`；锚点脱离 → `onClose`；300px 视口下面板可滚；卸载后监听与定时器无残留 | §8-6/8、D-5/D-14/D-1、A1/A10、U1/U3/U10、S2/S5/S6/S7 | L1 |
| G12 | 与宿主共存且可访问 | `aria-live` 只出现在 timeslot 产物，双 lib 同页时 live 区恰 1 个；余额胶囊只有静态 `aria-label`；面板非模态可 Tab 出；两面板同开时点另一锚点即关；焦点归还目标已卸载不抛 | §8-7、D-6、U4/U5/U6/U7/U11、P3/P4、H3/H7 | L2+L1 |
| G13 | 资源足迹有界 | 页面隐藏停表、显示补查一次、会话切换落在 5s 新鲜窗口内不立查；release 幂等；面板秒级 tick 随关闭停止；上游挂死时单飞不堆积；`{probe:true}` 不触发上游查询 | D-1/D-16、T3、S1/S3/S4/S7、K6、arch §4.3 probe 语义 | L1 |
| G14 | 可复核性 / 防漂移 | 两 lib stamp 各匹配 `/^[0-9a-f]{8}$/` 且彼此不同；`git diff --exit-code -- packages/*/lib` 为空；`lib/**` 实际导出名集合 = §9 再导出表；§9 八条夹具各存在同名用例；D-15 四条取舍写进 DETAIL/README | §7、§0 规则 3、§9、D-15、arch §9、S9 | L2+L4 |

## 2. 分层与夹具

| 层 | 运行环境 | 判什么 | 代价纪律 |
|---|---|---|---|
| L0 | 纯 node，直接 import lib 产物导出的纯函数 | 公式、解析、纯文案映射、十进制字符串运算 | 无 DOM、无 timer；断言必须是纯输入→输出 |
| L1 | jsdom + `test/react-stub.mjs` + ModuleLoader 装载 | 胶囊/面板渲染、store 生命周期、宿主路由、事件与定时器 | 自带 15s watchdog；每用例只驱动一个可观测面 |
| L2 | 构建产物 + 仓库文件静态扫描 | import 图、禁串、导出面、门禁字段、stamp、文档 | 只扫产物与清单，不执行 UI；串匹配用常量名而非中文文案的 locale 值 |
| L3 | 装机契约核实（多版本 dsh 安装包） | 宿主导出面/签名/信封形态是否存在 | 结论写回 `api-design.md` §10，不写断言 |
| L4 | 装机人工验收（`docs/install-checklist.md`） | 真实登录态、真实启停、真实安装门禁 | 每条写明「为什么低层判不了」 |

共享夹具（仓库 `test/fixtures/`，两包共用；不变量 1 要求共用）：

- `clock.mjs` — `PEAK_AT` / `OFFPEAK_AT`（迁自 [test/menu.test.mjs](../test/menu.test.mjs) 的 `PEAK_AT`/`OFFPEAK_AT`）、`tick()`、watchdog。
- `usage.mjs` — 四桶 `TokenBuckets`（`uncachedInputTokens`/`cacheReadTokens`/`cacheWriteTokens`/`outputTokens`）：正常值、`totalTokens === 0`（T15）、未就绪 `undefined`（T14）。
- `remote.mjs` — fake `ctx.remote.account`：`ok+ready` / `ok+{status:'failed'}` / `ok+null` / 信封 `!ok` / 命名空间缺失 / `getBalance` 抛 / `metadata()` 抛（A1/A2/A6/A7/A10）。
- `post.mjs` — fake 宿主响应：200+snapshot / 404 / 502 / `ok` 缺 `value` / `total` 为 number / 返回 HTML / 携带 `config`（K4/K11/K12/K14/M1/M2）。
- `render.mjs` — jsdom + ModuleLoader 装载器（现 menu.test 范式），可注入 `PropsRuntime` 投影 `tokenUsage`/`modelSelection`，支持一次装载单包或两包。

现有 5 套 → v2 落点：

| 现套件 | v2 落点 | 处置 |
|---|---|---|
| [test/time-slot.test.mjs](../test/time-slot.test.mjs) | `packages/timeslot/test/time-slot.test.mjs` | 全量迁，断言不改（公告双写互验护栏保留）；新增 T7 与 D-2 用例 |
| [test/pricing.test.mjs](../test/pricing.test.mjs) | `packages/timeslot/test/pricing.test.mjs` | 迁；夹具提升到 `test/fixtures/` |
| [test/menu.test.mjs](../test/menu.test.mjs) | 拆成 `packages/timeslot/test/panel.test.mjs` + `packages/balance/test/panel.test.mjs`；产物契约段并入 `test/artifacts.test.mjs` | 点选/重置两场景删（§6.2）；`aria-pressed` 断言改写为 `aria-current` |
| [test/balance.test.mjs](../test/balance.test.mjs) | 拆成 `packages/balance/test/{mode,view,wire,store}.test.mjs` | store 断言按 v2 wire 重写；退避/抖动段保留进 `view.test` |
| [test/host.test.mjs](../test/host.test.mjs) | `packages/balance/test/host.test.mjs` | 8 段全迁；路由常量改 `BALANCE_PATH`；新增 probe 不回源、`resolveMode` 兜底 |
| [test/react-stub.mjs](../test/react-stub.mjs) | 仓库级共享夹具 | 保留 |

新增套件：`packages/timeslot/test/{badge,locale}.test.mjs`、`packages/balance/test/{composite,panel-shell}.test.mjs`、仓库级 `test/{engines,artifacts,coexist}.test.mjs`、`docs/install-checklist.md`（L3/L4 记录）。**core 不出 lib 产物（§7），故 core 不设独立测试目录**：PanelShell 的同一份夹具在 `packages/balance/test/panel-shell.test.mjs` 与 `packages/timeslot/test/panel.test.mjs` 各跑一遍——两 bundle 各自内联一份 `PanelShell`，只测一份等于没测另一份。

## 3. 目标 → 用例矩阵

`现状`：`现` = 仓库已有断言可复用；`迁` = 现有断言换夹具/常量后迁；`新` = 需新写。

### G1 独立启停

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G1.1 | 只装载 `timeslot/lib/client.js` | 时段胶囊渲染；document 查无余额胶囊节点与「未登录」等 B 文案 | L1 | 新 |
| G1.2 | 只装载 `balance/lib/client.js` | 余额胶囊渲染；面板档位取 fake 时钟自算（无 timeslot 在场） | L1 | 新 |
| G1.3 | `render.mjs` 同时装载两 lib | 两胶囊并存，余额在时段左侧（order -2 < -1）；开一个面板不影响另一个 | L1 | 新 |
| G1.4 | 两包 lib 产物 | import 图静态扫描：timeslot 产物查无 `@liangwengu/balance`，balance 两产物查无 `@liangwengu/timeslot`（§8-4） | L2 | 新 |
| G1.5 | 两包 lib 产物 + `locale/` | locale 命名空间互不重叠；balance 文案键不出现在 timeslot 产物（A 禁用不影响 B 文案） | L2 | 新 |
| G1.6 | 装机：插件管理页 | 两行独立切换 × 三态（只 A / 只 B / 都开），每态刷新+重启后行为符合 §4.4。为何 L4：patch 行禁用与槽注册的组合只存在于宿主 | L4 | 新 |
| G1.7 | 装机：与旧版 `liangwengu` 并存（H7） | 两枚胶囊并排、两路由不冲突、无崩溃 | L4 | 新 |

### G2 core 内联零运行时耦合

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G2.1 | 两 lib 产物 | 查无 `@liangwengu/core` 的 import/require 串（§7 无 externals） | L2 | 新 |
| G2.2 | `packages/core/package.json` + 仓库树 | `private: true`；仓库无 `packages/core/lib`；无发布清单 | L2 | 新 |
| G2.3 | `packages/core/src/**` | 查无 `@deepseek-ai/`、`cordis` 的 import（D1）→ 保证 L0 可直接 import | L2 | 新 |
| G2.4 | 两 lib 产物 | `dsh-lwgu-` 类各内联一份；面板滚动规则（D-4）在两产物中各恰 1 处，源文件只定义一份（§2.8、§8-8） | L2 | 新 |

### G3 双路径 + auto 选路

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G3.1 | `resolveMode('apikey', …)` × 账号四态 | 恒得 `apikey` / `'explicit'` | L0 | 新 |
| G3.2 | 显式 `account` + `available=false` | `account` / `'account-unavailable'`，不回落（M3） | L0 | 新 |
| G3.3 | 显式 `account` + signedOut | `account` / `'account-signed-out'` | L0 | 新 |
| G3.4 | 显式 `account` + 冷却中 | `account` / `'account-failed'`（D-12） | L0 | 新 |
| G3.5 | `auto` + `available=false` | `apikey` / `'account-unavailable'` | L0 | 新 |
| G3.6 | `auto` + signedOut | `apikey` / `'account-signed-out'` | L0 | 新 |
| G3.7 | `auto` + 冷却中 | `apikey` / `'account-failed'` | L0 | 新 |
| G3.8 | `auto` + 账号全绿 | `account` / `'explicit'` | L0 | 新 |
| G3.9 | `remote.mjs` 未登录 → 登录；`accountRetryMs` 到期 | 复探恢复账号路径（§9 夹具 1，D-11） | L1 | 新 |
| G3.10 | 连续 2 次 `{status:'failed'}` | 进 60s 冷却走 apikey，成功后回账号（§9 夹具 2 上半，D-12） | L1 | 新 |
| G3.11 | `ok:false`（`gateway/internal` / `gateway/bad-request`）连发两轮 | **不**把 `accountAvailable` 打掉、不切 `remote-unavailable`，仍走 account，只进 60s 冷却（B1 回归，§9 夹具 2 下半，D-13 修订） | L1 | 新 |
| G3.12 | 两条 transport 各自注入失败 | 失败计数与退避相互独立（账号失败不拖慢 apikey 节奏） | L1 | 新 |
| G3.13 | 宿主：`mode` 传非法值 | `resolveConfig` 兜底 `'auto'` + 恰一次 warn（M10） | L1 | 新 |
| G3.14 | `post.mjs` 响应携带新 `config` | `mode` 热改下一周期生效（成功与失败响应都带 config，M1） | L1 | 新 |

### G4 只接官方账号接口

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G4.1 | `balance/lib/client.js` | `fetch` 目标常量只有 `BALANCE_PATH`；查无 `get_user_summary`、`/api/v0/users/`、`api.deepseek.com`（账号路径零新增 HTTP） | L2 | 新 |
| G4.2 | 全仓源码 | 官方账号包 import 恰 1 处且为 `import type`，路径 = `packages/balance/src/client/account.ts`（D4） | L2 | 新 |
| G4.3 | `remote.mjs` 只实现 `getBalance` | 全部账号用例通过 → 证明未用官方内部实现 | L1 | 新 |
| G4.4 | 浏览器产物 | 查无 typert 服务名 `deepseekAccount`、`x-dsh-auth-token` 等官方内部符号 | L2 | 新 |
| G4.5 | 装机：0.2.0 / 0.2.1 / 0.2.2-rc.5 | `inject: ['remote.account']` 可用、`getBalance` 签名与信封形态一致（§10 #1/#4/#5）。为何 L3：导出面存在性由安装包决定 | L3 | 新 |

### G5 凭据不出宿主

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G5.1 | 宿主路由单测 | 响应对象 key 集合 ⊆ `RouteResponse` 白名单；snapshot 无 key/token 字段（§8-3） | L1 | 迁（host.test 路由形态段扩） |
| G5.2 | env 密钥在两次请求之间轮换 | 第二次请求带新 key（逐请求 resolve，K2） | L1 | 迁 |
| G5.3 | credentials 返回 `{value:''}` | 落 `process.env`（K3） | L1 | 迁 |
| G5.4 | `post.mjs` 记录请求体 | 浏览器请求体只有 `config`/`probe` 字段，无任何凭据 | L1 | 新 |
| G5.5 | 三个产物 | 两浏览器产物查无 `Authorization`/`Bearer`；上游 URL 常量只在 `balance/lib/index.js` | L2 | 新 |
| G5.6 | 装机：`/api` 载体鉴权先于 handler（H8） | 未授权请求进不到 handler，响应不含 key。为何 L4：载体鉴权在宿主中间件 | L4 | 新 |

### G6 只支持 0.2.0+

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G6.1 | 两包 `package.json` | `engines.dsh === '>=0.2.0'`；peer `@deepseek-ai/cordis === '>=4.1.0'` | L2 | 新 |
| G6.2 | 两包清单 + `cordis.patch.yml` | `dsh.bundle.patch` 指向存在的 patch 行；行 `id`、slot entry id、icon、locale 目录齐备且与 §6 表逐格相等 | L2 | 新 |
| G6.3 | 全部源码 | 查无 0.1.x 兼容分支与旧 slot 名（只允许 `conversation.session.header.utilities`） | L2 | 新 |
| G6.4 | 装机：0.1.x 安装 v2（H10） | 双门禁拒绝安装 | L4 | 新 |
| G6.5 | 装机：0.2.2-rc.5 | §10 #1-#4 逐条核实结论落 `install-checklist.md` | L4 | 新 |

### G7 菜单细则与删除清单

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G7.1 | timeslot 面板 + `modelSelection` 投影 | 价目行无 `onClick`；本会话行 `aria-current === 'true'`；别名会话名高亮官方行 | L1 | 新（改写自 `aria-pressed` 断言 [test/menu.test.mjs:243](../test/menu.test.mjs#L243)、[:367](../test/menu.test.mjs#L367)） |
| G7.2 | balance 面板 | 含 CompositeSection；A 面板查无综合单价块，B 面板价目行不可点 | L1 | 新 |
| G7.3 | 两 lib 产物 | 「点击…切换计价模型」提示句 0 命中（D-3） | L2 | 新 |
| G7.4 | 两 lib 产物 | `BalanceSection`/`balanceUpdatedText`/`formatBalanceEntries`/`isEntryLow`/`buildMismatchText`/`onRefresh` 相关串 0 命中（arch §7 删除清单） | L2 | 新 |
| G7.5 | 打开 B 面板 | 秒对齐 tick 只在打开期间跑，关闭即停；A 面板无轮询 | L1 | 新 |
| G7.6 | 两包面板同 fake 时钟 | A 禁用时 B 的档位与 A 单独启用时显示的档位一致（H2 → G8.1 的对照组） | L1 | 新 |

### G8 计价一致性

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G8.1 | 同一 `clock.mjs` + 同一 `modelSelection`，两包面板各渲染一次 | B 菜单计价模型 === A 菜单 `aria-current` 行模型（§8-1） | L1 | 新 |
| G8.2 | `canonicalModelId` | 别名 → 官方 id；`null`/`undefined`/未知 → `undefined`（D-3 链） | L0 | 现 |
| G8.3 | `activeRevision`/`nextRevision` | 调价边界（含端点）归属正确；`nextRevision` 无预告时返回 `null`（不是 `undefined`） | L0 | 现（迁） |
| G8.4 | `compositePerYiTokens`/`cacheHitRate`/`costYuan` | 与手算数值逐位一致（官方四桶夹具，峰/谷两档） | L0 | 现（迁） |
| G8.5 | 两 lib 产物 | 两产物内价目表常量序列化后集合相等（core 内联不漂移） | L2 | 新 |

### G9 时段与计价显示正确

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G9.1 | `tierOf` | 北京工作日峰/谷边界端点（含 12:00、18:00 归属） | L0 | 现（迁） |
| G9.2 | 公告双写 | `HOLIDAY_SPANS` 与独立转录的 `NOTICE_SPANS`/`NOTICE_MAKEUP_DAYS` 互验；护栏 62/33/29 天（2026+2027） | L0 | 现（迁） |
| G9.3 | `formatCountdown` | `00:00:00` 与边界 1s；不出现负数 | L0 | 现（迁） |
| G9.4 | 整月节假日表（T7） | `getNextPeakStartMs` 耗尽 → 不抛 + 倒计时 `00:00:00`（§9 夹具 7 上半） | L0 | 新 |
| G9.5 | 进程 `TZ` 设为非 Asia/Shanghai | `tierOf`/`getBeijingSeconds` 结果不变（只读 epoch + 固定偏移，T5） | L0 | 新 |
| G9.6 | 胶囊 + `PEAK_AT`/`OFFPEAK_AT` | label 与「剩余 hh:mm:ss」文本 | L1 | 现（迁 menu 场景 1/3） |
| G9.7 | timeslot 面板 | 档位标注、调价预告行只在 `nextRevision` 非 null 时出现 | L1 | 现（迁） |
| G9.8 | 面板打开时推进过时段边界 / 调价点 | 档位翻转重渲染（T9）；预告刷新（T10） | L1 | 新 |
| G9.9 | `holidayStalenessNote` | 覆盖末日过期 → 脚注文案；新鲜 → `null` 不渲染脚注（D-2） | L1 | 新 |
| G9.10 | `pricing` 常量 | 数值等于官方夹具、`PRICING_UPDATED_AT`/`PRICING_SOURCE_URL` 常量、`OFFICIAL_MODELS.length === 2` | L0 | 现（迁） |
| G9.11 | 边界处秒对齐 | `Math.max(50, 1000 - ms)` 不产生重复渲染（T4）。为何 L1：需要真实 timer | L1 | 新 |

### G10 余额显示语义与降级保真

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G10.1 | `badgeBalanceText` 表驱动 | §3.5 文案表逐行（`查询中…`/`—`/`无余额记录`/`余额不可用`/`未登录`/`密钥无效`/`未配置密钥`/`查询失败` 及各自 note 透传） | L0 | 新（现「menu detail text」段迁 + 补全） |
| G10.2 | `balanceTone` | 五态；负数 → `low`（D-9）；`isAvailable:false` → `low`；`entries: []` → `none`；loading 无数据 → `none`；金额不再带 `⚠` | L0 | 新 |
| G10.3 | `sourceBadgeText` | 「账号」/「API key」/「未启用」 | L0 | 新 |
| G10.4 | `addDecimalStrings` | `'0E-16' + '10.50'`、进位、负数、亚分；结果仍是十进制字符串且无浮点尾（§8-2、W6） | L0 | 新 |
| G10.5 | `fromAccountDetail` | `value` + `bonusWallets` 合并；同币种多钱包合并（W3）；`bonusWallets` 缺失 → 抛错（归 `malformed`），不静默当空数组（§8-5 修订）；零余额仍 `isAvailable: true`（B4） | L0 | 新 |
| G10.6 | `fromApiKeyBalance` | 负数 `total` 原样保留、不钳位（D-9、K13）；`isAvailable` 只取上游 `is_available`（B4：不由金额正负推断）；`granted`/`topped_up` 解析后丢弃 | L0 | 新 |
| G10.7 | `formatWalletAmount` | 两位截断、`<0.01`、千分位口径（W7）、未知币种裸码回退（W2） | L0 | 迁（现 currency/format 段 + 补） |
| G10.8 | `isBalanceLow` | 阈值边界（恰等 / 略低）；阈值热改立即生效（M9） | L0 | 迁（现 low 段 + 补） |
| G10.9 | `post.mjs` | 404 → `host-missing` + 「重启 dsh web」；非 2xx/网络 → `transport`；`ok` 缺 `value` → `malformed`；`total` 为 number → `malformed`；HTML → `invalid-response`（§9 夹具 4，D-10/W1/K11/K12/K15） | L1 | 新 |
| G10.10 | 成功 → 失败 | 保留旧 snapshot + tone `stale`，绝不显示 0（A9） | L1 | 现（迁 balance 段 5） |
| G10.11 | `nextPollDelayMs`/`jitteredDelayMs` | 公式数值表（含 `interval=30000` 与钳位 1000/15000，M6） | L0 | 现（迁 balance 段 2/3） |
| G10.12 | 多币种 snapshot | >2 币种全显、并列不折叠不换算（W5）；巨额宽度不撑破胶囊（W4，`nowrap`+省略号） | L1 | 新 |
| G10.13 | auto 双失败 | badge 取本周期生效 source 的文案（「未配置密钥」）+ 角标「API key」（§9 夹具 5 下半，D-7/M5） | L1 | 新 |
| G10.14 | `entries: []` + `isAvailable: true` | 「无余额记录」，非 `—`（§9 夹具 5 上半，D-8/K10） | L1 | 新 |

### G11 降级不崩

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G11.1 | `ctx.remote` 缺失 / 探测抛 / `ctx.locale` 缺失 | `apply(ctx)` 不抛；唯一降级 = account transport 为 `null`（D-14/A1） | L1 | 新 |
| G11.2 | `metadata()` 抛（version 未注入） | code `account-failed`（**不是** `remote-unavailable`），胶囊渲染不崩，note「账号余额读取失败」（A10/D-14、B1） | L1 | 新 |
| G11.3 | `probeAccountRemote` × `{}` / proxy 抛 / getter 抛 | 返回 `false`，绝不抛（§10 #1 的两种探测方式都要过） | L0 | 新 |
| G11.4 | 两条 transport + 注入普通 `Error` | 只 throw `TransportFailure`；普通异常不被 store 吞（§8-6 运行时面） | L1 | 新 |
| G11.5 | PanelShell 锚点脱离文档 | 触发 `onClose`（§9 夹具 6 上半，D-5/U3） | L1 | 新 |
| G11.6 | 300px 视口 | 面板带 `max-height` + `overflow: auto` 且可滚动（§9 夹具 6 下半，D-4/U1，§8-8） | L1 | 新 |
| G11.7 | probe 失败 / 响应无 `config` | `configReady=false` + 契约默认值，无报错（M7/M8） | L1 | 新 |
| G11.8 | 宿主无 `connection`（H5） | 路由不注册、error 日志恰一次、浏览器侧走 `host-missing` 文案 | L1 | 现（迁 host 段 6） |
| G11.9 | 面板打开时插件卸载 / 热重载 | 监听与定时器零残留（U10/S5） | L1 | 新 |
| G11.10 | 装机实登：未登录 / 授权过期 / 切换授权（A2/A4/A5） | 文案与回落符合 §3.5，不跨授权缓存余额。为何 L4：真实 grant 生命周期不可 fake | L4 | 新 |

### G12 共存与可访问

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G12.1 | 三个产物 | `aria-live` 只在 `timeslot/lib/client.js`；balance 两产物 0 命中（§8-7，D-6） | L2 | 新 |
| G12.2 | `render.mjs` 双 lib 同页 | live 区恰 1 个；余额刷新不新增 live 区（`coexist.test.mjs`） | L1 | 新 |
| G12.3 | 余额胶囊 | 只有静态 `aria-label`，随状态更新文本；无 live/atomic（P4，D-6） | L1 | 新 |
| G12.4 | 时段胶囊 | label 变化经 live 区播报一次；倒计时在 `aria-describedby`（U7 播报洪水防护） | L1 | 新 |
| G12.5 | 面板打开 | 非模态：可 Tab 出面板、焦点不被锁在面板内（P3） | L1 | 新 |
| G12.6 | 两面板同开 | 点另一锚点时本面板关（U5）；Escape 同关不互相打断（U6） | L1 | 新 |
| G12.7 | 焦点归还目标已卸载 | 不抛（`document.contains` 守卫，U4） | L1 | 现（迁 index.tsx 范式） |
| G12.8 | 主题切换 / 高 DPI 缩放 | 样式全走宿主 token，产物查无硬编码色值（U8/U9） | L2 | 新 |

### G13 资源足迹

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G13.1 | `document.hidden = true` | 时段胶囊每秒 tick 停（§9 夹具 7 下半，D-1/T3） | L1 | 新 |
| G13.2 | 隐藏 → 显示 | 停轮询；显示立即补查一次且 `failureCount` 保留（S3/S4） | L1 | 迁（现 acquire/release 段 + 补） |
| G13.3 | 会话切换 1→0→1 | 距上次成功 < 5s → 只排程不立查；> 5s → 立查（D-16/S1，绝对值比较见 S8） | L1 | 新 |
| G13.4 | 同 key 双挂载 + 双 release | release 幂等、定时器零残留（S7） | L1 | 现（迁） |
| G13.5 | 面板关闭 | 秒级 tick 停止（与 G7.5 同一断言的足迹面） | L1 | 新 |
| G13.6 | 上游挂死 | `inFlight` 单飞，请求不堆积（K6） | L1 | 现（迁 coalescing 段） |
| G13.7 | `{probe:true}` | 只回配置快照 + stamp，不触发上游查询（arch §4.3） | L1 | 新 |
| G13.8 | 装机 >30min 长跑 | 定时器与 listener 计数不增长。为何 L4：真实页面代际与后台节流不可 fake | L4 | 新 |

### G14 可复核性 / 防漂移

| id | 前置/夹具 | 动作与断言 | 层 | 现状 |
|---|---|---|---|---|
| G14.1 | 两 lib 产物 | stamp 各匹配 `/^[0-9a-f]{8}$/` 且彼此不同（stamp 按 bundle 独立生成） | L2 | 迁（现 build stamp 段 + 补双包） |
| G14.2 | CI | `git diff --exit-code -- packages/*/lib` 为空 | L2 | 新 |
| G14.3 | `lib/**` + §9 表 | 动态取三个 lib 的导出名集合 = 模块自身导出（`apply`/`inject`/两个 Indicator/`BUILD_STAMP` 等）∪ §9 再导出表，不得多出第三个来源（§0 规则 3） | L2 | 新 |
| G14.4 | 仓库测试文件 | §9 八条夹具各有 1 条带夹具编号标识的用例（grep 夹具 id） | L2 | 新 |
| G14.5 | `README.md` / `packages/*/docs/DETAIL.md` | 含 D-15 四条取舍 + 兼容章「DSH 0.2.0+（在 0.2.2-rc.5 逐契约核对）；0.1.x 不再支持」 | L2 | 新 |

## 4. 98 条边界落位

期望值即 [edge-cases.md](./edge-cases.md) 对应行，本表只做归属，不重抄。「人工」= L3/L4 记录，其余由 §3 用例自动判定。

| 域 | 编号 | 归属 | 落位用例 |
|---|---|---|---|
| 时钟 | T1 T6 | 不处理 | §6.3 |
| | T2 T5 | 已覆盖 | G9.5（时区）、G13.2（休眠恢复补查） |
| | T3 | D-1 | G13.1 |
| | T4 | 已覆盖 | G9.11 |
| | T7 | 已覆盖 | G9.4 |
| | T8 | D-2 | G9.9 |
| | T9 T10 | 已覆盖 | G9.8 |
| | T11 T16 | 已覆盖 | G8.2（别名/第三方折算链） |
| | T12 T13 | D-3 | G8.2 + G7.3（提示句零命中）+ 冻结文案由 G8.1 夹具锁 |
| | T14 T15 | 已覆盖/D-3 | §2 `usage.mjs` 夹具 → G8.4、G7.2（`—` 与「暂无 token 用量数据」） |
| 面板 | U1 | D-4 | G11.6 |
| | U2 U4 U8 U9 U10 | 已覆盖 | G12.7（U4）、G12.8（U8/U9）、G11.9（U10/U2 滚动关闭） |
| | U3 | D-5 | G11.5 |
| | U5 U6 U11 | 记录 | G12.6（同开行为）+ U11 装机记录 |
| | U7 | D-6 | G12.4 |
| API key | K1 | 已覆盖 | G5.3、G10.1（`no-key` 文案） |
| | K2 K3 | 已覆盖 | G5.2、G5.3 |
| | K4 | D-7 | G10.1（`密钥无效`）、G10.13 |
| | K5 K6 K7 K8 | 已覆盖/记录 | G13.6、G10.9；K7/K8 文档（D-15） |
| | K9 K10 | 已覆盖/D-8 | G10.1、G10.14 |
| | K11 K12 | 已覆盖 | G10.9 |
| | K13 | D-9 | G10.4、G10.6 |
| | K14 K15 | D-10 | G10.9 |
| 账号 | A1 A10 | 已覆盖/D-14 | G11.1、G11.2、G11.3 |
| | A2 A4 A5 | 已覆盖 | G3.6、G11.10 |
| | A3 | D-11 | G3.9 |
| | A6 | D-12 | G3.10 |
| | A7 | D-13 | G3.11 |
| | A8 A9 | 已覆盖/记录 | G13.6 + G10.10（`loading` 保留旧值） |
| | A11 | 已覆盖 | G3.14 同款夹具面：每次调用取 locale 快照 |
| | A12 A13 H11 | §10 核实/D-15 | G6.5、G13.8（L4 记录）+ §6.3 |
| | A14 | 已覆盖 | G3.9（一个节奏内自愈） |
| 配置 | M1 | 已覆盖 | G3.14 |
| | M2 | 已覆盖 | G10.9（`transport`/`host-missing` 退避自愈） |
| | M3 M4 M5 | 已覆盖/D-7 | G3.2-G3.4、G10.13 |
| | M6 M7 M8 M9 M10 | 已覆盖 | G10.11、G11.7、G10.8、G3.13 |
| 状态 | S1 | D-16 | G13.3 |
| | S2 S5 S6 S7 S8 | 已覆盖/记录 | G13.4、G11.9、G10.10、G13.3（绝对值比较） |
| | S3 S4 | 已覆盖 | G13.2 |
| | S9 | 记录 | G14.1、G14.2（CI 保证） |
| 宿主组合 | H1 H2 H3 | 已覆盖 | G1.1、G1.2 + G7.6、G1.3 |
| | H4 | D-15 | G1.6 + G14.5（文档注记） |
| | H5 H6 | 已覆盖 | G11.8、G10.9（注册抛 → 浏览器 404 文案） |
| | H7 | 记录 | G1.7 |
| | H8 | 已覆盖 | G5.6 |
| | H9 | 记录 | G1.6（装机分 profile） |
| | H10 | 已覆盖 | G6.1、G6.4 |
| wire | W1 | D-10 | G10.9 |
| | W2 W4 W5 W7 | 记录/已覆盖 | G10.7、G10.12 |
| | W3 W6 | 已覆盖/D-9 | G10.5、G10.4 |
| 隐私 | P1 P5 | 记录 | §6.3 |
| | P2 P3 P4 | 记录/已覆盖 | G12.5、G12.3；P2 见 §6.3 |

## 5. 破防探针

每条：把实现改坏（或把夹具改坏），确认指名的用例**必红**；跑完 `git restore`。探针记录随实现提交一起交审。

| G | 变异 | 必失败用例 |
|---|---|---|
| G1 | 让 balance 产物 import timeslot 包名（临时加一行外部 import） | G1.4 |
| G2 | core 源码加一条 `import type {} from '@deepseek-ai/cordis'` 并把 core 改成可发布 bundle | G2.3、G2.2、G2.1 |
| G3 | `resolveMode` 在 `auto` + signedOut 时返回 `account` | G3.6（连带 G10.13 文案） |
| G4 | 在 account transport 里直连 `get_user_summary` | G4.1、G4.3 |
| G5 | 宿主响应体多带一个 `apiKey` 字段 | G5.1；产物侧加 `Bearer` 串 → G5.5 |
| G6 | 把 `engines.dsh` 放宽成 `>=0.1.0` | G6.1 |
| G7 | 价目行恢复 `onClick` + `aria-pressed` | G7.1；恢复提示句 → G7.3 |
| G8 | 两包面板各自 hardcode 不同的 fallback 模型 | G8.1（B 计价模型 ≠ A 高亮行）、G8.5 |
| G9 | `tierOf` 用 `Intl` 读浏览器时区；`getNextPeakStartMs` 耗尽时抛异常 | G9.5、G9.4 |
| G10 | `badgeBalanceText` 把 `entries: []` 渲染成 `—`；金额走 `Number` 往返 | G10.14/G10.1、G10.4 |
| G11 | `metadata()` 不包 try；PanelShell 锚点脱离后不关面板 | G11.2、G11.5 |
| G12 | 余额胶囊加 `aria-live="polite"` | G12.1、G12.2、G12.3 |
| G13 | 会话切换时取消 5s 新鲜窗口（一律立查） | G13.3；`{probe:true}` 顺带查上游 → G13.7 |
| G14 | 手工改 lib 不重编；两 bundle 共用同一 stamp | G14.2、G14.1 |

## 6. 缺口与冗余

### 6.1 目标无测试（今天缺什么）

审计口径：对 `test/*.mjs` grep 断言面。结论如下，全部由 §3 标 `新` 的用例补。

| 缺口 | 证据 | 补 |
|---|---|---|
| 不变量 1（`aria-current`）零断言 | 现有断言只有 `aria-pressed`/`aria-haspopup`/`aria-expanded`（[test/menu.test.mjs:199-200](../test/menu.test.mjs#L199-L200)、[:243](../test/menu.test.mjs#L243)、[:346-351](../test/menu.test.mjs#L346-L351)、[:367](../test/menu.test.mjs#L367)），grep `aria-current` 0 命中 | G7.1、G8.1 |
| 不变量 7（`aria-live` 唯一）零断言 | grep `aria-live` 在 `test/*.mjs` 0 命中 | G12.1-G12.4 |
| 不变量 4（独立启停 import 图）无检查 | 仓库无产物 import 图扫描 | G1.4、G1.1-G1.3 |
| 不变量 5/6 无检查（`bonusWallets` 缺失、transport 异常类型） | 现仓库无账号路径代码，v2 新增面 | G10.5、G11.4 |
| `engines` / peer cordis 门禁 | 无清单静态检查 | G6.1-G6.3 |
| probe 不回源 | 现 probe 语义未测 | G13.7 |
| stamp 只测单包形态 | 现断言只验 `/^[0-9a-f]{8}$/`，不验双 bundle 独立 | G14.1 |
| 账号路径零新增 HTTP | 无 | G4.1-G4.4 |
| §9 八条夹具 | 仓库无 `snapshot`/`wire`/`mode`/`view`/`panel-shell`/`composite` 套件 | §2 新增套件清单 |

### 6.2 现存用例无目标归属 → 删/改

| 位置 | 处置 | 理由 |
|---|---|---|
| [test/menu.test.mjs:346](../test/menu.test.mjs#L346) 「picked model becomes the priced one」 | 删 | v2 价目表只读化，无点选通道（arch §7）；改由 G7.1 断言行不可点 |
| [test/menu.test.mjs:350-351](../test/menu.test.mjs#L350-L351) 「picked model resets on Session change」 | 删场景，改写为 G8.1 | 「重置」是点选语义的产物；v2 只剩投影驱动的 `aria-current` |
| [test/menu.test.mjs:243](../test/menu.test.mjs#L243)、[:367](../test/menu.test.mjs#L367) `aria-pressed` 断言 | 改写为 `aria-current === 'true'` | §2.6 契约改了属性 |
| `balanceUpdatedText`/`formatBalanceEntries`/`currencySign`/`isEntryLow`/`balanceEmptyText`/`buildMismatchText`/`balanceErrorText`/`onRefresh` 相关断言 | 删（`currencySign` 并入 `formatWalletAmount` 夹具） | 全在 arch §7 删除清单内（复核补入 `balanceErrorText`/`balanceEmptyText`）；G7.4 反向断言它们不在产物里 |
| `formatBalanceEntries`/`isEntryLow` 的独立断言 | 删，但**保留它们的内联职责**：`badgeBalanceText` 与 `isBalanceLow` 改内联实现，不得因删 helper 改行为 | 复核 R4：两者是胶囊规则的内部依赖（`balance.ts:327`、`:300`），删 helper 与「保留胶囊规则」冲突 |
| 菜单内 stamp 不一致提示行断言 | 删 | arch §7 删除清单；stamp 校验降级为 L2（G14.1） |
| 装载夹具的 `registration.id === 'liangwengu'` | 改两包名 | ModuleLoader id = 包名（§6 表） |
| 路由常量 `/api/liangwengu.balance` | 改 `BALANCE_PATH` | 路由随包名改（§6 表） |
| store 夹具 `entries[].{totalBalance,grantedBalance,toppedUpBalance}` | 改 v2 wire 形态（`total` 十进制串 + `config`），删 granted/topped_up 断言 | wire 契约收窄（§3.2）；两字段在 core 解析后即弃 |
| 峰谷菜单「点选后价目表按选中模型计价」的期望值 | 删 | 跨菜单计价模型通道已删（§2.6 无 `onPick`） |

### 6.3 明确不测（含理由）

| 不测项 | 理由 |
|---|---|
| 真实上游联调（官方余额端点、`get_user_summary`） | 凭据、网络、限流不可自动化；由 L4 手工验收。限流口径属 §10 核实项 #7 |
| 官方余额隐私位（A12 / §10 #6） | 已核实**不存在**该字段（api-design §10-6），无可映射对象，故无断言 |
| 跨标签页 / 多窗口请求合并（A13、P2） | 明确不做（edge §12），D-15 写进文档 |
| 时钟漂移（T1）、时区政策变化（T6） | 无运行期对策，接受 |
| 多租户余额归属（P1） | 单租户是声明的边界（D-15 文档化） |
| 货币符号随 locale（P5） | 规则固定 `￥`/`$`，不随语言变 |
| 官方 Menu 组件的锚点行为 | 面板是插件自有 fixed 元素，非官方 Menu 组件（arch §10）；测 PanelShell，不测宿主 |
| 0.1.x 安装被拒的自动化 | `engines` 判定在宿主安装器内；插件侧只断言常量存在（G6.1），行为归 G6.4 |
| 精确的分时段/按模型折算（T10 分段、T11/T16 精确折算） | edge §12 明确不处理 |

## 7. 完成定义与 CI

一个 v2 实施提交算完成，须同时满足：

1. §1 全部 14 条 G 各有 ≥1 条正向用例通过，且 §5 对应探针跑过并记录「必红」。
2. [api-design.md §9](./api-design.md) 八条夹具逐条存在（G14.4），缺一不视为完成。
3. §8 不变量每条至少一条断言：1 → G8.1；2 → G10.4；3 → G5.1/G5.5；4 → G1.4；5 → G10.5；6 → G11.4；7 → G12.1/G12.2；8 → G11.6/G2.4。
4. §4 落位表 98 条编号无悬空：每条要么有用例，要么落 §6.3 不测清单。
5. CI 门禁（替换现 `npm test` 的串行链，逐包跑）：
   - `pnpm -r typecheck`；
   - 各包 `node --test test/*.test.mjs` 等价链（沿用现「纯 ESM 脚本 + `node:assert/strict`」范式，L0/L1 不引入测试框架）；
   - 仓库级 `test/{engines,artifacts,coexist}.test.mjs`；
   - `git diff --exit-code -- packages/*/lib`（G14.2）；
   - L3/L4 结论手工落 `docs/install-checklist.md`，装机三态（只 A / 只 B / 都开）+ 插件管理页两行独立切换 + 0.2.2-rc.5 实登验收。

实施顺序（与 api-design §10 一致）：core 抽取 → `packages/balance`（host → wire/store/mode/account → client 装配）→ `packages/timeslot` → 双包装机验收。每步落地即把该步涉及的 §3 行从 `新` 改 `已`，并跑 §5 对应探针。
