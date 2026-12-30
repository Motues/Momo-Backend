# Notification events, Webhooks, and unsubscribing

This file defines email event switches, reply unsubscribe and visitor preferences, the failed email retry queue, and Webhook events; settings validation is documented in [api/admin-settings.md](./api/admin-settings.md) and email rendering in [mail.md](./mail.md).

## 1. Email event switches

Two string switches (writes accept only `true` / `false` / empty string, normalized to lowercase; reads are fail-open: only an explicit `false` disables): `email_notify_new_comment` (default `"true"`, new comment notification to the notification mailbox) and `email_notify_reply` (default `"true"`, reply notification to the replied-to commenter).

The global switch `email_enabled` remains the top-level gate; when either event switch is `false`, the corresponding email is silently skipped (no MailLog entry).

## 2. Reply unsubscribe and visitor preferences

- `POST /api/comments` (including replies) accepts an optional boolean field `notify_reply`; a non-boolean type returns `400 notify_reply must be a boolean`; passing it explicitly updates that email's preference (`false` adds to the unsubscribe list, `true` removes it).
- Reply notification emails append a one-time unsubscribe link `GET /api/comments/unsubscribe?token=...` at the bottom (returns a simple HTML result page; an invalid token returns `400`); the token is HMAC-SHA256 signed with an internal server random secret (`reply_unsubscribe_secret` and `reply_notify_opt_out` are internal settings keys, not in the read/write allowlist or export snapshot).
- Unsubscribed emails no longer receive reply notifications (also when the parent comment's email equals the current submitter's email); the bundled comment widget no longer offers the notification preference switch and no longer reads/writes `localStorage.momo_comment_notify_reply` or sends `notify_reply`, while API callers can still pass the field explicitly.

## 3. Failed email retry queue

- When transport-layer sending fails, besides writing `MailLog` (`status = failed`), the email payload is stored in the internal settings key `mail_retry_queue` (keeps at most the most recent 20 emails, including the HTML body; internal runtime data, not part of settings export/import).
- Retry strategy: at most 3 attempts, first wait 5 minutes, then exponential backoff (5 / 15 minute level); processed lazily by entry points such as `GET /admin/mails` (none of the three backends has a scheduled job). Items not yet due (`nextAt` in the future) are kept in the queue as-is; a successful retry writes a new `sent` log; another failure within the attempt limit updates the attempt count and next time, while exceeding the limit (including items already exhausted when processing starts) discards the entry and fires the `mail_retry_exhausted` Webhook event (see below).

## 4. Webhook events

Webhook settings (`email` group):

- `webhook_url` (default `""`; empty string disables it; when non-empty it must be a http/https absolute URL of length ≤500 with no control characters)
- `webhook_type` (default `"auto"`, values `auto` / `feishu` / `dingtalk` / `discord` / `telegram`)
- `webhook_events` (default all 8 events: `"new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted"`; comma-separated, only these 8 tokens allowed, writes normalized to the fixed order; error message `webhook_events 只能包含 new_comment / pending_comment / comment_approved / comment_rejected / verify_failed / mail_failed / dormant_notice / mail_retry_exhausted`; when unset or empty, all 8 events are delivered)
- `webhook_log_retention_days` (default `"30"`, range 0–3650, `0` = permanent; error message `webhook_log_retention_days 必须是 0-3650 之间的整数`; belongs to the `email` group, supported by import / export and the export snapshot)

Events:

- `new_comment`: a new comment is created with status `approved`; `pending_comment`: a new comment is created with status `pending` (moderation off / spam rule hit / awaiting email verification, etc.)
- `comment_approved`: a comment status actually changes to `approved` (admin approval, or email verification auto-approving the email's pending comments — one event per comment); `comment_rejected`: a comment status actually changes to `rejected` (admin rejection); no event when the status does not change (e.g. approving an already-approved comment)
- `verify_failed`: a `fail` event is written to verification records (invisible verification failure)
- `mail_failed`: lower-level SMTP sending failed (already written to MailLog)
- `dormant_notice`: a dormant reminder email was sent successfully (a `DormantNotice` record was stored)
- `mail_retry_exhausted`: a failed email exhausted its retry attempts and the queue entry was discarded

Webhook requests are `POST application/json` with a 5-second-level timeout (Node/Worker use fetch, Go uses http.Client); failures only write logs and `WebhookLog` and do not affect business responses. The message body is `[Momo] <title>\n<details>`:

- `feishu`: `{ "msg_type": "text", "content": { "text": "..." } }`; `dingtalk`: `{ "msgtype": "text", "text": { "content": "..." } }`; `discord`: `{ "content": "..." }` (truncated to 1900 characters)
- `telegram`: `{ "chat_id": "<chat_id from URL query>", "text": "..." }` (truncated to 4000 characters; include `chat_id` in the Webhook URL query)
- `auto`: detected by URL host/path keywords (feishu/larksuite, dingtalk, discord, telegram); unrecognized hosts use the generic type; generic type is `{ "event": "...", "message": "..." }`

## 5. Webhook delivery log and test send

- Every actual delivery attempt (when `webhook_url` is configured and the event matches `webhook_events`, or a test send) is written to the `WebhookLog` table; an unconfigured URL or an unsubscribed event is neither sent nor recorded. Columns: `id`, `event`, `type`, `status`, `status_code`, `duration_ms`, `error`, `created_at`; the **Webhook URL and message body are not stored** (the URL may contain secrets and the body may contain comment content).
- Field semantics: `event` is one of the 8 event names or the test event `test`; `type` is the resolved type (`feishu` / `dingtalk` / `discord` / `telegram` / `generic`); `status` is `sent` / `failed`; `status_code` is `null` on network errors; `duration_ms` is the request duration in milliseconds; `error` is an empty string on success and truncated to 500 characters on failure; `created_at` is an ISO 8601 UTC timestamp.
- Retention days are controlled by `webhook_log_retention_days` (default 30 days, `0` = permanent); expired rows are pruned when writing a log, and the log list endpoint only returns rows inside the retention window.
- Test send: `POST /admin/settings/test-webhook` bypasses the `webhook_events` filter, synchronously sends a message with event `test` to the current `webhook_url`, and writes `WebhookLog`; an unconfigured URL returns `400 Webhook URL is not configured`, and success / failure responses are documented in [api/admin-settings.md](./api/admin-settings.md).
- Log query: `GET /admin/webhook/logs` returns `list`, `total`, `page`, `pageSize`, `retentionDays`, supports filtering by `status` / `event` and searching by event name or error message; see [api/admin-maintenance.md](./api/admin-maintenance.md).
- The admin panel "Mail Notification Settings → Webhook" provides the test button, retention-days input, event checkboxes, and recent deliveries list (backed by the endpoints above).

## 6. Related endpoints

`GET /api/comments/count?post_slug=...` returns `{ code: 200, message: "Comment count fetched", data: { count } }`, counting only `approved` comments and using the public list rate limit; admin sessions and login history are in [api/admin-auth.md](./api/admin-auth.md), the failed email retry queue, MailLog, and Webhook delivery log are in [api/admin-maintenance.md](./api/admin-maintenance.md), and test sending is in [api/admin-settings.md](./api/admin-settings.md).
