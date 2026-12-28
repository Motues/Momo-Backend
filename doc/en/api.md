# API Index and Common Conventions

> This file is the **index and common conventions**; endpoint documentation is split by category under `doc/api/`, and the full documentation index is at [Documentation index](./).

## Common conventions

- Responses uniformly use `{ code, message, data }`: `code: 200` for success, `400` for business errors, `401` for authentication errors.
- A successful login returns `token`; admin endpoints use the request header `Authorization: Bearer <token>`.
- The token lifetime is controlled by `admin_token_ttl_minutes` (default 60 minutes, range 1–43200, no sliding renewal); after a restart, all in-memory tokens are invalidated.
- An invalid or expired token returns `401`: `{"code":401,"message":"Invalid token"}`.

### Status codes

| Status code | Description and typical scenario |
| --- | --- |
| 200 | Request succeeded |
| 400 | Parameter error: missing required fields, invalid format/length/status value/IP/CIDR, etc. |
| 401 | Unauthorized: missing token or token invalid/expired |
| 403 | Forbidden: source not in the `allow_origin` allowlist, IP/email banned or blacklisted, too many failed logins, comment likes disabled |
| 404 | Not found: the comment does not exist or has not been approved (like endpoint) |
| 429 | Too many requests: submission cooldown (default one per same IP every 60 seconds, `admin_email` exempt), public list (default 120 requests/minute), likes (default 30 requests/60 seconds); tuned via `comment_cooldown_seconds` / `comment_list_rate_*` / `comment_like_rate_*`, `0` disables the corresponding limit |
| 500 | Internal server error: uncaught exceptions, database errors, etc. |
| 503 | Service unavailable: `GET /health` found the database unavailable |

## Documentation map

### Public API (no authentication required)

| File | Endpoints |
| --- | --- |
| [api/health.md](./api/health.md) | `GET /health` (container probe, includes database probe) |
| [api/public-comments.md](./api/public-comments.md) | `POST /api/comments`, `GET /api/comments`, `GET /api/comments/count`, `GET /api/comments/unsubscribe`, `POST` / `DELETE /api/comments/:id/like` |
| [api/public-verify.md](./api/public-verify.md) | `GET /api/verify-email/verify`, `POST /api/verify/challenge`, `POST /api/verify/solution` (protocol v2) |
| [api/public-links.md](./api/public-links.md) | `GET /api/link-sync/confirm`, `GET /api/link-dormant/notice`, `POST /api/link-dormant/confirm`, `POST /api/link-dormant/update` |

### Admin API (`Authorization: Bearer <token>`)

| File | Endpoints |
| --- | --- |
| [api/admin-auth.md](./api/admin-auth.md) | `POST /admin/login`, `PUT /admin/password`, `GET /admin/security/sessions`, `POST /admin/security/sessions/revoke-all`, `POST /admin/logout` |
| [api/admin-settings.md](./api/admin-settings.md) | `GET` / `PUT /admin/settings`, `POST /admin/settings/test-email` |
| [api/admin-comments.md](./api/admin-comments.md) | `GET /admin/comments/list`, `PUT /admin/comments/status`, `PUT /admin/comments/edit`, `PUT /admin/comments/post-slug`, `POST /admin/comments/reply` |
| [api/admin-insights.md](./api/admin-insights.md) | `GET /admin/stats/overview`, `GET /admin/verify/overview`, `GET /admin/verify/records`, `GET /admin/stats/users`, `GET /admin/stats/users/comments` |
| [api/admin-maintenance.md](./api/admin-maintenance.md) | `POST` / `DELETE /admin/links/trust`, `GET /admin/mails`, `POST` / `DELETE /admin/users/blacklist` |
| [api/admin-data.md](./api/admin-data.md) | `GET /admin/data/export/comments`, `GET /admin/data/export/settings`, `POST /admin/data/import/comments`, `POST /admin/data/import/settings` |
