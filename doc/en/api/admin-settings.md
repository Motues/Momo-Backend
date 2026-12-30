# Admin API · System settings

> Category: Admin API / System settings · Index: [API documentation index](../api.md)
> All endpoints require `Authorization: Bearer <token>`; setting values are strings.

## Get system settings (GET `/admin/settings`)

**Query parameters**: `type` (optional): `basic` / `email` / `security` / `account` / `emoji` / `avatar` / `link`; omitted or unknown values (including prototype-chain member names) return all settings.

**Success**: `200` `Settings fetched`, `data` is a `key → string value` object.
- The sensitive keys (`email_password`, `admin_comment_key`, `comment_verify_turnstile_secret_key`, `comment_verify_hcaptcha_secret_key`, `comment_verify_cap_secret_key`) are always read as empty strings; `admin_password` and `comment_verify_secret` are not returned; `email_enabled` returns `"true"` even when unset.
- When `trust_proxy` is forced by an environment variable/config, the response additionally includes `trust_proxy_override`: `"env"` / `"config"` / `"worker"` (no effect on Worker).

**Failures**: `401 Invalid token`.

## Update system settings (PUT `/admin/settings`)

> Keys outside the whitelist (including `admin_password`, `comment_verify_secret`) return `400 Setting "<key>" is not allowed`.

**Request body**: any subset of writable keys. An empty value for `email_password` and the three third-party Secret Keys does not modify them; turning off `admin_comment_key_enabled` clears `admin_comment_key`; empty `emoji_cdn_urls` falls back to `emoji_cdn_url` → built-in default source; `trust_proxy` takes effect immediately (page values have no effect when forced by an environment variable/config).

**Success**: `200` `Settings updated. Some changes may require a restart to take full effect.`, plus `smtpChanged` (`true` when the request includes `smtp_host` / `smtp_port` / `email_user` / `email_password`).
**Failures**: `400` (validation messages below); `401 Invalid token`.

## Send test email (POST `/admin/settings/test-email`)

> Sends a test email to the resolved notification mailbox (`notify_email`, falling back to the first admin email when unset); no request body.

**Success**: `200 A test email has been sent`. **Failures**: `400 Admin email is not configured. `; `400 邮件发送失败，请检查 SMTP 配置`.

## Send test Webhook (POST `/admin/settings/test-webhook`)

> Synchronously sends a test message to the current `webhook_url` with event `test`; bypasses the `webhook_events` filter and writes one `WebhookLog` row (see [notifications.md](../notifications.md) section 5). No request body.

**Success**: `200 Webhook test sent successfully`, `data: { status, statusCode, durationMs, error }` (`status` is `sent`; `error` is an empty string).
**Failures**: an unconfigured `webhook_url` (empty string) returns `400 Webhook URL is not configured` (no `data`); a failed send returns `400 Webhook test failed` with the same `data` shape (`status` is `failed`); `401 Invalid token`.

## Setting key reference

> 86 writable keys. On write, the boolean switch keys (`email_verify_enabled`, `comment_likes_enabled`, `comment_sort_switchable`, `comment_pin_enabled`, `comment_featured_enabled`, `blogger_like_enabled`, `email_notify_new_comment`, `email_notify_reply`, `link_security_enabled`, `link_sync_enabled`, `link_dormant_notice_enabled`, `emoji_enabled`, `avatar_enabled`) accept only `""` / `"true"` / `"false"`, otherwise `400 <key> 只能是 true 或 false`; numeric keys (such as `mail_log_retention_days`, `webhook_log_retention_days`, `comment_close_after_days`, `comment_cooldown_seconds`, etc.) accept only decimal integers in range (leading zeros normalized; empty strings / negative numbers / decimals rejected), otherwise `400 <key> 必须是 <min>-<max> 之间的整数`; the URL keys (`verify_base_url`, `comment_verify_cap_instance_url`, `comment_verify_cap_widget_url`) return `<key> 必须是 http(s) 开头的完整地址` / `<key> 不能超过 500 个字符`. On read, dirty values fall back to the default or are clamped; `admin_password` and `comment_verify_secret` are not readable/writable, and `trust_proxy_override` is emitted by `GET` only.

### `basic` group

- `site_name` (`Momo Blog`): site name
- `admin_email` (empty): legacy single admin email; fallback when `admin_emails` is empty
- `admin_emails` (`[]`): JSON array of admin emails (≤10, trimmed + lowercased + deduplicated); errors `admin_emails 必须是 JSON 数组` / `admin_emails 的每一项都必须是字符串` / `admin_emails 最多 10 个邮箱` / `admin_emails 包含非法邮箱地址`; members of the list are treated as bloggers (see [admin_emails.md](../admin_emails.md))
- `notify_email` (empty): notification recipient email, must match the admin list; errors `notify_email 必须是合法的邮箱地址` / `notify_email 必须在管理员邮箱列表中`
- `verify_base_url` (empty): API address; empty is allowed, otherwise an absolute http(s) URL, ≤500 characters, without query/hash/userinfo, with surrounding whitespace and trailing `/` stripped on write; must not be empty when `email_verify_enabled` / `link_sync_enabled` / `link_dormant_notice_enabled` is enabled, errors `邮箱验证开启时必须填写 API 地址` / `历史链接同步开启时必须填写 API 地址` / `休眠提醒邮件开启时必须填写 API 地址`
- `email_verify_enabled` (`false`): email verification switch
- `comment_auto_approve` (`true`): `"true"` approves new comments directly, `"false"` sends them to pending (any other value is treated as approved)
- `comment_spam_keywords` (`[]`): JSON array of spam keywords (≤200 entries, each ≤100 code points, case-insensitive); error `comment_spam_keywords must be a JSON array of at most 200 non-empty strings`
- `comment_spam_max_links` (`0`): link count limit 0–50 (content links + personal URL); error `comment_spam_max_links must be an integer between 0 and 50`
- `comment_spam_min_length` (`0`): minimum content code points 0–2000; error `comment_spam_min_length must be an integer between 0 and 2000`
- `comment_spam_duplicate_window` (`0`): duplicate content detection window (minutes) 0–10080; error `comment_spam_duplicate_window must be an integer between 0 and 10080`
- `blogger_badge_enabled` (`false`) / `blogger_badge_text` (empty): blogger badge switch and text
- `placeholder_name` (empty) / `placeholder_email` (empty) / `placeholder_content` (empty) / `placeholder_url` (empty): placeholders for the comment form inputs
- `comment_likes_enabled` (`false`): likes master switch, fail-closed; see [comment_features.md](../comment_features.md) section 1
- `comment_sort_order` (`oldest`): `oldest` / `newest` / `hottest`; error `comment_sort_order 只能是 newest、oldest 或 hottest`; unknown values on read fall back to `oldest`
- `comment_sort_switchable` (`true`): allow visitors to switch sorting, fail-open
- `comment_sort_options` (`newest,oldest`): front-end sort options, tokens only `newest` / `oldest` / `hottest`, empty string equals the default; error `comment_sort_options 只能是 newest、oldest 或 hottest 的组合`; writes are normalized to the fixed order, and `hottest` is removed on read when likes are off
- `comment_pin_enabled` (`false`): pin switch, fail-closed; pinned comments come first in the public list
- `comment_featured_enabled` (`false`): featured badge switch, fail-closed
- `blogger_like_enabled` (`false`): blogger like/flag switch, fail-closed; a comment with `blogger_liked = 1` gets an extra +1 in `likeCount`
- `comment_close_after_days` (`0`): days after which comments on a post close automatically, 0–3650, `0` = disabled; when `> 0` and the post already has at least one comment in any status, comments close once the first comment time (`MIN(pub_date)`) + N days ≤ now; a post with no comments is never auto-closed; error `comment_close_after_days 必须是 0-3650 之间的整数`; dirty values on read fall back to `0` and values above the cap are clamped to 3650; manual closing is independent, see [admin-comments.md](./admin-comments.md) and [public-comments.md](./public-comments.md)

### `email` group

- `smtp_host` (empty) / `smtp_port` (`465`) / `email_user` (empty): SMTP server, port, username
- `email_password` (empty): sensitive; empty does not modify the existing value
- `email_secure` (`false`): whether to use SSL/TLS (treated as `false` when unset)
- `email_enabled` (`true`): master sending switch
- `email_verify_enabled` (`false`) / `verify_base_url` (empty): same as the `basic` group; also returned by the `email` group
- `mail_log_retention_days` (`30`): outbound mail log retention days 0–3650, `0` = permanent
- `webhook_log_retention_days` (`30`): Webhook delivery log retention days 0–3650, `0` = permanent; error `webhook_log_retention_days 必须是 0-3650 之间的整数`; expired rows are pruned on write; supported by import / export and the export snapshot
- `reply_template` (empty) / `notification_template` (empty): reply / new-comment notification templates (placeholders below)
- `email_notify_new_comment` (`true`) / `email_notify_reply` (`true`): new-comment / reply notification switches, fail-open
- `webhook_url` (empty): empty disables; non-empty must be an absolute http(s) URL of ≤500 characters with no control characters; errors `webhook_url 只允许 http/https 地址` / `webhook_url 不能超过 500 个字符` / `webhook_url 不能包含控制字符`
- `webhook_type` (`auto`): `auto` / `feishu` / `dingtalk` / `discord` / `telegram`, empty normalized to `auto`; error `webhook_type 只能是 auto / feishu / dingtalk / discord / telegram`
- `webhook_events` (all 8: `new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted`): comma-separated event set; error `webhook_events 只能包含 new_comment / pending_comment / comment_approved / comment_rejected / verify_failed / mail_failed / dormant_notice / mail_retry_exhausted`; writes are normalized to the fixed order; when unset or empty, all 8 events are delivered

### `security` group

- `allow_origin` (empty): origin allowlist (comma-separated); empty does not open CORS and disables server-side origin validation, `*` allows any origin and disables validation; accepts full origins or bare hostnames, no wildcard subdomains; when empty or containing `*`, source domain binding rejects everything (fail-closed)
- `admin_comment_key` (empty): sensitive; automatically cleared when `admin_comment_key_enabled` is turned off
- `admin_comment_key_enabled` (`false`): admin comment key switch
- `ip_blacklist` (`[]`): JSON array of valid IP or CIDR strings; error `ip_blacklist must be a JSON array of valid IP or CIDR strings`
- `email_blacklist` (`[]`): JSON array of blacklisted emails, case-insensitive match
- `comment_verify_enabled` (`false`): invisible verification master switch; when enabled, comment submission must carry `verify_ticket`
- `comment_verify_difficulty` (`1000000`): total number of hash computations a visitor must complete (protocol v2); historical values ≤26 are auto-migrated as `2^value`
- `comment_verify_instr_enabled` (`false`) / `comment_verify_block_automated` (`false`): second-layer environment challenge switch / whether to reject automated features (logs only by default)
- `comment_verify_provider` (`pow`): `pow` / `turnstile` / `hcaptcha` / `cap`; empty normalized to `pow`, other values return `400 comment_verify_provider 只能是 pow、turnstile、hcaptcha 或 cap`; dirty values on read fall back to `pow`
- `comment_verify_turnstile_site_key` (empty) / `comment_verify_hcaptcha_site_key` (empty) / `comment_verify_cap_site_key` (empty): public Site Keys for the corresponding providers
- `comment_verify_turnstile_secret_key` (empty) / `comment_verify_hcaptcha_secret_key` (empty) / `comment_verify_cap_secret_key` (empty): sensitive; empty does not modify the existing value
- `comment_verify_cap_instance_url` (empty): Cap instance base URL; empty is allowed, otherwise an absolute http(s) URL, ≤500 characters, without query/hash/userinfo, with surrounding whitespace and trailing `/` stripped on write
- `comment_verify_cap_widget_url` (empty): optional Cap widget script URL; empty uses the built-in CDN, non-empty must be an absolute http(s) URL (query allowed, no hash/userinfo), ≤500 characters
- `comment_verify_domain_enabled` (`false`): source domain binding; challenge issuance, answer redemption and comment submission require the origin to match `allow_origin`; an empty or `*` allowlist rejects everything (fail-closed); does not prevent server-side forwarding with forged request headers
- `comment_verify_retention_days` (`30`): verification record (`VerifyRecord`) retention days, `0` = permanent, max 3650
- `comment_verify_log_challenge` (`true`): record challenge issuance events; `"false"` records only pass/fail
- `trust_proxy` (`false`): trust reverse-proxy IP headers; when enabled, `x-forwarded-for` uses the rightmost hop; can be forced by an environment variable/config
- Rate-limit keys: `comment_cooldown_seconds` (`60`, 0–86400, `0` disables cooldown), `comment_list_rate_limit` (`120`, 0–100000, `0` = unlimited), `comment_list_rate_window_seconds` (`60`, 1–86400), `comment_like_rate_limit` (`30`, 0–100000, `0` = unlimited), `comment_like_rate_window_seconds` (`60`, 1–86400), `verify_challenge_rate_limit` (`60`, 0–100000, `0` = unlimited), `verify_challenge_rate_window_seconds` (`60`, 1–86400), `verify_solution_rate_limit` (`30`, 0–100000, `0` = unlimited), `verify_solution_rate_window_seconds` (`60`, 1–86400), `login_attempt_limit` (`5`, 1–100), `login_lockout_minutes` (`30`, 1–1440), `login_attempt_window_minutes` (`10`, 1–1440)

> **Cross-key validation for third-party verification**: when `comment_verify_enabled = "true"`, `turnstile` requires a Site Key and Secret Key (an empty Secret in the request falls back to the stored value), otherwise the whole batch returns `400 Turnstile 验证开启时必须填写 Site Key 和 Secret Key`; `hcaptcha` returns `400 hCaptcha 验证开启时必须填写 Site Key 和 Secret Key`; `cap` requires an instance URL, Site Key and Secret Key, otherwise `400 Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key`; not required when the master switch is off or provider is `pow`.

### `account` group

- `admin_name` (`momo`): admin username
- `admin_token_ttl_minutes` (`60`): login token lifetime (minutes), 1–43200, write validation per common rules; dirty values on read fall back to 60 and out-of-range values are clamped; see [comment_features.md](../comment_features.md) section 6

### `emoji` group

- `emoji_enabled` (`true`): emoji switch, fail-open (only `"false"` disables); URLs are still delivered with the list when disabled; see [emoji.md](../emoji.md)
- `emoji_cdn_urls` (`["https://open.motues.top/emoji/owo.json"]`): OwO source JSON array (≤5 entries, http/https, ≤500 code points); an empty array falls back to `emoji_cdn_url` → default source; errors `emoji_cdn_urls 必须是 JSON 数组` / `emoji_cdn_urls 的每一项都必须是字符串` / `emoji_cdn_urls 最多 5 个地址` / `emoji_cdn_urls 只允许 http/https 地址` / `emoji_cdn_urls 不能超过 500 个字符`
- `emoji_cdn_url` (empty): contract v2 single-URL key, kept for compatibility/fallback only since v3 (the dashboard no longer writes it); errors `emoji_cdn_url 只允许 http/https 地址` / `emoji_cdn_url 不能超过 500 个字符`; see [emoji.md](../emoji.md)

### `avatar` group

- `avatar_enabled` (`true`): master avatar switch, fail-open (only `"false"` disables); when disabled, the public list emits the built-in default avatar (inline SVG) for every comment, while the source configuration is kept
- `avatar_source` (`default`): `default` / `gravatar` / `cravatar` / `qq` / `custom`; empty normalized to `default`, invalid values return `400 avatar_source 只能是 default / gravatar / cravatar / qq / custom`; invalid values on read fall back to the default source; see [avatar.md](../avatar.md)
- `avatar_custom_url` (empty): used only by `custom`; supports `{hash}` / `{email}` / `{author}` / `{qq}`; must be an http/https URL, ≤500 code points, without control characters or unknown placeholders, required when `custom`; errors `avatar_custom_url 必须是字符串` / `avatar_custom_url 只允许 http/https 地址` / `avatar_custom_url 不能超过 500 个字符` / `avatar_custom_url 不能包含控制字符` / `avatar_custom_url 包含不支持的占位符` / `选择自定义头像来源时必须填写头像地址`; invalid templates on read fall back to the built-in default source

### `link` group

- `link_security_enabled` (`false`) / `link_sync_enabled` (`false`) / `link_dormant_notice_enabled` (`false`): dormant link / historical link sync / dormant notice email switches, all fail-closed; the latter two require non-empty `verify_base_url`, and `link_sync_enabled` additionally requires the commenter's email to have a verified record (`EmailVerification.verified = 1`); see [link_security.md](../link_security.md)
- `link_dormant_days` (`30`): dormancy threshold days 1–3650, write validation per common rules; dirty values on read fall back to 30 and out-of-range values are clamped

## Configurable rate limits, comment lifecycle and notification settings

### `security` group: rate limits and login protection

- Login failures accumulate within `login_attempt_window_minutes`; after reaching `login_attempt_limit`, the IP is blocked for `login_lockout_minutes` minutes.

### `basic` group: comment lifecycle

- The three lifecycle switches (`comment_pin_enabled`, `comment_featured_enabled`, `blogger_like_enabled`) are all fail-closed; when off, the public list hides the corresponding markers (stored data is kept); pinned comments come first; a comment with `blogger_liked = 1` gets an extra +1 in `likeCount`.
- When `comment_auto_approve = "false"`, all comments go to `pending`; otherwise comments matching any spam rule (keywords, link count, content length, duplicate content; threshold `0` disables the rule) go to `pending`.
- When `comment_likes_enabled` is off, the public list does not emit `likeCount` / `liked`; `comment_sort_options` only affects the front-end buttons and does not limit the public API `sort` parameter.
- When `comment_close_after_days > 0`, a post closes automatically once its first comment (any status) time + N days ≤ now; posts without comments never auto-close; manual closing (`ClosedPost`) takes effect independently. After closing, public submissions return `403` (`reason: "COMMENTS_CLOSED"`), the public list always emits `comments_closed`, and admin replies are unaffected.

### `email` group: event notifications and Webhook

- `email_notify_*` are fail-open (only `"false"` disables); Webhook POSTs JSON when `webhook_url` is non-empty and the event matches `webhook_events` (unset or empty means all 8 events), with an empty `webhook_type` normalized to `auto`; every actual attempt writes `WebhookLog`, with retention controlled by `webhook_log_retention_days`; the panel "Mail Notification Settings → Webhook" provides the test button, retention days, event checkboxes, and recent deliveries; see [notifications.md](../notifications.md).
- Template placeholders (replaced with **HTML-escaped** values; unmatched `{{...}}` are kept as-is): reply template `{{toName}}` `{{replyAuthor}}` `{{postTitle}}` `{{parentComment}}` `{{replyContent}}` `{{postUrl}}`; notification template `{{postTitle}}` `{{commentAuthor}}` `{{commentContent}}` `{{postUrl}}`; unescaped raw HTML: reply template `{{replyContentHtml}}`, `{{parentCommentHtml}}`, notification template `{{commentContentHtml}}`. See [mail.md](../mail.md).
