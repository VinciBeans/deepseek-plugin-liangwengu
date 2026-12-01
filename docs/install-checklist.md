# 装机验收清单（L3/L4）

自动化能证明的到此为止；这份清单只列**必须进真实 DSH 才能判定**的项，每条都写「为什么低层判不了」。按顺序做，每步记录实际观察。

## 0. 前置

- DSH 桌面版 0.2.2-rc.5 或任一 0.2.x（0.1.x 会装不上，见 §5）。
- 先跑离线门禁，全绿再动 profile：

```sh
npm run verify   # scripts/audit-packages.mjs：清单、导出目标、patch 行、版本门、两包互不引用、stamp 独立
npm test         # 九套
```

- **旧行先不要删**：留着它才能验证「新旧并存时不互相破坏」（§3）。

## 1. 安装两行

```sh
dsh plugin --profile web add packages/timeslot
dsh plugin --profile web add packages/balance
```

| 观察点 | 期望 | 为什么低层判不了 |
| --- | --- | --- |
| Plugins 页出现两张卡 | 「梁文谷 · 峰谷时段」「梁文谷 · 余额」，各自有标题、描述、图标、详情页 | 卡片的渲染路径在官方 UI 里，`files`/`exports` 正确不代表页面读得到 |
| 详情页正文 | 各显示自己 `docs/DETAIL.md` 的内容，不是另一份 | `meta.detail` 的解析由宿主完成 |
| 启用状态可独立切换 | 关掉其中一个，另一个仍在 | 装载器按行启停，单测只能证明产物不含对方代码 |

## 2. 三态

| 状态 | 期望观察 | 为什么低层判不了 |
| --- | --- | --- |
| 只开 A（timeslot） | 标题栏只有时段胶囊；点开只有价目表；**没有**余额、综合单价、刷新按钮 | jsdom 只测单包产物，判不了两行同时存在时的顺序与遮挡 |
| 只开 B（balance） | 只有余额胶囊；点开只有综合单价；无 `aria-live` 播报 | 同上 |
| 都开 | 两个胶囊并列，余额在左、时段在右；两个面板不同时打开（点 B 的胶囊会关掉 A 的面板） | 槽位 order 与全局外点关闭只有真实浏览器能验 |

刷新页面后重复一次：客户端半侧生效靠刷新，宿主半侧靠重启——这一步能区分「没生效」是哪种。

## 3. 旧行并存（可跳过，但建议做一次）

旧 `liangwengu` 仍启用时：应当看到**两套**胶囊（旧的合一胶囊 + 新两枚），互不报错。确认无异常后再移除旧行、重启 `dsh web`，回到 §2 的三态。

## 4. 账号路径（balance）

| 检查 | 期望 | 为什么低层判不了 |
| --- | --- | --- |
| 已登录官方账号 | 胶囊显示账号余额，来源角标「账号」；面板无详情块 | 需要真实 `ctx.remote.account` 与真实授权 |
| 未登录 | 胶囊「未登录」，note「登录 DeepSeek 账号后自动恢复」；登录后一个 `accountRetryMs` 内自动恢复 | 登出态与复探是活的账号服务行为 |
| 宿主没有账号服务（显式 `mode: 'account'`） | 「查询失败」+「宿主未提供账号服务」，不崩 | 需要真实宿主装配差异 |
| API key 缺失（`mode: 'apikey'`） | 胶囊「未配置密钥」，note 指向配置 | 需要真实宿主环境变量 |
| 限流观察 | 账号 60s / apikey 5s；打开 DevTools 看 `/api/liangwengu-balance.balance` 的节奏，不应出现秒级连发 | §10-7 没有实测口径；这是唯一能拿到数字的场合 |

## 5. 安装器门禁

在 0.1.x 上装一次（可用另一个 profile）：应被 `engines.dsh` 拒绝；只把 `engines` 删掉再装，应被 cordis peer 拒绝。结论写回 `docs/api-design.md` §10。

## 6. 失败与回滚

- 任一 state 异常：先看浏览器控制台（客户端半侧）与 `dsh web` 输出（宿主半侧）。宿主路由 404 = 宿主进程比产物旧，重启。
- 回滚：Plugins 页关掉两个新行 → 移除 → 重启。旧行未删时直接回到旧行为。

## 7. 记录表（做完填这里，不要只写「通过」）

| 项 | 结论 | 证据 |
| --- | --- | --- |
| 两卡可见、详情正确 | | |
| 只开 A / 只开 B / 都开 | | |
| 旧行并存 | | |
| 账号：已登 / 未登 / 无服务 | | |
| apikey：缺 key / 正常 | | |
| 轮询间隔实测 | | |
| 0.1.x 拒装 | | |

---

## 本机已执行（2026-11-30，profile `desktop`）

| 步骤 | 命令/动作 | 结果 |
| --- | --- | --- |
| 装 timeslot | `plugin_manager install_bundle packages/timeslot` | `@liangwengu/timeslot@0.3.0`，linked，`application: applied` |
| 装 balance | `plugin_manager install_bundle packages/balance` | `@liangwengu/balance@0.3.0`，linked，`application: applied` |
| profile 落盘 | 读 `~/.dsh/profiles/desktop/package.json` | 两个包在 `dsh.profile.bundles` 末尾，`link:` 指向仓库 |
| 链接与产物 | 读 `node_modules/@liangwengu/*` | 软链指向仓库；`lib/client.js` 27.7KB / 52.2KB 均在 |
| 装机前审计 | `npm run verify` | 全过（manifest、exports、patch 行、locale、stamp 独立性） |

两条探测没做成，原因记下来免得以后重复踩：

- `/plugins/<name>/client.js` 与 `/api/liangwengu-balance.balance` 都是 **401**：`/api` 与页面都在鉴权门之后，未带 token 的请求先被拒，**路由存在与否无法从外部探测**。判定只能靠界面文案（`host-missing` → 「未找到宿主路由，重启 dsh web 后生效」）。
- 装包时 pnpm 报 peer 警告（`@deepseek-ai/cordis@>=4.1.0` 在 link 模式下不从目标 node_modules 解析）。**对本项目无影响**：两包运行期不 import cordis（宿主产物零外部 import，全部内联），peer 只用于安装期版本门。

### 剩下需要人做的

1. **刷新页面**，看是否出现两枚新胶囊（旧 `liangwengu` 还启着，所以应是三枚：旧的合一 + 余额 + 时段）。
2. 若余额胶囊显示「未找到宿主路由」→ 宿主半侧没热加载，重启 `dsh web` 后再看。
3. 按上面第 2–7 节填记录表；确认无误后再移除旧行。