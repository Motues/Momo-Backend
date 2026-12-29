# Cloudflare Worker 部署

Worker 版运行在 Cloudflare 边缘，业务数据存放在 D1，会话存放在 KV，不需要自备服务器。

## 准备条件

- 一个 Cloudflare 账号，并可创建 Workers、D1 与 KV 资源。
- 本机安装 Node.js >= 22 与 pnpm。
- 可选：一个托管在 Cloudflare 的自定义域名。

## 获取代码

### 方式一：Release 包（推荐）

`worker.zip` 已包含编译好的管理面板 `public/`，但不含 `wrangler.jsonc`：

```bash
wget https://github.com/Motues/Momo-Backend/releases/latest/download/worker.zip
unzip worker.zip
cd worker
cp wrangler.example.jsonc wrangler.jsonc
```

### 方式二：克隆源码

仓库自带 `wrangler.jsonc`，但需要自行构建管理面板并复制到 `public/`：

```bash
git clone https://github.com/Motues/Momo-Backend.git
cd Momo-Backend/worker
cd ../dashboard
pnpm install
pnpm build
cp -r ./dist ../worker/public
cd ../worker
```

## 安装依赖与创建资源

```bash
pnpm install
pnpm wrangler login
pnpm wrangler d1 create MOMO_DB
pnpm wrangler d1 execute MOMO_DB --remote --file=./schemas/comment.sql
pnpm wrangler kv namespace create MOMO_AUTH_KV
```

创建完成后核对 `wrangler.jsonc`：

- `d1_databases` 中的 `binding` 必须为 `MOMO_DB`，`database_id` 填写 `d1 create` 输出的数据库 ID。
- `kv_namespaces` 中的 `binding` 必须为 `MOMO_AUTH_KV`，`id` 填写 `kv namespace create` 输出的命名空间 ID。
- 配置文件里这两个绑定默认是注释状态；取消注释时，记得给上方 `assets` 块的结尾补一个英文逗号。

`d1 execute` 会在远程 D1 中执行 `schemas/comment.sql` 建表，首次部署必须执行一次。

## 部署

```bash
pnpm run deploy
```

部署成功后 Worker 名称为 `momo-backend-worker`，域名一般为 `https://momo-backend-worker.<你的子域>.workers.dev`。

## 配置与数据

- **不需要额外环境变量或机密**：无需配置 `.env`、`.dev.vars`。管理员账号保存在 D1，D1 与 KV 通过 `wrangler.jsonc` 的绑定提供。
- **D1（`MOMO_DB`）**：存放全部业务数据，包括评论、设置与管理员账号。
- **KV（`MOMO_AUTH_KV`）**：存放管理员会话与登录防护状态。
- 升级时保留 `wrangler.jsonc` 中的绑定配置，步骤见 [更新指南](../operations/update.md) 与 [一键更新脚本](../operations/update-script.md)。

## 验证

```bash
curl -i https://momo-backend-worker.xxx.workers.dev/health
# 200 {"code":200,"message":"ok","data":{"status":"ok","database":"ok","runtime":"worker","container":false,"os":"cloudflare","arch":"unknown"}}
```

返回 503 表示 D1 不可用。访问 Worker 域名下的 `/admin`，默认账号密码均为 `momo` / `momo`，首次进入必须修改；系统设置均在管理面板完成。

可选：在 Cloudflare 为 Worker 绑定自定义域名，之后改用该域名访问 `/admin`。

## 安全响应头与 HTTPS

Worker 会为 API 响应返回 `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: DENY`；管理面板静态资源由构建产物里的 `_headers` 下发同等基础头与带脚本 hash 的 CSP。**HSTS 不由 Worker 代码下发**：Cloudflare 默认提供 HTTPS，可在 Cloudflare 控制台开启 HSTS（或由自定义域名的反代配置 `Strict-Transport-Security`）。

## 下一步

- [更新指南](../operations/update.md)
- [系统设置说明](../../api/admin-settings.md)
- [API 参考](../../api.md)
- 其他部署方式：[Docker](./docker.md) · [Go](./go.md) · [Node.js](./nodejs.md)
