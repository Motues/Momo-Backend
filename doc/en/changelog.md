# Changelog (Database and Settings)

> Records each version's impact on the **database schema** and **settings keys**, and whether manual SQL is required when upgrading; versions that only change code and do not touch the database or settings keys are not listed.
> Upgrade steps are in the [Upgrade Guide](./guide/operations/update.md); when adding a version, update the "Version Quick Reference" and `DATABASE_CHANGES` in `dashboard/src/utils/updateGuide.js` together.

## Version Quick Reference

| Version | Database changes | Manual SQL required |
| --- | --- | --- |
| `v1.9.2` | Add composite indexes for the public comment list and verification details; add `WebhookLog` / `ClosedPost` tables | No, self-migration adds tables / indexes on all three backends |
| `v1.9.0` | Add `AdminLoginHistory` table; add `is_pinned` / `is_featured` / `blogger_liked` columns to `Comment` | No, self-migration adds the table / columns on all three backends |
| `v1.8.6` | Add `CommentLike` table | No, self-migration adds the table on all three backends |
| `v1.8.0` | Add `LinkSyncRequest` / `TrustedLink` / `DormantNotice` / `MailLog`; add `source` column to `TrustedLink` | No, self-migration adds tables / columns |
| `v1.6.1` | Add `origin` column to `VerifyRecord` | No, self-migration adds the column |
| `v1.6.0` | Add `VerifyRecord` table | No, self-migration adds the table |
| `v1.4.0` | Add `EmailVerification` table; rename `Setting` table to `Settings` | Node.js must run the migration script |
| `v1.3.0` | Add `Settings` table | No |

> "No manual SQL required" means startup self-migration on all three backends adds the changes; if self-migration fails or your database skipped it, run the SQL for that version manually.

## `v1.9.2` Version

**Database changes**:
- Add composite indexes for the public comment list and verification details: `Comment(post_slug, status, pub_date, id)`, `Comment(parent_id)`, `VerifyRecord(post_slug, created_at)`, `VerifyRecord(ip_address, created_at)`. Self-migration `0011_public_list_indexes` on Node.js / Go and `0012_public_list_indexes` on Worker; all are `CREATE INDEX IF NOT EXISTS`, so no manual SQL is needed.
- Add the `WebhookLog` table (Webhook delivery log, data source for recent deliveries in the panel "Mail Notification Settings → Webhook"): self-migration `0012_webhook_log` on Node.js / Go and `0013_webhook_log` on Worker; `CREATE TABLE IF NOT EXISTS` + indexes, so no manual SQL is needed.
- Add the `ClosedPost` table (posts whose comments were closed manually): self-migration `0013_closed_post` on Node.js / Go and `0014_closed_post` on Worker; `CREATE TABLE IF NOT EXISTS`, so no manual SQL is needed. Automatic closing is derived in real time from `comment_close_after_days` and the first comment time and is not stored.

```sql
CREATE INDEX IF NOT EXISTS idx_comment_post_status_date ON "Comment"("post_slug", "status", "pub_date", "id");
CREATE INDEX IF NOT EXISTS idx_comment_parent ON "Comment"("parent_id");
CREATE INDEX IF NOT EXISTS idx_vr_slug_created ON "VerifyRecord"("post_slug", "created_at");
CREATE INDEX IF NOT EXISTS idx_vr_ip_created ON "VerifyRecord"("ip_address", "created_at");

-- Webhook delivery log: records only real delivery attempts, never the Webhook URL or message body; kept for 30 days by default
CREATE TABLE IF NOT EXISTS "WebhookLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "event" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "status_code" INTEGER,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "created_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wl_created ON "WebhookLog"("created_at");
CREATE INDEX IF NOT EXISTS idx_wl_event ON "WebhookLog"("event");
CREATE INDEX IF NOT EXISTS idx_wl_status ON "WebhookLog"("status");

-- Posts whose comments were closed manually: a match blocks public submissions; automatic closing is derived in real time and not stored
CREATE TABLE IF NOT EXISTS "ClosedPost" (
    "post_slug" TEXT NOT NULL PRIMARY KEY,
    "created_at" TEXT NOT NULL
);
```

- **Upgrade**: replace the code and restart on Node.js / Go; self-migrations `0011_public_list_indexes`, `0012_webhook_log`, and `0013_closed_post` add the changes automatically. On Worker, the first request after deployment triggers `0012_public_list_indexes`, `0013_webhook_log`, and `0014_closed_post`, or run the SQL above in the D1 console (same content is in `worker/schemas/comment.sql`).
- **New settings keys (no SQL required)**: `verify_challenge_rate_limit` (`"60"`, 0 disables), `verify_challenge_rate_window_seconds` (`"60"`), `verify_solution_rate_limit` (`"30"`, 0 disables), `verify_solution_rate_window_seconds` (`"60"`); `comment_close_after_days` (`"0"`, basic group, 0–3650, `0` disables, auto-closes based on the post's first comment time); `webhook_log_retention_days` (`"30"`, email group, 0–3650, `0` = permanent). The `webhook_events` default expands to all 8 events: `new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted`. The system settings export snapshot therefore becomes **86** keys.
- **Other behavior changes**: unified security response headers across all three backends (admin dashboard CSP + verification result page CSP), ordinary request body limit 1 MiB / import endpoints 16 MiB (413 JSON when exceeded), unmatched `/api/*` and authenticated unmatched `/admin/*` return JSON 404, missing dashboard returns 503 JSON; configurable rate limits for `/api/verify/challenge` and `/api/verify/solution`, email-token / link-confirmation endpoints share a fixed 30 requests/minute token bucket; pagination `page` is clamped to 1–100000, the public comment list paginates in SQL, and approved children whose parent is invisible are returned as top-level comments.
- **Webhooks and closed comments**: Webhooks expand to 8 events (actual comment status changes, email-verification auto-approval, successful dormant reminder delivery, mail retry exhaustion, etc.); every actual delivery writes `WebhookLog` (configurable retention), with new `POST /admin/settings/test-webhook` and `GET /admin/webhook/logs`. Failed-email retry queue processing keeps items that are not yet due and fires `mail_retry_exhausted` when an item is exhausted. Add manual post comment close / reopen endpoints (`GET /admin/posts/closed`, `POST` / `DELETE /admin/posts/close`), the `comment_close_after_days` auto-close setting, public submission `403 COMMENTS_CLOSED`, and the public list `comments_closed` field (admin replies are unaffected).
- **Comment import and admin dashboard**: comment import supports temporary parent mapping via `clientKey` / `parentKey` and returns `idMap`; valid rows are written atomically as a whole batch (see [api/admin-data.md](./api/admin-data.md)). The admin dashboard gains a complete English (`en-US`) UI translation while keeping `zh-CN` as the default; it can be switched from the top bar and login page and is persisted in `localStorage.momo_dashboard_locale`.
- **Response shape unification**: Go / Worker nested public comments omit `parentId`, leaves always include `replies: []`, flat mode keeps `parentId` (`null` at top level) and omits `replies`; nullable fields in the admin comment list, user comments, and comment export consistently fall back to empty strings (`url` omitted when empty). The `topCommenters` tie-break in `GET /admin/stats/overview` is unified to latest comment time descending, then `author` / `email` ascending.

## `v1.9.0` Version

**Database changes**:
- Add the `AdminLoginHistory` table (administrator login history, data source for the "Account Security" page): self-migration `0009_admin_login_history` on Node.js / Go and `0010_admin_login_history` on Worker.
- Add `is_pinned` / `is_featured` / `blogger_liked` columns to `Comment` (pinned / featured / blogger-like flags, default 0): self-migration `0010_comment_lifecycle` on Node.js / Go and `0011_comment_lifecycle` on Worker.
All other changes only write to the existing `Settings` table (appearing automatically on first save) with no SQL needed. See [data_table.md](./data_table.md) for fields and semantics, [comment_features.md](./comment_features.md) for lifecycle / count semantics, and [notifications.md](./notifications.md) for notifications / Webhooks.

```sql
-- Administrator login history: created_at is Unix milliseconds; success / failure / block attempts are all written
CREATE TABLE IF NOT EXISTS "AdminLoginHistory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "created_at" INTEGER NOT NULL,
    "username" TEXT NOT NULL DEFAULT '',
    "ip" TEXT NOT NULL DEFAULT '',
    "user_agent" TEXT NOT NULL DEFAULT '',
    "success" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_alh_created ON "AdminLoginHistory"("created_at");

-- Comment lifecycle and blogger-like flags: run each column statement on existing databases; default 0
ALTER TABLE "Comment" ADD COLUMN "is_pinned" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Comment" ADD COLUMN "is_featured" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Comment" ADD COLUMN "blogger_liked" INTEGER NOT NULL DEFAULT 0;
```

- **Upgrade**: replace the code and restart on Node.js / Go; self-migrations `0009_admin_login_history` and `0010_comment_lifecycle` add the table / columns automatically. On Worker, the first request after deployment triggers `0010_admin_login_history` and `0011_comment_lifecycle`, or run the SQL above in the D1 console (same content is in `worker/schemas/comment.sql`).
- **Compatibility**: all changes are purely additive tables / columns, so existing databases keep working. The three lifecycle switches default to `"false"` (fail-closed); while off, the public list hides the corresponding markers and existing comment data is unaffected.
- **New settings keys (no SQL required)**:
  - Comment lifecycle: `comment_pin_enabled`, `comment_featured_enabled`, `blogger_like_enabled` (all default to `"false"`, fail-closed).
  - Configurable rate limits and login protection: `comment_cooldown_seconds` (`"60"`, `0` disables the cooldown), `comment_list_rate_limit` (`"120"`), `comment_list_rate_window_seconds` (`"60"`), `comment_like_rate_limit` (`"30"`), `comment_like_rate_window_seconds` (`"60"`), `login_attempt_limit` (`"5"`), `login_lockout_minutes` (`"30"`), `login_attempt_window_minutes` (`"10"`).
  - Notifications and Webhooks: `email_notify_new_comment` (`"true"`), `email_notify_reply` (`"true"`), `webhook_url` (`""`, empty disables), `webhook_type` (`"auto"`), `webhook_events` (`"new_comment,pending_comment,verify_failed,mail_failed"`).
  - Third-party human verification: `comment_verify_provider` (`"pow"`, values `pow` / `turnstile` / `hcaptcha` / `cap`), `comment_verify_turnstile_site_key`, `comment_verify_turnstile_secret_key`, `comment_verify_hcaptcha_site_key`, `comment_verify_hcaptcha_secret_key`, `comment_verify_cap_instance_url`, `comment_verify_cap_site_key`, `comment_verify_cap_secret_key`, `comment_verify_cap_widget_url` (all default to an empty string; the three Secret Keys are sensitive fields and are blanked in exports while listed in `sensitiveOmitted`).
  - Unset keys on old databases read as defaults; in third-party mode, `VerifyRecord.difficulty` is recorded as NULL and all other field semantics are unchanged. The system settings export snapshot therefore becomes **80** keys; contracts: [api/public-verify.md](./api/public-verify.md), [api/admin-settings.md](./api/admin-settings.md), and [notifications.md](./notifications.md).

## `v1.8.6` Version

**Database changes**: add the `CommentLike` table (comment likes); all other changes only write to the existing `Settings` table (appearing automatically on first save), with no SQL needed. See [data_table.md](./data_table.md) for fields and semantics, and [comment_features.md](./comment_features.md) for like / sort semantics.

```sql
-- Comment likes: identity is sha256(raw client IP); no plaintext IP is stored; one row per visitor per comment
CREATE TABLE IF NOT EXISTS "CommentLike" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "comment_id" INTEGER NOT NULL,
    "visitor_hash" TEXT NOT NULL,   -- sha256_hex(raw client IP)
    "created_at" INTEGER NOT NULL   -- Unix milliseconds (same unit as Comment.pub_date)
);
-- The unique index also enforces idempotent likes (INSERT OR IGNORE / ON CONFLICT DO NOTHING)
CREATE UNIQUE INDEX IF NOT EXISTS idx_cl_comment_visitor ON "CommentLike"("comment_id", "visitor_hash");
CREATE INDEX IF NOT EXISTS idx_cl_comment ON "CommentLike"("comment_id");
```

- **Upgrade**: replace the code and restart on Node.js / Go; self-migration `0008_comment_like` adds the table automatically. On Worker, the first request after deployment triggers `0009_comment_like`, or run the SQL above in the D1 console (same content is in `worker/schemas/comment.sql`).
- **Compatibility**: purely additive table; `comment_likes_enabled` defaults to `"false"`, and no rows are written while likes are off. A missing table only affects the like endpoints and `likeCount` / `liked`; browsing, posting, and moderating comments are unaffected.
- **New settings keys (no SQL required)**: `comment_likes_enabled` (default `"false"`, fail-closed), `comment_sort_order` (default `"oldest"`, `hottest` added in this version), `comment_sort_switchable` (default `"true"`, fail-open), `comment_sort_options` (default `"newest,oldest"`), `admin_token_ttl_minutes` (default `"60"`, panel-adjustable 1–43200). Unset keys on old databases read as defaults, so upgrading neither enables likes nor changes the default sort order; the export snapshot becomes **55** keys.

## `v1.8.0` Version

**Database changes**: add four tables `LinkSyncRequest` / `TrustedLink` / `DormantNotice` / `MailLog` and add the `source` column to `TrustedLink`. See [data_table.md](./data_table.md) for fields and semantics, and [link_security.md](./link_security.md) for link security semantics.

```sql
-- Bulk historical-link update: email is the identity after normalization (trim + lowercase)
CREATE TABLE IF NOT EXISTS LinkSyncRequest (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    new_url TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,              -- ISO 8601 UTC, 24 hours
    confirmed INTEGER NOT NULL DEFAULT 0,  -- 0/1, single use
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lsr_email ON LinkSyncRequest(email);
CREATE INDEX IF NOT EXISTS idx_lsr_token ON LinkSyncRequest(token);

-- Manual approval for a dormant link (valid for link_dormant_days days from confirmation)
CREATE TABLE IF NOT EXISTS TrustedLink (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    url TEXT NOT NULL,                     -- Passes sanitizeUrl; matches only when exactly equal to the comment url
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'admin'   -- admin = confirmed by an administrator; self = confirmed by the owner from the reminder page
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tl_email_url ON TrustedLink(email, url);
CREATE INDEX IF NOT EXISTS idx_tl_email ON TrustedLink(email);

-- Reminder state machine: only one row per (email, url); repeated reminders refresh the token and increment notify_count
CREATE TABLE IF NOT EXISTS DormantNotice (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    url TEXT NOT NULL,
    last_comment_at INTEGER NOT NULL,      -- Anchor: millisecond timestamp of the email's last comment
    token TEXT NOT NULL UNIQUE,            -- Reminder page token; invalidated after confirmation or link update
    expires_at TEXT NOT NULL,
    notified_at TEXT NOT NULL,
    notify_count INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dn_email_url ON DormantNotice(email, url);
CREATE INDEX IF NOT EXISTS idx_dn_token ON DormantNotice(token);
CREATE INDEX IF NOT EXISTS idx_dn_email ON DormantNotice(email);

-- Outgoing mail log: records only real send attempts, kept for 30 days by default
CREATE TABLE IF NOT EXISTS MailLog (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,                    -- verify / link_sync / dormant_notice / comment_notify / reply_notify / test
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL,                  -- sent / failed
    error TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ml_created ON MailLog(created_at);
CREATE INDEX IF NOT EXISTS idx_ml_status ON MailLog(status);
```

- **Upgrade**: replace the code and restart on Node.js / Go; self-migration adds tables / columns automatically. On Worker, the first request after deployment triggers self-migration, or paste the SQL above into the D1 console (same content is in `worker/schemas/comment.sql`).
- **Column for old databases**: if the database already has a `TrustedLink` table created during 1.8.0 development (without the `source` column), run `ALTER TABLE TrustedLink ADD COLUMN source TEXT NOT NULL DEFAULT 'admin';`.
- **Compatibility**: all changes are purely additive; skipping the upgrade does not break anything. A missing `MailLog` only means the "Mail Management" panel has no data; a missing `DormantNotice` only means dormant reminder emails are not sent, while dormancy detection itself is unchanged.
- **New settings keys (no SQL required)**: `link_dormant_notice_enabled` (default `"false"`, sends a reminder email when a link enters dormancy; at runtime it also requires `link_security_enabled="true"`, a non-empty `verify_base_url`, and working SMTP — it no longer depends on `email_verify_enabled`) and `mail_log_retention_days` (default `"30"`, `0` = permanent, max 3650). Unset keys on old databases read as defaults, so upgrading neither suddenly sends reminders to historical commenters nor changes log retention compared with older versions.

## `v1.6.1` Version

**Database changes**: add the `origin` column to `VerifyRecord` (a source-domain binding record and the data source for the "Origin Domain" column on the admin panel "Verification Records" page); all other changes only write to the existing `Settings` table, with no SQL needed.

```sql
-- Source-domain binding: records which domain this verification (including rejected requests) came from
-- New databases get this column from the schema DDL; existing databases only need the statement below
ALTER TABLE "VerifyRecord" ADD COLUMN "origin" TEXT;
```

- **Upgrade**: replace the code and restart on Node.js / Go; self-migration `0002_verify_record_origin` adds the column automatically (new databases already get the column from the schema DDL, and the migration is skipped as already applied). On Worker, self-migration adds the column after deployment, or run the SQL above manually in the D1 console.
- **Notes**: the column records the source domain (requests rejected by domain validation are also recorded) and, like IP, is subject to the `comment_verify_retention_days` retention period.

## `v1.6.0` Version

**Database changes**: add the `VerifyRecord` table (invisible verification records, also the data source for the admin panel "Verification Records" page); all other human-verification changes only write to the existing `Settings` table, with no SQL needed.

```sql
-- Verification records: at most three per verification (challenge / pass / fail), joined by challenge_id
CREATE TABLE IF NOT EXISTS VerifyRecord (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,   -- Event time, Unix milliseconds
    event TEXT NOT NULL,           -- challenge issued / pass / fail
    reason TEXT,                   -- Failure reason, NULL otherwise
    elapsed_ms INTEGER,            -- Solve duration reported by the client
    difficulty INTEGER,            -- Effective total expected hash work
    challenge_id TEXT,             -- Challenge cid, joins events from one verification
    post_slug TEXT,
    ip_address TEXT,
    country TEXT,                  -- Only populated on Cloudflare Worker deployments
    network TEXT,                  -- Only populated on Cloudflare Worker deployments
    asn INTEGER                    -- Only populated on Cloudflare Worker deployments
);
CREATE INDEX IF NOT EXISTS idx_vr_created ON VerifyRecord(created_at);
CREATE INDEX IF NOT EXISTS idx_vr_event ON VerifyRecord(event);
CREATE INDEX IF NOT EXISTS idx_vr_cid ON VerifyRecord(challenge_id);
```

- **Upgrade**: replace the code and restart on Node.js / Go; table creation runs as `CREATE TABLE IF NOT EXISTS` at startup. On Worker, self-migration `0002_verify_record_table` adds the table, or run the SQL above manually in the D1 console.
- **Compatibility**: legacy `comment_verify_difficulty` values are migrated automatically on read (≤26 is treated as the v1 leading-zero-bits count and converted as `2^value`, capped at 2^20), with no manual configuration change needed. Package version 1.6.0 and protocol version v2 are independent; verification now has two layers (HashWX + Instrumentation, with the second layer off by default).
- **Notes**: the table records visitor IP (visible only in the admin panel), is kept for **30** days by default, and expired records are cleaned up automatically by all three backends; under "System Settings → Security Settings → Human Verification" you can adjust the retention days (`0` = permanent) or disable challenge-issuance logging. No records are produced while `comment_verify_enabled` is off.

## `v1.4.0` Version

**Node.js refactor**: migrated from Koa + Prisma to Hono + Drizzle ORM; the former Prisma model `Setting` (table `Setting`) is renamed to table `Settings`, so run the following command before upgrading:

```bash
node scripts/migrate-settings-table.js
```

**Added email verification**: add the `EmailVerification` table:

```sql
CREATE TABLE IF NOT EXISTS EmailVerification (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    post_slug TEXT,
    post_title TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    verified_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ev_email ON EmailVerification(email);
CREATE INDEX IF NOT EXISTS idx_ev_token ON EmailVerification(token);
```

## `v1.3.0` Version

Add the `Settings` table:

```sql
CREATE TABLE IF NOT EXISTS Settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
);
```
