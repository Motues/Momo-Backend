# Notification email content rendering

This file is the single source of truth for email body rendering semantics. All three backends (Node / Go / Worker) must match item by item.

> **1.8.0 change**: notification emails no longer send plain-text bodies only; they send rendered HTML: Markdown images, links, and emoji shortcodes appear in the email as they do in comments.

---

## 1. Which emails exist

| Email | Recipient | Body source | Custom template |
|---|---|---|---|
| New comment notification | `notify_email` (see [`admin_emails.md`](./admin_emails.md)) | The comment's `content_html` + shortcode hydration | `notification_template` |
| Reply notification | Email of the replied-to comment's author | The reply's `content_html`, the parent comment's `content_html` + hydration | `reply_template` |
| Email verification / link sync confirmation / dormant link reminder | The commenter | Built-in template (no comment body; the dormant reminder includes the reminder page link) | ❌ |
| Test email | `notify_email` | Built-in template | ❌ |

> **API URL (`verify_base_url`)**: links in the email verification, link sync confirmation, and dormant reminder emails are built from it. When it is empty: email verification cannot be enabled (write rejected), and link sync / dormant reminders are not sent either (even if the switch is on). New comment / reply notifications do not use this URL (`{{postUrl}}` comes from the `post_url` submitted with the comment). The dormant link reminder is described in [`link_security.md`](./link_security.md) section 2.7: when a link becomes dormant, the owner is reminded to "still using it / replace with a new link"; it is triggered lazily by the public comment list's read path (none of the three backends has a scheduled job).

## 1.1 Event switches, unsubscribe, and failure retry

Event-level switches `email_notify_new_comment` / `email_notify_reply` (default `"true"`; only an explicit `"false"` disables) control new comment notifications and reply notifications respectively; reply notification emails include an unsubscribe link at the bottom (`GET /api/comments/unsubscribe?token=...`), and unsubscribed emails no longer receive reply notifications; API callers can still pass `notify_reply: false` to unsubscribe (the bundled comment component has removed that checkbox and no longer sends `notify_reply`); failed deliveries at the transport layer are written to `MailLog` and also enter a retry queue (`mail_retry_queue`, at most 3 attempts, exponential backoff, triggered lazily by mail list and other entry points). Webhook and other alert events are in [`notifications.md`](./notifications.md).

## 2. Placeholders

**Reply template** (`reply_template`):

| Placeholder | Value | Escaping |
|---|---|---|
| `{{toName}}` `{{replyAuthor}}` `{{postTitle}}` `{{postUrl}}` `{{parentComment}}` `{{replyContent}}` | plain text | HTML-escaped |
| `{{parentCommentHtml}}` `{{replyContentHtml}}` | rendered HTML | not escaped (inserted as-is) |

**Notification template** (`notification_template`):

| Placeholder | Value | Escaping |
|---|---|---|
| `{{postTitle}}` `{{postUrl}}` `{{commentAuthor}}` `{{commentContent}}` | plain text | HTML-escaped |
| `{{commentContentHtml}}` | rendered HTML | not escaped (inserted as-is) |

- Legacy plain-text placeholders are kept with unchanged semantics, only for compatibility with existing custom templates; the default template now uses `*Html` placeholders.
- Unmatched `{{...}}` remain as-is (same semantics as the existing `applyTemplate`).

## 3. How "rendered HTML" is produced

`content_html` is taken from the already sanitized write product in the database (produced by each backend's Markdown + sanitization pipeline); first perform one shortcode hydration (see section 4) to replace `:name:` with `<img>`, then insert into the template (`*Html` placeholders inserted as-is, without a second escape).

Why no second escaping: `content_html` is this site's own sanitized product (not the visitor's raw input), and all three write paths filter scripts / event attributes / dangerous protocols; the `<img src>` injected by hydration only accepts a whitelist of `https://` and `data:image/{png,jpeg,gif,webp};base64,…` (same rule as the frontend's `safeImageUrl`). The mail HTML attack surface is the same as the comment area's.

## 4. Server-side shortcode hydration (email only)

Comment emoji are hydrated by visitor browsers after fetching owo.json; email has no browser, so the sending path fetches them itself once:

| Item | Rule |
|---|---|
| Data source | Resolved `emoji_cdn_urls` (see [`emoji.md`](./emoji.md) sections 3.2/3.3), fetched in order and merged; when `emoji_enabled = "false"`, no hydration (consistent with the comment area: emoji are invisible when disabled) |
| Timeout / size limit / cache | 3 seconds per fetch; 1 MiB response limit (exceeding it drops that source); process/isolate in-memory cache, TTL 10 minutes (keyed by the URL list) |
| Failure | Drop that source (if all fail, the whole map is empty); shortcodes remain as literal text; the email is still sent |
| Shortcode derivation | Identical to the frontend: use it if `text` normalizes to a valid name, otherwise `e-<8 hex digits of the FNV-1a 32-bit hash>`; duplicate names within a tab or across tabs get `-2`/`-3`… appended |
| Hydratable items | Only entries whose `type` is `image` (or missing/unknown, treated as image); image URLs accept only `https://…` or `data:image/{png,jpeg,gif,webp};base64,…`, everything else is dropped |
| Replacement scope / boundaries | Replace only in text nodes; not inside `<code>` / `<pre>` / `<script>` / `<style>` / `<textarea>`; the character before the name cannot be a letter/digit and the character after cannot be a digit (`12:30:45` is unaffected) |
| Injected tag | `<img src="…" alt=":name:" title=":name:" style="max-width:1.5em;max-height:1.5em;vertical-align:-0.25em;margin:0 1px;">` |

## 5. Gates that must already have run before sending

Rendering happens only after it has been decided that an email will be sent; it does not change the existing gate order (origin check / rate limit / blocklist / invisible verification / email verification all happen before sending, see [`api/public-verify.md`](./api/public-verify.md)). When `email_enabled = "false"`, nothing is sent.

## 6. Outgoing mail log (admin panel "Mail Management")

All emails are sent through the same underlying send function, and logs are recorded uniformly there (`MailLog` table, see [`data_table.md`](./data_table.md)):

- Only emails actually attempted are logged: "skips" caused by unconfigured SMTP or `email_enabled = "false"` are not logged; success is logged as `sent`, failure as `failed` with the error message (truncated to 500 characters), and the error is still thrown to the caller. One actual send = one row; multiple recipients are written in the same row's `recipient` (`", "`-joined); type enum (byte-identical across backends): `verify` / `link_sync` / `dormant_notice` / `comment_notify` / `reply_notify` / `test`.
- Retention days are configurable: setting `mail_log_retention_days` (panel "Mail Notification Settings → Mail Records"), default 30 days, `0` = keep forever, must be an integer 0–3650 (on write, store the normalized decimal, `" 045 "` → `"45"`; invalid values return `400` on write and are read as the default 30 days). Cleanup is lazy: when writing the next mail log row, rows outside the window are deleted (using `idx_ml_created`), and `GET /admin/mails` returns only rows inside the window and emits `retentionDays` (`0` means no lower time bound); the panel filters by status/type and searches by recipient or subject.

## 7. Admin panel template preview (local rendering)

The "Preview" button under "Mail Notification Settings → Mail Templates" in the panel shows the result directly, with no new backend endpoint:

| Item | Rule |
|---|---|
| Rendering and content | Browser-local (`dashboard/src/utils/mailTemplates.js`): preview sends no request, stores nothing, sends no email (only reads the site name once on first open); content is the current template in the input box (possibly unsaved); an empty template falls back to the built-in default template and is labeled "Previewing the default template"; only the empty string falls back — a whitespace-only string renders as a custom template (same as the three backends' `getTemplate(key, "")` behavior with `t \|\| fallback`) |
| Placeholders and demo data | Same as section 2: plain text is replaced first and HTML-escaped, `*Html` is replaced afterward and inserted as-is, unmatched `{{...}}` remain as-is; demo data is fixed (nickname containing `&` / `<`, rendered HTML, inline SVG sample image); emoji shortcodes are not hydrated (the panel does not fetch owo.json; `:name:` stays text and is only replaced on a real send) |
| Subject and display | The email subject is built from the site name (`site_name` is lazily fetched once from "Basic Settings"; if unavailable, falls back to `Momo Blog`); a `sandbox=""` iframe (the template is HTML written by the administrator, and the preview must not execute scripts / submit forms either), switchable between desktop 640px / mobile 375px |

> **The Node default template is authoritative**: the built-in default templates in all three backends have the same body structure, differing only in minor details such as footer font size / line-break positions; the panel preview copies the one in `nodejs/src/utils/mail/email.ts`. When changing the built-in default template in any backend, also update `dashboard/src/utils/mailTemplates.js`, otherwise the preview administrators see will differ from the email actually sent.
