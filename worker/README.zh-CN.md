# Momo Backend Worker

[English](./README.md) | **简体中文**

Cloudflare Worker 后端实现，基于 Hono 4、D1 与 KV，无需自备服务器；与 Docker、Go、Node.js 使用同一套 HTTP 契约。

部署、配置与升级请阅读 [Cloudflare Worker 部署指南](../doc/guide/backend/worker.md)；接口与数据口径见 [参考文档](../doc/README.md)。

## 本地开发

```bash
pnpm install
pnpm dev
pnpm deploy
pnpm test
```
