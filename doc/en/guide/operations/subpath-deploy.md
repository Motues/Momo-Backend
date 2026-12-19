# Dashboard Subpath Deployment

> For deployed users: serve the built dashboard (`dashboard/dist`) under a subpath such as `/comments/` instead of the site root.
> The comment widget still builds API requests from `apiUrl`, so the dashboard deployment path does not affect it.

## 1. Build

The dashboard builds for the site root by default. For a subpath deployment, set `DASHBOARD_BASE` (or `VITE_BASE`) before building:

```bash
cd dashboard
DASHBOARD_BASE=/comments/ pnpm build
# Windows PowerShell:
# $env:DASHBOARD_BASE="/comments/"; pnpm build
```

- Leading and trailing slashes are normalized automatically; `/` or unset means the site root.
- Scripts, styles and fonts in the build output are prefixed (e.g. `/comments/assets/...`); the theme's first-frame script stays inline and needs no extra configuration.
- The dashboard uses HTML5 history routing, so the server must fall back unknown paths under the subpath to `<base>/index.html`.
- Admin APIs are still served by the backend at `/admin/*` and `/api/*`; no backend route changes are needed.

## 2. Copy to each runtime's static directory

Copy the contents of `dashboard/dist` into the backend's static directory:

| Deployment | Static directory |
| --- | --- |
| Node.js | `nodejs/public/` |
| Go | `go/public/` |
| Cloudflare Worker | `worker/public/` |

The repository root script builds the dashboard first, then overwrites and syncs `dashboard/dist` into all three `public/` directories:

```bash
node scripts/sync-dashboard.mjs
# Skip the build when dashboard/dist has already been built:
node scripts/sync-dashboard.mjs --no-build
```

## 3. Nginx reverse proxy (dashboard at `/comments/`)

The backend API stays at the root of the same domain (`/admin/*`, `/api/*`), while the dashboard static assets live under `/comments/`:

```nginx
server {
    listen 80;
    server_name momo.example.com;

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    location /admin/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    location /health {
        proxy_pass http://127.0.0.1:3000;
    }

    # Dashboard static assets (built with DASHBOARD_BASE=/comments/)
    location /comments/ {
        alias /srv/momo/dashboard/dist/;
        try_files $uri $uri/ /comments/index.html;
    }
}
```

Set the “Backend API URL” field on the login page to `https://momo.example.com`.

## 4. Independent domain and `/admin/` caveats

A dedicated domain or separate site can use a minimal static configuration:

```nginx
server {
    listen 80;
    server_name panel.example.com;

    root /srv/momo/dashboard/dist;
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

- On the login page, enter the backend domain (e.g. `https://api.example.com`) as the API address, and add the dashboard domain to the backend's `allow_origin`.
- Do not serve the dashboard under the same `/admin/` path as the backend: backend admin APIs occupy `/admin/**` (e.g. `GET /admin/settings`, `POST /admin/login`), which conflicts with dashboard page routes.
- If you need `/admin/`, host the dashboard on a dedicated subdomain (recommended), or place it on a separate origin through a reverse proxy. The dashboard only depends on the build-time `base` and the API address entered on the login page; no backend route changes are needed.

## 5. Cloudflare Worker

Worker static assets are served from `assets.directory` in `wrangler.jsonc`. For a subpath deployment, build with `DASHBOARD_BASE` as in section 1, then sync to `worker/public`:

```bash
node scripts/sync-dashboard.mjs --no-build
```

This command overwrites all three `public/` directories; to update only the Worker, copy the files into `worker/public/` only. Worker routes only handle `/api/*`, `/admin/*` and `/health`, and all other requests fall back to static assets; `assets.run_worker_first` does not need to change when the dashboard path changes. See [Cloudflare Worker](../backend/worker.md) for Worker deployment.
