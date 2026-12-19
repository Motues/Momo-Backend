# Link security review (dormant links + bulk historical link updates)

This file defines the external contract for **link security review**: dormant links (section 2) and bulk historical link updates (section 3).
The three backends (Node / Go / Worker) must match item by item.

---

## 1. Four settings keys

| Key | Default | Description |
|---|---|---|
| `link_security_enabled` | `"false"` | Dormant links **master switch** |
| `link_dormant_days` | `"30"` | How long without a comment before a link is considered dormant; integer **1–3650** |
| `link_sync_enabled` | `"false"` | Bulk historical link update switch (runtime also requires non-empty `verify_base_url` + SMTP available + the email has completed email verification) |
| `link_dormant_notice_enabled` | `"false"` | Whether to email the commenter when a link becomes dormant (runtime also requires master switch on + non-empty `verify_base_url` + SMTP available + `email_enabled != "false"`, see 2.7) |

> `link_sync_enabled` / `link_dormant_notice_enabled` **do not depend on** `email_verify_enabled`: as long as the API address (`verify_base_url`) is configured, the corresponding emails can be sent.

**All switches are fail-closed**: on read, only a value that normalizes (`trim` + lowercase) to `"true"` counts as on; everything else is off.

### 1.1 Write validation (`PUT /admin/settings` and the import endpoint share the same rules)

| Key | Rule | When not satisfied |
|---|---|---|
| `link_security_enabled` | After normalization, only `""` / `"true"` / `"false"`; the normalized value is stored | `400`, `link_security_enabled 只能是 true 或 false` |
| `link_sync_enabled` | Same as above | `400`, `link_sync_enabled 只能是 true 或 false` |
| `link_dormant_notice_enabled` | Same as above | `400`, `link_dormant_notice_enabled 只能是 true 或 false` |
| `link_dormant_days` | Only an **integer 1–3650** (decimal, unsigned, no decimals, no unit); the normalized decimal is stored (`" 30 "` / `"0030"` → `"30"`) | `400`, `link_dormant_days 必须是 1-3650 之间的整数` |

### 1.2 Read normalization (lenient)

```
enabled = (trim+lowercase(stored) === "true") ? "true" : "false"      # fail-closed
days    = integer within 1..3650 ? that value : (above upper bound ? 3650 : 30)   # dirty → 30, clamp above
```

That is, `""` / `"   "` / `"abc"` / `"1.5"` / `"0"` / `"-5"` → 30 days; `"99999"` → 3650 days.

---

## 2. Dormant links

### 2.1 Criteria (derived on read, never stored)

For **each comment**:

```
dormant = feature enabled
       && the comment has a personal URL (url non-empty)
       && the email that owns the URL has a "last comment" **strictly older than** N days
```

- **Identity is the email address**: two emails are the same person when they match after `lower(trim(email))` normalization (same normalization as [admin_emails.md](./admin_emails.md)); the "last comment" is counted across articles — if someone commented on article A, then 30 days later only commented on article B, their link on article A immediately leaves dormancy.
- **What counts**: `status NOT IN ('rejected', 'deleted')` — `pending` (awaiting moderation) also counts as "came back"; **boundary**: `now - lastCommentAt > N * 86400000` (**strictly greater**), exactly N days is not dormant.
- **No last comment time found** (missing data / historical dirty values) → **not marked** (fail-open: prefer a normal redirect over falsely flagging an active person); **feature disabled** (`link_security_enabled != "true"`) → every comment gets `urlDormant = false`, with no query.

### 2.2 Public API fields

Each comment returned by `GET /api/comments` gains a boolean field `urlDormant`: whether the comment's personal website link is dormant. It is always `false` when the feature is off, there is no URL, or the link cannot be determined (the field is always present); it is also `false` when a manual confirmation under 2.4 is valid.

The admin **comment list** does not gain this field; the admin **user list** (`GET /admin/stats/users`) additionally emits `url` (the last non-empty URL left by that user), `urlDormant` (whether that link is dormant), and `urlTrustedUntil` (section 2.4), using exactly the same criteria as the public API.

### 2.3 Frontend behavior

- For the commenter's nickname and avatar link: when `urlDormant === true` it is no longer an `<a>` but a button (no dormant badge); clicking it opens a small popover next to the nickname (not a full-screen overlay, not `window.confirm`) with a single sentence `This comment's link is dormant and cannot be opened from this site for now` and **no way to continue to the site**;
- Interaction: click outside / press Esc / scroll or resize the window / click the trigger again → close; the trigger has the same `title` text and `aria-expanded`;
- **No server-side redirect relay**: this site neither proxies nor probes the target URL; "no redirect" is a UI-layer interception, not a cryptographic boundary — the comment's raw `url` is already in the public API, so the promise is only that the comment section offers no exit.

### 2.4 Manual confirmation (lets an administrator allow a dormant link)

After seeing a "Dormant" badge in the admin **user list**, an administrator can click it to open the URL in a new window (`rel="noopener noreferrer"`) and inspect it, then click "Confirm safe" in the actions column to write a `TrustedLink` record.

Criteria: `exempt = a manual confirmation record exists for this (normalized email, url) && expires_at is strictly greater than now`; `dormant = feature on && not exempt && has a personal URL && last comment is strictly more than N days ago`.

- **Validity = `link_dormant_days` days at the moment of confirmation** (default 30); an absolute `expires_at` is stored, so later changes to `link_dormant_days` do not retroactively affect existing confirmations;
- **Granularity is "email + URL"**: if the commenter changes to a new link, the old confirmation does not allow the new address; **dormancy resumes automatically at expiry** (compared in real time on read, no scheduled job), and only **strictly greater than** is valid (`expires_at == now` is expired);
- `expires_at` accepts only the exact write format (`YYYY-MM-DDTHH:mm:ss.sssZ`, i.e. `new Date(ms).toISOString()`): empty values / abbreviated dates / timezone offsets / numeric strings are **not exempt** (fail-closed);
- When the feature is off nothing is marked dormant, but records written while it is off take effect by `expires_at` once it is enabled; clicking "Revoke confirmation" in the panel deletes the record and the link immediately returns to automatic evaluation.

### 2.5 New table `TrustedLink`

| Field | Type | Constraint | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `email` | TEXT | NOT NULL | Normalized (`trim` + lowercase) email — same identity rules as dormancy detection |
| `url` | TEXT | NOT NULL | URL (already passed through `sanitizeUrl`); must be **byte-for-byte equal** to the comment `url` to match |
| `expires_at` | TEXT | NOT NULL | Expiry time (ISO 8601 UTC, `YYYY-MM-DDTHH:mm:ss.sssZ`) |
| `created_at` | TEXT | NOT NULL | Time of this confirmation (same format; repeat confirmation refreshes it) |
| `source` | TEXT | NOT NULL DEFAULT `'admin'` | Confirmation source: `admin` manual confirmation in the user list / `self` confirmation by the commenter from the reminder email (2.7) |

Indexes: `idx_tl_email_url` (`email` + `url`, **UNIQUE**, also the anchor for idempotent upsert), `idx_tl_email` (`email`). Table creation matches existing tables: fresh databases create it directly from the schema DDL; existing databases add it via startup auto-migration (`CREATE TABLE IF NOT EXISTS`, repeatable).

### 2.6 Admin endpoints

Admin endpoints (both require administrator login):

- `POST /admin/links/trust`: manually confirm a link as safe; body `{ email, url }`
- `DELETE /admin/links/trust?email=&url=`: revoke the manual confirmation

`POST` normalizes `email` with `trim` + lowercase and runs `url` through `sanitizeUrl`; either empty → `400`; success → `200 Link trusted successfully` with `data: { email, url, expiresAt, days }`. **Idempotent**: confirming the same `(email, url)` again only refreshes `expires_at` (no new row) and writes `source = 'admin'`.

`DELETE` is idempotent: if deleted → `200 Link trust revoked` (`data.revoked = true`); if not present → `200 Link is not trusted` (`data.revoked = false`); missing parameters → `400 email and url are required`.

> Both endpoints require administrator login; the 401 messages follow each backend's existing admin middleware conventions: Node / Go use `Invalid token`, Worker uses `Unauthorized` / `Token expired or invalid`.

### 2.7 Dormant reminder email + commenter self-service page

When a link transitions from normal to dormant, the system can send a reminder email to the commenter, who can confirm "still using" or directly submit a new link.

**Send preconditions (identical across all three backends)**:

```
send = link_security_enabled == "true"
    && link_dormant_notice_enabled == "true"     # switch on the admin "Link Security" page, off by default
    && verify_base_url non-empty                 # API base URL used to build links in the reminder email
    && SMTP available && email_enabled != "false" # checked again by the mail sender
```

- Both switches use the same fail-closed normalization; the API address is only checked for non-empty after `trim`; **no dependency on `email_verify_enabled`**;
- When a switch is off or the API address is empty, nothing happens: no email, no `DormantNotice` lookup, no record;
- If the reminder switch is on in the admin panel but the API address is empty, the configuration is incomplete and saving the settings is rejected by the backend (`休眠提醒邮件开启时必须填写 API 地址`);
- None of the three backends has a scheduled job (dormancy is derived on read); reminders are **triggered lazily and asynchronously** while reading the public comment list, without blocking the response.

**State machine (`DormantNotice` table)**:

```
needs reminder = this link is currently dormant
          && ( no reminder record || record expired (reminder page token invalid)
               || record.last_comment_at ≠ the email's current last-comment time )
```

- A dormant period is reminded only once (anchored to "that email's last comment time"); if the person comments again that is a new dormant period; an expired record triggers another reminder (refreshing token and expiry);
- A `DormantNotice` is written/refreshed **only after the email is sent successfully**; if any precondition is unmet, SMTP is unconfigured, `email_enabled = "false"`, or sending fails, no record is written (the next read retries), and the comment list response is unaffected; **at most 3 reminders per request**; anything beyond the limit waits for later requests;
- Every send rotates the token and refreshes its validity (old tokens stop working) and increments `notify_count`; the reminder page validity = send time + `link_dormant_days` days;
- Email subject (verbatim): `您在 {siteName} 的个人网站链接已进入休眠`; the body includes a greeting, explanation, the full link, a "View and confirm" button + plain-text URL, explanations of both options, the validity period, and "simply ignore this email".

**Public endpoints (the email token is the credential; no login required; return Chinese HTML pages without redirecting to the frontend)**:

- `GET /api/link-dormant/notice?token=`: reminder page showing the current link + "I'm still using it" / "Submit a new link" forms;
- `POST /api/link-dormant/confirm?token=`: confirm still using → restore normally (write `TrustedLink`, `source = 'self'`, delete the reminder record);
- `POST /api/link-dormant/update?token=`: form field `url`, bulk-rewrite the historical comment links for that email + write a self confirmation for the new link + delete the reminder record.
- The `update` `url` must pass `sanitizeUrl` and start with `http://` / `https://`, otherwise it returns `新链接格式不正确，请填写以 http:// 或 https:// 开头的网址。` without changing any comment;
- Bulk rewriting follows the same rules as "bulk historical link updates" (`status NOT IN ('rejected','deleted')`, only rows that already have a URL different from the target are changed); both actions are one-time: after completion the reminder record is deleted, and revisiting with the same token yields "this reminder has expired or was already handled";
- Result page texts (verbatim): `确认成功！该链接已恢复正常，{N} 天内不会再标记为休眠。` / `链接更新成功！共 {count} 条历史评论的网址已更新。` / `新链接与现有链接相同，未做修改。` / `新链接格式不正确，请填写以 http:// 或 https:// 开头的网址。` / `缺少提醒参数。` / `该提醒已失效或已处理。` / `该提醒已过期，请在评论区留言或等待新的提醒邮件。` / `处理失败，请稍后重试。`

---

## 3. Bulk historical link updates

### 3.1 Conditions (all must hold before a confirmation email is sent)

All must hold: ① `link_sync_enabled = "true"` (fail-closed); ② `verify_base_url` (API address) is non-empty — the confirmation email link needs it, and **`email_verify_enabled` is not required**; ③ SMTP available; ④ the email submitting the comment has completed email verification (`EmailVerification.verified = 1`); ⑤ the submitted `url` is non-empty and that email has historical comments (`url` non-empty and different from the submitted `url`, with the same status filter `status NOT IN ('rejected','deleted')`). If any condition fails → do nothing; the comment is stored as usual.

### 3.2 Flow

When a commenter submits a comment with a new URL `url=newUrl`, meeting 3.1 writes a pending confirmation record and asynchronously sends a confirmation email (without blocking comment submission and without changing any historical comment). The email link is `GET {baseUrl}/api/link-sync/confirm?token=<token>&email=<email>`; once validated, **all** historical comments from that email have their `url` changed to `newUrl` (same status filter), the record is marked confirmed, and an HTML result page is returned (same style as email verification).

- **Only one active pending record per email**: when writing a new record, existing "unconfirmed and unexpired" records for that email are invalidated so links in earlier emails stop working immediately;
- **Dedup**: if an unexpired, unconfirmed record already exists for the same email + `newUrl`, no email is sent again;
- Like the email verification page, the confirmation page is a plain HTML result page (Chinese text + success/failure icon) with no redirect to the frontend.

The **confirmation email (built-in template, no custom template)**, with the fixed subject `确认更新您在 {siteName} 上的历史评论链接`, must include: a greeting (commenter nickname); an explanation that "you just submitted a new personal URL and the system will sync it to all your previous comments"; **old URL → new URL** and the page address (article title/link, if any); the confirmation link (`<a href>` button + plain-text URL, `word-break: break-all`); and "this link is valid for 24 hours. If you did not submit a new URL, ignore this email and your historical comments will not be modified."

### 3.3 New table `LinkSyncRequest`

| Field | Type | Constraint | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `email` | TEXT | NOT NULL | Normalized (`trim` + lowercase) email: the **identity credential** |
| `new_url` | TEXT | NOT NULL | New URL (already passed through `sanitizeUrl`; only http/https/mailto/relative paths are possible) |
| `token` | TEXT | NOT NULL UNIQUE | One-time confirmation token (randomly generated) |
| `expires_at` | TEXT | NOT NULL | Expiry time (ISO 8601 UTC, **24 hours**) |
| `confirmed` | INTEGER | NOT NULL DEFAULT 0 | Whether confirmed (0/1, single use) |
| `created_at` | TEXT | NOT NULL | Creation time (ISO 8601 UTC) |

Indexes: `idx_lsr_email` (`email`), `idx_lsr_token` (`token`). Table creation matches existing tables: fresh databases create it directly from the schema DDL; existing databases add it via startup auto-migration (`CREATE TABLE IF NOT EXISTS`).

### 3.4 Endpoint

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/link-sync/confirm?token=&email=` | Confirm and run the bulk update; returns an HTML result page |

Result page messages (identical across all three backends):

| Situation | Result |
|---|---|
| Missing `token` or `email` | Failure: `缺少确认参数` |
| No matching record (token/email mismatch) | Failure: `确认链接无效` |
| `confirmed = 1` | Success: `该链接同步已完成` |
| Expired | Failure: `确认链接已过期，请重新提交评论以获取新的确认邮件` |
| Normal | Success: `链接同步完成！共 N 条历史评论的网址已更新` |

### 3.5 Security notes

- **The email address is the only identity credential**: only someone who can receive mail for that email can confirm; submitting a new URL while impersonating the email can only change the comment just submitted, never historical comments;
- The token is one-time (cannot be replayed after `confirmed` is set to 1), valid for 24 hours, and unguessable; the endpoints require no login (the email link is the credential) and write no auth records or IPs;
- The bulk update changes only the `url` field, never `content_html` / `content_text`;
- Only old comments with `url != new_url` are written (idempotent; repeat confirmation produces no extra writes).
