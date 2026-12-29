# Node.js 部署

Node.js 版基于 Hono 与 SQLite，适合已有 Node.js 运行环境的服务器。它直接使用本地 SQLite 文件，不需要额外数据库服务。

## 准备条件

- Node.js >= 22。
- pnpm；版本以 `package.json` 的 `packageManager` 字段为准。
- 一个可写目录，用于存放数据库、日志与配置。

## 获取代码

### 方式一：Release 包（推荐）

`nodejs.zip` 已包含编译好的管理面板 `public/`：

```bash
wget https://github.com/Motues/Momo-Backend/releases/latest/download/nodejs.zip
unzip nodejs.zip
cd nodejs
```

### 方式二：克隆源码

源码不含编译好的管理面板，需要先构建 dashboard 并复制到 `public/`：

```bash
git clone https://github.com/Motues/Momo-Backend.git
cd Momo-Backend/nodejs
cd ../dashboard
pnpm install
pnpm build
cp -r ./dist ../nodejs/public
cd ../nodejs
```

## 安装依赖与配置

```bash
pnpm install
cp .env.example .env
```

编辑 `.env`，常用变量如下：

- `PORT`：监听端口，默认 `3000`。
- `DATABASE_URL`：SQLite 文件地址，默认 `file:./data/dev.db`。
- `TRUST_PROXY`：默认不设置，是否信任反向代理下发的客户端 IP 头由管理面板控制（系统设置 → 安全设置 → 客户端 IP 识别）；仅在需要强制覆盖（例如不可变部署）时设为 `true` 或 `false`。部署在 Nginx / Cloudflare 之后时应开启。

相对路径按启动时的工作目录解析，请在 `nodejs/` 目录内执行所有命令。

## 构建与运行

```bash
pnpm build
pnpm start
```

`pnpm build` 将 TypeScript 编译到 `dist/`，`pnpm start` 运行 `dist/app.js`。使用 pm2 常驻时，在 `nodejs/` 目录执行：

```bash
npm install -g pm2
pm2 start dist/app.js --name momo-backend
```

## 数据、日志与配置保留

- 数据库：`DATABASE_URL` 指向的文件，默认 `./data/dev.db`。
- 日志：`./logs/app.log`，单文件超过 10 MB 时轮转。
- 配置：`.env`。
- 升级时保留 `.env` 与 `data/`；升级步骤见 [更新指南](../operations/update.md) 与 [一键更新脚本](../operations/update-script.md)。

## 验证

```bash
curl -i http://localhost:3000/health
# 200 {"code":200,"message":"ok","data":{"status":"ok","database":"ok","runtime":"node","container":false,"os":"linux","arch":"amd64"}}
```

返回 503 表示 SQLite 不可用。随后访问 `http://localhost:3000/admin`（或实际域名）。默认账号密码均为 `momo` / `momo`，首次进入必须修改；系统设置均在管理面板完成。

## 安全响应头与 HTTPS

应用会为所有响应返回 `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: DENY`，并为管理面板 HTML 与验证结果页附加 CSP。**HSTS 不由应用默认下发**（避免本地 HTTP 调试时被浏览器锁定）：请在 HTTPS 反向代理（Nginx / Caddy 等）或 Cloudflare 上配置 `Strict-Transport-Security`（例如 `max-age=31536000`）。

## 下一步

- [更新指南](../operations/update.md)
- [系统设置说明](../../api/admin-settings.md)
- [API 参考](../../api.md)
- 其他部署方式：[Docker](./docker.md) · [Go](./go.md) · [Cloudflare Worker](./worker.md)
