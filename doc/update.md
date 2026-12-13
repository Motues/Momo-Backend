# 更新指南

> 本文只讲**怎么升级**：更新脚本、面板提示与各部署方式的文件替换步骤。
> 数据库与设置键在版本间的变化（含需要手工执行的 SQL）见 [更新记录](./changelog.md)。

除非有特殊说明，升级不对数据库文件做破坏性修改，旧库可以继续使用。升级前请先备份数据库文件
（Worker 用 `wrangler d1 export`），再按下面的步骤操作。

## 升级前检查

1. 在 [changelog.md](./changelog.md) 的「版本速查」里确认从当前版本跨到目标版本经过哪些库变更；
2. 标注「需要手工 SQL」的版本（目前只有 Node.js 1.4.0）先备份再执行；
3. 需要重建表 / 改列定义的旧库，按 [migrations/README.md](./migrations/README.md) 执行一次性脚本；
4. 面板与后端一起升级；评论组件按需替换 CDN 引用。

## 一键更新脚本

仓库 `scripts/` 目录提供 `update.sh`（Linux / Git Bash）与 `update.ps1`（Windows PowerShell），可在部署根目录自动识别 Node.js / Worker / Go / Docker 并更新到最新 Release。支持指定版本、国内镜像、备份与回滚，详见 [update-script.md](./update-script.md)。

```bash
# Linux
./scripts/update.sh --dry-run      # 先看计划
./scripts/update.sh                # 更新到最新 Release

# Windows PowerShell
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1 -DryRun
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1
```

## 面板内的更新提示

管理面板侧边栏底部的版本号会定期检查新版本。发现新版本后，版本号旁会出现 🎉，
点击版本号或「发现新版本」会弹出升级指南：

- 按**当前版本**列出升级过程中跨过的数据库变更（版本阈值与 [changelog.md](./changelog.md) 的「版本速查」一致）；
- 自动读取后端 `GET /health` 的 `runtime` / `container` / `os` / `arch`，识别当前是
  Node.js、Go、Cloudflare Worker 还是 Docker，只展示这一种部署方式的升级步骤；
- 步骤里写明需要下载的 Release 包、需要替换的文件 / 文件夹，以及要保留的配置文件
  （如 Worker 的 `wrangler.jsonc`、Go 的 `config/config.yaml`、Node.js 的 `.env`、Docker 的 `data` 卷）；
- 提供「查看 Release 页面」链接，直接跳到对应的 GitHub Release，方便下载升级包。

如果后端版本较旧、`/health` 还没有运行时字段，浮窗会给出兜底的手动选择（选择结果会记住）。

指南只做展示，不会自动执行升级，也不会读取或上传数据库内容。

## 不同部署方式升级

### Node.js

从 [Release](https://github.com/Motues/Momo-Backend/releases/latest) 下载最新代码，替换原有代码即可，数据库文件无需修改。

**需要更新的文件**：`package.json`、`pnpm-lock.yaml`、`src`、`scripts`、`vendor`、`public`
（`public` 是已编译好的管理面板静态文件）。**保留** `.env` 与 `data/` 数据库目录。

升级完成后，请执行以下命令安装依赖并重启：

```bash
pnpm install
pnpm build
pnpm start
```

### Go

从 [Release](https://github.com/Motues/Momo-Backend/releases/latest) 下载对应平台的压缩包，替换旧二进制与 `public/` 目录即可，数据库文件无需修改。

**保留** `config/config.yaml` 与 `data/` 数据库目录；用 `momo.bash` 或 systemd 按原来的方式重启。

### Worker

正常情况从 [Release](https://github.com/Motues/Momo-Backend/releases/latest) 下载最新代码，替换原有代码即可。

**需要更新的文件**：`package.json`、`pnpm-lock.yaml`、`src`、`schemas`、`public`；**保留** `wrangler.jsonc`
里的绑定与线上配置。

升级完成后运行下面的命令推送到 Worker：

```bash
pnpm install
pnpm run deploy
```

如果升级后发现问题，请检查数据库是否添加了新的表。如果添加，请前往 Cloudflare Worker 的 D1 数据库控制台，
执行新添加的 SQL 语句。SQL 语句在 `worker/schemas/comment.sql` 文件中，按版本对应的片段见
[changelog.md](./changelog.md)。

![D1](./images/D1-console.jpg)

### Docker

官方镜像是 Go 版，升级只需拉取新镜像并重建容器：

```bash
docker compose pull
docker compose up -d
docker compose ps
```

**保留** `data` 卷（以及自定义挂载的 `config` 目录）；用 `docker run` 启动的，用相同参数重新创建容器。
若使用自建镜像（如 Node.js 版），按自己的 Dockerfile 重新构建后替换镜像。

## 跨多个版本升级

从旧版本直接升级到最新版本时，[changelog.md](./changelog.md) 里当前版本之后、目标版本之前的所有条目
都要看一遍：纯新增的表 / 列由自迁移补齐，只有标注「需要手工 SQL」的版本才需要额外操作。
升级顺序不影响数据兼容性，但建议先升级后端，再替换管理面板与评论组件的 CDN 引用。
