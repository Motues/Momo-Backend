# Docker 部署

官方 Docker 镜像基于 Go 版后端，内置管理面板，支持 linux/amd64 与 linux/arm64，适合希望一条命令启动的场景。

## 准备条件

- 已安装 Docker；使用 Docker Compose 方式时还需可用的 `docker compose` 插件。
- 服务器能够拉取 GHCR（`ghcr.io`）或 Docker Hub 镜像。

## 使用 docker compose 部署

在部署目录执行：

```bash
curl -fsSLO https://raw.githubusercontent.com/Motues/Momo-Backend/main/docker-compose.yml
docker compose up -d
```

仓库的 `docker-compose.yml` 会：

- 使用 `ghcr.io/motues/momo-backend:latest` 镜像；
- 映射端口 `3000:3000`；
- 将当前目录的 `./data` 挂载到容器内的 `/app/data`；
- 每 30 秒探测一次 `/health`，并设置 `restart: always`。

## 使用 docker run 部署

GHCR 与 Docker Hub 两个仓库内容相同，任选其一。GHCR：

```bash
docker run -d \
  --name momo-backend \
  -p 3000:3000 \
  -v momo-data:/app/data \
  ghcr.io/motues/momo-backend:latest
```

Docker Hub：

```bash
docker run -d \
  --name momo-backend \
  -p 3000:3000 \
  -v momo-data:/app/data \
  motues/momo-backend:latest
```

镜像内置 `HEALTHCHECK`，会定期请求容器内 `http://127.0.0.1:${PORT:-3000}/health`，无需另行配置探针。

## 配置与数据持久化

- **数据目录 `/app/data`**：存放 SQLite 数据库，必须挂载到宿主机目录或命名卷。compose 示例使用 `./data`，docker run 示例使用命名卷 `momo-data`；删除卷会丢失评论与管理员配置。
- **端口**：容器内默认监听 `3000`，通过 `-p` 映射到宿主机。
- **配置目录 `/app/config`（可选）**：需要固定配置时挂载，例如 `-v ./config:/app/config`，并在其中提供 `config.yaml`。`TRUST_PROXY` 默认由管理面板控制，通常无需挂载；配置项与优先级见 [Go 部署](./go.md)。
- **环境变量**：需要强制覆盖时可用 `PORT`、`TRUST_PROXY`，优先级为环境变量 > 配置文件 > 面板设置。

## 升级

```bash
docker compose pull
docker compose up -d
```

用 `docker run` 启动的，拉取新镜像后用相同参数重建容器，并继续挂载原来的 `/app/data` 卷。数据卷不会随镜像更新而丢失。更多升级方式见 [更新指南](../operations/update.md) 与 [一键更新脚本](../operations/update-script.md)。

## 验证

```bash
curl -i http://localhost:3000/health
```

返回 200 且 `data.status`、`data.database` 均为 `ok` 表示服务正常；返回 503 通常表示 SQLite 不可用。

然后访问 `http://localhost:3000/admin`（或实际域名）。默认账号密码均为 `momo` / `momo`，首次进入必须修改；系统设置均在管理面板完成。

## 安全响应头与 HTTPS

容器内应用会返回统一安全响应头与 CSP；**HSTS 不由应用默认下发**，请在容器前的 HTTPS 反向代理或 Cloudflare 上配置 `Strict-Transport-Security`（例如 `max-age=31536000`）。

## 下一步

- [Go 部署](./go.md)：不使用容器时运行 Go 后端，并查看 `PORT` / `TRUST_PROXY` 的完整说明
- [Node.js 部署](./nodejs.md) · [Cloudflare Worker 部署](./worker.md)
- [更新指南](../operations/update.md)
- [系统设置说明](../../api/admin-settings.md)
- [API 参考](../../api.md)
