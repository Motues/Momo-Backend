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
- Retry strategy: at most 3 attempts, first wait 5 minutes, then exponential backoff (5 / 15 minute level); processed lazily by entry points such as `GET /admin/mails` (none of the three backends has a scheduled job). A successful retry writes a new `sent` log; another failure within the attempt limit updates the attempt count and next time, while exceeding the limit discards the entry.

## 4. Webhook events

Webhook settings (`email` group): `webhook_url` (default `""`; empty string disables it; when non-empty it must be a http/https absolute URL of length ≤500 with no control characters), `webhook_type` (default `"auto"`, values `auto` / `feishu` / `dingtalk` / `discord` / `telegram`), and `webhook_events` (default `"new_comment,pending_comment,verify_failed,mail_failed"`; comma-separated, only these four tokens allowed, normalized output in a fixed order).

Events:

- `new_comment`: a new comment is created with status `approved`; `pending_comment`: a new comment is created with status `pending` (moderation off / spam rule hit / awaiting email verification, etc.)
- `verify_failed`: a `fail` event is written to verification records (invisible verification failure); `mail_failed`: lower-level SMTP sending failed (already written to MailLog)

Webhook requests are `POST application/json` with a 5-second-level timeout (Node/Worker use fetch, Go uses http.Client); failures only write logs and do not affect business responses. The message body is `[Momo] <title>\n<details>`:

- `feishu`: `{ "msg_type": "text", "content": { "text": "..." } }`; `dingtalk`: `{ "msgtype": "text", "text": { "content": "..." } }`; `discord`: `{ "content": "..." }` (truncated to 1900 characters)
- `telegram`: `{ "chat_id": "<chat_id from URL query>", "text": "..." }` (truncated to 4000 characters; include `chat_id` in the Webhook URL query)
- `auto`: detected by URL host/path keywords (feishu/larksuite, dingtalk, discord, telegram); unrecognized hosts use the generic type; generic type is `{ "event": "...", "message": "..." }`

## 5. Related endpoints

`GET /api/comments/count?post_slug=...` returns `{ code: 200, message: "Comment count fetched", data: { count } }`, counting only `approved` comments and using the public list rate limit; admin sessions and login history are in [api/admin-auth.md](./api/admin-auth.md), and the failed email retry queue and MailLog are in [api/admin-maintenance.md](./api/admin-maintenance.md).
