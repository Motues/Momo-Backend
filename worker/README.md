# Momo Backend Worker

**English** | [简体中文](./README.zh-CN.md)

The Cloudflare Worker backend implementation, built with Hono 4, D1 and KV. It needs no server of your own and shares the same HTTP contract as Docker, Go and Node.js.

For deployment, configuration and upgrades, read the [Cloudflare Worker deployment guide](../doc/en/guide/backend/worker.md); for API and data semantics, see the [reference docs](../doc/en/README.md).

## Local development

```bash
pnpm install
pnpm dev
pnpm deploy
pnpm test
```
