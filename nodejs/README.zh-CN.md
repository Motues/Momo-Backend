# Momo Backend Node.js

[English](./README.md) | **简体中文**

Node.js 后端实现，基于 Hono 4、Drizzle ORM 与 better-sqlite3，与 Docker、Go、Cloudflare Worker 使用同一套 HTTP 契约。

部署、配置与升级请阅读 [Node.js 部署指南](../doc/guide/backend/nodejs.md)；接口与数据口径见 [参考文档](../doc/README.md)。

## 本地开发

```bash
pnpm install
pnpm dev       # 开发模式
pnpm build     # 编译到 dist/
pnpm start     # 运行编译产物
pnpm test      # 运行测试
```
