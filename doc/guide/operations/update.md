# 更新指南

> 面向已部署用户：升级前备份、一键更新入口、面板内更新提示，以及 Node.js / Go / Worker / Docker 的升级步骤。
> 各版本数据库与设置键变化、需要手工执行的 SQL 见 [更新记录](../../changelog.md)。

## 升级前备份

1. 停止写入或停服后，备份数据库文件（Node.js 默认 `nodejs/data/dev.db`、Go 默认 `data/data.db`，以你的 `.env` / `config/config.yaml` 为准）。
2. 一并备份配置：Node.js 的 `.env`、Go 的 `config/config.yaml`、Worker 的 `wrangler.jsonc` 与 `.dev.vars`（如果存在）、Docker 的 `data` 卷及自定义挂载的 `config`。
3. Cloudflare Worker 的 D1 数据库请在 Cloudflare 控制台导出，或使用 `wrangler d1 export` 备份。
4. 在 [更新记录](../../changelog.md) 的「版本速查」确认跨过的版本是否有需要手工 SQL 的变更；需要重建表或改列定义的旧库，按 [一次性迁移脚本](https://github.com/Motues/Momo-Backend/blob/main/doc/migrations/README.md) 执行。

## 一键更新脚本

在部署根目录运行：

```bash
# Linux / Git Bash
./scripts/update.sh

# Windows PowerShell
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1
```

先看计划可加 `--dry-run`（PowerShell 用 `-DryRun`）。脚本支持指定版本、国内镜像、备份与回滚，详见 [一键更新脚本](./update-script.md)。

## 面板内的更新提示

管理面板侧边栏底部的版本号会定期检查新版本。发现新版本后版本号旁会出现 🎉，点击版本号或「发现新版本」会打开升级指南：

- 按当前版本列出升级过程中跨过的数据库变更（与 [更新记录](../../changelog.md) 的「版本速查」一致）。
- 读取后端 `GET /health` 的 `runtime` / `container` / `os` / `arch`，识别 Node.js、Go、Cloudflare Worker 或 Docker，只展示该部署方式的步骤。
- 步骤中写明需要下载的 Release 包、要替换的文件与目录，以及要保留的配置和数据（如 `.env`、`config/config.yaml`、`wrangler.jsonc`、Docker 的 `data` 卷）。
- 提供「查看 Release 页面」链接；后端版本较旧、`/health` 还没有运行时字段时，会给出兜底的手动选择（选择结果会记住）。

指南只做展示，不会自动执行升级，也不会读取或上传数据库内容。健康检查字段见 [健康检查接口](../../api/health.md)。

## 各部署方式升级

### Node.js

从 [Release](https://github.com/Motues/Momo-Backend/releases/latest) 下载 `nodejs.zip`：

- **替换**：`src`、`public`、`package.json`、`pnpm-lock.yaml`；`scripts`、`vendor` 有更新时一并替换。
- **保留**：`.env` 与 `data/` 数据库目录。

```bash
cd nodejs
pnpm install
pnpm build
pnpm start
```

按原有方式重启（`pnpm start`、`pm2 restart momo-backend` 或对应的 systemd 服务）。部署方式与进程管理见 [Node.js 部署](../backend/nodejs.md)。

### Go

从 [Release](https://github.com/Motues/Momo-Backend/releases/latest) 下载对应平台的压缩包（`go-linux-amd64.tar.gz` 或 `go-windows-amd64.zip`）：

- **替换**：旧二进制与 `public/` 目录。
- **保留**：`config/config.yaml` 与 `data/` 数据库目录。

用 `./momo.bash` 重启；使用 systemd 或 Windows 服务时执行对应的 restart。详见 [Go 部署](../backend/go.md)。

### Cloudflare Worker

从 Release 下载 `worker.zip`：

- **替换**：`src`、`schemas`、`public`、`package.json`、`pnpm-lock.yaml`。
- **保留**：`wrangler.jsonc`（发布包里的 `wrangler.example.jsonc` 只是示例，不是你的线上配置）；`.dev.vars` 如果存在则一并保留。

```bash
cd worker
pnpm install
pnpm run deploy
```

Worker 会在首次请求时自动迁移 D1，通常无需手工执行 SQL。如果部署后报数据库错误，在 Cloudflare D1 控制台执行 `worker/schemas/comment.sql`，或按 [更新记录](../../changelog.md) 中对应版本的语句手工执行。详见 [Cloudflare Worker 部署](../backend/worker.md)。

### Docker

官方镜像是 Go 版：

```bash
docker compose pull
docker compose up -d
docker compose ps
```

**保留** `data` 卷（以及自定义挂载的 `config` 目录）；用 `docker run` 启动的，用相同参数重新创建容器。若使用自建镜像（如 Node.js 版），按自己的 Dockerfile 重新构建后替换镜像。详见 [Docker 部署](../backend/docker.md)。

## 跨版本升级

从旧版本直接升级到最新版时，[更新记录](../../changelog.md) 里当前版本之后、目标版本之前的所有条目都要看一遍：

- 纯新增的表或列由三端启动时的自迁移补齐；只有标注「需要手工 SQL」的版本（目前为 Node.js `1.4.0`）才需要额外操作。
- 升级顺序不影响数据兼容性，但建议先升级后端，再替换管理面板与评论组件的 CDN 引用。
