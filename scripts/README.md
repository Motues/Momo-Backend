# 开发脚本

以下脚本均从仓库根目录运行，除特别说明外只依赖仓库内已安装的依赖，不访问外网。

## 契约冒烟与性能基准

| 脚本 | 用途 |
| --- | --- |
| `node scripts/contract-smoke.mjs` | 同时启动 Node / Go / Worker 的临时实例，用同一组公开与管理接口请求逐字段比对状态码、安全响应头和 JSON 响应，用于发现跨端契约漂移。 |
| `node scripts/benchmark-comments.mjs` | 在内存 SQLite 中生成 1k / 10k 评论（含多级回复），对比旧的全量内存分页、加索引后的全量分页与新的 SQL 分页耗时，并打印 `EXPLAIN QUERY PLAN`。 |

### `contract-smoke.mjs`

- 自动为三端分配临时端口、临时 SQLite 文件与 Worker 本地 D1 状态目录，结束后清理；`--keep-tmp` 可保留临时目录排障。
- 工作目录在仓库根；Worker 使用 `worker/wrangler.e2e.jsonc` 的本地占位绑定，无需 Cloudflare 账号。
- 需要本机有 Go 工具链（脚本会 `go build` 一个临时二进制）。若 Go 缓存目录不可写，可设置 `GOCACHE` 到可写路径。
- `--only=node,go` 可只运行部分后端；只给一个后端时无法比较，仅用于排查启动或单端请求问题。
- 响应比较前会归一化时间戳、日期、UUID、登录 token、`/health` 中三端必然不同的 `runtime` / `os` / `arch` 值，以及 Worker 专属的 `trust_proxy_override: "worker"`；其余字段和文案必须逐字一致。

### `benchmark-comments.mjs`

- 用法：`node scripts/benchmark-comments.mjs [--sizes=1000,10000] [--page=2] [--limit=20] [--iterations=20]`。
- 依赖 `nodejs/node_modules/better-sqlite3`；无需先启动任何后端。
- 脚本会校验新旧分页选出的根评论 id 与根评论总数一致，再输出中位数耗时和查询计划；它只衡量 SQLite 执行与行物化 / 内存根筛选，不包含完整评论树组装。

## 向量与面板同步脚本

- `scripts/gen-*.js`：生成 `doc/vectors/*.json` 固定向量（各脚本头部注明其契约与运行方式）。
- `scripts/sync-dashboard.mjs`：构建管理面板并同步到 `nodejs/public`、`go/public`、`worker/public`；`--no-build` 跳过构建直接同步现有 `dashboard/dist`。
