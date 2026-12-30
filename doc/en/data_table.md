# Database Design (SQLite)
> All three backends (Node / Go / Worker) share the same table names, fields, and indexes; SQL table names are quoted PascalCase (only `Settings` is plural).
> Time conventions: `Comment.pub_date`, `CommentLike.created_at`, and `VerifyRecord.created_at` are **Unix millisecond integers**; all other `expires_at` / `created_at` / `notified_at` columns are ISO 8601 text. `pubDate` in API responses is always an ISO 8601 UTC string.
## Table: `Comment`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `pub_date` | INTEGER | NOT NULL DEFAULT `(CAST(strftime('%s','now') AS INTEGER) * 1000)` | Creation time (Unix millisecond integer) |
| `post_slug` | TEXT | NOT NULL | Unique post identifier (e.g. `/posts/hello-world`) |
| `author` | TEXT | NOT NULL | Nickname |
| `email` | TEXT | NOT NULL | Email address, used to generate the avatar (see `doc/avatar.md`); never exposed publicly |
| `url` | TEXT | — | Personal website, nullable |
| `ip_address` | TEXT | — | Client IP recorded for anti-spam |
| `device` | TEXT | — | Device information |
| `os` | TEXT | — | Operating system |
| `browser` | TEXT | — | Browser |
| `user_agent` | TEXT | — | Raw User-Agent |
| `content_text` | TEXT | NOT NULL | Comment content (plain text) |
| `content_html` | TEXT | NOT NULL | Comment content (HTML) |
| `parent_id` | INTEGER | REFERENCES `Comment`(`id`) ON DELETE SET NULL | ID of the parent comment (NULL means top-level) |
| `status` | TEXT | DEFAULT 'pending' | `pending` / `approved` / `rejected` / `deleted` |
| `is_pinned` | INTEGER | NOT NULL DEFAULT 0 | Administrator pinned flag (the public list prioritizes pinned comments only when `comment_pin_enabled="true"`) |
| `is_featured` | INTEGER | NOT NULL DEFAULT 0 | Administrator featured flag |
| `blogger_liked` | INTEGER | NOT NULL DEFAULT 0 | Administrator/blogger like flag |

- **Indexes**: `idx_post_slug` (`post_slug`) for querying by post; `idx_status` (`status`) for filtering by status.
- **Foreign key**: `parent_id` references its own `id` with `ON DELETE SET NULL` (when a parent comment is deleted, child comments become top-level).
- **Notes**: `status` defaults to `'pending'` on all three backends; application writes always set `status` explicitly, and changing the column default in an existing database requires rebuilding the table (see `doc/migrations/0002_status_default_pending.sql`). On startup, self-migration on all three backends normalizes historical ISO-string `pub_date` values to milliseconds (see `doc/migrations/README.md`).
## Table: `CommentLike`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `comment_id` | INTEGER | NOT NULL | ID of the liked comment |
| `visitor_hash` | TEXT | NOT NULL | Visitor identity `sha256_hex(raw client IP)`, hash only |
| `created_at` | INTEGER | NOT NULL | Like time (Unix millisecond integer) |

- **Indexes**: `idx_cl_comment_visitor(comment_id, visitor_hash)` is a unique index and the anchor for like / unlike idempotency; `idx_cl_comment(comment_id)` aggregates like counts per comment.
- **Writes**: likes use `INSERT OR IGNORE` (Worker uses `ON CONFLICT DO NOTHING`); a duplicate like neither inserts a row nor refreshes `created_at`, and unliking a missing row (0 rows deleted) still counts as success. Deleting / rejecting a comment does **not** cascade-delete like rows; counts only query `approved` comments (see `doc/comment_features.md` section 4).
- **Migration**: new databases create the table directly from the schema DDL (`IF NOT EXISTS`); old databases are upgraded by startup self-migration: `0008_comment_like` on Node / Go and `0009_comment_like` on Worker.
## Table: `Settings`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `key` | TEXT | PRIMARY KEY | Setting name |
| `value` | TEXT | NOT NULL | Setting value (always a string) |
| `updated_at` | TEXT/DATETIME | NOT NULL DEFAULT `datetime('now')` | Last update time |

### Common Settings Keys
| Key | Description and default / constraints |
|-----|------|
| `site_name` | Site name |
| `verify_base_url` | API URL (public root address); links in email verification / link sync / dormant reminder emails are built from it; an empty string means unset |
| `email_verify_enabled` | Email verification switch, default `"false"`; enabling requires a non-empty `verify_base_url` |
| `admin_email` | Administrator email (legacy key: falls back to a single-element list when `admin_emails` is empty) |
| `admin_emails` | Administrator email JSON array, at most 10; trim + lowercase + deduplicate; everyone in the list counts as a blogger (see `doc/admin_emails.md`) |
| `notify_email` | Notification recipient email; must match `admin_emails`; if unset or not in the list, falls back to the first entry |
| `link_security_enabled` | Link security review master switch, default `"false"`; fail-closed, only `"true"` enables it |
| `link_dormant_days` | Dormancy threshold in days, integer 1–3650, default `"30"` (see `doc/link_security.md`) |
| `link_sync_enabled` | Bulk historical-link update switch, default `"false"`; also requires a non-empty `verify_base_url` |
| `link_dormant_notice_enabled` | Dormant reminder email switch, default `"false"`; also requires `link_security_enabled="true"` and a non-empty `verify_base_url` |
| `admin_name` | Administrator username |
| `admin_token_ttl_minutes` | Admin login token lifetime in minutes, default `"60"`, accepts only integers 1–43200; dirty values fall back to 60 on read and out-of-range values are clamped |
| `admin_password` | Administrator password (bcrypt hash) |
| `smtp_host` | SMTP server address |
| `smtp_port` | SMTP port |
| `email_user` | Email username |
| `email_password` | Email password |
| `email_secure` | Whether to use SSL/TLS encryption |
| `email_enabled` | Whether email notifications are enabled |
| `mail_log_retention_days` | Mail log retention in days, default `"30"`; only integers 0–3650 accepted, `"0"` keeps logs forever |
| `webhook_log_retention_days` | Webhook delivery log retention in days, default `"30"`; only integers 0–3650 accepted, `"0"` keeps logs forever |
| `webhook_events` | Webhook event subscription (comma-separated), default all 8: `new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted`; only these tokens allowed, writes normalized to the fixed order |
| `reply_template` | Reply notification email template |
| `notification_template` | New comment notification email template |
| `comment_auto_approve` | Whether comments are approved automatically |
| `comment_likes_enabled` | Comment likes master switch, default `"false"`; fail-closed; when off, like endpoints return 403 and the list omits `likeCount` / `liked` |
| `comment_sort_order` | Default sort order, default `"oldest"`; values `oldest` / `newest`, unknown values fall back to `oldest`; replies are always sorted chronologically ascending |
| `comment_sort_switchable` | Whether visitors can switch the sort order, default `"true"`; fail-open, only an explicit `"false"` disables it |
| `comment_close_after_days` | Days after which comments on a post close automatically, default `"0"` (disabled); only integers 0–3650; closes once the first comment (any status) time + N days ≤ now, and posts without comments never auto-close; manual closing uses `ClosedPost` |
| `comment_spam_keywords` | Spam keyword JSON array, case-insensitive; a match in content, nickname, or URL marks the comment as spam |
| `comment_spam_max_links` | Maximum link count, default `"0"` (unlimited; 3 recommended); links in content + personal website over the limit mark the comment as spam |
| `comment_spam_min_length` | Minimum content length in characters, default `"0"` (unlimited; 5 recommended), counted in **Unicode code points** |
| `comment_spam_duplicate_window` | Duplicate-content detection window in minutes, default `"0"` (disabled; 10 recommended); identical content from the same IP within the window is marked as spam |
| `allow_origin` | Origin allowlist: used for CORS and server-side write validation (`Origin` / `Referer` / `post_url` must match, otherwise 403); empty = no cross-origin access and no origin validation; `*` = any origin |
| `ip_blacklist` | IP blacklist (JSON array) |
| `email_blacklist` | Email blacklist (JSON array) |
| `blogger_badge_enabled` | Whether the blogger badge is enabled |
| `blogger_badge_text` | Blogger badge label text |
| `placeholder_name` | Nickname input placeholder |
| `placeholder_email` | Email input placeholder |
| `placeholder_content` | Comment content input placeholder |
| `placeholder_url` | Website input placeholder |
| `admin_comment_key` | Administrator comment key (sensitive field) |
| `admin_comment_key_enabled` | Whether the administrator comment key is enabled |
| `comment_verify_enabled` | Invisible verification (human verification) switch, off by default |
| `comment_verify_difficulty` | Total hash work a visitor must complete, valid range 1000–1000000000, default 1000000; split evenly across 4 sub-challenges. v1 compatibility: values ≤26 are migrated as `2^value` (capped at 2^20); `"0"` / negative / non-numeric values fall back to the default |
| `comment_verify_secret` | Invisible verification signing secret, generated automatically on first enable (sensitive field, never readable or writable through the API) |
| `comment_verify_instr_enabled` | Whether the second-layer environment challenge (Instrumentation) is enabled, off by default |
| `comment_verify_block_automated` | Whether to reject directly when the second layer matches automated traits, off by default (log only) |
| `comment_verify_provider` | Verification method: `pow` (default) / `turnstile` / `hcaptcha` / `cap`; an empty string normalizes and dirty values fall back to `pow`; in third-party modes the difficulty and second-layer switch have no effect |
| `comment_verify_turnstile_site_key` | Turnstile Site Key, empty string by default; required together with the secret when Turnstile is enabled |
| `comment_verify_turnstile_secret_key` | Turnstile Secret Key (sensitive, empty string by default; reads return empty, writing an empty value does not modify it, exports blank it) |
| `comment_verify_hcaptcha_site_key` | hCaptcha Site Key, empty string by default; required together with the secret when hCaptcha is enabled |
| `comment_verify_hcaptcha_secret_key` | hCaptcha Secret Key (sensitive, empty string by default; reads return empty, writing an empty value does not modify it, exports blank it) |
| `comment_verify_cap_instance_url` | Self-hosted Cap instance root URL, empty string by default; required together with the site key / secret when Cap is enabled |
| `comment_verify_cap_site_key` | Cap Site Key, empty string by default |
| `comment_verify_cap_secret_key` | Cap Secret Key (sensitive, empty string by default; reads return empty, writing an empty value does not modify it, exports blank it) |
| `comment_verify_cap_widget_url` | Cap widget script URL (optional; empty string by default means use the built-in CDN URL) |
| `comment_verify_domain_enabled` | Origin domain binding switch, off by default; challenge issuance, answer exchange, and comment submission all require the request origin to match `allow_origin` and sign the domain hash into the challenge/ticket. Fail-closed when the allowlist is empty or contains `*` |
| `comment_verify_retention_days` | Verification record retention in days, default `30`; `0` or negative keeps records forever, capped at 3650; expired records are removed by lazy cleanup |
| `comment_verify_log_challenge` | Whether to record challenge-issuance events (`VerifyRecord.event = 'challenge'`), recorded by default (anything other than `"false"` records) |
| `password_changed` | Whether the default password has been changed |

- **Other writable keys (defaults)**: emoji `emoji_enabled="true"`, `emoji_cdn_url=""`, `emoji_cdn_urls` defaults to the built-in source `["https://open.motues.top/emoji/owo.json"]`; avatar `avatar_enabled="true"`, `avatar_source="default"`, `avatar_custom_url=""`; comments `comment_pin_enabled` / `comment_featured_enabled` / `blogger_like_enabled` default to `"false"`, `comment_sort_options="newest,oldest"`; rate limits and login protection `comment_cooldown_seconds="60"`, `comment_list_rate_limit="120"`, `comment_list_rate_window_seconds="60"`, `comment_like_rate_limit="30"`, `comment_like_rate_window_seconds="60"`, `login_attempt_limit="5"`, `login_lockout_minutes="30"`, `login_attempt_window_minutes="10"`; notifications `email_notify_new_comment="true"`, `email_notify_reply="true"`, `webhook_url=""`, `webhook_type="auto"`; `trust_proxy="false"`. All 86 key defaults are defined by `doc/vectors/settings-export-v1.json`.
## Table: `EmailVerification`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `email` | TEXT | NOT NULL | Email address to verify |
| `token` | TEXT | NOT NULL UNIQUE | Verification token |
| `expires_at` | TEXT | NOT NULL | Token expiry time |
| `verified` | INTEGER | NOT NULL DEFAULT 0 | Whether verified (0/1) |
| `post_slug` | TEXT | — | Associated post identifier (optional) |
| `post_title` | TEXT | — | Associated post title (optional) |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Creation time |
| `verified_at` | TEXT | — | Verification time |

- **Indexes**: `idx_ev_email(email)`, `idx_ev_token(token)`.
## Table: `LinkSyncRequest`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `email` | TEXT | NOT NULL | Normalized (trim + lowercase) email address, the identity credential |
| `new_url` | TEXT | NOT NULL | New URL (already passed through `sanitizeUrl`; only http/https/mailto/relative paths) |
| `token` | TEXT | NOT NULL UNIQUE | One-time confirmation token |
| `expires_at` | TEXT | NOT NULL | Expiry time (ISO 8601 UTC, 24 hours) |
| `confirmed` | INTEGER | NOT NULL DEFAULT 0 | Whether confirmed (0/1, single use) |
| `created_at` | TEXT | NOT NULL | Creation time (ISO 8601 UTC) |

- **Indexes**: `idx_lsr_email(email)` queries / invalidates pending records for the same email; `idx_lsr_token(token)` looks up tokens at the confirmation endpoint.
- **Writes**: pending confirmation records for bulk historical-link updates (see `doc/link_security.md` section 3.3); only after the confirmation link is opened and both `token` / `email` match are all historical comments of that email updated from `url` to `new_url`. Only one active pending record is kept per email (before inserting a new record, old unconfirmed records are deleted so links in older emails stop working immediately); expired unconfirmed records are cleaned up lazily on the write path.
## Table: `TrustedLink`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `email` | TEXT | NOT NULL | Normalized (trim + lowercase) email address |
| `url` | TEXT | NOT NULL | URL (already passed through `sanitizeUrl`); matches only when byte-for-byte equal to the comment `url` |
| `expires_at` | TEXT | NOT NULL | Expiry time (ISO 8601 UTC, `YYYY-MM-DDTHH:mm:ss.sssZ`) = confirmation time + `link_dormant_days` days |
| `created_at` | TEXT | NOT NULL | Confirmation time (same format; refreshed on repeated confirmation) |
| `source` | TEXT | NOT NULL DEFAULT `'admin'` | Confirmation source: `admin` administrator confirms manually in the user list / `self` commenter confirms from the reminder email |

- **Indexes**: `idx_tl_email_url(email, url)` unique index; repeated confirmation is an idempotent upsert that refreshes expiry; `idx_tl_email(email)` batch-loads confirmation records for the current page.
- **Notes**: manual confirmation records for dormant links (see `doc/link_security.md` sections 2.4 / 2.5); `(email, url)` is no longer treated as dormant before `expires_at`, and automatically becomes dormant again after expiry (compared in real time on read, no scheduled task).
- **Expiry check**: `expires_at` accepts only the exact write format itself; anything malformed or unparsable is treated as already expired (fail-closed); the contract is pinned by the `trust` section of `doc/vectors/link-security-v1.json`.
## Table: `DormantNotice`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `email` | TEXT | NOT NULL | Normalized (trim + lowercase) email address |
| `url` | TEXT | NOT NULL | URL that triggered dormancy |
| `last_comment_at` | INTEGER | NOT NULL | Millisecond timestamp of the email's last comment (detects the same cycle) |
| `token` | TEXT | NOT NULL UNIQUE | Reminder page token (renewed on every send) |
| `expires_at` | TEXT | NOT NULL | Reminder page validity (ISO 8601 UTC) = send time + `link_dormant_days` days |
| `notified_at` | TEXT | NOT NULL | Time of this notification (ISO 8601 UTC) |
| `notify_count` | INTEGER | NOT NULL DEFAULT 1 | Cumulative reminder count for this `(email, url)` |

- **Indexes**: `idx_dn_email_url(email, url)` unique index (repeated reminders refresh token and expiry); `idx_dn_token(token)` reminder page lookup; `idx_dn_email(email)` batch-loads records for the emails on the current page.
- **Notes**: state machine for dormant reminder emails (see `doc/link_security.md` section 2.7); there is no scheduled task: dormancy is derived in real time while reading the public comment list, and when the conditions are met a reminder is sent asynchronously and a record is stored so that each dormant cycle is reminded only once (anchored at the email's last comment time). Confirming or changing the link deletes the record, invalidating the old token.
## Table: `MailLog`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `type` | TEXT | NOT NULL | `verify` / `link_sync` / `dormant_notice` / `comment_notify` / `reply_notify` / `test` |
| `recipient` | TEXT | NOT NULL | Recipients, multiple addresses joined with `, ` (one actual send = one row) |
| `subject` | TEXT | NOT NULL | Actual subject sent |
| `status` | TEXT | NOT NULL | `sent` / `failed` |
| `error` | TEXT | — | Failure reason (NULL on success; truncated to 500 characters before storage) |
| `created_at` | TEXT | NOT NULL | Send time (ISO 8601 UTC, `YYYY-MM-DDTHH:mm:ss.sssZ`) |

- **Indexes**: `idx_ml_created(created_at)` reverse listing + retention cleanup; `idx_ml_status(status)` filter by sent/failed.
- **Notes**: outgoing mail log (data source for the "Mail Management" admin panel page, see `doc/mail.md` section 6); only real send attempts are recorded; skips caused by unconfigured SMTP or `email_enabled="false"` are not recorded. Failed sends also log a row (the error is still thrown to the caller); logs are kept for 30 days by default, and expired rows are cleaned up while writing.
## Table: `WebhookLog`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `event` | TEXT | NOT NULL | Event name: one of the 8 Webhook events or the test event `test` |
| `type` | TEXT | NOT NULL | Resolved Webhook type: `feishu` / `dingtalk` / `discord` / `telegram` / `generic` |
| `status` | TEXT | NOT NULL | `sent` / `failed` |
| `status_code` | INTEGER | — | HTTP status code; NULL on network errors or when absent |
| `duration_ms` | INTEGER | NOT NULL DEFAULT 0 | Request duration in milliseconds |
| `error` | TEXT | — | Failure reason (NULL on success; truncated to 500 characters before storage) |
| `created_at` | TEXT | NOT NULL | Delivery time (ISO 8601 UTC) |

- **Indexes**: `idx_wl_created(created_at)` reverse listing + retention cleanup; `idx_wl_event(event)` filter by event; `idx_wl_status(status)` filter by sent/failed.
- **Notes**: Webhook delivery log (data source for recent deliveries in the panel "Mail Notification Settings → Webhook", see `doc/notifications.md` section 5); only real delivery attempts are recorded, and the **Webhook URL and message body are not stored**. Logs are kept for 30 days by default (`webhook_log_retention_days`, `0` = permanent), and expired rows are cleaned up while writing. Migration: `0012_webhook_log` on Node.js / Go and `0013_webhook_log` on Worker.
## Table: `ClosedPost`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `post_slug` | TEXT | PRIMARY KEY | Unique post identifier |
| `created_at` | TEXT | NOT NULL | Manual close time (ISO 8601 UTC) |

- **Indexes**: primary key `post_slug`.
- **Notes**: posts whose comments were closed manually (`POST` / `DELETE /admin/posts/close`, see `doc/api/admin-comments.md`); a match closes public submissions. Automatic closing is derived in real time from `comment_close_after_days` and the post's `MIN(Comment.pub_date)` and is **not stored**; posts without comments never auto-close. Migration: `0013_closed_post` on Node.js / Go and `0014_closed_post` on Worker.
## Table: `VerifyRecord`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `created_at` | INTEGER | NOT NULL | Event time (Unix millisecond integer) |
| `event` | TEXT | NOT NULL | `challenge` / `pass` / `fail` |
| `reason` | TEXT | — | Failure reason (e.g. `honeypot` / `bad signature` / `ip mismatch` / `domain mismatch` / `provider verification failed`, etc.); NULL for non-failure events |
| `elapsed_ms` | INTEGER | — | Solver elapsed time reported by the client (only for `pass` / `fail`) |
| `difficulty` | INTEGER | — | Effective total expected hash work; NULL in third-party provider mode |
| `challenge_id` | TEXT | — | Challenge cid; NULL when signature verification or payload parsing fails |
| `post_slug` | TEXT | — | Associated post identifier |
| `ip_address` | TEXT | — | Full visitor IP (visible only in the admin panel; cleaned up according to retention days) |
| `origin` | TEXT | — | Normalized origin domain (e.g. `https://blog.example.com`); has a value only when `comment_verify_domain_enabled` is enabled, and requests rejected by domain validation are also recorded; empty values are stored as NULL |
| `country` | TEXT | — | Cloudflare Worker only (`cf.country`, ISO two-letter code) |
| `network` | TEXT | — | Cloudflare Worker only (`cf.asOrganization`) |
| `asn` | INTEGER | — | Cloudflare Worker only (`cf.asn`) |

- **Indexes**: `idx_vr_created(created_at)` time-window statistics and cleanup; `idx_vr_event(event)` filter / count by event; `idx_vr_cid(challenge_id)` links records from the same verification.
- **Notes**: invisible verification authentication records; a full verification produces at most three rows (`challenge` issuance, `pass` / `fail` result), linked by `challenge_id`. Writes are best-effort (failures only log), and no records are produced when verification is disabled (`comment_verify_enabled != "true"`).
- **Statistics semantics** (`/admin/verify/overview`, identical across all three backends): `days = 1` buckets by hour, `days = 0` (all) buckets by month (last 12 months), anything else by day; all buckets and keys use UTC; `passRate = pass / (pass + fail)`; average elapsed time includes only `pass` events' `elapsed_ms`; percentage deltas `*Delta` compare against the immediately preceding window of equal length and return `null` when that window is empty; Top lists count all events in the window (including challenge issuance).
## Table: `AdminLoginHistory`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `created_at` | INTEGER | NOT NULL | Record time (Unix millisecond integer) |
| `username` | TEXT | NOT NULL DEFAULT '' | Attempted login username |
| `ip` | TEXT | NOT NULL DEFAULT '' | Client IP |
| `user_agent` | TEXT | NOT NULL DEFAULT '' | User-Agent |
| `success` | INTEGER | NOT NULL DEFAULT 1 | 1 = success, 0 = failure/blocked |
| `reason` | TEXT | NOT NULL DEFAULT '' | Failure reason: `invalid_credentials` / `ip_blocked`; empty string on success |

- **Indexes**: `idx_alh_created(created_at)`.
- **Notes and migration**: administrator login history (shown on the account security page), written by the login endpoint on success / failure / block. Migration `0009_admin_login_history` on Node / Go and `0010_admin_login_history` on Worker; new databases create it directly from the schema DDL. The same batch includes `0010_comment_lifecycle` (Node / Go) and `0011_comment_lifecycle` (Worker), which add `is_pinned` / `is_featured` / `blogger_liked` to `Comment`.
## Table: `SchemaMigration`
| Field | Type | Constraints | Description |
|------|------|------|------|
| `id` | TEXT | PRIMARY KEY | Migration identifier (e.g. `0001_pub_date_to_millis`), immutable once released |
| `description` | TEXT | NOT NULL DEFAULT '' | Migration description |
| `applied_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | Execution time |

- **Notes**: execution record table for startup self-migration on all three backends (idempotent: each migration runs only once). Migration definitions live in `nodejs/src/orm/migrations.ts`, `worker/src/db/migrations.ts`, and `go/internal/repository/sqlite/migrate.go`; schema changes that require rebuilding a table are documented in `doc/migrations/`.
