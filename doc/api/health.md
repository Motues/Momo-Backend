# 健康检查

> 分类：公开接口 / 运维探针 · 入口：[API 文档索引](../api.md)

## 健康检查（GET `/health`）

供容器 `HEALTHCHECK`、docker-compose 或反向代理探针使用，**无需认证**；三端响应与语义一致。

- 数据库可用 → HTTP `200`：`code: 200`、`message: "ok"`、`data.status: "ok"`、`data.database: "ok"`，并附带运行时字段。
- 数据库不可用 → HTTP `503`：`code: 503`、`message: "database unavailable"`、`data.status: "error"`、`data.database: "error"`，同样附带运行时字段（避免流量进入只会返回 500 的实例）。

运行时字段（公开、不含敏感信息）：

| 字段 | 取值 | 说明 |
| --- | --- | --- |
| `runtime` | `node` / `go` / `worker` | 当前后端实现 |
| `container` | `true` / `false` | 是否运行在 Docker / Podman 容器中；Worker 恒为 `false` |
| `os` | `linux` / `windows` / `darwin` / `cloudflare` / 其他 | 服务端操作系统；Worker 为 `cloudflare` |
| `arch` | `amd64` / `arm64` / `386` / `unknown` / 其他 | 服务端架构；Worker 为 `unknown` |

管理面板据此识别部署方式并展示升级步骤；503 也带这些字段，旧版缺失时退化为手动选择。Worker 无容器，也可将该地址配给外部监控。