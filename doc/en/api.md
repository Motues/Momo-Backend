# API Index and Common Conventions

> This file is the **index and common conventions**; endpoint documentation is split by category under `doc/api/`, and the full documentation index is at [Documentation index](./).

## Common conventions

- Responses uniformly use `{ code, message, data }`: `code: 200` for success, `400` for business errors, `401` for authentication errors.
- A successful login returns `token`; admin endpoints use the request header `Authorization: Bearer <token>`.
- The token lifetime is controlled by `admin_token_ttl_minutes` (default 60 minutes, range 1–43200, no sliding renewal); after a restart, all in-memory tokens are invalidated.
- An invalid or expired token returns `401`: `{"code":401,"message":"Invalid token"}`.
- Security response headers: all responses return `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY`; admin dashboard HTML additionally returns a CSP with the SHA-256 hash of the first-frame inline theme script (`frame-ancestors 'none'`, etc.), and HTML result pages such as email verification / link confirmation / dormant reminder use a narrower CSP. HSTS is configured by an HTTPS reverse proxy or Cloudflare and is not sent by default.
- Request body limit: ordinary `/api/*` and `/admin/*` request bodies are limited to **1 MiB**; the data import endpoints `/admin/data/import/comments` and `/admin/data/import/settings` are widened to **16 MiB**; over-limit requests return `413` + `{"code":413,"message":"Request body too large"}` (chunked requests are also limited).
- Unknown routes: unmatched `/api/*` returns `404` + `{"code":404,"message":"Not found"}`; unmatched `/admin/*` first validates the Bearer token per admin endpoint rules (missing/invalid returns `401 Invalid token`) and then returns the same 404 JSON (only `POST /admin/login` is public). Page routes outside `/api`, `/admin`, and `/health` use the admin dashboard SPA fallback; when dashboard assets are missing it returns `503` + `{"code":503,"message":"Admin panel is not available"}`.

### Pagination parameters

- Public comment list: `page` is clamped to `1–100000` (non-positive/non-numeric fall back to `1`), `limit` is clamped to `1–50` (non-positive/non-numeric fall back to `20`); values above the upper bound are clamped and return an empty page, identically across all three backends.

### Status codes

| Status code | Description and typical scenario |
| --- | --- |
| 200 | Request succeeded |
| 400 | Parameter error: missing required fields, invalid format/length/status value/IP/CIDR, etc. |
| 401 | Unauthorized: missing token or token invalid/expired |
| 403 | Forbidden: source not in the `allow_origin` allowlist, IP/email banned or blacklisted, too many failed logins, comment likes disabled, comments closed for the post (`COMMENTS_CLOSED`) |
| 404 | Not found: the comment does not exist or has not been approved (like endpoint); unmatched `/api/*` and unmatched authenticated `/admin/*` return `Not found` |
| 413 | Request body too large: ordinary `/api` or `/admin` over 1 MiB, or `/admin/data/import/*` over 16 MiB; message `Request body too large` |
| 429 | Too many requests: submission cooldown (default one per same IP every 60 seconds, `admin_email` exempt), public list (default 120 requests/minute), likes (default 30 requests/60 seconds), verification challenge (default 60 requests/minute), verification solution (default 30 requests/minute), email-token / link-confirmation endpoints (shared fixed 30 requests/minute); verification and comment rate limits are tuned via their settings keys, `0` disables the corresponding limit |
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
| [api/admin-settings.md](./api/admin-settings.md) | `GET` / `PUT /admin/settings`, `POST /admin/settings/test-email`, `POST /admin/settings/test-webhook` |
| [api/admin-comments.md](./api/admin-comments.md) | `GET /admin/comments/list`, `PUT /admin/comments/status`, `PUT /admin/comments/edit`, `PUT /admin/comments/post-slug`, `POST /admin/comments/reply`, `GET /admin/posts/closed`, `POST` / `DELETE /admin/posts/close` |
| [api/admin-insights.md](./api/admin-insights.md) | `GET /admin/stats/overview`, `GET /admin/verify/overview`, `GET /admin/verify/records`, `GET /admin/stats/users`, `GET /admin/stats/users/comments` |
| [api/admin-maintenance.md](./api/admin-maintenance.md) | `POST` / `DELETE /admin/links/trust`, `GET /admin/mails`, `GET /admin/webhook/logs`, `POST` / `DELETE /admin/users/blacklist` |
| [api/admin-data.md](./api/admin-data.md) | `GET /admin/data/export/comments`, `GET /admin/data/export/settings`, `POST /admin/data/import/comments`, `POST /admin/data/import/settings` |
