# Admin API · Authentication

> Category: Admin API / Login & credentials · Index: [API documentation index](../api.md)
> Every endpoint except login requires `Authorization: Bearer <token>`.

## Login (POST `/admin/login`)

**Request body**: `name`, `password` (must be strings, otherwise `400 name and password must be strings`); default credentials `momo`/`momo`.

**Success**: `200`: `code: 200`, `message: Login successful`, `token: <token>`, `needChangePassword` (`true` = default credentials); token lifetime is controlled by `admin_token_ttl_minutes` (default 60, 1–43200).

**Failures**: `401 Invalid username or password`; too many failures return `403 IP is blocked due to multiple failed login attempts`.

## Change admin credentials (PUT `/admin/password`)

**Request body** (revokes all issued tokens on success): `old_name`, `old_password`, `new_name` (required), `new_password` (optional/empty: only changes the username and keeps the password; does not reset the hash or validate length).
- `new_password` must be at least 8 characters and must not equal `momo`, the old username, or the new username (checked before length).
- returns `400` when `new_name` equals `old_name` and no new password is provided.

**Success**: `200 Admin credentials updated successfully. Please login again.`
**Failures**: `400` `old_name, old_password, new_name, new_password are required` / `New password must not be the default password or the username` / `New password must be at least 8 characters`; `401 Current credentials are incorrect`.

## Current sessions and login history (GET `/admin/security/sessions`)

**Success**: `200 Sessions fetched`, `data`: `sessions[]` (active sessions without token plaintext: `id`/`current`/`ip`/`userAgent`/`user`/`createdAt`/`expiresAt`), `history[]` (latest 50: `time`/`username`/`ip`/`userAgent`/`success`/`reason`).

> Failed/blocked attempts are also recorded in history (`success: false`, `reason`: `invalid_credentials` / `ip_blocked`); Node/Go sessions are lost on restart, login history is persisted.

## Revoke all sessions (POST `/admin/security/sessions/revoke-all`)

> Revokes all issued tokens (including the current session); the caller should clear its local token and log in again; `200 All sessions revoked`.

## Logout (POST `/admin/logout`)

> Revokes the current token (a password change revokes all); `200 Logged out`; invalid token `401 Invalid token`.
