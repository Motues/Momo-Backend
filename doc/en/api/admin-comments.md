# Admin API · Comment management

> Category: Admin API / Comment management · Index: [API documentation index](../api.md)
> All endpoints require `Authorization: Bearer <token>`.

## Update comment status (PUT `/admin/comments/status`)

**Query parameters**: `id` (required positive integer), `status` (required: `approved` / `pending` / `rejected` / `deleted`).

**Cascade**: `deleted` / `pending` also updates all descendants; `approved` / `rejected` only this comment.

**Success**: `200 Comment status updated`.
**Failures**: `400` `Invalid comment id` / `Invalid status. Allowed: pending, approved, rejected, deleted`; `404 Comment not found`.

## Edit comment content (PUT `/admin/comments/edit`)

**Request body**: `id` is required; provide at least one of `author`, `email`, `content_text`, `content_html`, `url`, `is_pinned`, `is_featured`, `blogger_liked`; omitted fields are not modified.

- `is_pinned` / `is_featured` / `blogger_liked` accept a boolean or `0`/`1`, stored as `0/1`; otherwise `400 Invalid field type`.
- All text fields are sanitized; providing only `content_text` automatically renders and sanitizes `content_html`; length limits: `author` 100, `email` 254, `content_text` 2000, `content_html` 50000, `url` 500.
- The three flags are emitted only when the matching public-list switch is enabled; pinned comments sort first in enabled sort orders.

**Success**: `200 Comment updated`.
**Failures**: `400` `Invalid request parameters` (missing `id`) / `No fields to update` / `Invalid field type` / `Field length limit exceeded`; `404 Comment not found`.

## Bulk migrate comment post slug (PUT `/admin/comments/post-slug`)

**Request body**: `from_slug` (old post identifier) and `post_slug` (new post identifier) are required strings.

- Atomically updates **all comments** where `post_slug = from_slug` (`approved` / `pending` / `rejected` / `deleted`) to the new identifier; comment `id`, `parent_id`, status, likes and other fields stay unchanged, reply threads remain intact, and comments already under the new identifier are merged with the migrated ones.
- Both identifiers are trimmed; `from_slug` cannot be empty (`400 from_slug is required`), `post_slug` cannot be empty (`400 post_slug is required`), `post_slug` is limited to 200 Unicode code points (`400 Field length limit exceeded`), and the two identifiers must differ (`400 from_slug and post_slug must be different`).
- Only the `Comment` table is updated; `VerifyRecord.post_slug` and `EmailVerification.post_slug` are not modified.

**Success**: `200 Comments migrated successfully`, `data: { "updated": 2 }` (`updated` is `0` when no comment matches).
**Failures**: `400` `Invalid request parameters` / `from_slug is required` / `post_slug is required` / `Field length limit exceeded` / `from_slug and post_slug must be different`.

## Admin reply (POST `/admin/comments/reply`)

**Request body**: `post_slug` (≤200 code points) and `content` (≤2000 code points) are required (`content` is sanitized and rendered as Markdown like public submissions); `parent_id` is an optional positive integer, and the parent comment must exist and belong to the same `post_slug`; the author is `admin_name`, and the email is the first admin email.

**Success**: `200 Reply posted`, `data: { "id": 124 }`.
**Failures**: `400` `post_slug and content are required` / `Field length limit exceeded` / `Invalid parent_id` / `Parent comment not found` / `Admin email is not configured`.

## List all comments (GET `/admin/comments/list`)

**Query parameters**: `page` (default 1); `status` (`approved`/`pending`/`deleted`, empty means no filter); `postSlug` (exact match, no filter when empty after `trim`); `keyword` (matches author/email/content, ASCII case-insensitive); `from`/`to` (Unix milliseconds, filters by `pub_date`; invalid/missing values ignored); `sort` (`newest`/`oldest`, default `newest`, invalid values treated as default).

**Success**: `200 Comments fetched successfully`, `data`: `comments[]` (`id`, `pubDate`, `postSlug`, `author`, `email`, `url`, `avatar`, `ipAddress`, `os`, `browser`, `contentText`, `contentHtml`, `status`, `likeCount`, `isPinned`, `isFeatured`, `bloggerLiked`) and `pagination` (`page`, `limit`=10, `totalPage`).

> `avatar` is generated from the configured avatar source and is **not affected by `avatar_enabled`** ([avatar.md](../avatar.md)). `likeCount` is always emitted regardless of the likes switch (0 without likes; +1 for a blogger like when `blogger_liked = 1`, [comment_features.md](../comment_features.md) section 5); `GET /admin/stats/users/comments` **does not include** this field.

**Failures**: `400 Invalid query parameters`.
