# 一键更新脚本

`scripts/` 目录提供两个脚本：

- `scripts/update.sh`：Linux / Git Bash
- `scripts/update.ps1`：Windows PowerShell

在部署根目录运行，自动识别部署方式并更新到已发布的 Release。仅支持已发布版本，不支持更新到分支（`--branch` / `-Branch` 会报错）。

## 支持范围

| 部署方式 | 更新内容 | 更新后脚本行为 |
| --- | --- | --- |
| Node.js | 按版本差异覆盖变化的源码，并从 Release 提取 `public/` | 执行 `pnpm install`、`pnpm run build`，不自动重启 |
| Cloudflare Worker | 按版本差异覆盖变化的源码，并从 Release 提取 `public/` | 执行 `pnpm install`，部署由你手动执行 |
| Go | 下载 Release 预编译二进制 | 替换二进制、`public/` 与 `momo.bash`，保留 `config/`、`data/` |
| Docker | 拉取 Release 镜像 tag | 保留数据卷，只拉取并打 tag，不自动 `up -d` |

- 脚本不会自动重启服务，更新完成后打印对应的重启或部署命令。
- 数据库迁移由后端自己完成：Node.js 启动时自动执行幂等迁移，Worker 首次请求时自动迁移 D1；脚本本身不修改数据库。

## 快速开始

脚本放在部署根目录的 `scripts/` 子目录即可（也可直接放根目录，脚本会自动向上寻找项目根）。

### Linux / Git Bash

```bash
cd /path/to/Momo-Backend
chmod +x scripts/update.sh
./scripts/update.sh --dry-run   # 先看计划
./scripts/update.sh
```

### Windows

```powershell
cd C:\path\to\Momo-Backend
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1 -DryRun
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1
```

## 自动识别部署方式

脚本根据项目文件与运行中的容器等痕迹判断 Node.js / Worker / Go / Docker；候选不明显时会让你在终端选择。非交互场景或识别不准时显式指定：

```bash
./scripts/update.sh --type nodejs
./scripts/update.sh --type worker --version 1.8.4
./scripts/update.sh --type go --dry-run
./scripts/update.sh --type docker --yes
```

```powershell
.\scripts\update.ps1 -Type nodejs
.\scripts\update.ps1 -Type worker -Version 1.8.4
```

`--version` / `-Version` 可写 `1.8.4` 或 `v1.8.4`，必须是已存在的 Release tag。

## 常用参数

| 作用 | Linux / Git Bash | Windows |
| --- | --- | --- |
| 指定部署方式 | `--type <nodejs\|worker\|go\|docker>` | `-Type <nodejs\|worker\|go\|docker>` |
| 指定 Release 版本 | `--version <版本>` | `-Version <版本>` |
| 只预览计划 | `--dry-run` | `-DryRun` |
| 跳过确认 | `-y` / `--yes` | `-Yes` |
| 强制国内镜像 | `--china` | `-China` |
| 禁用镜像 | `--no-mirror` | `-NoMirror` |
| 关闭备份 | `--no-backup` | `-NoBackup` |
| 保留备份次数 | `--keep <N>`（默认 5） | `-Keep <N>`（默认 5） |
| 允许覆盖本地 git 修改 | `--force` | `-Force` |
| 回滚最近一次备份 | `--rollback` | `-Rollback` |

其余参数（如当前版本探测失败时手动指定 `--from` / `-From`、覆盖仓库地址 `--repo` / `-Repo`）见 `--help` / `-Help`。

## 国内镜像

默认先检测 GitHub 直连：可用则直连；不可用或超时则切换到 `https://ghfast.top/`，并给 pnpm/npm、Docker 使用国内镜像。

- `--china` / `-China`：强制优先使用国内镜像。
- `--no-mirror` / `-NoMirror`：禁用镜像，只允许直连。
- 可用环境变量覆盖：`MOMO_DOWNLOAD_MIRROR`、`MOMO_RELEASE_BASE`、`MOMO_NPM_REGISTRY`（默认 `https://registry.npmmirror.com`）、`MOMO_GHCR_MIRROR`（默认 `ghcr.nju.edu.cn`）、`MOMO_DOCKERHUB_MIRROR`（默认 `docker.m.daocloud.io`）。
- 镜像只影响本次脚本进程，不修改全局 npm / git / Docker 配置。

## 备份与回滚

每次更新前默认备份到 `.momo-update/backups/<时间>-<类型>-<旧版本>-to-<新版本>/`，包含被覆盖的源码与配置、`public` 等归档以及 SQLite 数据库备份；默认保留最近 5 次（`--keep` 可调）。`--no-backup` 可关闭备份，但之后无法用脚本回滚。

```bash
./scripts/update.sh --rollback
```

```powershell
.\scripts\update.ps1 -Rollback
```

回滚会恢复被覆盖或新增的文件、`public/` 与数据库；Docker 会把之前保存的 `rollback-<时间>` 镜像 tag 重新打回 compose 使用的 tag。恢复 SQLite 前请先停止服务，脚本会提示但不会自动停服；回滚也不会自动重启服务。

## 更新后手动完成

| 部署方式 | 你还需要执行 |
| --- | --- |
| Node.js | `pnpm start`，或 `pm2 restart momo-backend` / 对应的 systemd restart；启动时自动完成数据库迁移 |
| Worker | `cd worker && pnpm run deploy` |
| Go | `./momo.bash` 选重启，或重启 systemd / Windows 服务 |
| Docker | `docker compose up -d` |

## 限制

- 只支持已发布 Release，不支持分支。
- Go 的 Release 包只有 linux / windows amd64；ARM 服务器需自行编译。
- Docker 按 Release 镜像 tag 更新；`image: repo@sha256:...` 的 digest 形式无法自动切换，会直接报错。
- 非 git 部署首次更新需要克隆仓库缓存，第一次会较慢；`--dry-run` 也会访问网络，但不会改文件。
- Windows 下运行中的 Go 二进制无法覆盖，请先停止服务再替换。
- `.momo-update/` 是脚本状态目录，已在 `.gitignore` 中忽略，不要提交。
