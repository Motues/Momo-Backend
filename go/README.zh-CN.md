# Momo Backend Go

[English](./README.md) | **简体中文**

Go 后端实现，基于 Gin、sqlx 与 SQLite，可编译为单二进制文件；与 Docker、Node.js、Cloudflare Worker 使用同一套 HTTP 契约。

部署、配置与升级请阅读 [Go 部署指南](../doc/guide/backend/go.md)；接口与数据口径见 [参考文档](../doc/README.md)。

## 本地开发

```bash
go run main.go
go build -o ./build/momo-backend main.go
go test ./...
```
