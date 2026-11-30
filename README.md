<div align="center">

# 梁文谷

**在 DeepSeek Harness 里显示算力峰谷时段与账户余额**

两个彼此独立的插件：一个告诉你现在该用梁文峰还是梁文谷、还剩多久；另一个显示 DeepSeek 账户余额与本会话的综合单价。装哪个都行。

<p align="center">
  <a href="https://github.com/VinciBeans/deepseek-plugin-liangwengu/blob/main/LICENSE">
    <img src="https://img.shields.io/github/license/VinciBeans/deepseek-plugin-liangwengu?style=flat&colorA=000000&colorB=000000" />
  </a>
</p>

</div>

## 两个插件

| 插件 | 胶囊 | 展开面板 | 依赖 |
| --- | --- | --- | --- |
| **梁文谷 · 峰谷时段**<br>`@liangwengu/timeslot` | `● 当前时段：梁文峰 · 剩余 01:23:45` | 官方价目表（峰/谷两档、三列单价、调价预告） | 无网络、无宿主路由 |
| **梁文谷 · 余额**<br>`@liangwengu/balance` | `余额 ￥110.00`（低余额转警示色） | 本会话综合单价（四桶用量、元/亿 tokens、折算成本） | 宿主路由 + 官方账号服务（可选） |

两者注册在同一个槽位，同时安装时并列显示（余额在左，时段在右）；只装其一时另一个照常工作。

## 安装

源码安装（当前版本尚未发布到 npm）：

```sh
dsh plugin --profile web add /path/to/deepseek-plugin-liangwengu/packages/timeslot
dsh plugin --profile web add /path/to/deepseek-plugin-liangwengu/packages/balance
```

然后在 Plugins 页分别启用。启用/禁用后刷新页面生效；新增或移除 bundle 需要重启 `dsh web`。

## 余额的两条读取路径

`@liangwengu/balance` 优先使用 DSH 已登录的官方账号，读不到就回落到宿主配置的 API key：

- **官方账号**：经 DSH 账号服务读充值钱包与赠金钱包，按币种合并显示。未登录、读取失败、宿主没有账号服务时显示对应状态，**不会假装余额为 0**。
- **API key**：密钥只在宿主进程内使用（默认读环境变量 `DEEPSEEK_API_KEY`），浏览器侧拿不到。
- 模式可固定为 `account` 或 `apikey`；固定模式下不回落，失败即失败。

余额反映的是**宿主**的账号或密钥，多人共用一个 `dsh web` 时看到的是同一个余额。

## 配置（仅余额插件）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `mode` | `auto` | `auto` / `account` / `apikey` |
| `intervalMs` | 5000 | API key 与配置刷新节奏，钳位 [1000, 3600000] |
| `accountIntervalMs` | 60000 | 账号余额刷新节奏，钳位 [15000, 3600000] |
| `accountRetryMs` | 600000 | 登出/不可用后的复探间隔，钳位 [60000, 3600000] |
| `lowBalanceThreshold` | 10 | 低于该金额转警示色 |
| `apiKeyEnv` | `DEEPSEEK_API_KEY` | 读取密钥的环境变量名 |
| `baseUrl` | `https://api.deepseek.com` | 余额接口基址 |

## 兼容性

- 需要 **DSH 0.2.0 及以上**。0.1.x 会被 `engines.dsh` 与 cordis peer 版本挡在安装之外。
- 0.2.2-rc.5 上逐条核对过本文档列出的契约面；其余 0.2.x 版本按官方升级指南的连续性推断，未逐版本实登验证。
- 峰谷时段与节假日、价目表都是随包发布的静态数据，不联网更新；年度安排或官方调价后随插件版本更新，数据过期时面板内会有一行提示。

## 开发

仓库是单仓库三包：两个可发布 bundle 加一个构建期内联的私有共享库。

```sh
npm install
npm run build     # 逐包 esbuild + tsc，产物落 packages/*/lib
npm run typecheck
npm test          # 九套：时段、计价、余额、宿主、快照、模式、wire、两个渲染套件
```

`packages/*/lib/**` 入库，CI 会重建并校验它与提交内容一致。设计文档在 `docs/`（契约、架构、边界、测试设计、复核记录）。

## 已知限制

- 多标签页各自轮询，不做跨标签合并；页面隐藏时停表，回前台补查一次。
- 余额查询由宿主直接发起，不走 DSH 的代理配置。
- 峰谷判定按本机时钟，不联网校时。
- 升级到本版后需重新选择插件并重填配置（旧 `liangwengu` 行的配置不会迁移）。

## License

MIT
