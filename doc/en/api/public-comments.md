# Public API · Comments

> Category: Public API / Comments and likes · Index: [API documentation index](../api.md)

## Submit comment (POST `/api/comments`)

Request body JSON: `post_slug`, `author`, `email`, `content` are required non-empty strings; `url`, `parent_id`, `post_url`, `post_title` are optional; `notify_reply`, `admin_key`, `verify_ticket` are optional.

| Field | Description |
| --- | --- |
| `post_slug` / `author` / `email` / `content` | Post identifier / nickname / email / Markdown body; limits 200 / 100 / 254 / 2000 characters; non-string or over-limit values return `400` |
| `url` | Personal website, limit 500; only `http:`, `https:`, `mailto:`, or relative paths without a protocol are accepted; other protocols (`javascript:`, `vbscript:`, `data:`, and control-character variants) are discarded to empty; admin editing and import enforce the same rule |
| `parent_id` / `post_title` | Parent comment id / post title (used in emails); both optional |
| `post_url` | Absolute page URL, used for the "View reply" link in notification emails and for origin validation (custom frontends pass `window.location.href`) |
| `notify_reply` | Optional boolean (enabled by default): `false` adds the email to the reply notification unsubscribe list, `true` removes it; a non-boolean value returns `400 notify_reply must be a boolean` |
| `admin_key` | Required when the admin comment key is enabled and the email is an admin email; a wrong value returns `403 Invalid admin key` |
| `verify_ticket` | Required only when `comment_verify_enabled = "true"`, issued by `/api/verify/solution`; third-party providers use the same field |

A missing/empty required field returns `400 post_slug, author, email, and content are required`; an over-limit value returns `400 Field too long (content ≤ 2000, author ≤ 100, email ≤ 254, url ≤ 500, post_slug ≤ 200)`; an unparsable request body returns `400 Invalid request body`.

**Server-side origin validation**: When `allow_origin` is non-empty and does not contain `*`, all declared origins among `Origin`, `Referer`, and `post_url` must match the allowlist and at least one must be parsable; otherwise the request returns `403` (`reason: "ORIGIN_NOT_ALLOWED"`, `message: "Request source is not allowed. Add this site to the allow-origin list in the dashboard."`), without writing the comment or sending any email; validation runs before rate limiting, blacklists, human verification, and email sending. CORS only constrains browser reads, not server-side forwarding. Allowlist entries may be full origins or bare hostnames (normalization lowercases, strips trailing slashes, and normalizes default ports; bare hostnames ignore scheme/port; wildcard subdomains are not supported); `Origin: null`, relative `post_url`, non-`http(s)`, or all three missing are unparsable. See the contract in `doc/vectors/origin-v1.json`.

**Origin domain binding**: `comment_verify_domain_enabled` is off by default; when enabled, a stricter validation runs first: an empty `allow_origin` or one containing `*` does not allow the request through (fail-closed), and the ticket must be same-origin with the current request; a failed check returns `403` (`reason: "DOMAIN_NOT_ALLOWED"`, `message` as above). See [public-verify.md](./public-verify.md), "6. Origin domain binding".

**Comments closed**: When a post is manually closed (present in `ClosedPost`) or automatic closing is enabled (`comment_close_after_days > 0` and the post has at least one comment in any status, with `MIN(pub_date) + N × 86400000 ≤ now`), public submissions return `403` (`reason: "COMMENTS_CLOSED"`, `message: "Comments are closed for this post"`) after origin validation and before rate limiting / blocklists / human verification / email sending. A post with no comments is never auto-closed; admin replies `POST /admin/comments/reply` are unaffected; manual close / reopen endpoints are in [admin-comments.md](./admin-comments.md).

**Human verification**: When `comment_verify_enabled = "true"`, a valid `verify_ticket` is required; otherwise `403` `Human verification failed or expired` (`reason: "VERIFY_REQUIRED"`); bloggers verified with the admin key are exempt.

**Rate limit**: The same IP may submit only one comment per 60 seconds; exceeding it returns `429 Time limit exceeded`; this limit does not apply when `email` is an admin email.

**Moderation and spam rules**: When `comment_auto_approve = "false"`, the comment is `"pending"` and becomes public after approval; other values first run the spam rules — a match on any rule turns the status to `"pending"`, otherwise `"approved"`: `comment_spam_keywords` (body/nickname/website, case-insensitive), `comment_spam_max_links` (body `http(s)://` and bare `www.` links + personal website counted as 1), `comment_spam_min_length` (body Unicode code point count), `comment_spam_duplicate_window` (same IP, duplicate body within the time window). All four default to `"0"`; bloggers verified with the admin key are not affected.

**Email verification**: When `email_verify_enabled = "true"` and SMTP is configured: `verify_base_url` must be filled first, otherwise `PUT /admin/settings` returns `400 邮箱验证开启时必须填写 API 地址`; comments from an unverified email are set to `"pending"` and a verification email is sent automatically; after verification, all pending comments from that email become `"approved"` automatically, and subsequent comments are published according to `comment_auto_approve`; the response `message` becomes `Comment submitted! Verification email sent. Please check your inbox.`.

**Response**: On success `200`, `message: "Comment submitted successfully"`; on failure `400 Invalid request body` and the validation messages above, `403` (`Your IP has been blocked`, `Your email has been blocked`, `Invalid admin key`, origin validation, `COMMENTS_CLOSED`, `VERIFY_REQUIRED`), `429 Time limit exceeded`.

## Get comments (GET `/api/comments`)

> Only returns comments with `status = 'approved'`.

**Query parameters**: `post_slug` (required; missing returns `400 post_slug is required`), `page` (default 1), `limit` (default 20, maximum 50), `nested` (default `true`), `sort` (`oldest` / `newest` / `hottest`; omitted or invalid values fall back to the dashboard default sort order; `comment_sort_options` only controls frontend buttons and does not restrict `sort`; when likes are disabled, `hottest` is equivalent to `newest`).

**Sorting and pagination**: Root comments with `oldest` sort by `pub_date ASC, id ASC`, `newest` by `pub_date DESC, id DESC`, `hottest` by `likeCount DESC, pub_date DESC, id DESC`; nested replies always sort by `pub_date ASC, id ASC`; when `nested=false` the whole table is sorted by the selected order. Pagination applies to root comments (nested) or the whole table (flat). See [comment_features.md](../comment_features.md), section 2.

**Rate limit and privacy**: At most 120 requests per minute per IP; exceeding returns `429`; for client IP detection see the `TRUST_PROXY` notes in each backend README. Responses contain no email; `admin_email_hash` / `admin_email_hashes` are emitted only when `admin_comment_key_enabled = "true"`, otherwise an empty string / empty array.

**Response**: `code: 200`, `message: "Comments fetched successfully"`; `data` contains `comments`, `pagination { page, limit, totalPage }`, and `blogger_badge_enabled`, `blogger_badge_text`, `placeholder_name`, `placeholder_email`, `placeholder_content`, `placeholder_url`, `admin_comment_key_configured`, `verify_enabled`, `verify_honeypot`, `verify_version` (`"2"`), `emoji_enabled`, `emoji_cdn_url`, `emoji_cdn_urls`, `admin_email_hash` / `admin_email_hashes`, `comment_likes_enabled` (default `"false"`, enabled only by `"true"`, fail-closed), `comment_sort_order` (effective default sort), `comment_sort_switchable` (default `"true"`, disabled only by `"false"`), `comment_sort_options` (array, default `["newest","oldest"]`, in display order, excludes `hottest` when likes are disabled), `comments_closed` (boolean, always present; `true` when manually or automatically closed); the last five are always present, and the first three are strings.

> The comment widget reads `comments_closed`: when `true`, it hides the main comment form and reply entry and shows the `comments.closed` text ("评论已关闭" / "Comments are closed"); existing comments remain visible. See "Comments closed" above for the closing rules.

**Comment object fields** (`nested=true` includes the recursive `replies` array; `nested=false` includes `parentId`):

| Field | Description |
| --- | --- |
| `id` / `pubDate` / `contentText` / `contentHtml` / `author` | Comment id, ISO timestamp, plain text, HTML content, nickname |
| `url` | Personal website (validated against the protocol allowlist) |
| `avatar` | Generated from the email and avatar settings (`avatar_enabled` / `avatar_source` / `avatar_custom_url`); when disabled, all comments use the built-in default avatar; see [avatar.md](../avatar.md) |
| `parentId` / `replies` | Parent comment id in the flat structure / child comment array in the nested structure |
| `isBlogger` | Whether the email matches the admin email list |
| `urlDormant` | Link security: `true` when the personal website is "dormant"; always `false` when the feature is disabled, there is no website, it cannot be determined, or an admin has confirmed it and it is not expired; see [link_security.md](../link_security.md), section 2 |
| `isPinned` / `isFeatured` / `bloggerLiked` | The corresponding switch `comment_pin_enabled` / `comment_featured_enabled` / `blogger_like_enabled` is enabled and the comment is pinned / featured / marked as blogger-liked (pinned comments sort first at the top level) |
| `likeCount` | **Emitted only when `comment_likes_enabled = "true"`** (absent when disabled): like count, including +1 for a blogger like; `0` when there are no likes |
| `liked` | **Emitted only when `comment_likes_enabled = "true"`**: whether the current requester (identified by client IP hash, same convention as the like endpoint) has liked it |

## Public comment count (GET `/api/comments/count`)

> Counts only comments with `status = 'approved'`; shares rate limiting with the public list.

**Query parameters**: `post_slug` (required; must be non-empty after trim). On success `200`, `message: "Comment count fetched"`, `data: { "count": 12 }`; missing `post_slug` returns `400 post_slug is required`; exceeding the rate limit returns `429 Too many requests. Please slow down.`.

## Reply notification unsubscribe page (GET `/api/comments/unsubscribe`)

The link in reply notification emails; `token` is an HMAC-signed one-time unsubscribe credential: a valid token returns `200 text/html` and writes the address to the unsubscribe list ("已退订回复通知"); a missing/invalid token returns `400 text/html` ("退订链接无效"). See [notifications.md](../notifications.md) for the rules.

## Like comment (POST `/api/comments/:id/like`)

Public, no authentication, **idempotent**: repeated likes return `200` with the latest state; performs **no** `allow_origin` origin validation (rate limiting only). `id` is a positive decimal integer (`"01"` is treated as 1; `0`, negative numbers, decimals, and non-numbers return `400 Invalid comment id`).

**Success response**: `200`, `message: "Comment liked"`, `data: { "commentId": 12, "likeCount": 3, "liked": true }`; `likeCount` is the latest total (including +1 for a blogger like), and `liked` is always `true`. Visitor identity is `sha256_hex(原始客户端 IP)`; each IP gets one vote per comment; the rate limit is **30 requests / 60 seconds** per IP, and exceeding it returns `429 Too many requests. Please slow down.`.

**Failure responses** (in evaluation order): feature disabled `403 Comment likes are disabled` → invalid id `400 Invalid comment id` → rate limited `429 Too many requests. Please slow down.` → comment not found or not `approved` `404 Comment not found`.

## Unlike comment (DELETE `/api/comments/:id/like`)

Public, no authentication, **idempotent**: repeated unlikes return `200` with the latest state, and unliking a comment that was not liked does not error; path parameters, rate limit (shares the 30 requests / 60 seconds bucket with `POST`), origin validation, and failure responses are the same as `POST`. Success response: `200`, `message: "Comment unliked"`, `data: { "commentId": 12, "likeCount": 2, "liked": false }`.
