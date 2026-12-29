# go/ 子仓库说明

Go 版 Momo Backend 的落地细节。全局契约（三端一致、同步规则、提交规范）在根 `../AGENTS.md`，
本文件不复述；动手前先读根 `AGENTS.md` 与相关 `doc/*.md`。

## 1. 定位

同一 HTTP 契约的第三个实现：`nodejs/` 是参考实现，`worker/` 跑 D1，这里是 Gin + sqlx +
`modernc.org/sqlite` 的单二进制后端，数据落在本地 SQLite 文件，运行时不依赖 Node。
任何 widget 构建都能对接任一后端，所以路由、响应包、错误文案、默认值必须与 nodejs / worker
逐字一致；口径有分歧时以 `doc/*.md` 与 `doc/vectors/*.json` 为准，不以本仓代码为准。

## 2. 目录地图

```
main.go                          入口：读配置 → sqlite.OpenDB → InitSchema → 注册路由 → 优雅关闭（Version 1.9.1）
internal/config/config.go        ./config/config.yaml 的读取与首次生成：PORT、可选 TRUST_PROXY
internal/handler/http/           Gin 层。router.go 是全部路由（/api 公开、/admin 走 AuthMiddleware）；
                                 admin.go / comment.go / comment_like.go / link_*.go / verify*.go / health.go 按资源分文件
internal/repository/interface.go CommentRepository 接口，handler 只依赖它
internal/repository/sqlite/      comment.go=InitSchema 建表 DDL + 全部查询；migrate.go=启动自迁移；
                                 db.go=唯一连接出口（DSN 带 busy_timeout / WAL / foreign_keys / synchronous）；verifyRecord.go、comment_like.go
internal/model/                  db tag 与 json tag 同时标注的结构体（API 字段名就在 json tag 上）
internal/pkg/utils/              兼容门面 utils.go：只做再导出，全仓继续写 utils.Xxx
internal/pkg/utils/core/         文本计数/截断/HTML 转义/SHA-256/十进制解析
internal/pkg/utils/security/     净化、来源校验、限流、管理员会话、Markdown
internal/pkg/utils/settings/     Settings 键值、白名单、导出默认值、管理员邮箱、表情源
internal/pkg/utils/comment/      评论功能设置、头像、链接安全、垃圾规则、客户端分布
internal/pkg/utils/mail/         SMTP 发信、模板与 MailLog
internal/pkg/utils/verify/       无感验证 v2、HashWX、Instrumentation
internal/pkg/utils/internal/testutil/  子包测试共用的临时 sqlite 与 doc/vectors 定位
```

依赖方向单向：`settings` → `core`，`security`/`comment` → 二者，`mail`/`verify` 再依赖上述。
新实现写进对应子包，只在 `utils.go` 补一行再导出，不要再往门面堆逻辑。

## 3. 常用命令

```bash
cd go
go run main.go                              # 按 ./config/config.yaml 的 PORT 监听（默认 3000）
go build -o ./build/momo-backend main.go    # 与 Dockerfile 同款；--version 打印 1.9.1
go test ./...                               # 全量，未缓存约 2–3 分钟（handler/http 最慢，首次含编译更久）
go test ./internal/repository/sqlite -run Migrate -v   # 只跑迁移用例
```

- 配置：`./config/config.yaml`，首次启动自动生成（`PORT: 3000`，`TRUST_PROXY` 默认不写入）。
  优先级 **环境变量 > 配置文件 > 页面设置**（`Settings.trust_proxy`），见 `config.ResolveTrustProxy`。
- 日志：进程只写 stdout/stderr（`gin.Default()` 的访问日志 + `log.Printf`），自身不落文件；
  `momo.log` 是 `script/momo.bash` 用 `nohup … > ./momo.log` 重定向出来的。
- 数据与静态：`./data/data.db`（目录自动创建）、后台 SPA 在 `./public`。三者都是相对 cwd 的路径。

## 4. 关键约定

- **路由**：只改 `router.go` 的 `RegisterRoutes`。`/health` 必须显式注册，否则被 `main.go` 的
  SPA `NoRoute` 兜底成 `index.html`；`gin` 自身 `SetTrustedProxies(nil)`，客户端 IP 一律走
  `utils.GetClientIP`（它逐请求判断是否信任代理头），别在别处再解析一遍。
- **响应包**：`gin.H{"code", "message", "data"}`，HTTP 状态码与 `code` 字段始终相等
  （`main_test.go` 的 `requireBodyCode` 会断言）；登录响应额外带 `token` / `needChangePassword`。
- **数据访问**：`sqlx` 的 `Get`/`Select`/`NamedExec` + `modernc.org/sqlite`；业务代码只经
  `sqlite.OpenDB`（`db.go` 的 DSN 会加 `busy_timeout(10000)`、`journal_mode(WAL)`、`foreign_keys(1)`、`synchronous(NORMAL)`，并按连接生效），不要另开连接或裸 `sqlx.Connect`。
  参数一律用 `?`/命名占位，不拼 SQL。
- **表名**：PascalCase 单数，`Comment`、`Settings`、`CommentLike`、`MailLog`…，与 Node 的
  `SCHEMA_DDL`、Worker 迁移逐字一致；不要按 ORM 习惯改成 `comments`/`settings` 复数蛇形。
- **时间戳**三种口径，别混用：`Comment.pub_date`、`CommentLike.created_at` 是 Unix **毫秒**
  INTEGER；`TrustedLink` 等是 ISO 8601 `2006-01-02T15:04:05.000Z`（对位 JS `toISOString()`）；
  `Settings.updated_at`、`MailLog.created_at` 用 SQLite `datetime('now')` 的 `YYYY-MM-DD HH:MM:SS`。
- **设置键注册点**（新增一个键五处都改）：`internal/pkg/utils/settings/settings.go` 的
  `allowedSettings`（白名单唯一来源）、`internal/handler/http/admin.go` 的 `settingsGroups`、
  `admin.go` 的 `normalizeSettingsWrite`（写入校验/归一化）、`ImportSettings`（导入白名单）、
  `internal/pkg/utils/settings/settings_export.go` 的 `settingsExportDefaults`（导出默认值）。
  外加 `settings_whitelist_test.go` 的 `canonicalSettingKeys`，漏改任意一处直接红。
- **迁移**：`internal/repository/sqlite/migrate.go` 的 `migrations` 只能追加，已发布的 id 与
  语句不可改（改了等于新增一条）；补列迁移容忍 `duplicate column name`（新库已由 DDL 建出）。
  需要重建表的结构变更写到 `doc/migrations/*.sql`，由人手工执行。

## 5. 与其他仓库的同步点

- **改 handler 路径/字段/错误文案**：`nodejs/src/api/{public,admin}/*`、`worker/src/api/{public,admin}/*`
  同名文件；面板调用方在 `dashboard/src/utils/request.js`。
- **改 schema/字段**：`nodejs/src/orm/migrations.ts`、`worker/src/db/migrations.ts`、
  `worker/schemas/comment.sql`、本仓 `sqlite/comment.go` 的 `InitSchema` + `sqlite/migrate.go`，
  以及 `doc/data_table.md`。
- **改设置键**：`nodejs/src/api/admin/settings.ts` 与 `dataImport.ts`、`worker/src/api/admin/settings.ts`、
  两端 `src/utils/settings/settingsExport.ts`、`dashboard/src/views/*.vue` +
  `dashboard/src/utils/settingsCatalog.js` + `dashboard/test/settingsSearch.test.js`、
  `doc/api/admin-settings.md`、`doc/vectors/settings-export-v1.json`。
- **公开响应新增字段**：`frontend/src/comment/Comments.svelte` 会读 `GET /api/comments` 响应
  `data` 里的设置键（如 `comment_likes_enabled`、`comment_sort_options`），对应
  `frontend/tests/comments.test.js`。
- **行为细节与逐字对齐**：`doc/api/*.md`、`doc/vectors/*.json`（Go 测试直接读其中 12 份）。

## 6. 测试与验收

- `go test ./...` 覆盖三层：`handler/http`（HTTP 全链路 + 路由 + 鉴权）、
  `repository/sqlite`（DDL / 迁移 / 查询）、`model` 与 `utils` 五个子包（纯函数，并读
  `doc/vectors` 做逐字对齐）。
- 临时库隔离：`handler/http`、`utils/*` 各自在 `TestMain` 里建一次性临时 SQLite
  （`settings.InitSettingsDB` 是 `sync.Once`，一个测试二进制只能初始化一次），用例之间靠
  `truncateAll()` 清表；`repository/sqlite` 用 `t.TempDir()`。
- 离线：发信路径由 `utils.SetSendMailHookForTest` 打桩，不连真实 SMTP；向量文件用
  `runtime.Caller` 定位，与 cwd 无关。
- 验收：全量 0 失败。只跑单包建议加 `-count=1`，避免命中测试缓存看不到真实结果。

## 7. 常见坑

- **迁移编号是各端私有的**：Go / Node 都到 0011、Worker 到 0012，且同一条迁移的编号互不相同
  （Go `0006_mail_log` vs Node `0007_mail_log`；Go `0002_verify_record_origin` ≈ Worker `0003`）。
  照另一端的编号给这一端补迁移会撞车，只能在本端序列末尾追加。
- **同一张表有两份 DDL**：`InitSchema`（建新库）与 `migrate.go`（给旧库补表/补列），改列必须
  两处都改；`testutil.SettingsDDL`/`MailLogDDL` 与 `migrate_test.go` 里手写的 DDL 也是副本。
- **Go 的 `Comment` DDL 与另两端并非逐字相同**（`pub_date` 少了 `NOT NULL`，列顺序不同）。
  改列以 `doc/data_table.md` 为准三端对齐，不要只照抄一端。
- **SQLite 方言差异**：`LIKE` 对 ASCII 天然不区分大小写（昵称/邮箱搜索依赖这一点），文本 `=`
  区分大小写（邮箱身份一律 `lower(trim(...))`）；没有 `ILIKE`，也没有独立的布尔/时间类型。
- **配置会静默压过页面**：`config.yaml` 里一旦写了 `TRUST_PROXY`，后台开关就永久失效
  （`GetSettings` 会回传 `trust_proxy_override` 告知面板）。不要为了省事把默认值写进文件。
- **路径依赖 cwd**：`main.go` 写死 `./config/config.yaml`、`./data/data.db`、`./public`，
  换目录启动会新建一套空数据。
- `main.go` 只认 `--version` / `-v`，其它参数直接退出 1（不要给它传 run 之类的子命令）。
