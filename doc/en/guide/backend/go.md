# Go Deployment

The Go build is a single binary that reads and writes local SQLite directly. It requires no additional runtime and works well on Linux and Windows servers.

For Docker deployment, see [Docker Deployment](./docker.md).

## Prerequisites

- A Linux or Windows (amd64) server.
- No Go runtime is required; Go 1.25 is only needed if you build from source.
- If you deploy behind a reverse proxy such as Nginx or Cloudflare, enable client IP identification; see "Configuration".

## Download and Start

Download the archive for your platform from [Release](https://github.com/Motues/Momo-Backend/releases/latest):

- **Linux**: `go-linux-amd64.tar.gz`
- **Windows**: `go-windows-amd64.zip`

Linux example (extract to a separate directory and start from there):

```bash
mkdir momo-backend && cd momo-backend
wget https://github.com/Motues/Momo-Backend/releases/latest/download/go-linux-amd64.tar.gz
tar -xzf go-linux-amd64.tar.gz
chmod +x momo.bash
./momo.bash
```

`momo.bash` provides a menu to start, stop, restart, check status, and view live logs. It looks for the binary `momo-backend-linux-amd64` in the current directory, so keep the script, the binary, and `public/` in the same directory. You can also run the binary directly without the script:

```bash
./momo-backend-linux-amd64
```

On Windows, extract `go-windows-amd64.zip` and run `momo-backend-windows-amd64.exe`.

On first start, the service automatically creates `./config/config.yaml` and `./data/` in the current directory. Configuration, database, and static files are all resolved relative to the working directory at startup, so always start the service from the same deployment directory.

## Configuration

The `./config/config.yaml` file generated on first start contains only:

```yaml
PORT: 3000
```

When needed, add `TRUST_PROXY: true` to the file (or use the environment variable of the same name) to force an explicit value.

- `PORT`: listening port, default 3000.
- `TRUST_PROXY`: whether to trust client IP headers sent by a reverse proxy (`CF-Connecting-IP` / `X-Real-IP` / `X-Forwarded-For`). **Controlled by the admin panel by default** (System Settings → Security Settings → Client IP Identification), so it does not need to be written to the configuration file; fill in the configuration file or environment variable only when you need to force a value (for example, in immutable deployments). Precedence is environment variables > configuration file > panel settings. Enable it when deployed behind Nginx / Cloudflare.

Restart the service after changing the configuration. For other settings and details, see [System Settings](../../api/admin-settings.md).

## Data, Logs, and Static Files

- `./data/data.db`: SQLite database; keep it when upgrading.
- `./config/config.yaml`: service configuration; keep it when upgrading.
- `./public/`: admin dashboard static files; can be replaced separately during updates.
- Logs: the program writes to stdout/stderr; when started with `momo.bash`, logs are written to `momo.log` in the current directory, and the process ID is recorded in `momo.pid`.

## Verification

```bash
curl -i http://localhost:3000/health
# 200 {"code":200,"message":"ok","data":{"status":"ok","database":"ok","runtime":"go","container":false,"os":"linux","arch":"amd64"}}
```

A 503 response means the process is still running but SQLite is unavailable. Then open `http://localhost:3000/admin` (or your actual domain). The default username and password are both `momo`, and you must change them on first login. All system settings are managed in the admin panel.

## Security Headers and HTTPS

The app sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY` on all responses, plus CSP on the admin dashboard HTML and verification result pages. **HSTS is not emitted by the app by default** (to avoid locking browsers during local HTTP debugging): configure `Strict-Transport-Security` (for example `max-age=31536000`) at your HTTPS reverse proxy (Nginx / Caddy, etc.) or Cloudflare.

## Other Options

- **Build from source**: after installing Go 1.25, enter `go/` and run `go mod download && go build -o ./build/momo-backend main.go`.
- **Migrate from Node.js**: stop the Node.js service and back up the database, copy the original SQLite file to `./data/data.db`, and then start the Go build as described on this page.
- **Upgrade**: replace the binary and `public/`, and keep `config/` and `data/`; see [Update Guide](../operations/update.md) and [One-Click Update Script](../operations/update-script.md) for details.

## Next Steps

- [Docker Deployment](./docker.md)
- [Node.js Deployment](./nodejs.md) · [Cloudflare Worker Deployment](./worker.md)
- [Update Guide](../operations/update.md)
- [System Settings](../../api/admin-settings.md)
- [API Reference](../../api.md)
