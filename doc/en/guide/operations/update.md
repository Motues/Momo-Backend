# Update Guide

> For deployed users: backing up before an upgrade, the one-click update entry point, the in-panel update notice, and upgrade steps for Node.js / Go / Worker / Docker.
> For database and settings key changes in each version, including manual SQL, see [Changelog](../../changelog.md).

## Back Up Before Upgrading

1. After stopping writes or stopping the service, back up the database file (Node.js defaults to `nodejs/data/dev.db`, Go defaults to `data/data.db`; use your `.env` / `config/config.yaml` if different).
2. Also back up configuration: Node.js `.env`, Go `config/config.yaml`, Worker `wrangler.jsonc` and `.dev.vars` (if present), and the Docker `data` volume plus any custom-mounted `config`.
3. Export the Cloudflare Worker D1 database from the Cloudflare dashboard, or back it up with `wrangler d1 export`.
4. Check the “Version Quick Reference” in [Changelog](../../changelog.md) for any changes across the versions you are crossing that need manual SQL; for old databases that need tables rebuilt or column definitions changed, run the [one-off migration scripts](https://github.com/Motues/Momo-Backend/blob/main/doc/migrations/README.md).

## One-Click Update Script

Run from the deployment root:

```bash
# Linux / Git Bash
./scripts/update.sh

# Windows PowerShell
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1
```

Add `--dry-run` (PowerShell: `-DryRun`) to preview the plan first. The script supports pinning a version, China mirrors, backup and rollback; see [One-Click Update Script](./update-script.md).

## In-Panel Update Notice

The version number at the bottom of the dashboard sidebar periodically checks for new releases. When a new release is found, a 🎉 appears next to the version number; click the version number or the “Update Available” notice to open the upgrade guide:

- Lists the database changes crossed during the upgrade for your current version (consistent with the “Version Quick Reference” in [Changelog](../../changelog.md)).
- Reads `runtime` / `container` / `os` / `arch` from the backend `GET /health` to identify Node.js, Go, Cloudflare Worker or Docker, and shows only the steps for that deployment type.
- The steps state which Release package to download, which files and directories to replace, and which configuration and data to keep (such as `.env`, `config/config.yaml`, `wrangler.jsonc` and the Docker `data` volume).
- Provides a “View Release Page” link; if the backend is an older version without runtime fields in `/health`, it falls back to a manual selection (the choice is remembered).

The guide is informational only; it does not run upgrades or read or upload database contents. For health check fields, see [Health Check API](../../api/health.md).

## Upgrading Each Deployment

### Node.js

Download `nodejs.zip` from [Release](https://github.com/Motues/Momo-Backend/releases/latest):

- **Replace**: `src`, `public`, `package.json`, `pnpm-lock.yaml`; also replace `scripts` and `vendor` if they changed.
- **Keep**: `.env` and the `data/` database directory.

```bash
cd nodejs
pnpm install
pnpm build
pnpm start
```

Restart using your existing process manager (`pnpm start`, `pm2 restart momo-backend`, or the corresponding systemd service). For deployment and process management, see [Node.js Deployment](../backend/nodejs.md).

### Go

Download the archive for your platform from [Release](https://github.com/Motues/Momo-Backend/releases/latest) (`go-linux-amd64.tar.gz` or `go-windows-amd64.zip`):

- **Replace**: the old binary and the `public/` directory.
- **Keep**: `config/config.yaml` and the `data/` database directory.

Restart with `./momo.bash`, or restart the systemd / Windows service. See [Go Deployment](../backend/go.md) for details.

### Cloudflare Worker

Download `worker.zip` from Release:

- **Replace**: `src`, `schemas`, `public`, `package.json`, `pnpm-lock.yaml`.
- **Keep**: `wrangler.jsonc` (the `wrangler.example.jsonc` in the release package is only an example, not your live configuration); also keep `.dev.vars` if it exists.

```bash
cd worker
pnpm install
pnpm run deploy
```

Worker automatically migrates D1 on the first request, so manual SQL is usually unnecessary. If the deployment reports database errors, run `worker/schemas/comment.sql` in the Cloudflare D1 console, or run the statements for the corresponding version from [Changelog](../../changelog.md) by hand. See [Cloudflare Worker Deployment](../backend/worker.md) for details.

### Docker

The official image is the Go build:

```bash
docker compose pull
docker compose up -d
docker compose ps
```

**Keep** the `data` volume (and any custom-mounted `config` directory); if you started the container with `docker run`, recreate it with the same arguments. If you use a custom image (such as a Node.js build), rebuild it from your own Dockerfile and replace the image. See [Docker Deployment](../backend/docker.md) for details.

## Upgrading Across Versions

When upgrading directly from an old version to the latest, read every entry in [Changelog](../../changelog.md) between your current version and the target version:

- Newly added tables or columns are filled in by automatic migrations on startup in all three backends; only versions marked “manual SQL required” (currently Node.js `1.4.0`) need extra steps.
- Upgrade order does not affect data compatibility, but upgrading the backend first and then updating the dashboard and the widget's CDN reference is recommended.
