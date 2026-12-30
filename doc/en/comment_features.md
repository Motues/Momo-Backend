# Comment likes / sorting / login token lifetime (comment features)

This file specifies the behavior of comment likes, comment sorting, admin login token lifetime, and admin dashboard dark mode and interface language.
Across the three backends (Node / Go / Worker), field names, defaults, normalization, error messages, and error priority must match verbatim.

---

## 1. Settings keys

| Key | Effective default | Meaning |
|---|---|---|
| `admin_token_ttl_minutes` | `"60"` | Admin login token lifetime (minutes), integer **1–43200** (up to 30 days) |
| `comment_likes_enabled` | `"false"` | Comment likes **master switch**, **fail-closed**: enabled only when normalization yields exactly `"true"` |
| `comment_sort_order` | `"oldest"` | **Default comment sort order**: `oldest` (oldest first) / `newest` (newest first) / `hottest` (most liked); unknown values fall back to `oldest` |
| `comment_sort_switchable` | `"true"` | Whether visitors can switch the sort order themselves, **fail-open**: disabled only by an explicit `"false"` |
| `comment_sort_options` | `"newest,oldest"` | Which sort options the frontend **shows**, comma-separated; order = button order; accepts any combination of `newest` / `oldest` / `hottest`; unknown values fall back to the default |

The two switches deliberately have opposite default semantics: `comment_likes_enabled` is a new feature, off by default (dirty/empty values are treated as off);
`comment_sort_switchable` relaxes existing behavior, on by default (only an explicit `"false"` hides the sort selector).

Additional rules:

- `comment_sort_options` only controls frontend button display (and availability of the default sort order); it does **not** restrict the public API `sort` parameter, so hidden sort options can still be requested directly.
- When likes are off (`comment_likes_enabled != "true"`), the read path **always** removes `hottest` from the effective options; if the default sort order is `hottest`, it falls back to the first effective option.
- The stored and emitted order of `comment_sort_options` is fixed to `newest → oldest → hottest`, regardless of the order checked in the panel.
- The default sort order is not required to match an option at write time; on read, a non-matching value falls back to the first effective option.

### 1.1 Write validation (`PUT /admin/settings` and `POST /admin/data/import/settings` use the same rules)

| Key | Rule | When not satisfied |
|---|---|---|
| `comment_likes_enabled` | After `trim` + lowercase, only `""` / `"true"` / `"false"` | `400`, `comment_likes_enabled 只能是 true 或 false` |
| `comment_sort_switchable` | Same as above | `400`, `comment_sort_switchable 只能是 true 或 false` |
| `comment_sort_order` | After `trim` + lowercase, only `""` / `"oldest"` / `"newest"` / `"hottest"` | `400`, `comment_sort_order 只能是 newest、oldest 或 hottest` |
| `comment_sort_options` | After `trim` + lowercase, split by comma (ignoring empty tokens); each token must be `newest` / `oldest` / `hottest`; empty string allowed | `400`, `comment_sort_options 只能是 newest、oldest 或 hottest 的组合` |
| `admin_token_ttl_minutes` | **Decimal integer** (`^\d+$`, unsigned, no decimals, no unit) in **1–43200** | `400`, `admin_token_ttl_minutes 必须是 1-43200 之间的整数` |

- Any invalid key → **whole batch rejected, nothing stored**; `message` is the verbatim text above;
- The two switches, sort order, and sort options allow an empty string (equivalent to unset; reads fall back to defaults); `admin_token_ttl_minutes` does not accept an empty string;
- `null` / `undefined` (missing key in the import file) is treated as not provided and skipped by validation;
- Validation order is fixed (likes switch → switchable switch → sort order → sort options → TTL), so the error message is stable when multiple keys are invalid.

### 1.2 Write normalization (stored values)

| Key | Stored value |
|---|---|
| `comment_likes_enabled` / `comment_sort_switchable` | Value after `trim` + lowercase (`""` / `"true"` / `"false"`) |
| `comment_sort_order` | Value after `trim` + lowercase (`""` / `"oldest"` / `"newest"` / `"hottest"`) |
| `comment_sort_options` | Keep only valid values, deduplicate, and join in the fixed display order (`"oldest, newest"` → `"newest,oldest"`; empty string stays empty) |
| `admin_token_ttl_minutes` | Normalized decimal string (`"060"` / `" 60 "` → `"60"`) |

### 1.3 Read normalization (lenient; never returns 500 on dirty values)

```
likes_enabled     = (trim+lowercase(stored) === "true")  ? "true"  : "false"   # fail-closed
sort_switchable   = (trim+lowercase(stored) === "false") ? "false" : "true"    # fail-open
sort_order        = trim+lowercase is "newest" / "hottest" ? that value : "oldest"
sort_options      = split on commas → keep only newest/oldest/hottest → deduplicate → sort by newest,oldest,hottest
                    empty → "newest,oldest"; drop hottest when likes are off; if empty after filtering → "oldest"
effective_order   = sort_order is in sort_options ? sort_order : first item of sort_options
token_ttl_minutes = pure decimal integer (one leading minus allowed)? clamp to 1..43200 : 60    # dirty → 60, clamp out-of-range
```

- The TTL numeric check is `^-?\d+$`: `""` / `"abc"` / `"1.5"` / `"+5"` / `"60m"` / a lone `-` are dirty values → 60;
- Negative and above-limit values are handled as out-of-range integers: `-5` → 1, `999999` → 43200; pure numbers beyond the safe integer/`int64` range are also clamped to the upper limit, not reset to 60.

### 1.4 Settings groups

| Group (`type=`) | Keys |
|---|---|
| `basic` | `comment_likes_enabled`, `comment_sort_order`, `comment_sort_switchable`, `comment_sort_options` |
| `account` | `admin_token_ttl_minutes` |

No new group is introduced. The system settings export `defaults` includes these 5 keys.

---

## 2. `GET /api/comments` sorting and metadata

### 2.1 Query parameter `sort`

- `sort` ∈ `oldest` | `newest` | `hottest` (compared after `trim` + lowercase);
- Missing or invalid values do not error; they fall back to the effective default sort order (see 2.3);
- `comment_sort_options` only controls frontend display and does not restrict this parameter;
- When likes are off, `hottest` behaves like `newest`;
- The endpoint remains public and unauthenticated, subject to the existing **120 requests / minute / IP** rate limit (over limit → `429`).

### 2.2 Sort rules (identical across all three backends)

- **Root comments** (`nested=true`): `oldest` → `pub_date ASC, id ASC`; `newest` → `pub_date DESC, id DESC`; `hottest` → `likeCount DESC, pub_date DESC, id DESC` (newest first when like counts tie).
- **Replies** (`nested=true`, recursive at every level): **always** `pub_date ASC, id ASC`, unaffected by the root sort order.
- **Flat mode** (`nested=false`): the entire list uses the selected sort order (`oldest` / `newest` / `hottest`).
- **Pagination** applies to the sorted root comments (`nested`) or the whole table (`flat`); it never paginates before sorting.
- Comments with the same like count have a deterministic order (`pub_date DESC, id DESC`).

### 2.3 Four meta fields (top level of `data`, always present)

| Field | Value | Description |
|---|---|---|
| `comment_likes_enabled` | `"true"` / `"false"` | Effective likes value (after fail-closed normalization) |
| `comment_sort_order` | `"oldest"` / `"newest"` / `"hottest"` | Effective default sort order (falls back to the first option when the setting is not among the frontend options); **not** the `sort` of this request |
| `comment_sort_switchable` | `"true"` / `"false"` | Whether visitors can switch the sort order themselves (after fail-open normalization) |
| `comment_sort_options` | `string[]` | Sort options shown by the frontend, in display order (default `["newest","oldest"]`; excludes `hottest` when likes are off) |

### 2.4 When `likeCount` / `liked` are emitted

- Only when the effective `comment_likes_enabled` value is `"true"`, every comment object (root comments and replies, in both `nested` and `flat` modes) gains:
  - `likeCount`: `number`, `0` when there are no likes (not `null`, not omitted);
  - `liked`: `boolean`, whether **the current requester** has liked it (identity in section 3, same rules as the like endpoints).
- When likes are off, these two fields are **not emitted at all** (not `0` / `false`), with zero impact on old frontends.
- **Blogger likes count toward the like count**: when a comment has `blogger_liked = 1`, `likeCount` is the number of `CommentLike` rows plus **+1**; this count is used by the public list, the admin list, like endpoint responses, and `hottest` sorting. Whether the `bloggerLiked` marker is emitted publicly is still controlled by `blogger_like_enabled`.
- The admin list's `likeCount` is always emitted; see section 5.

---

## 3. Like endpoints

Public, unauthenticated:

- `POST   /api/comments/:id/like` — like
- `DELETE /api/comments/:id/like` — unlike

### 3.1 Success response (HTTP 200)

| Method | `message` | `data` |
|---|---|---|
| `POST` | `Comment liked` | `{ "commentId": 12, "likeCount": 3, "liked": true }` |
| `DELETE` | `Comment unliked` | `{ "commentId": 12, "likeCount": 2, "liked": false }` |

- Success responses always carry the **latest** state: `likeCount` is the total after the write/delete, and `liked` is the result of this action;
- Counting matches the list and includes the extra +1 for `blogger_liked = 1`;
- **Idempotent**: repeated `like` / repeated `unlike` both return `200` with the latest state, without errors or duplicate rows.

### 3.2 Error priority and messages (verbatim across all three backends)

The order is fixed: **feature disabled 403 → invalid id 400 → rate limited 429 → comment missing/not approved 404**.

| Priority | Situation | HTTP | `message` |
|---|---|---|---|
| 1 | Likes master switch off (`comment_likes_enabled != "true"`) | `403` | `Comment likes are disabled` |
| 2 | `id` is not a decimal positive integer | `400` | `Invalid comment id` |
| 3 | Rate limit exceeded (30 times / 60 seconds / IP) | `429` | `Too many requests. Please slow down.` |
| 4 | Comment does not exist, or `status != 'approved'` (`pending` / `rejected` / `deleted` are all treated as missing) | `404` | `Comment not found` |

- `id` parsing: `^\d+$` (decimal, unsigned, no leading `+` / `-`) with value `> 0` and no more than `Number.MAX_SAFE_INTEGER`; `"01"` is valid (= 1), while `"+1"` / `"-1"` / `"1.5"` / `"0"` / `"abc"` are all `400`;
- **Rate limiting runs before the existence query**: nonexistent ids also consume quota;
- Database write/count failures return `500` (Go message: `Failed to update comment like`).

### 3.3 Identity and idempotency

- Visitor identity = `visitor_hash = sha256_hex(original client IP string)` (lowercase hex); the three backends keep their existing IP extraction `getClientIP` / `GetClientIP` / `cf-connecting-ip` (Worker falls back to `127.0.0.1` when absent).
- **Only the hash is stored; plaintext IP is not stored.**
- The `(comment_id, visitor_hash)` unique index guarantees one vote per IP per comment; `unlike` deleting 0 rows is still a success.

### 3.4 Rate limiting

- **30 times / 60 seconds / IP** (`POST` and `DELETE` share one bucket);
- Requests rejected by the rate limit do not consume a new window's quota;
- The limiter is in-process memory: single process on Node / Go; on Worker it is a per-isolate memory window not shared across isolates (best-effort).

### 3.5 Origin checks and CORS

- These two write endpoints **do not** perform `allow_origin` origin checks (rate limiting only);
- All three backends allow the `DELETE` method in CORS, so browsers can call them directly.

---

## 4. New database table `CommentLike`

```sql
CREATE TABLE IF NOT EXISTS "CommentLike" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "comment_id" INTEGER NOT NULL,
  "visitor_hash" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cl_comment_visitor ON "CommentLike"("comment_id", "visitor_hash");
CREATE INDEX IF NOT EXISTS idx_cl_comment ON "CommentLike"("comment_id");
```

| Field | Type | Constraint | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Auto-increment ID |
| `comment_id` | INTEGER | NOT NULL | id of the liked comment |
| `visitor_hash` | TEXT | NOT NULL | Visitor identity: `sha256_hex(original client IP string)`; no plaintext IP |
| `created_at` | INTEGER | NOT NULL | Like time (**Unix milliseconds**, same convention as `Comment.pub_date`) |

Indexes:

| Index name | Fields | Description |
|---|---|---|
| `idx_cl_comment_visitor` | `comment_id` + `visitor_hash` (**UNIQUE**) | One row per visitor per comment: the anchor for idempotent dedup |
| `idx_cl_comment` | `comment_id` | Aggregate like counts per comment |

Migration and table creation:

- Fresh databases create the table directly from the schema DDL (`IF NOT EXISTS`); existing databases append a pure-additive table migration on startup (Node / Go: `0008_comment_like`; Worker: `0009_comment_like`);
- Migrations are repeatable and do not recreate tables/indexes;
- **Deleting / rejecting a comment does not cascade-delete like rows**: counts are queried only for `approved` comments, so leftover rows have no side effects; the like count returns when the comment is approved again.

---

## 5. Admin comment list `likeCount`

Each comment object from `GET /admin/comments/list` gains `likeCount: number`:

- **Emitted regardless of whether the likes master switch is on**; `0` when there are no likes;
- Also includes the blogger like: +1 when `blogger_liked = 1`;
- `GET /admin/stats/users/comments` (the comment list in user details) does **not** include `likeCount`.

---

## 6. Admin login token lifetime

- Login reads `admin_token_ttl_minutes`; token TTL = that many minutes; dirty values fall back to **60 minutes**, out-of-range values are clamped to **1–43200 minutes**;
- **No sliding renewal**: a token is valid for a fixed period from issuance, and the login response **gains no field**;
- Logout (`POST /admin/logout`) and password change (`PUT /admin/password`) still revoke issued tokens immediately.

---

## 7. Frontend comment widget

### 7.1 Input validation

The main form and the reply form share one rule set; validation returns error codes that callers map to messages:

- All fields are `trim`-med before submit (no error); both the submit payload and the user info written to localStorage use the trimmed values;
- `author`: required, UTF-16 length ≤ 100; missing → `nameRequired`, too long → `nameTooLong`;
- `email`: required, matches `/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`, length ≤ 254; `invalidEmail` / `emailTooLong` / `emailRequired`;
- `url`: optional; when non-empty must match `/^https?:\/\/\S+$/i` and length ≤ 500, **no automatic protocol prefixing**; `invalidUrl` / `urlTooLong`;
- `content`: required after trim; retains the 2000-character / 1000-word limits; `contentRequired` / `contentTooLong`.

Interaction:

- `blur` validates the field and `input` clears that field's error; on submit all fields are validated, nothing is submitted when invalid, and focus moves to the first invalid field (order `author → email → url → content`);
- Only one error message is shown below the comment content input (`role="alert"`), taken from the first non-empty error code in `author → email → url → content` order;
- Invalid name / email / website inputs only get a red border and `aria-invalid="true"`; no per-field message is rendered;
- Content over the limit is shown in real time while typing and disappears once back within the limit;
- `alert()` is not used for field format hints; submit-level errors (network / backend rejection) keep the existing `notify()`.

### 7.2 Like UI

- When `comment_likes_enabled === 'true'`, render a like button in the action row: heart icon + count (shown when `likeCount > 0`);
- On click, optimistically update `liked` / `likeCount` locally and call `POST` / `DELETE {apiUrl}/api/comments/{id}/like`; on success use the server's `likeCount` / `liked`; on failure (including non-200, 429) roll back and show the failure hint (`likeFailed`);
- The button is disabled while the request is in flight to prevent double clicks.

### 7.3 Sort UI

- Read meta `comment_sort_options`, `comment_sort_order`, and `comment_sort_switchable`;
- `sortOrder` initially takes the localStorage memory (key `momo_comment_sort`, value must be one of the current options); with no memory or a stale memory, use the settings default;
- Append `&sort=${sortOrder}` to the request URL;
- Only when `comment_sort_switchable === 'true'` **and** there are ≥ 2 options, render the sort switcher on the right of the comment count heading, with text buttons in meta array order (default "Newest" | "Oldest"; with hottest, "Newest" | "Oldest" | "Hottest"), marking the selected one with `aria-pressed`;
- Clicking resets `page = 1`, `hasMore` and reloads the first page, and writes localStorage.

---

## 8. Admin dashboard

### 8.1 Dark mode

- The theme preference is stored in `localStorage.momo_dashboard_theme`, values `light` / `dark` / `system`, default `system`;
- The top bar and login page provide light/dark toggle buttons (two-state `light` / `dark` toggle); in `system` mode it follows the system prefers-color-scheme;
- Email preview iframe content stays light and does not follow the theme.

### 8.2 Settings and comment list

- The "Basic Settings" page provides "Likes and marks", "Comment Sorting", and "Close comments" sections: "Likes and marks" groups the likes switch `comment_likes_enabled` with the pin / featured / blogger-like switches `comment_pin_enabled` / `comment_featured_enabled` / `blogger_like_enabled`; "Comment Sorting" configures default sort `comment_sort_order`, allow visitors to switch sorting `comment_sort_switchable`, and which sort options to show `comment_sort_options` (three checkboxes, fixed order Newest → Oldest → Hottest, at least one required; when likes are off, "Hottest" is disabled and automatically unchecked, and the default sort dropdown lists only selected options); "Close comments" groups auto-close days `comment_close_after_days` and the per-post manual closed list. Reads use `GET /admin/settings?type=basic`, saves use `PUT /admin/settings`;
- The "Account Security" page adds a "Login validity (minutes)" number input (1–43200, default 60); reads use `type=account` and saving submits only `admin_token_ttl_minutes`;
- The admin comment list adds a "Likes" column (desktop table + mobile cards), sourced from `likeCount` in `GET /admin/comments/list` (dirty values shown as `0`).

### 8.3 Interface language

- The admin dashboard provides two UI locales: Simplified Chinese (`zh-CN`, the default) and English (`en-US`, fully translated); missing message keys fall back to `zh-CN`;
- The top bar and login page provide a language toggle; the preference is stored in `localStorage.momo_dashboard_locale` and synchronized across tabs;
- Switching the language only affects admin dashboard messages; it does not change API error messages, default email templates, or the comment widget language.

---

## 9. Example: from settings to frontend behavior

```text
# Saved from the admin panel
PUT /admin/settings
{ "comment_likes_enabled": "TRUE", "comment_sort_order": "newest", "comment_sort_switchable": "false",
  "comment_sort_options": "hottest, newest" }

# Stored values (after normalization)
comment_likes_enabled   = "true"
comment_sort_order      = "newest"
comment_sort_switchable = "false"
comment_sort_options    = "newest,hottest"

# Visitor request
GET /api/comments?post_slug=/posts/hello&nested=true&sort=oldest

# Effective sort: this request uses sort=oldest; meta comment_sort_order is still the effective default "newest"
{
  "code": 200,
  "message": "Comments fetched successfully",
  "data": {
    "comments": [{ "id": 12, "author": "Alice", "likeCount": 3, "liked": false, "replies": [] }],
    "pagination": { "page": 1, "limit": 20, "totalPage": 1 },
    "comment_likes_enabled": "true",
    "comment_sort_order": "newest",
    "comment_sort_switchable": "false",
    "comment_sort_options": ["newest", "hottest"]
  }
}

# Like
POST /api/comments/12/like
→ { "code": 200, "message": "Comment liked", "data": { "commentId": 12, "likeCount": 4, "liked": true } }
```
