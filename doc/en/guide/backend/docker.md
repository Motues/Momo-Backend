# Docker Deployment

The official Docker image is built on the Go backend and includes the admin dashboard. It supports linux/amd64 and linux/arm64 and is a good choice when you want to start with a single command.

## Prerequisites

- Docker is installed; the Docker Compose approach also requires the `docker compose` plugin.
- The server can pull images from GHCR (`ghcr.io`) or Docker Hub.

## Deploy with docker compose

Run these commands in your deployment directory:

```bash
curl -fsSLO https://raw.githubusercontent.com/Motues/Momo-Backend/main/docker-compose.yml
docker compose up -d
```

The repository's `docker-compose.yml` does the following:

- uses the `ghcr.io/motues/momo-backend:latest` image;
- maps port `3000:3000`;
- mounts `./data` from the current directory to `/app/data` in the container;
- probes `/health` every 30 seconds and sets `restart: always`.

## Deploy with docker run

GHCR and Docker Hub serve the same image content; use either one. GHCR:

```bash
docker run -d \
  --name momo-backend \
  -p 3000:3000 \
  -v momo-data:/app/data \
  ghcr.io/motues/momo-backend:latest
```

Docker Hub:

```bash
docker run -d \
  --name momo-backend \
  -p 3000:3000 \
  -v momo-data:/app/data \
  motues/momo-backend:latest
```

The image includes a built-in `HEALTHCHECK` that periodically requests `http://127.0.0.1:${PORT:-3000}/health` inside the container, so no separate probe is needed.

## Configuration and Data Persistence

- **Data directory `/app/data`**: stores the SQLite database and must be mounted to a host directory or a named volume. The compose example uses `./data`, while the docker run examples use the named volume `momo-data`; deleting the volume loses comments and admin configuration.
- **Port**: the container listens on `3000` by default and is mapped to the host with `-p`.
- **Configuration directory `/app/config` (optional)**: mount it when you need fixed configuration, for example `-v ./config:/app/config`, and provide `config.yaml` there. `TRUST_PROXY` is controlled by the admin panel by default, so mounting the directory is usually unnecessary; see [Go Deployment](./go.md) for the configuration options and precedence.
- **Environment variables**: use `PORT` and `TRUST_PROXY` when you need to force an override; precedence is environment variables > configuration file > panel settings.

## Upgrading

```bash
docker compose pull
docker compose up -d
```

If you started the container with `docker run`, pull the new image and recreate the container with the same arguments while keeping the original `/app/data` volume mounted. Data volumes are not lost when the image is updated. For more upgrade options, see [Update Guide](../operations/update.md) and [One-Click Update Script](../operations/update-script.md).

## Verification

```bash
curl -i http://localhost:3000/health
```

A 200 response with `data.status` and `data.database` both set to `ok` means the service is healthy; a 503 response usually means SQLite is unavailable.

Then open `http://localhost:3000/admin` (or your actual domain). The default username and password are both `momo`, and you must change them on first login. All system settings are managed in the admin panel.

## Security Headers and HTTPS

The app inside the container sends the unified security headers and CSP; **HSTS is not emitted by the app by default** — configure `Strict-Transport-Security` (for example `max-age=31536000`) at the HTTPS reverse proxy or Cloudflare in front of the container.

## Next Steps

- [Go Deployment](./go.md): run the Go backend without a container and see the full explanation of `PORT` / `TRUST_PROXY`
- [Node.js Deployment](./nodejs.md) · [Cloudflare Worker Deployment](./worker.md)
- [Update Guide](../operations/update.md)
- [System Settings](../../api/admin-settings.md)
- [API Reference](../../api.md)
