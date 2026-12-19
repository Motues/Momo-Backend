# Health Check

> Category: Public API / Ops probe · Index: [API documentation index](../api.md)

## Health check (GET `/health`)

Used by container `HEALTHCHECK`, docker-compose, or reverse-proxy probes; **no authentication required**; all three backends return the same response and semantics.

- Database available → HTTP `200`: `code: 200`, `message: "ok"`, `data.status: "ok"`, `data.database: "ok"`, plus the runtime fields below.
- Database unavailable → HTTP `503`: `code: 503`, `message: "database unavailable"`, `data.status: "error"`, `data.database: "error"`, also with the runtime fields (keeps traffic away from instances that would only return 500).

Runtime fields (public, contain no sensitive information):

| Field | Values | Description |
| --- | --- | --- |
| `runtime` | `node` / `go` / `worker` | Current backend implementation |
| `container` | `true` / `false` | Whether running in a Docker / Podman container; always `false` on Worker |
| `os` | `linux` / `windows` / `darwin` / `cloudflare` / other | Server operating system; `cloudflare` on Worker |
| `arch` | `amd64` / `arm64` / `386` / `unknown` / other | Server architecture; `unknown` on Worker |

The admin dashboard uses these fields to detect the deployment method and show the corresponding upgrade steps; 503 responses also include them, and older backends missing the fields fall back to manual selection. Worker has no container, but this address can still be configured for external monitoring.
