# 管理接口 · 统计与用户

> 分类：管理接口 / 统计与用户 · 入口：[API 文档索引](../api.md)
> 以下接口均需 `Authorization: Bearer <token>`；时间分桶按 **UTC**。

## 统计概览 (GET `/admin/stats/overview`)

**查询参数**：`range`（可选，默认 `7`）：`7` / `14` / `30` 最近 N 天逐日分桶；`0` 或 `all` 最近 12 个月按月分桶；上限 365 天；非法值按 7 处理。`date` 形如 `2026-04-27`（逐日）或 `2026-04`（逐月）。

**成功**：`200` `Stats fetched successfully`，`data`：
- 基础：`totalComments`、`totalUsers`（按 `author + email` 去重）、`totalPosts`、`statusDistribution { approved, pending, deleted }`
- `recentComments[]`：`{ date, count }`
- `topCommenters[]`：`{ author, email, count, lastCommentDate }`
- 窗口指标：`windowComments`、`prevWindowComments`、`commentsDelta`、`windowUsers`、`prevWindowUsers`、`usersDelta`、`todayComments`、`last7DaysComments`
- `topPosts[]`：`{ postSlug, count, lastCommentDate }`
- 客户端分布：`deviceDistribution[]`、`browserDistribution[]`、`osDistribution[]`，每项 `{ name, count }`
- `latestComments[]`：`{ id, author, email, postSlug, contentText, status, pubDate }`

**指标定义**：

| 字段 | 口径 |
| --- | --- |
| `windowComments` / `prevWindowComments` | 当前窗口与上一个等长窗口内的评论数（含所有状态）。`range=N`（N>1）窗口为 `[今天(UTC) − (N−1) 天, 现在]`，上一窗口紧邻其左侧等长；`range=0` / `all` 为最近 12 个自然月，上一窗口是再往前的 12 个自然月 |
| `commentsDelta` / `usersDelta` | 环比整数百分比 `round((当前 − 上一) / 上一 × 100)`；上一窗口为空时下发 `null`（与 `/admin/verify/overview` 的 `*Delta` 同口径） |
| `windowUsers` / `prevWindowUsers` | 窗口内活跃评论者数，按 `author + email` 去重 |
| `todayComments` / `last7DaysComments` | 今天（UTC 日 00:00 起）/ 最近 7 个 UTC 日（含今天）新增评论数 |
| `topCommenters` | 按 `author + email` 分组，评论数降序取前 5；并列时按最近评论时间降序，再按 `author`、`email` 升序（三端一致） |
| `topPosts` | 按 `post_slug` 分组的评论数排行，最多 5 条，`count` 降序、并列时 `post_slug` 升序 |
| `deviceDistribution` / `browserDistribution` / `osDistribution` | 覆盖所有状态评论，最多 5 档，`count` 降序、并列时 `name` 升序（按 Unicode 码点）。`device` 归成「桌面 / 移动 / 平板 / 未知」，`browser` / `os` 去掉版本号取家族名；无法识别归「未知」；各档位之和 ≤ `totalComments`（差额为长尾） |
| `latestComments` | 最近 5 条评论动态（含所有状态），`pub_date` 降序、并列时 `id` 降序，`contentText` 为纯文本全文 |

> **窗口对齐**：`windowComments` 恒等于 `recentComments` 各项 `count` 之和；`todayComments` / `last7DaysComments` 同按 UTC 日切分。

**失败**：`401` `Invalid token`。

## 认证记录统计概览 (GET `/admin/verify/overview`)

> 统计无感验证的挑战签发、通过、失败与平均耗时；数据来自 `VerifyRecord`（见 [data_table.md](../data_table.md)），仅开启 `comment_verify_enabled` 后产生。分桶与时间键按 **UTC**；`passRate = pass / (pass + fail)`；平均耗时只统计 `pass`；`*Delta` 与紧邻的上一个等长窗口比较，上一窗口无数据时为 `null`。

**查询参数**：
- `days`（默认 30）：`1` 按小时（键如 `2026-04-27T14`）；`7` / `30` / `90` 按天（`2026-04-27`）；`0` 或 `all` 按最近 12 个月（`2026-04`）；上限 365 天，超出按 365 处理；非法值按 30 处理
- `offset`：窗口向前平移的**整窗个数**（可选，默认 0，上限 120）

**成功**：`200` `Verify stats fetched successfully`，`data`：
- `range`：`{ days, offset, from, to, bucket }`（`bucket` 为 `hour` / `day` / `month`）
- `summary`：`{ challenges, challengesDelta, verified, verifiedDelta, failed, failedDelta, avgDurationMs, avgDurationDelta, passRate }`
- `trend[]`：`{ date, challenges, verified, failed }`
- `geoSupported`：只有 Cloudflare Worker 部署为 `true`（地域与运营商来自 `cf.country` / `cf.asOrganization` / `cf.asn`）；Node / Go 部署返回 `false` 且 `topCountries` / `topNetworks` 恒为空数组
- `topCountries[]`：`{ name, count, percent }`；`topNetworks[]`：`{ name, asn, count, percent }`；`topReasons[]`：`{ reason, count, percent }`（窗口内 `event = 'fail'` 的原因计数）

> 所有 Top 榜单的 `percent` = 该条目计数 ÷ 窗口内全部事件数（签发 + 通过 + 失败）。

**失败**：`401` `Invalid token`。

## 认证记录明细 (GET `/admin/verify/records`)

> 分页返回认证记录明细，用于排查失败原因与认证流失。

**查询参数**：`page`（默认 1）、`pageSize`（默认 20，上限 100）、`event`（`all`（默认）/ `challenge` / `pass` / `fail`）、`reason`（失败原因精确匹配，如 `ip mismatch`）、`ip`（来源 IP **前缀**匹配，如 `203.0.113.`）、`slug`（文章标识精确匹配）、`days`（默认 30；`0` 或 `all` 表示全部历史；上限 365）。

**成功**：`200` `Verify records fetched successfully`，`data`：`list[]`（`id`、`createdAt`、`event`、`reason`、`elapsedMs`、`difficulty`、`challengeId`、`postSlug`、`ipAddress`、`origin`、`country`、`network`、`asn`）、`total`、`page`、`pageSize`。

> `createdAt` 为 ISO 8601 UTC 字符串；`elapsedMs` / `difficulty` / `asn` 无数据时为 `null`；`reason` / `challengeId` / `postSlug` / `ipAddress` / `origin` / `country` / `network` 无数据时为空字符串。`country` / `network` / `asn` 仅 Cloudflare Worker 部署有值；`origin` 仅在开启 `comment_verify_domain_enabled` 后有值，被域名校验拒绝的请求也会记录。

**失败**：`401` `Invalid token`。

## 用户列表 (GET `/admin/stats/users`)

> 按用户名 + 邮箱唯一标识用户，显示每个用户的评论统计、是否已拉黑与邮箱验证状态。

**查询参数**：`page`（默认 1）、`limit`（默认 20，上限 100）、`search`（按昵称或邮箱模糊匹配，不区分大小写）、`verified`（`all`（默认）/ `true` / `false`）、`linkStatus`（`all`（默认）/ `dormant` / `trusted` / `normal` / `none`；无法识别的取值不筛选）。**过滤发生在分页之前**，`pagination.totalPage` 反映筛选后的集合；`linkStatus` 四种状态互斥，判定顺序为 `none` → `trusted` → `dormant` → `normal`。

> **判定口径**：`EmailVerification` 存在该邮箱 `verified = 1` 的记录即「已验证」（精确匹配、大小写敏感，与提交评论时跳过邮箱验证一致），记录不过期。`blacklisted` 表示该邮箱在黑名单中。`url` 为该用户（**按归一化邮箱识别身份**，跨文章聚合）最近一次留下的非空个人网址，从没留过链接时为空串；`urlDormant` 表示该链接当前休眠（功能开启且最后一条评论距今**严格大于** `link_dormant_days` 天且未被人工确认；`rejected` / `deleted` 评论不算「来过」），功能关闭时恒为 `false` 而 `url` 照常下发；`urlTrustedUntil`（ISO 8601 UTC）与 `urlTrustedSource`（`admin` / `self`）为人工确认到期时间与来源，无确认为空串，有效期内 `urlDormant` 恒为 `false`。详见 [link_security.md](../link_security.md) 第 2 节。

**成功**：`200` `Users fetched successfully`，`data`：
- `users[]`：`author`、`email`、`url`、`urlDormant`、`urlTrustedUntil`、`urlTrustedSource`、`commentCount`、`approvedCount`、`pendingCount`、`deletedCount`、`firstCommentDate`、`lastCommentDate`、`blacklisted`、`emailVerified`、`emailVerifiedAt`
- `pagination`：`page`、`limit`、`totalPage`

**失败**：`401` `Invalid token`。

## 用户的评论列表 (GET `/admin/stats/users/comments`)

> 获取指定用户的所有评论详情（按 `pub_date` 降序）。

**查询参数**：`author`（作者昵称，必需）、`email`（邮箱，必需）、`page`（页码，默认 1）。

**成功**：`200` `User comments fetched successfully`，`data`：
- `comments[]`：`id`、`pubDate`、`postSlug`、`author`、`email`、`url`、`avatar`、`ipAddress`、`os`、`browser`、`contentText`、`contentHtml`、`status`、`isPinned`、`isFeatured`、`bloggerLiked`（**不含** `likeCount`）
- `pagination`：`page`、`limit`（固定 10）、`totalPage`

> `avatar` 与 `/admin/comments/list` 同口径：按来源配置生成，不受 `avatar_enabled` 影响。

**失败**：`400` `author and email are required`（缺少 `author` / `email`）；`401` `Invalid token`。
