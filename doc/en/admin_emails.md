# Multiple admin emails and notification recipients

This file is the single source of truth for administrator email semantics. Validation and read normalization must match item by item across all three backends (Node / Go / Worker); the contract is pinned by `doc/vectors/admin-emails-v1.json`.

> **1.8.0 change**: adds `admin_emails` (array) and `notify_email` (notification recipient); the legacy key `admin_email` (single email) remains compatible.

---

## 1. Three settings keys

| Key | Default (when unset) | Description |
|---|---|---|
| `admin_emails` | `[]` | Administrator email list (JSON array string, at most 10). Everyone in the list is a blogger |
| `admin_email` | `""` | Legacy key (single email): falls back to a single-element list only when `admin_emails` parses to empty; since v3 the panel no longer provides a separate input for it, but still writes it on save (= notification email) for compatibility with older versions |
| `notify_email` | `""` | Notification recipient email: must match the administrator list, otherwise reads fall back to the first entry in the list |

All three keys are strings; `admin_emails` is the string form of a JSON array (e.g. `["a@x.com","b@y.com"]`).

## 2. Email validation

All three backends share one predicate (validate after `trim`; max length 254): `^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$` and length ≤ 254. Full RFC 5322 parsing is deliberately not done: only obviously invalid forms are rejected (no `@`, no TLD, contains spaces, angle-bracket wrapping like `<a@b.com>`, `a@@b.com`, `a@b..com`). Normalization is always `trim` + lowercase.

## 3. Write path (strict)

`PUT /admin/settings` and `POST /admin/data/import/settings` share the same rules:

| Key | Rule | When not satisfied |
|---|---|---|
| `admin_emails` | After `trim`, empty means "unset" (stored as `[]`); otherwise it must be a JSON array whose every item is a string; after normalization (trim + lowercase), drop empty strings and deduplicate; at most 10 remain, each must be a valid email; on write store the normalized, deduplicated JSON array | `400`, messages in the table below |
| `notify_email` | After `trim`, empty = clear (reads fall back to the first list entry); otherwise it must be a valid email and must match the administrator list after normalization | `400`, messages in the table below |

Validation order is identical across the three backends (determines which message appears when multiple rules match): not a JSON array → has a non-string item → more than 10 after normalization/dedup → has an invalid email. That is, writing the same address 11 times does not exceed the limit (only 1 remains after dedup); `[…11 valid addresses…, 1]` reports "every item must be a string" rather than "at most 10 emails".

| Key | Case | Message |
|---|---|---|
| `admin_emails` | Not valid JSON / not an array | `admin_emails 必须是 JSON 数组` |
| `admin_emails` | Array has a non-string item | `admin_emails 的每一项都必须是字符串` |
| `admin_emails` | More than 10 after normalization/dedup | `admin_emails 最多 10 个邮箱` |
| `admin_emails` | Has an invalid email | `admin_emails 包含非法邮箱地址` |
| `notify_email` | Not a valid email (when non-empty) | `notify_email 必须是合法的邮箱地址` |
| `notify_email` | Not in the administrator list after normalization | `notify_email 必须在管理员邮箱列表中` |

Which list "in the list" checks against: if the same request also submits `admin_emails`, the new list is used; otherwise the list parsed from the current database (when `admin_emails` is empty, that is the single-element list of the legacy key `admin_email`). If the list is empty, submitting `notify_email` always returns `400`.

`admin_email` (legacy key) is stored verbatim on write (no `trim`, no case normalization) so that old versions/configurations read the same values as before; on read it always goes through `normalizeEmail` (`trim` + lowercase), so surrounding spaces in the value do not affect any behavior.

## 4. Read path (lenient)

`parseAdminEmails` tolerance rules: `null` / `undefined` / empty string / whitespace only → `[]`; not valid JSON, or JSON is not an array → `[]`; non-string items in the array are dropped, invalid emails are dropped, empty strings are dropped; after normalization, deduplicate preserving order and truncate to the first 10. On read, `admins = parseAdminEmails(storedAdminEmails)`; if empty, fall back to the legacy key `normalize(storedAdminEmail)` (must be a valid email), otherwise treat as having no administrator. `notify_email`, when normalized and present in `admins`, is used; otherwise it falls back to `admins[0]` (an empty string when the list is empty, so no notification is sent).

## 5. What the administrator list controls

An email matching the administrator list (`admins.includes(normalize(email))`) is treated as a blogger, consistently across all three backends:

| Behavior | Description |
|---|---|
| 60-second comment cooldown exempt | Comments from administrator emails are not rate-limited (still subject to IP/email blocklists) |
| Blogger badge `isBlogger` | The public API judges by the list and emits `isBlogger: true` on a match |
| Admin comment key | `admin_comment_key` is checked only for emails matching the list; on success the comment is `approved` directly and bypasses spam rules and invisible verification |
| `admin_email_hashes` | The public API emits the hash array only when `admin_comment_key_enabled = "true"` (`sha256(lower(trim(email)))`), so the frontend can decide whether to show the key input; the legacy field `admin_email_hash` is still emitted (= the hash of the notification email) |

Hashes are emitted only when the key feature is enabled, to avoid their use for offline enumeration of administrator email addresses.

## 6. What `notify_email` controls

| Behavior | Description |
|---|---|
| New comment notification recipient | `sendCommentNotification` sends to `notify_email` (the resolved value) |
| Admin panel "Send test email" recipient | `POST /admin/settings/test-email` sends to `notify_email`; when unset, falls back to the first administrator in the list |
| Reply notification | Unaffected: still sent to the author of the comment being replied to |

When `notify_email` is empty and the administrator list is non-empty, the default recipient is the first entry in the list.

## 7. Upgrade and compatibility

- When only the legacy key `admin_email` is configured: reads are equivalent to `admin_emails = [normalize(admin_email)]`; the notification recipient is that email, and behavior is identical to 1.7.0;
- Saving "Administrator Emails" in the panel (Dashboard) writes both `admin_emails` and `admin_email` (= notification email), so older backend versions/old snapshots still read the same email and rolling back does not lose configuration;
- If `notify_email` is not in the list, no error is raised (reads fall back to the first entry), but the panel blocks and warns when saving.
