# Momo Backend Node.js

**English** | [简体中文](./README.zh-CN.md)

The Node.js backend implementation, built with Hono 4, Drizzle ORM and better-sqlite3. It shares the same HTTP contract as Docker, Go and Cloudflare Worker.

For deployment, configuration and upgrades, read the [Node.js deployment guide](../doc/en/guide/backend/nodejs.md); for API and data semantics, see the [reference docs](../doc/en/README.md).

## Local development

```bash
pnpm install
pnpm dev       # development mode
pnpm build     # compile to dist/
pnpm start     # run the compiled output
pnpm test      # run tests
```
