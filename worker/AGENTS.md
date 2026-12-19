# AGENTS.md — worker（Cloudflare Workers 实现）

> 全局契约（一套 HTTP 契约三个后端、同步规则、安全不变量）见根目录 `AGENTS.md`；
> 本文件只写 Worker 子仓库的落地细节，不重复 `worker/README.md` 的部署教程。

## 定位

- `worker/` 是同一 HTTP 契约的第三种实现：Cloudflare Workers + Hono 4 + D1 + KV。路由、响应包、
  错误文案、限流与默认值都与 `nodejs/`、`go/` 逐字对齐，只改一端不算完成。
- 与 Node/Go 的差别只在运行时：没有 ORM（D1 上手写 SQL）、没有进程内持久状态（限流是单 isolate
  尽力而为）、没有定时任务（休眠提醒靠请求时的惰性检测）。
- 业务数据只在 D1（绑定 `MOMO_DB`）：`schemas/comment.sql` 一次建全，`src/db/migrations.ts` 再对
  已部署的老库增量补齐。
- KV（绑定 `MOMO_AUTH_KV`）只放会话与登录防爆破：`token:`、`block:`、`attempts:` 三类键，无业务数据。

## 目录地图

- `src/index.ts` 路由总表（`export default app`）；`src/bindings.ts` 只声明 `MOMO_DB: D1Database` 与
  `MOMO_AUTH_KV: KVNamespace`。
- `src/api/health.ts` 健康检查（D1 探活，失败 503）；`src/api/public/*` 公开接口（评论、点赞、邮箱
  验证、链接同步、休眠提醒、无感验证）；`src/api/admin/*` 后台接口（登录、设置、审核、统计、导入导出）。
- `src/db/migrations.ts` 幂等启动自迁移（`0001`–`0009` + `ensureMigrated`），SQL 内联，不读 `.sql`。
- `src/utils/` 按领域分层（索引见 `src/utils/README.md`）：`core`（markdown/time）、`security`
  （auth/cors/origin/rateLimit/security）、`settings`（settings/settingsExport/adminEmails/emoji）、
  `comment`（commentFeatures/commentLike/avatar/linkSecurity/spam/statsDistribution）、`mail`
  （email/emailEmoji/mailLog/dormantNotice）、`verify`（verify/verifySettings/verifyCrypto/verifyRecord/
  hashwx/instrumentation）。
- `src/types/wasm.d.ts` 声明 `import x from '*.wasm'`（模块规则见 `vendor/hashwx/hashwx.wasm`）。
- `schemas/comment.sql` 全量建表 DDL（10 张表 + 索引）；`test/{api,unit,helpers,stubs}`；
  `script/build-dashboard.js` 构建 dashboard 到 `public/`；`scripts/e2e-wrangler-dev.cjs` +
  `wrangler.e2e.jsonc` 在真实 workerd 里验证 `.wasm` 路径。

## 常用命令

```bash
cd worker                    # 仓库根目录没有 package.json，所有命令都在 worker/ 内执行
pnpm install
pnpm dev                     # wrangler dev（与 pnpm start 等价）
pnpm deploy                  # wrangler deploy，只发布 Worker
pnpm deploy:full             # pnpm build:dashboard && wrangler deploy
pnpm build:dashboard         # 构建 dashboard 并同步到 worker/public（根目录 node scripts/sync-dashboard.mjs 可同步三端）
pnpm test                    # vitest run（vitest-pool-workers）
pnpm test:watch              # vitest；pnpm test:coverage 额外产出覆盖率
pnpm cf-typegen              # wrangler types，重写 worker-configuration.d.ts（tsconfig 的 types）
pnpm wrangler d1 execute MOMO_DB --remote --file=./schemas/comment.sql   # 部署后必须执行一次
```

- 本目录**没有** `.dev.vars`：不需要环境变量或机密，绑定只来自 `wrangler.jsonc`，管理员账号在 D1。
- `wrangler.jsonc` 出厂把 `d1_databases` / `kv_namespaces` 注释掉了。先 `pnpm wrangler d1 create
  MOMO_DB`、`pnpm wrangler kv namespace create MOMO_AUTH_KV`，把 id 填回去并给 `assets` 块补英文逗号；
  否则 `pnpm dev` / `pnpm deploy` 直接失败。本地只想验证 `.wasm` 路径时改用 `wrangler.e2e.jsonc`
  （占位 id，仅 `--local`）配合 `node scripts/e2e-wrangler-dev.cjs`。

## 关键约定

- 路由集中在 `src/index.ts`：`/health` 在自迁移中间件**之前**；`/api/*` 先过读 `allow_origin` 的
  CORS；`/admin/*` 除 `/admin/login` 外全部经过 `adminAuth`（查 KV 的 `token:`）。
- 响应包统一 `{ code, message, data }`；`/admin/login` 是唯一特例，成功时平铺
  `{ code, message, token, needChangePassword }`。
- 客户端 IP 一律 `c.req.header('cf-connecting-ip') || '127.0.0.1'`；`trust_proxy` 在 Worker 下不生效，
  `getSettings` 会额外回 `trust_proxy_override: "worker"`。
- D1：`env.MOMO_DB.prepare(sql).bind(...).first<T>() / all<T>() / run()`，永远占位符绑定，不拼 SQL；
  事务或原子多语句用 `env.MOMO_DB.batch([...])`（D1 batch 是事务性的）。
- `IN (...)` 绑定参数有上限，必须分批：`utils/comment/commentLike.ts` 的 `ID_CHUNK = 50`，
  `utils/mail/dormantNotice.ts` 每批 25 对。
- KV 会话：`put('token:' + uuid, JSON.stringify({ user, ip }), { expirationTtl })`，TTL =
  `admin_token_ttl_minutes × 60` 秒，不做滑动续期；登出/改密按 `token:` 前缀清空。
- 迁移 id 只能追加，绝不改号或改内容（改内容等价于新增一条）；只放非破坏性语句，需重建表的变更按
  `doc/migrations/README.md` 提供手工 SQL。
- **三端迁移编号不一一对应**：Worker 的 `0002_verify_record_table` 在 Node/Go 是
  `0002_verify_record_origin`；按语义对齐，不要按编号抄。
- 表名沿用 Node/Go：多为单数（`Comment`、`CommentLike`、`VerifyRecord`…），只有 `Settings` 是复数；
  `Settings` 是 `key`/`value`/`updated_at` 的 TEXT 表，设置值一律字符串。
- 新增设置键同时改 5 处：`src/api/admin/settings.ts` 的 `ALLOWED_SETTINGS` 与 `SETTINGS_GROUPS`、
  `updateSettings` 的校验/归一化、`src/api/admin/dataImport.ts` 的 `allowList`、
  `src/utils/settings/settingsExport.ts` 的 `SETTINGS_EXPORT_DEFAULTS`。
- 时间：`Comment.pub_date`、`CommentLike.created_at`、`VerifyRecord.created_at` 是 Unix **毫秒整数**；
  `MailLog`/`TrustedLink`/`LinkSyncRequest`/`DormantNotice` 的时间列是 ISO 8601 文本；
  `Settings.updated_at`、`SchemaMigration.applied_at` 是 `datetime('now')`；读历史值 `toMillis()`，
  回响应 `toIsoString()`（`src/utils/core/time.ts`）。
- 代码风格按 `.prettierrc`：tab 缩进、单引号、printWidth 140、`semi: true`。

## 与其他仓库的同步点

- Handler：`nodejs/src/api/`、`go/internal/handler/http/`、`worker/src/api/` 同改，状态码与错误文案逐字一致。
- 表与字段：`nodejs/src/orm/schema.ts`、`go/internal/repository/sqlite/comment.go`（建表 DDL 与查询）、
  `worker/schemas/comment.sql`，外加 `doc/data_table.md`。
- 迁移：`nodejs/src/orm/migrations.ts`（0001–0008）、`go/internal/repository/sqlite/migrate.go`
  （0001–0008）、`worker/src/db/migrations.ts`（0001–0009），每端只追加自己的一条。
- 设置键：Node/Go 的 settings 白名单与默认值、`dashboard/src`（表单与提示文案）、`doc/api/admin-settings.md`。
- 公开字段：`frontend/src`（Svelte 组件）、`doc/api/public-*.md`；参与计算的字段还要改 `doc/vectors/*.json`。
- fixtures：`doc/vectors/*.json` 是三端共用的字节级契约，Worker 侧由 `test/unit/vectors.*.test.ts`
  直接 `import` 断言；`instrumentation-v2.json` 在 `test/unit/instrumentation.test.ts`。
- `schemas/comment.sql` 与迁移：新库一次建全（含索引），老库只靠迁移增量补。新增表/列必须**同时**
  改两处：只改迁移则新库 duplicate column（代码按已应用容忍），只改 SQL 则老库缺列。

## 测试与验收

- `pnpm test` = `vitest run`；`vitest.config.mts` 用 `@cloudflare/vitest-pool-workers` 起 Miniflare，
  内存 D1/KV 绑定名与生产一致（`MOMO_DB` / `MOMO_AUTH_KV`）。
- 测试跑在 workerd 里：没有 `node:fs`/`process`，fixture 靠 `import` 打包；`nodemailer` 与 `hashwx`
  分别由 `test/stubs/nodemailer.ts`、`test/helpers/hashwxMock.ts` 替换，套件全程离线、不碰 SMTP，
  也**覆盖不到真实 `.wasm`**。
- 建表：`vitest.config.mts` 读 `schemas/comment.sql`、按 `;` 拆成单条注入 `TEST_SCHEMA_STATEMENTS`；
  用例在 `beforeEach` 调 `test/helpers/db.ts` 的 `createSchema()`。
- `isolatedStorage` 每个 `it()` 后回滚 D1/KV：存储干净但模块状态不干净，`migrationPromise` 不会重置，
  `test/unit/migrations.test.ts` 用 `?case=xxx` 导入新模块实例来模拟冷启动。
- HTTP 集成测试走 `test/helpers/http.ts` 的 `api()`：`app.request(path, init, testEnv,
  createExecutionContext())`；必须传 ExecutionContext（handler 用 `c.executionCtx.waitUntil` 发信），
  结束再 `waitOnExecutionContext(ctx)`。
- `vitest.config.mts` 启动时还会建 `public/` 空目录，并断言 `wrangler.jsonc` 的
  `assets.run_worker_first` 含 `/api/*`、`/admin/*`、`/health`，缺一个直接抛错。
- `test/infra.test.ts` 自检 10 张表、建表幂等、D1 读写、KV 可用与存储隔离；改 `schemas/comment.sql`
  后它会先失败。

## 常见坑

1. Workers 没有完整 Node API：`nodejs_compat` 让 `nodemailer`/`bcryptjs` 能跑，但不要引入依赖
   `fs`/`net`/`child_process` 的包；workerd **禁止运行时编译 WASM**（`new WebAssembly.Module(bytes)`
   直接抛），`.wasm` 只能静态 `import`。
2. D1 的 `exec()` 处理不了多行 DDL（pool 里报 `incomplete input`），建表逐条 `prepare().run()`；
   不要手写 `BEGIN`/`COMMIT`，用 `batch()`。
3. 自迁移由**首次请求**触发：每个 isolate 只跑一次，失败只记日志并在下个请求重试；`Comment` 表不存在
   时直接跳过。部署后必须跑 `pnpm wrangler d1 execute MOMO_DB --remote --file=./schemas/comment.sql`。
4. `assets.run_worker_first` 漏 `/health` 时线上 `GET /health` 会被 SPA 回退成 `index.html`（200 +
   HTML），探针静默失效；单测不经过 assets 层，靠 `vitest.config.mts` 的断言兜底。
5. 限流分两层：`utils/security/rateLimit.ts` 是**单 isolate 内存**滑动窗口（不跨实例）；登录失败计数
   与封禁写在 KV，跨 isolate 生效。
6. `public/` 是 dashboard 产物：`pnpm deploy` 前要更新它，否则管理面板 404 或整站走 SPA 回退。
7. `script/build-dashboard.js` 用 `path.resolve(__dirname, '../dashboard')`，从 `worker/script/`
   解析成 `worker/dashboard`（不存在），所以 `pnpm build:dashboard` / `pnpm deploy:full` 会失败；
   临时请手工把 `dashboard/dist` 复制进 `worker/public`，修脚本时改成 `../../dashboard`。
