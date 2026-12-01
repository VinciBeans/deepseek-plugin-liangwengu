# 参与开发

## 环境

Node 22+，`npm install` 一次装齐构建与测试依赖。类型层面还有一组 `file:../../deepseek-harness/...` 的开发依赖：它们只是类型来源，需要在同级目录放一份 harness 检出并先跑 `pnpm run build:lib` 生成 `lib/types`（`tsconfig.json` 的 `paths` 把 `@deepseek-ai/cordis` 固定到本包安装的拷贝，避免类型增广的模块身份分裂）。

## 仓库结构

```
packages/core/        构建期内联的私有库：峰谷算术、价目表、快照、样式、面板外壳与共享块
packages/timeslot/    峰谷时段组件：胶囊 + 价目表面板（无宿主行为）
packages/balance/     余额组件：胶囊 + 综合单价面板 + 宿主路由 + 账号 Remote 适配
scripts/build.mjs     逐包构建：esbuild(native CLI) + tsc，产物落 packages/*/lib
test/                 十一套测试，全部加载构建产物（根 bundle 与两个内部包）
docs/                 契约、架构、边界清单、测试设计、复核记录
```

两个组件互不 import，共享逻辑只能进 `packages/core`；`core` 不引 `@deepseek-ai/*`、不引 cordis。两根 patch 行指向同一个包，靠 `config.half` 决定各行挂哪一半——客户端 `apply(ctx, config)` 收到的是本行 config。

## 命令

```sh
npm run typecheck     # tsc --noEmit，覆盖三个包
npm run build         # 逐包生成 lib/{index,client}.js 与 lib/types
npm test              # 九套串行，全部读 packages/*/lib/client.js
```

## 构建产物

`packages/*/lib/**` 随仓库提交，克隆即可安装使用；改源码后必须重新构建并一起提交。CI 会重建并校验提交的产物与新构建逐字节一致（`git add -A -- packages/*/lib && git diff --cached --exit-code`），所以产物过期会让构建失败，而不是悄悄发布旧代码。

- 浏览器半侧支持动态加载：重新装包（或让宿主重新组合行）后刷新页面即取新产物。浏览器按「包名 + 版本」缓存模块，所以**改了客户端代码要同时改 `package.json` 的 `version`**，否则页面可能继续跑旧模块——这类症状很容易被误判成「代码没生效」。
- 宿主半侧 `lib/index.js` 由 `dsh web` 启动时导入一次，改动宿主代码后需要重新加载宿主进程。
- 换行由 `.gitattributes` 固定为 LF：esbuild 恒输出 LF，而 tsc 按平台写 EOL，不固定就会在另一平台永久假红。
- 构建注入 `__LWGU_STAMP__`：对「本包 src + packages/core/src」的相对路径与内容取哈希。它只能由源码决定，不能掺入构建时间、commit 或命令行参数——否则同一份源码会产出不同字节。两个包各有一枚，互不相同；指纹只在两半不一致时才出现在界面上。
- 报给官方账号服务的 `DSH_CLIENT_VERSION` 也不是构建参数，而是 `packages/balance/src/client/dsh-version.ts` 里的常量：产物入库的前提下，任何由构建机决定的值都会让上面的门禁因无关原因变红。在新 DSH 版本上完成契约核对时随该次核对一起改。

## 验证一个新的 DSH 版本

1. 读该 tag 的升级指南与相关包源码，确认插件消费的契约面（槽位、`ctx.remote.account`、`ctx.locale`、模块装载器）。
2. 把 `package.json` 里的 `file:` devDeps 指向该 tag 的检出并 `pnpm run build:lib`，跑 `npm run typecheck`。
3. 改 CI 矩阵：加一行 `tag` + 它的 release commit `pin`（pin 校验会拒绝移动过的 tag）。
4. 更新 `packages/balance/src/client/dsh-version.ts`，并在 `docs/api-design.md` §10 记录核对结论。

## 余额数据

- 宿主半侧（`packages/balance/src/index.ts` + `host/balance-api.ts`）在 Connection 的共享 `/api` 通道上注册精确路由，密钥只在宿主内解析，浏览器侧永远拿不到。失败响应把上游错误归类成 `no-key`/`unauthorized`/`network`/`api`/`invalid-response`/`disabled`，不透传上游正文。
- 浏览器半侧：`client/wire.ts` 把 HTTP 与信封差异归成 `host-missing`/`transport`/`malformed`；`client/account.ts` 是官方 Remote 的唯一适配层；`client/store.ts` 是与传输无关的轮询状态机；`client/view.ts` 是纯展示规则。
- 金额全程十进制字符串（`packages/core/src/snapshot.ts`），加法走 scaled-BigInt，不经过 `Number`。

## 定价与节假日数据

- 官方价目表与折算在 `packages/core/src/pricing.ts`：每个模型的 `revisions` 按 `effectiveFrom` 升序，`peak` 恒为 `offPeak` 的两倍（测试逐键断言）。
- 峰期规则在 `packages/core/src/time-slot.ts`，放假日期在 `packages/core/src/holidays.ts` 的 `HOLIDAY_SPANS`。
- 年度更新仪式：国务院办公厅通知发布后，把放假区间与调休上班日转录进 `HOLIDAY_SPANS`，更新 `HOLIDAY_SOURCE_URL`，并同步 `test/time-slot.test.mjs` 里**独立转录**的对照表——两边不一致就说明有一边抄错。数据超出表覆盖范围时，面板会显示新鲜度提示。

## 测试纪律

- 纯 ESM 脚本 + `node:assert/strict`，不引测试框架；每个渲染套件自带 watchdog，避免挂死。
- 只加载 `packages/*/lib/*.js`，不做源码内联测试：测的就是要发布的字节。
- 断言要能失败：写完后把对应实现改坏一次，确认它会红。恒真断言比没有断言更糟。
