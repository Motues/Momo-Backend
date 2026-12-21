# Momo Backend Go

**English** | [简体中文](./README.zh-CN.md)

The Go backend implementation, built with Gin, sqlx and SQLite. It compiles to a single binary and shares the same HTTP contract as Docker, Node.js and Cloudflare Worker.

For deployment, configuration and upgrades, read the [Go deployment guide](../doc/en/guide/backend/go.md); for API and data semantics, see the [reference docs](../doc/en/README.md).

## Local development

```bash
go run main.go
go build -o ./build/momo-backend main.go
go test ./...
```
