# nodejs — Node.js 参考实现

> 三端共享的契约、响应包、安全不变量见根目录 `AGENTS.md`；本文只记这个子目录的落地细节。

## 定位

Node.js 端是同一套 HTTP 契约的**参考实现**（Hono 4 + Drizzle + better-sqlite3）：单文件 SQLite，可直接自托管。
Go（`go/`）与 Cloudflare Worker（`worker/`）以它的行为为基准对齐；端点、设置键、默认值、错误文案的改动默认三端一起改。
规则文本在 `doc/*.md`，跨语言字节级口径在 `doc/vectors/*.json`，代码只是实现。
`frontend/` 的评论组件与 `dashboard/` 面板都只认这套 HTTP 契约；任一端输出不同就会破坏互换性。

## 目录地图

| 路径 | 职责 |
| --- | --- |
| `src/app.ts` / `src/appFactory.ts` | 入口与可测试 app 工厂：安全响应头、请求体上限、CORS、`public/` 静态资源与 SPA fallback；监听前先 `initTrustProxy()`、`pruneVerifyRecords()` |
| `src/api/` | handlers：`public/`（评论列表/提交、点赞、无感验证、链接同步与休眠、邮箱验证）、`admin/`（登录、设置、评论、统计、导入导出、邮件、黑名单）、`health.ts`；`index.ts` 统一导出 |
| `src/orm/` | `schema.ts`（仅 Drizzle 查询元数据）、`migrations.ts`（**唯一** DDL 来源 + 幂等启动自迁移）、`client.ts`（连库、WAL）、`commentService.ts` 与 `verifyRecordService` / `linkSyncService` / `dormantNoticeService` |
| `src/utils/core/` | `log`（文件日志）、`url`（查询参数 clamp）、`baseUrl`、`markdown` |
| `src/utils/security/` | `ip`（TRUST_PROXY 缓存）、`ipSecurity`、`origin`（写接口来源校验）、`rateLimit`（内存桶）、`security`（token/清洗/黑名单） |
| `src/utils/settings/` | `settings`（键值读写）、`settingsExport`（导出快照）、`adminEmails`、`emoji` |
| `src/utils/comment/` | `content`（响应组装与排序）、`commentFeatures`、`avatar`、`spam`、`linkSecurity`、`linkSync`、`statsDistribution` |
| `src/utils/mail/` | `email`（模板渲染）、`smtp`、`mailLog`、`dormantNotice`、`emailEmoji` |
| `src/utils/verify/` | `verify`、`verifySettings`、`hashwx` + `hashwxWasm`、`instrumentation` |
| `src/middleware/` | `routes.ts` 注册全部路由、`cors.ts` 按 `allow_origin` 放行 |
| `src/type/` | `api.ts` 响应 DTO、`prisma.ts` 应用层 `Comment` 与 `rowToComment`（毫秒 → Date） |
| `public/` | 管理面板构建产物（`.gitignore` 忽略）；缺少 `index.html` 时 SPA fallback 返回 503 JSON |
| `data/` | 默认 SQLite 位置（`data/dev.db`，测试库 `data/.vitest/test.db`），已被 `.gitignore` 忽略 |
| `test/` | 53 个 `*.test.ts` + `helpers.ts`（`router.request`、假 SMTP）+ `setup.ts`（每个文件前重建测试库） |

## 常用命令

```bash
cd nodejs
pnpm install
pnpm dev      # ts-node src/app.ts，读 .env
pnpm build    # tsc -p tsconfig.json → dist/
pnpm start    # node dist/app.js
pnpm db:push  # drizzle-kit push（不是升级手段，见「常见坑」）
pnpm test     # vitest run；单文件 pnpm vitest run test/api.comments.test.ts
pnpm test:watch    # vitest 监听
pnpm test:coverage # v8 覆盖率，只统计 src/**/*.ts
```

- `.env`（模板 `.env.example`）：`PORT`（默认 3000）、`DATABASE_URL`（默认 `file:./data/dev.db`）、`TRUST_PROXY`（可选，设置后覆盖页面设置 `trust_proxy`）。
- `TRUST_PROXY=true` 时按 `cf-connecting-ip` → `x-real-ip` → `x-forwarded-for` 取 IP，`x-forwarded-for` 取**最右一跳**；默认只信 TCP 对端地址。
- 日志：`logs/app.log`（即 `process.cwd()/logs`），超过 10 MB 轮转，时间戳固定 `+08:00`。
- 健康检查：`GET /health`，SQLite 不可用时返回 503。
- 相对 `DATABASE_URL`、`public/`、`logs/` 都按 `process.cwd()` 解析，命令必须在 `nodejs/` 下执行。
- Node 运行时需 ≥ 22；`hashwx` 的 i64 出参要求 BigInt，`target` 为 ES2022。

## 关键约定

- 响应包固定 `{ code, message, data }`：成功也带 `code: 200`；错误只保证 `code` + `message`（`data` 可缺省），状态码与 `code` 一致（400 / 401 / 403 / 429），测试按端点匹配文案。
- 路由集中在 `src/middleware/routes.ts`。新增 handler 要同时改 `src/api/index.ts` 的导出和 `routes.ts` 的注册，且必须排在末尾 `/api/*`、`/admin/*` catch-all 之前（SPA fallback 在 `appFactory.ts`）。
- 没有全局鉴权中间件：每个 admin handler 自己 `extractToken` + `checkKey`（部分文件内定义 `checkAuth`），新增管理端点必须自己补鉴权。
- 认证是 `Authorization: Bearer <token>`；token 存在 `utils/security/security.ts` 的内存 `Map`，限流计数在 `rateLimit.ts` 的 `Map`，改密（`password.ts` 调 `clearAllTempKeys`）或重启后全部失效，`cors.ts` 因此不启用 `credentials`。
- 请求链路：`appFactory.ts` → 安全响应头 → 请求体上限 → `cors` → `serveStatic(public)` → `routes.ts` → handler → `orm/*Service` → `utils/*`；handler 只做鉴权、取参与组装响应，规则实现放 `utils/*`。
- SQL 表名是带引号的 PascalCase（`"Comment"`、`"Settings"`、`"VerifyRecord"`）；Drizzle 导出的 JS 标识符是复数（`comments`、`settings`、`verifyRecords`）。手写 SQL 用表名，ORM 查询用复数标识符。
- 时间口径：`Comment.pub_date`、`CommentLike.created_at`、`VerifyRecord.created_at` 是 **Unix 毫秒 INTEGER**；其余 `expires_at` / `created_at` / `notified_at` 是 **ISO 8601 TEXT**。公开响应的 `pubDate` 由 `toISOString()` 输出 ISO 字符串。
- 新增设置键要改五处，缺一处就会「能存不能导」或「分组页看不到」：
  1. `src/api/admin/settings.ts` 的 `ALLOWED_SETTINGS`（写入白名单）；
  2. 同文件的 `SETTINGS_GROUPS`（`GET /admin/settings?type=` 的分组）；
  3. 同文件 `updateSettings` 里的校验与归一化（`validate*` / `normalize*`，多数实现位于 `src/utils/*`）；
  4. `src/api/admin/dataImport.ts` 的 `allowedSettings`（导入白名单）；
  5. `src/utils/settings/settingsExport.ts` 的 `SETTINGS_EXPORT_DEFAULTS`（当前 86 键，须与 `doc/vectors/settings-export-v1.json` 一致）。

## 与其他仓库的同步点

| 改动 | 必须同步的位置 |
| --- | --- |
| handler / 路由 / 响应字段 | `go/internal/handler/http/*.go`、`worker/src/api/*.ts`；字段增减再加 `dashboard/src/utils/*`、`frontend/src/comment/*.svelte`、`doc/api/*.md` |
| 表结构 / 迁移 | `nodejs/src/orm/schema.ts` + `migrations.ts`（追加 id）、`go/internal/repository/sqlite/migrate.go`、`worker/src/db/migrations.ts`、`doc/data_table.md` |
| 设置键 | Go：`go/internal/pkg/utils/settings/settings.go`、`settings_export.go`、`settings_whitelist_test.go`；Worker：`worker/src/utils/settings/{settings,settingsExport}.ts`；面板：`dashboard/src/utils/settingsCatalog.js` 与对应 `views/*.vue`；文档：`doc/api/admin-settings.md`、`doc/vectors/settings-export-v1.json` |
| 规则 / 默认值 / 错误文案 | 对应 `doc/*.md` 与 `doc/vectors/*.json`（先钉住文档与向量，再对齐三端） |
| 评论字段语义 | `doc/data_table.md`、`doc/api/public-comments.md`、`doc/api/admin-comments.md` |

- 迁移编号各端独立：Worker 的 `0009_comment_like` 对应 Node 的 `0008`，Worker `0011_comment_lifecycle` 对应 Node `0010_comment_lifecycle`，Worker `0012_public_list_indexes` 对应 Node `0011_public_list_indexes`，Worker `0013_webhook_log` 对应 Node/Go `0012_webhook_log`，Worker `0014_closed_post` 对应 Node/Go `0013_closed_post`（Worker 多一条 `0002_verify_record_table`）；同步按语义对齐，不照抄编号。

## 测试与验收

- `pnpm test` 跑 53 个 `test/**/*.test.ts`，整套约 200 秒；`vitest.config.mts` 关闭 `fileParallelism`（单个 SQLite 文件不能并发写）。
- 真实 SQLite（better-sqlite3），不 mock ORM；`test/setup.ts` 每个文件前删库，并拒绝 `DATABASE_URL` 不含 `.vitest` 的运行。
- 全套离线：`test/helpers.ts` 的 `startFakeSmtp()` 在 `127.0.0.1` 随机端口起假 SMTP，不连外网。
- 向量测试 `test/vectors.*.test.ts` 用 `path.resolve(__dirname, "..", "..", "doc", "vectors", ...)` 读 fixture，必须在完整仓库里跑；只拷 `nodejs/` 会失败。
- HTTP 用例走 `router.request()`，不启动 `app.ts`、不读 `public/`。改行为后先跑对应文件再跑全套；`pnpm test:dist` 编译并冒烟 `dist`。
- 同一文件内用例共享数据库：计数/列表断言的用例在 `beforeEach` 调 `helpers.ts` 的 `resetTables()`；要按 IP 隔离的用例先 `useTrustProxy()`，再用 `cf-connecting-ip` 头指定客户端。
- 测试库路径写死在 `vitest.config.mts` 的 `env.DATABASE_URL`，改 `.env` 不影响 `pnpm test`。

## 常见坑

- 迁移 id 只能追加：`src/orm/migrations.ts` 的 `0001`–`0013` 一经发布不可修改（改动等于新增一条）；破坏性结构变更走 `doc/migrations/` 下的一次性 SQL，不要塞进启动迁移。
- `schema.ts` 不是建表语句：DDL 的唯一来源是 `migrations.ts` 的 `SCHEMA_DDL`。只改 `schema.ts` 时新库能起、旧库会缺列；`pnpm db:push` 同样不是升级手段。
- better-sqlite3 是同步 API：`db.select().all()`、`sqlite.prepare().get()` 立即返回，代码里的 `await` 只是兼容 Drizzle 的 Promise 风格；不要在事务里 await 其他异步，也不要假设并发写安全。
- 多副本部署时 token 与限流计数不共享：每个进程各自计数，严格限流要么单实例，要么换外置存储。
- `c.json({ ... })` 不传第二个参数就是 200：返回 400 / 401 / 403 / 429 时必须显式传状态码，否则客户端拿到 200 但 `code` 是错误码。
- 路径依赖 `process.cwd()`：从仓库根跑 `node nodejs/dist/app.js` 会连错数据库、找不到 `public/`，测试同理。
- `routes.ts` 不再有 `router.get("/*")` 兜底：未知 `/api/*`、`/admin/*` 由显式 catch-all 返回 JSON 404（后者先校验 token）；SPA fallback 在 `appFactory.ts` 排除这两个前缀，缺少 `public/index.html` 时返回 503 JSON 而不是抛错。
- 毫秒与 ISO 混用是最常见的类型错：`expires_at` 用 ISO 字符串，`pub_date` 与 `CommentLike` / `VerifyRecord` 的 `created_at` 用毫秒；`rowToComment` 只转 `Comment.pub_date`。
- `GET /admin/settings?type=` 的分组查找用 `hasOwnProperty`（`type=constructor` 之类会走原型链），不要写成 `type in SETTINGS_GROUPS`。
- 设置导出快照以 `SETTINGS_EXPORT_DEFAULTS` 与 `doc/vectors/settings-export-v1.json` 为准（当前 86 个可写设置键），注释与文档数量需同步。
