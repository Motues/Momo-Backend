# Admin API · Statistics and users

> Category: Admin API / Statistics and users · Index: [API documentation index](../api.md)
> All endpoints require `Authorization: Bearer <token>`; time buckets use **UTC**.

## Statistics overview (GET `/admin/stats/overview`)

**Query parameters**: `range` (optional, default `7`): `7` / `14` / `30` last N days grouped by day; `0` or `all` last 12 months grouped by month; capped at 365 days; invalid values fall back to 7. `date` looks like `2026-04-27` (daily) or `2026-04` (monthly).

**Success**: `200` `Stats fetched successfully`, `data`:
- Basics: `totalComments`, `totalUsers` (deduplicated by `author + email`), `totalPosts`, `statusDistribution { approved, pending, deleted }`
- `recentComments[]`: `{ date, count }`
- `topCommenters[]`: `{ author, email, count, lastCommentDate }`
- Window metrics: `windowComments`, `prevWindowComments`, `commentsDelta`, `windowUsers`, `prevWindowUsers`, `usersDelta`, `todayComments`, `last7DaysComments`
- `topPosts[]`: `{ postSlug, count, lastCommentDate }`
- Client distribution: `deviceDistribution[]`, `browserDistribution[]`, `osDistribution[]`, each item `{ name, count }`
- `latestComments[]`: `{ id, author, email, postSlug, contentText, status, pubDate }`

**Metric definitions**:

| Field | Definition |
| --- | --- |
| `windowComments` / `prevWindowComments` | Comment count (all statuses) in the current window and the previous equally long window. For `range=N` (N>1), the window is `[today(UTC) − (N−1) days, now]` and the previous window is the equally long window immediately before it; `range=0` / `all` means the last 12 calendar months, and the previous window is the 12 calendar months before that |
| `commentsDelta` / `usersDelta` | Integer percentage change `round((current − previous) / previous × 100)`; `null` when the previous window is empty (same semantics as `*Delta` in `/admin/verify/overview`) |
| `windowUsers` / `prevWindowUsers` | Active commenters in the window, deduplicated by `author + email` |
| `todayComments` / `last7DaysComments` | New comments today (from 00:00 UTC) / in the last 7 UTC days (including today) |
| `topCommenters` | Grouped by `author + email`, top 5 by comment count |
| `topPosts` | Comment count ranking grouped by `post_slug`, at most 5 entries, sorted by `count` descending, ties by `post_slug` ascending |
| `deviceDistribution` / `browserDistribution` / `osDistribution` | Covers comments of all statuses; at most 5 buckets, sorted by `count` descending, ties by `name` ascending (Unicode code points). `device` is normalized to `桌面` / `移动` / `平板` / `未知` (desktop / mobile / tablet / unknown), `browser` / `os` drop version numbers to family names; unrecognized values go to `未知`; the sum of buckets ≤ `totalComments` (the difference is the truncated long tail) |
| `latestComments` | Latest 5 comment activities (all statuses), `pub_date` descending then `id` descending; `contentText` is the full plain text |

> **Window alignment**: `windowComments` always equals the sum of `count` in `recentComments`; `todayComments` / `last7DaysComments` also split by UTC day.

**Failures**: `401` `Invalid token`.

## Verification record statistics (GET `/admin/verify/overview`)

> Statistics for invisible verification: challenge issuance, passes, failures and average solving time. Data comes from the `VerifyRecord` table (see [data_table.md](../data_table.md)) and is produced only when `comment_verify_enabled` is on. Buckets and time keys use **UTC**; `passRate = pass / (pass + fail)`; average duration counts `pass` events only; `*Delta` compares against the immediately preceding equally long window and is `null` when that window has no data.

**Query parameters**:
- `days` (default 30): `1` grouped by hour (keys like `2026-04-27T14`); `7` / `30` / `90` grouped by day (`2026-04-27`); `0` or `all` grouped by month over the last 12 months (`2026-04`); capped at 365 days; invalid values fall back to 30
- `offset`: number of whole windows to shift backward (optional, default 0, max 120)

**Success**: `200` `Verify stats fetched successfully`, `data`:
- `range`: `{ days, offset, from, to, bucket }` (`bucket` is `hour` / `day` / `month`)
- `summary`: `{ challenges, challengesDelta, verified, verifiedDelta, failed, failedDelta, avgDurationMs, avgDurationDelta, passRate }`
- `trend[]`: `{ date, challenges, verified, failed }`
- `geoSupported`: `true` only on Cloudflare Worker deployments (country and network come from `cf.country` / `cf.asOrganization` / `cf.asn`); Node/Go deployments return `false` and `topCountries` / `topNetworks` are always empty arrays
- `topCountries[]`: `{ name, count, percent }`; `topNetworks[]`: `{ name, asn, count, percent }`; `topReasons[]`: `{ reason, count, percent }` (failure reason counts for `event = 'fail'` in the window)

> For every Top list, `percent` = that item count ÷ all events in the window (challenges + passes + failures).

**Failures**: `401` `Invalid token`.

## Verification records (GET `/admin/verify/records`)

> Paginated verification record details for investigating failures and verification drop-off.

**Query parameters**: `page` (default 1), `pageSize` (default 20, max 100), `event` (`all` (default) / `challenge` / `pass` / `fail`), `reason` (exact failure reason, e.g. `ip mismatch`), `ip` (source IP **prefix** match, e.g. `203.0.113.`), `slug` (exact post identifier), `days` (default 30; `0` or `all` means all history; max 365).

**Success**: `200` `Verify records fetched successfully`, `data`: `list[]` (`id`, `createdAt`, `event`, `reason`, `elapsedMs`, `difficulty`, `challengeId`, `postSlug`, `ipAddress`, `origin`, `country`, `network`, `asn`), `total`, `page`, `pageSize`.

> `createdAt` is an ISO 8601 UTC string; `elapsedMs` / `difficulty` / `asn` are `null` when absent; `reason` / `challengeId` / `postSlug` / `ipAddress` / `origin` / `country` / `network` are empty strings when absent. `country` / `network` / `asn` have values only on Cloudflare Worker deployments; `origin` has a value only when `comment_verify_domain_enabled` is on, and requests rejected by domain validation are also recorded.

**Failures**: `401` `Invalid token`.

## User list (GET `/admin/stats/users`)

> Identifies users by username + email and shows per-user comment statistics, blacklist state and email verification state.

**Query parameters**: `page` (default 1), `limit` (default 20, max 100), `search` (fuzzy match on nickname or email, case-insensitive), `verified` (`all` (default) / `true` / `false`), `linkStatus` (`all` (default) / `dormant` / `trusted` / `normal` / `none`; unknown values are not filtered). **Filtering happens before pagination**, so `pagination.totalPage` reflects the filtered set; the four `linkStatus` states are mutually exclusive and evaluated in the order `none` → `trusted` → `dormant` → `normal`.

> **Definitions**: a user is "verified" when `EmailVerification` has a record for that email with `verified = 1` (exact match, case-sensitive, same as skipping email verification on comment submission); records do not expire. `blacklisted` means the email is in the blacklist. `url` is the most recent non-empty personal URL left by that user (**identity is the normalized email**, aggregated across posts), or an empty string if never provided; `urlDormant` indicates whether the link is currently dormant (feature enabled, the last comment is **strictly more than** `link_dormant_days` days ago and the link has not been manually trusted; `rejected` / `deleted` comments do not count as activity). When the feature is off, `urlDormant` is always `false` while `url` is still returned. `urlTrustedUntil` (ISO 8601 UTC) and `urlTrustedSource` (`admin` / `self`) are the manual trust expiry and source, empty strings when untrusted; while trust is active, `urlDormant` is always `false`. See [link_security.md](../link_security.md) section 2.

**Success**: `200` `Users fetched successfully`, `data`:
- `users[]`: `author`, `email`, `url`, `urlDormant`, `urlTrustedUntil`, `urlTrustedSource`, `commentCount`, `approvedCount`, `pendingCount`, `deletedCount`, `firstCommentDate`, `lastCommentDate`, `blacklisted`, `emailVerified`, `emailVerifiedAt`
- `pagination`: `page`, `limit`, `totalPage`

**Failures**: `401` `Invalid token`.

## A user's comments (GET `/admin/stats/users/comments`)

> Returns all comment details for a given user (ordered by `pub_date` descending).

**Query parameters**: `author` (author nickname, required), `email` (required), `page` (default 1).

**Success**: `200` `User comments fetched successfully`, `data`:
- `comments[]`: `id`, `pubDate`, `postSlug`, `author`, `email`, `url`, `avatar`, `ipAddress`, `os`, `browser`, `contentText`, `contentHtml`, `status`, `isPinned`, `isFeatured`, `bloggerLiked` (**no** `likeCount`)
- `pagination`: `page`, `limit` (fixed 10), `totalPage`

> `avatar` follows the same rules as `/admin/comments/list`: generated from the source config and not affected by `avatar_enabled`.

**Failures**: `400` `author and email are required` (missing `author` / `email`); `401` `Invalid token`.
