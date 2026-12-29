# Go 部署

Go 版是单个二进制文件，直接读写本地 SQLite，运行时不需要安装其他环境，适合 Linux 与 Windows 服务器。

使用 Docker 部署见 [Docker 部署](./docker.md)。

## 准备条件

- 一台 Linux 或 Windows（amd64）服务器。
- 无需 Go 运行时；仅在自行编译时需要 Go 1.25。
- 如部署在 Nginx、Cloudflare 等反向代理之后，需要开启客户端 IP 识别，见「配置」。

## 下载与启动

从 [Release](https://github.com/Motues/Momo-Backend/releases/latest) 下载对应平台的压缩包：

- **Linux**：`go-linux-amd64.tar.gz`
- **Windows**：`go-windows-amd64.zip`

Linux 示例（解压到单独目录启动）：

```bash
mkdir momo-backend && cd momo-backend
wget https://github.com/Motues/Momo-Backend/releases/latest/download/go-linux-amd64.tar.gz
tar -xzf go-linux-amd64.tar.gz
chmod +x momo.bash
./momo.bash
```

`momo.bash` 提供启动、停止、重启、状态与实时日志菜单，它在当前目录查找二进制 `momo-backend-linux-amd64`，请保持脚本、二进制与 `public/` 在同一目录。也可以不经过脚本直接运行：

```bash
./momo-backend-linux-amd64
```

Windows 解压 `go-windows-amd64.zip` 后运行 `momo-backend-windows-amd64.exe`。

首次启动会在当前目录自动创建 `./config/config.yaml` 与 `./data/`。配置、数据库和静态文件都按启动时的工作目录解析，请固定在同一个部署目录中启动。

## 配置

首次启动生成的 `./config/config.yaml` 默认只有：

```yaml
PORT: 3000
```

需要时可在文件中加入 `TRUST_PROXY: true`（或使用同名环境变量）强制指定。

- `PORT`：监听端口，默认 3000。
- `TRUST_PROXY`：是否信任反向代理下发的客户端 IP 头（`CF-Connecting-IP` / `X-Real-IP` / `X-Forwarded-For`）。**默认由管理面板控制**（系统设置 → 安全设置 → 客户端 IP 识别），无需写入配置文件；仅在需要强制指定（例如不可变部署）时才填写配置或环境变量，优先级为环境变量 > 配置文件 > 面板设置。部署在 Nginx / Cloudflare 之后时应开启。

修改配置后重启服务。其他设置项与说明见 [系统设置说明](../../api/admin-settings.md)。

## 数据、日志与静态文件

- `./data/data.db`：SQLite 数据库，升级时保留。
- `./config/config.yaml`：服务配置，升级时保留。
- `./public/`：管理面板静态文件，更新时可单独替换。
- 日志：程序输出到标准输出/错误；使用 `momo.bash` 启动时写入当前目录的 `momo.log`，进程号记录在 `momo.pid`。

## 验证

```bash
curl -i http://localhost:3000/health
# 200 {"code":200,"message":"ok","data":{"status":"ok","database":"ok","runtime":"go","container":false,"os":"linux","arch":"amd64"}}
```

返回 503 表示进程仍在运行但 SQLite 不可用。随后访问 `http://localhost:3000/admin`（或实际域名）。默认账号密码均为 `momo` / `momo`，首次进入必须修改；系统设置均在管理面板完成。

## 安全响应头与 HTTPS

应用会为所有响应返回 `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: DENY`，并为管理面板 HTML 与验证结果页附加 CSP。**HSTS 不由应用默认下发**（避免本地 HTTP 调试时被浏览器锁定）：请在 HTTPS 反向代理（Nginx / Caddy 等）或 Cloudflare 上配置 `Strict-Transport-Security`（例如 `max-age=31536000`）。

## 其他方式

- **自行编译**：安装 Go 1.25 后进入 `go/`，执行 `go mod download && go build -o ./build/momo-backend main.go`。
- **从 Node.js 迁移**：停止 Node.js 服务并备份数据库，将原 SQLite 文件复制为 `./data/data.db`，再按本页方式启动 Go 版。
- **升级**：替换二进制与 `public/`，保留 `config/` 与 `data/`，详见 [更新指南](../operations/update.md) 与 [一键更新脚本](../operations/update-script.md)。

## 下一步

- [Docker 部署](./docker.md)
- [Node.js 部署](./nodejs.md) · [Cloudflare Worker 部署](./worker.md)
- [更新指南](../operations/update.md)
- [系统设置说明](../../api/admin-settings.md)
- [API 参考](../../api.md)
