# Admin API · Maintenance

> Category: Admin API / Maintenance · Index: [API documentation index](../api.md)
> All endpoints require `Authorization: Bearer <token>`; authentication failure returns 401.

## Manually trust a dormant link (POST `/admin/links/trust`)

> After an admin confirms a dormant link is safe, it is no longer treated as dormant for `link_dormant_days` days (automatically restored on expiry, evaluated in real time). The unit is "email + URL"; a new link requires a new confirmation. See [link_security.md](../link_security.md) sections 2.4 / 2.6.

**Request body**: `email`, `url`. `email` is trimmed and lowercased; `url` goes through `sanitizeUrl` (http/https/mailto/relative paths only); if either is empty (including blocked URLs), returns `400 email and url are required`; idempotent — confirming the same `(email, url)` only refreshes `expires_at`.

**Success**: `200 Link trusted successfully`, `data: { email, url, expiresAt, days }` (`days` is the effective dormancy period in days).

## Revoke manual trust (DELETE `/admin/links/trust`)

**Query parameters**: `email`, `url` (required; missing returns `400 email and url are required`). **Success**: existing record `200 Link trust revoked`, `data: { email, url, revoked: true }`; not trusted `200 Link is not trusted`, `data: { email, url, revoked: false }`.

## Mail management (GET `/admin/mails`)

> The outbound mail log records only mails that were actually attempted (skips caused by unconfigured SMTP or `email_enabled = "false"` are not recorded); both successes and failures are logged. Retention days are controlled by `mail_log_retention_days` (default 30 days, `0` = permanent, max 3650); expired rows are pruned on write; see [mail.md](../mail.md) section 6.

**Query parameters**: `page` (default 1), `pageSize` (default 20, max 100), `status` (`all` (default) / `sent` / `failed`), `type` (`all` (default) / `verify` / `link_sync` / `dormant_notice` / `comment_notify` / `reply_notify` / `test`), `search` (case-insensitive match on recipient or subject); unknown values are not filtered.

**Success**: `200 Mails fetched successfully`, `data`: `list[]` (`id`, `type`, `recipient`, `subject`, `status`, `error`, `createdAt`), `total`, `page`, `pageSize`, `retentionDays`; sorted by `created_at DESC, id DESC`, `error` is an empty string when absent, and only records within the retention window are returned (`retentionDays = 0` returns all history).

## Webhook delivery log (GET `/admin/webhook/logs`)

> Every actual Webhook delivery attempt is written to `WebhookLog` (when `webhook_url` is unconfigured or the event is unsubscribed, nothing is sent or recorded); only delivery metadata is stored — the **Webhook URL and message body are not stored**. Retention days are controlled by `webhook_log_retention_days` (default 30 days, `0` = permanent, max 3650); expired rows are pruned on write; see [notifications.md](../notifications.md) section 5.

**Query parameters**: `page` (default 1), `pageSize` (default 20, max 100), `status` (`all` (default) / `sent` / `failed`), `event` (`all` (default) or the 8 event names + `test`), `search` (case-insensitive match on event name or error message); unknown values are not filtered.

**Success**: `200 Webhook logs fetched`, `data`: `list[]` (`id`, `event`, `type`, `status`, `statusCode`, `durationMs`, `error`, `createdAt`), `total`, `page`, `pageSize`, `retentionDays`; sorted by `created_at DESC, id DESC`; `error` is an empty string when absent, `statusCode` is `null` when absent, and only records within the retention window are returned (`retentionDays = 0` returns all history).

## Add user to blacklist (POST `/admin/users/blacklist`)

> Writes the email into `email_blacklist` (case-insensitive); once added, the email cannot submit comments. **Request body**: `{ "email": "spam@example.com" }`; missing email returns `400 email is required`.

**Success**: newly added `200 User added to blacklist`; already blacklisted `200 User is already in blacklist`; `data: { email, blacklisted: true }`.

## Remove user from blacklist (DELETE `/admin/users/blacklist`)

**Query parameters**: `email` (required; missing returns `400 email is required`). **Success**: removed `200 User removed from blacklist`; not blacklisted `200 User is not in blacklist`; `data: { email, blacklisted: false }`.
