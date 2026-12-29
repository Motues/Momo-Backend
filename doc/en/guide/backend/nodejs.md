# Node.js Deployment

The Node.js build is based on Hono and SQLite and works well on servers that already have a Node.js runtime. It uses a local SQLite file directly and does not require a separate database service.

## Prerequisites

- Node.js >= 22.
- pnpm; see the `packageManager` field in `package.json` for the version.
- A writable directory for the database, logs, and configuration.

## Get the Code

### Option 1: Release Package (Recommended)

`nodejs.zip` includes the prebuilt admin dashboard in `public/`:

```bash
wget https://github.com/Motues/Momo-Backend/releases/latest/download/nodejs.zip
unzip nodejs.zip
cd nodejs
```

### Option 2: Clone the Source

The source repository does not include the prebuilt admin dashboard. Build the dashboard first and copy it to `public/`:

```bash
git clone https://github.com/Motues/Momo-Backend.git
cd Momo-Backend/nodejs
cd ../dashboard
pnpm install
pnpm build
cp -r ./dist ../nodejs/public
cd ../nodejs
```

## Install Dependencies and Configure

```bash
pnpm install
cp .env.example .env
```

Edit `.env`; the commonly used variables are:

- `PORT`: listening port, default `3000`.
- `DATABASE_URL`: SQLite file location, default `file:./data/dev.db`.
- `TRUST_PROXY`: unset by default. Whether to trust client IP headers sent by a reverse proxy is controlled by the admin panel (System Settings → Security Settings → Client IP Identification); set it to `true` or `false` only when you need to force an override (for example, in immutable deployments). Enable it when deployed behind Nginx / Cloudflare.

Relative paths are resolved against the working directory at startup; run all commands from the `nodejs/` directory.

## Build and Run

```bash
pnpm build
pnpm start
```

`pnpm build` compiles TypeScript to `dist/`, and `pnpm start` runs `dist/app.js`. To keep the process running with pm2, run the following in the `nodejs/` directory:

```bash
npm install -g pm2
pm2 start dist/app.js --name momo-backend
```

## Data, Logs, and Configuration

- Database: the file pointed to by `DATABASE_URL`, default `./data/dev.db`.
- Logs: `./logs/app.log`; the file is rotated when it exceeds 10 MB.
- Configuration: `.env`.
- Keep `.env` and `data/` when upgrading; for upgrade steps, see [Update Guide](../operations/update.md) and [One-Click Update Script](../operations/update-script.md).

## Verification

```bash
curl -i http://localhost:3000/health
# 200 {"code":200,"message":"ok","data":{"status":"ok","database":"ok","runtime":"node","container":false,"os":"linux","arch":"amd64"}}
```

A 503 response means SQLite is unavailable. Then open `http://localhost:3000/admin` (or your actual domain). The default username and password are both `momo`, and you must change them on first login. All system settings are managed in the admin panel.

## Security Headers and HTTPS

The app sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY` on all responses, plus CSP on the admin dashboard HTML and verification result pages. **HSTS is not emitted by the app by default** (to avoid locking browsers during local HTTP debugging): configure `Strict-Transport-Security` (for example `max-age=31536000`) at your HTTPS reverse proxy (Nginx / Caddy, etc.) or Cloudflare.

## Next Steps

- [Update Guide](../operations/update.md)
- [System Settings](../../api/admin-settings.md)
- [API Reference](../../api.md)
- Other deployment options: [Docker](./docker.md) · [Go](./go.md) · [Cloudflare Worker](./worker.md)
