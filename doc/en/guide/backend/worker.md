# Cloudflare Worker Deployment

The Worker build runs on Cloudflare's edge. Business data is stored in D1 and sessions in KV, so you do not need to host your own server.

## Prerequisites

- A Cloudflare account that can create Workers, D1, and KV resources.
- Node.js >= 22 and pnpm installed locally.
- Optional: a custom domain hosted on Cloudflare.

## Get the Code

### Option 1: Release Package (Recommended)

`worker.zip` includes the prebuilt admin dashboard in `public/` but does not contain `wrangler.jsonc`:

```bash
wget https://github.com/Motues/Momo-Backend/releases/latest/download/worker.zip
unzip worker.zip
cd worker
cp wrangler.example.jsonc wrangler.jsonc
```

### Option 2: Clone the Source

The repository includes `wrangler.jsonc`, but you still need to build the admin dashboard and copy it to `public/`:

```bash
git clone https://github.com/Motues/Momo-Backend.git
cd Momo-Backend/worker
cd ../dashboard
pnpm install
pnpm build
cp -r ./dist ../worker/public
cd ../worker
```

## Install Dependencies and Create Resources

```bash
pnpm install
pnpm wrangler login
pnpm wrangler d1 create MOMO_DB
pnpm wrangler d1 execute MOMO_DB --remote --file=./schemas/comment.sql
pnpm wrangler kv namespace create MOMO_AUTH_KV
```

After creation, verify `wrangler.jsonc`:

- `d1_databases` must have `binding` set to `MOMO_DB`; set `database_id` to the database ID output by `d1 create`.
- `kv_namespaces` must have `binding` set to `MOMO_AUTH_KV`; set `id` to the namespace ID output by `kv namespace create`.
- Both bindings are commented out by default in the configuration file. When you uncomment them, remember to add a trailing comma after the `assets` block above.

`d1 execute` runs `schemas/comment.sql` against the remote D1 database to create the tables; you must run it once for the first deployment.

## Deploy

```bash
pnpm run deploy
```

After a successful deployment, the Worker is named `momo-backend-worker` and its domain is typically `https://momo-backend-worker.<your-subdomain>.workers.dev`.

## Configuration and Data

- **No additional environment variables or secrets are required**: you do not need to configure `.env` or `.dev.vars`. Admin credentials are stored in D1, and D1 and KV are provided through the bindings in `wrangler.jsonc`.
- **D1 (`MOMO_DB`)**: stores all business data, including comments, settings, and admin accounts.
- **KV (`MOMO_AUTH_KV`)**: stores admin sessions and login protection state.
- Keep the binding configuration in `wrangler.jsonc` when upgrading; for steps, see [Update Guide](../operations/update.md) and [One-Click Update Script](../operations/update-script.md).

## Verification

```bash
curl -i https://momo-backend-worker.xxx.workers.dev/health
# 200 {"code":200,"message":"ok","data":{"status":"ok","database":"ok","runtime":"worker","container":false,"os":"cloudflare","arch":"unknown"}}
```

A 503 response means D1 is unavailable. Visit `/admin` under the Worker domain. The default username and password are both `momo`, and you must change them on first login. All system settings are managed in the admin panel.

Optional: bind a custom domain to the Worker in Cloudflare and use that domain to access `/admin` afterward.

## Security Headers and HTTPS

The Worker sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY` on API responses; admin dashboard static assets receive the same base headers and a script-hash CSP from the generated `_headers` file. **HSTS is not emitted by Worker code**: Cloudflare provides HTTPS by default; enable HSTS in the Cloudflare dashboard (or configure `Strict-Transport-Security` on a custom-domain reverse proxy).

## Next Steps

- [Update Guide](../operations/update.md)
- [System Settings](../../api/admin-settings.md)
- [API Reference](../../api.md)
- Other deployment options: [Docker](./docker.md) · [Go](./go.md) · [Node.js](./nodejs.md)
