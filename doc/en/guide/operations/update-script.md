# One-Click Update Script

The `scripts/` directory provides two scripts:

- `scripts/update.sh`: Linux / Git Bash
- `scripts/update.ps1`: Windows PowerShell

Run them from the deployment root; they detect the deployment type and update to a published Release automatically. Only published releases are supported; updating to a branch is not supported (`--branch` / `-Branch` returns an error).

## Supported Deployments

| Deployment | What is updated | What the script does after updating |
| --- | --- | --- |
| Node.js | Overwrites changed source files by version diff and extracts `public/` from the Release | Runs `pnpm install` and `pnpm run build`; does not restart automatically |
| Cloudflare Worker | Overwrites changed source files by version diff and extracts `public/` from the Release | Runs `pnpm install`; deployment is left to you |
| Go | Downloads the prebuilt Release binary | Replaces the binary, `public/` and `momo.bash`; keeps `config/` and `data/` |
| Docker | Pulls the Release image tag | Keeps data volumes; only pulls and tags the image, does not run `up -d` |

- The script never restarts the service automatically; when done it prints the matching restart or deploy command.
- Database migrations are handled by the backend itself: Node.js runs idempotent migrations on startup, and Worker migrates D1 on the first request; the script does not touch the database.

## Quick Start

Place the script in the `scripts/` subdirectory of the deployment root (it can also sit directly in the root; the script walks up to find the project root automatically).

### Linux / Git Bash

```bash
cd /path/to/Momo-Backend
chmod +x scripts/update.sh
./scripts/update.sh --dry-run   # preview the update plan first
./scripts/update.sh
```

### Windows

```powershell
cd C:\path\to\Momo-Backend
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1 -DryRun
powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1
```

## Automatic Deployment Detection

The script inspects project files and running containers to identify Node.js / Worker / Go / Docker; when the candidates are ambiguous, it asks you to choose in the terminal. In non-interactive scenarios or when detection is wrong, specify it explicitly:

```bash
./scripts/update.sh --type nodejs
./scripts/update.sh --type worker --version 1.8.4
./scripts/update.sh --type go --dry-run
./scripts/update.sh --type docker --yes
```

```powershell
.\scripts\update.ps1 -Type nodejs
.\scripts\update.ps1 -Type worker -Version 1.8.4
```

`--version` / `-Version` accepts `1.8.4` or `v1.8.4` and must be an existing Release tag.

## Common Parameters

| Purpose | Linux / Git Bash | Windows |
| --- | --- | --- |
| Specify the deployment type | `--type <nodejs\|worker\|go\|docker>` | `-Type <nodejs\|worker\|go\|docker>` |
| Specify the Release version | `--version <version>` | `-Version <version>` |
| Preview the plan only | `--dry-run` | `-DryRun` |
| Skip confirmation | `-y` / `--yes` | `-Yes` |
| Force China mirrors | `--china` | `-China` |
| Disable mirrors | `--no-mirror` | `-NoMirror` |
| Disable backups | `--no-backup` | `-NoBackup` |
| Number of backups to keep | `--keep <N>` (default 5) | `-Keep <N>` (default 5) |
| Allow overwriting local git changes | `--force` | `-Force` |
| Roll back to the most recent backup | `--rollback` | `-Rollback` |

Other parameters (such as `--from` / `-From` to specify the current version when detection fails, or `--repo` / `-Repo` to override the repository URL) are listed under `--help` / `-Help`.

## China Mirrors

By default the script checks direct GitHub connectivity first: it uses the direct connection when available, and falls back to `https://ghfast.top/` when unavailable or timed out, while using China mirrors for pnpm/npm and Docker.

- `--china` / `-China`: prefer China mirrors.
- `--no-mirror` / `-NoMirror`: disable mirrors and allow direct connections only.
- Override with environment variables: `MOMO_DOWNLOAD_MIRROR`, `MOMO_RELEASE_BASE`, `MOMO_NPM_REGISTRY` (default `https://registry.npmmirror.com`), `MOMO_GHCR_MIRROR` (default `ghcr.nju.edu.cn`), `MOMO_DOCKERHUB_MIRROR` (default `docker.m.daocloud.io`).
- Mirrors only affect the current script process and do not modify global npm / git / Docker configuration.

## Backups and Rollback

Before each update the script backs up by default to `.momo-update/backups/<time>-<type>-<old-version>-to-<new-version>/`, containing overwritten source and configuration, archives such as `public`, and a SQLite database backup; the most recent 5 backups are kept by default (adjustable with `--keep`). `--no-backup` disables backups, but then the script cannot roll back.

```bash
./scripts/update.sh --rollback
```

```powershell
.\scripts\update.ps1 -Rollback
```

Rollback restores overwritten or newly added files, `public/` and the database; for Docker it retags the saved `rollback-<time>` image back to the tag used by compose. Stop the service before restoring SQLite; the script warns you but does not stop the service automatically, and rollback does not restart the service either.

## Manual Steps After Updating

| Deployment | What you still need to run |
| --- | --- |
| Node.js | `pnpm start`, or `pm2 restart momo-backend` / the corresponding systemd restart; startup applies database migrations automatically |
| Worker | `cd worker && pnpm run deploy` |
| Go | Choose restart in `./momo.bash`, or restart the systemd / Windows service |
| Docker | `docker compose up -d` |

## Limitations

- Only published Releases are supported; branches are not.
- The Go Release packages are linux / windows amd64 only; ARM servers must be compiled locally.
- Docker is updated by Release image tag; digest references such as `image: repo@sha256:...` cannot be switched automatically and return an error.
- The first update of a non-git deployment needs to clone the repository cache, which is slower; `--dry-run` also accesses the network but does not modify files.
- A running Go binary on Windows cannot be overwritten; stop the service before replacing it.
- `.momo-update/` is the script state directory; it is already ignored by `.gitignore` and should not be committed.
