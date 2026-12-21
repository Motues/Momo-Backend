<div align="center">
    <img src="./doc/images/logo.svg" width="84" height="84" alt="Momo Backend">
    <h1>Momo Backend</h1>
    <p><strong>A lightweight, convenient, and easy-to-deploy blog comment system</strong></p>
    <p>
        <img src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white" alt="Docker">
        <img src="https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white" alt="Go">
        <img src="https://img.shields.io/badge/Node.js-%3E%3D22-5FA04E?logo=node.js&logoColor=white" alt="Node.js">
        <img src="https://img.shields.io/badge/Cloudflare-Worker-orange?logo=cloudflare" alt="Cloudflare Worker">
    </p>
</div>

**English** | [简体中文](./README.zh-CN.md)

Momo Backend is a self-hosted blog comment system that includes a comment widget, backend APIs, and an admin dashboard. Comment data is stored in SQLite (Node.js / Go) or Cloudflare D1 (Worker); the three backends share the same API, so the comment widget can pair with any of them.

## Features

- 💬 **Multi-level nested comments** — Unlimited-depth threaded replies, Markdown editing, and automatic HTML rendering
- 🤖 **Two-layer invisible verification** — Turnstile-style human verification. The first layer is **HashWX proof-of-work**; the second is an **Instrumentation environment challenge**. Honeypot fields and IP-bound tickets are also included, with no third-party service required
- 🛡️ **Security** — IP bans, blacklists (IP/email), XSS filtering, comment rate limiting, admin comment key verification, and real client IP detection behind reverse proxies; optional **origin domain binding** (challenge issuance, answer redemption and comment submission all require an allowlisted origin, blocking "move the widget to another site" and cross-site credential reuse)
- 📧 **Email notifications** — SMTP configuration, automatic notifications for new comments and replies, custom templates and email verification, and **live template preview** in the dashboard (rendered locally, nothing sent or saved); notification emails contain **rendered content** (images / emoji / links); all outgoing email is logged, and the dashboard's **Mail Management** page supports filtering and search by status, type and recipient
- 🔗 **Link security review** — For users who have not commented for a long time, their historical personal URLs are automatically marked as "dormant": visitors clicking them only see a small popup saying "this site cannot redirect to it for now", and the mark is lifted automatically once the owner comments again
- 📈 **Verification records** — Every human-verification issuance, pass and failure, solving time, and source IP/domain is recorded: the dashboard offers metric cards, trend lines, failure reasons and region/ISP Top lists (region data is only available on Cloudflare Worker deployments). Retention period and whether issuance events are recorded are configurable
- 😀 **Multiple emoji sources** — The comment widget supports up to 5 OwO-format URLs (same structure as owo.json), concatenated in order into one panel and fetched directly by visitor browsers; cached for 7 days with automatic validation every 6 hours, and the panel can be refreshed manually
- 🖼️ **Avatar sources** — The dashboard can enable/disable comment avatars with one click (when off, a built-in default avatar is always shown), and choose Cravatar / Gravatar / Cravatar.cn / QQ email avatars or a custom avatar URL template using `{hash}` / `{email}` / `{author}` / `{qq}` placeholders
- 📊 **Admin dashboard** — Comment moderation (with batch operations), overview statistics, verification-record analysis, mail management, user search and blacklist management, user detail pages, and modular system settings, with a built-in **Update Center** (upgrade steps per deployment type)
- ⚡ **Multi-backend support** — Node.js, Go and Cloudflare Worker implementations
- 🔄 **Data management** — JSON import/export for backup and migration (system settings are exported as a **full snapshot**, including unmodified keys with their effective defaults)
- 🎨 **Frontend widget** — A lightweight Svelte 5 comment widget supporting CDN loading, multiple languages, dark mode and custom placeholders
- 🗄️ **SQLite storage** — A zero-configuration database; no separate database service required

## Quick Start

Momo Backend consists of two modules, frontend and backend, which are deployed separately.

### Frontend Deployment

The frontend is the comment page, usually embedded in blogs, forums and similar sites to submit and display comments. It is built with Svelte 5.

You can load it from a CDN, or compile it to a JS file and integrate it into your own project. If you want to design your own frontend styles or integrate it into an existing comment component, refer to the API docs and build your own.

### Backend Deployment

The backend provides comment storage and management services, including the API application and the admin dashboard. The API application is based on SQLite and exposes a RESTful API. There are currently four deployment options:

* **Docker** — one-click deployment; recommended
* **Node.js** — based on Hono 4 + Drizzle ORM; for servers with a Node.js environment
* **Go** — compiles to a single binary; simple deployment and excellent performance
* **Cloudflare Worker** — based on Hono + D1 + KV; no server required

> For deployment support on other platforms, feel free to open an issue.

## Documentation

- **English documentation**: [Quick Start](./doc/en/guide/index.md) · [Frontend Deployment](./doc/en/guide/frontend.md)
  - Backend deployment: [Docker](./doc/en/guide/backend/docker.md) · [Go](./doc/en/guide/backend/go.md) · [Node.js](./doc/en/guide/backend/nodejs.md) · [Cloudflare Worker](./doc/en/guide/backend/worker.md)
  - Extensions and operations: [Upgrade Guide](./doc/en/guide/operations/update.md) · [One-Click Update Script](./doc/en/guide/operations/update-script.md) · [Subpath Deployment](./doc/en/guide/operations/subpath-deploy.md) · [Comment Data Migration](./doc/en/guide/operations/comment-migration.md) · [Integrations](./doc/en/guide/operations/integrations.md)
- **Reference docs**: [API](./doc/en/api.md) · [Database Design](./doc/en/data_table.md) · [Changelog](./doc/en/changelog.md)
- **中文文档**: [指南](./doc/guide/index.md) · [参考文档](./doc/README.md)

## Contributing

See the `AGENTS.md` files in the repository for each module's directory structure, development commands and synchronization conventions; the [reference docs](./doc/en/README.md) are the source of truth for API, database and feature semantics.

> Issues and PRs are welcome.  
> Made with ❤️ by [Motues](https://wwww.motues.top)
