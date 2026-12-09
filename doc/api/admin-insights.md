# 管理接口 · 统计与用户

> 分类：管理接口 / 统计与用户 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 统计概览 (GET `/admin/stats/overview`)

> 获取整体数据统计，包括评论数、用户数、状态分布、趋势等

**查询参数**：
- `range`：时间范围（可选，默认 7）
  - `7` — 最近 7 天（逐日）
  - `14` — 最近 14 天（逐日）
  - `30` — 最近 30 天（逐日）
  - `0` 或 `all` — 最近 12 个月（按月聚合）
  - 上限 365 天，超出按 365 处理；非法值按默认 7 处理

> 分桶时区：三端统一按 **UTC** 聚合（`strftime(..., 'unixepoch')`），返回的 `date` 形如 `2026-04-27`（逐日）或 `2026-04`（逐月）。

**响应（成功）**：
`GET /admin/stats/overview?range=7`

```json
{
  "code": 200,
  "message": "Stats fetched successfully",
  "data": {
    "totalComments": 100,
    "totalUsers": 25,
    "totalPosts": 10,
    "statusDistribution": {
      "approved": 80,
      "pending": 15,
      "deleted": 5
    },
    "recentComments": [
      { "date": "2026-04-21", "count": 5 },
      { "date": "2026-04-22", "count": 3 },
      { "date": "2026-04-23", "count": 8 },
      { "date": "2026-04-24", "count": 2 },
      { "date": "2026-04-25", "count": 7 },
      { "date": "2026-04-26", "count": 4 },
      { "date": "2026-04-27", "count": 6 }
    ],
    "topCommenters": [
      { "author": "张三", "email": "zhangsan@example.com", "count": 15, "lastCommentDate": "2026-04-27T10:00:00.000Z" },
      { "author": "李四", "email": "lisi@example.com", "count": 10, "lastCommentDate": "2026-04-26T08:00:00.000Z" }
    ],
    "windowComments": 12,
    "prevWindowComments": 8,
    "commentsDelta": 50,
    "windowUsers": 6,
    "prevWindowUsers": 5,
    "usersDelta": 20,
    "todayComments": 3,
    "last7DaysComments": 12,
    "topPosts": [
      { "postSlug": "/posts/hello", "count": 30, "lastCommentDate": "2026-04-27T10:00:00.000Z" },
      { "postSlug": "/posts/second", "count": 12, "lastCommentDate": "2026-04-25T09:30:00.000Z" }
    ],
    "deviceDistribution": [
      { "name": "桌面", "count": 60 },
      { "name": "移动", "count": 35 },
      { "name": "未知", "count": 5 }
    ],
    "browserDistribution": [
      { "name": "Chrome", "count": 55 },
      { "name": "未知", "count": 20 },
      { "name": "Safari", "count": 15 }
    ],
    "osDistribution": [
      { "name": "Windows", "count": 40 },
      { "name": "Android", "count": 25 },
      { "name": "未知", "count": 20 }
    ],
    "latestComments": [
      { "id": 128, "author": "张三", "email": "zhangsan@example.com", "postSlug": "/posts/hello", "contentText": "写得很好，学到了。", "status": "pending", "pubDate": "2026-04-27T10:00:00.000Z" },
      { "id": 127, "author": "李四", "email": "lisi@example.com", "postSlug": "/posts/second", "contentText": "收藏了", "status": "approved", "pubDate": "2026-04-26T08:00:00.000Z" }
    ]
  }
}
```

`GET /admin/stats/overview?range=0`

```json
{
  "code": 200,
  "message": "Stats fetched successfully",
  "data": {
    "recentComments": [
      { "date": "2025-06", "count": 12 },
      { "date": "2025-07", "count": 8 },
      { "date": "2025-08", "count": 15 },
      { "date": "2025-09", "count": 0 },
      { "date": "2025-10", "count": 22 },
      { "date": "2025-11", "count": 18 },
      { "date": "2025-12", "count": 5 },
      { "date": "2026-01", "count": 10 },
      { "date": "2026-02", "count": 7 },
      { "date": "2026-03", "count": 14 },
      { "date": "2026-04", "count": 9 },
      { "date": "2026-05", "count": 3 }
    ]
  }
}
```

**新增字段口径**（三端逐字一致，管理面板数据统计页使用）：

| 字段 | 口径 |
| --- | --- |
| `windowComments` / `prevWindowComments` | 当前窗口与**上一个等长窗口**内的评论数（含所有状态）。窗口就是 `range`：`range=N`（N>1）为 `[今天(UTC) − (N−1) 天, 现在]`，上一窗口紧邻其左侧等长；`range=0`/`all` 为「最近 12 个自然月」，上一窗口是再往前的 12 个自然月 |
| `commentsDelta` / `usersDelta` | 环比**整数百分比** `round((当前 − 上一) / 上一 × 100)`；上一窗口为空时下发 `null`（不返回 0/100%，避免前端显示「持平」这种假结论）。与 `/admin/verify/overview` 的 `*Delta` 同一口径 |
| `windowUsers` / `prevWindowUsers` | 窗口内活跃评论者数，按 `author + email` 去重（与 `totalUsers` 同口径，只统计窗口内出现过的） |
| `todayComments` | 今天（**UTC 日** 00:00 起）新增评论数 |
| `last7DaysComments` | 最近 7 个 UTC 日（含今天）新增评论数 |
| `topPosts` | 按 `post_slug` 分组的评论数排行，最多 5 条，`count` 降序、并列时 `post_slug` 升序 |
| `deviceDistribution` / `browserDistribution` / `osDistribution` | 客户端分布，最多 5 档，`count` 降序、并列时 `name` 升序（按 Unicode 码点）。`device` 归成「桌面 / 移动 / 平板 / 未知」，`browser`/`os` 去掉版本号取家族名；无法识别（空值、纯空白、整条原始 UA）归入「未知」 |
| `latestComments` | 最近 5 条评论动态（含所有状态），`pub_date` 降序、并列时 `id` 降序，`contentText` 为纯文本全文（由前端截断展示） |

> **窗口起点与趋势分桶严格对齐**：`windowComments` 恒等于 `recentComments` 各项 `count` 之和，
> 因此 `windowComments` 与折线图不会给出互相矛盾的数字。
>
> **UTC 日切分**：`todayComments` / `last7DaysComments` 与趋势分桶同一时区口径（UTC）——
> 服务端时区随部署形态变化（Worker 恒为 UTC，自建 Node/Go 取决于宿主），因此不能按服务器本地日切分。
>
> **分布口径的唯一事实来源**是 `doc/vectors/stats-distribution-v1.json`，
> Node / Go / Worker 三端各自读取同一份 fixture 复算（`nodejs/src/utils/comment/statsDistribution.ts`、
> `go/internal/pkg/utils/comment/stats_distribution.go`、`worker/src/utils/comment/statsDistribution.ts`）。
> 分布覆盖**所有状态**的评论（含待审核与已删除），因此各档位之和 ≤ `totalComments`，
> 差额即被 5 档上限截断的长尾，由面板合并显示为「其他」。

**响应（失败）**：
```json
{
  "code": 401,
  "message": "Invalid token"
}
```

## 认证记录统计概览 (GET `/admin/verify/overview`)

> 统计评论区**无感验证（人机验证）**的每一次认证：签发挑战数、通过数、失败数、平均解题耗时，
> 以及趋势折线与 Top 榜单。数据来自 `VerifyRecord` 表（见 [data_table.md](../data_table.md)），
> 只有开启 `comment_verify_enabled` 后才会产生记录。
>
> 统计口径（三端逐条一致）：分桶与时间键统一按 **UTC**；`passRate = pass / (pass + fail)`；
> 平均耗时只统计 `pass` 事件；`*Delta` 与紧邻的上一个等长窗口比较，上一窗口无数据时为 `null`。

**查询参数**：
- `days`：统计窗口天数（可选，默认 `30`）
  - `1` — 最近 24 小时（按小时分桶，键形如 `2026-04-27T14`）
  - `7` / `30` / `90` — 最近 N 天（按天分桶，键形如 `2026-04-27`）
  - `0` 或 `all` — 最近 12 个月（按月分桶，键形如 `2026-04`）
  - 上限 365 天，超出按 365 处理；非法值按默认 30 处理
- `offset`：窗口向前平移的**整窗个数**（可选，默认 `0`，上限 120）—— 对应管理面板上的左右箭头

**响应（成功）**：
`GET /admin/verify/overview?days=30&offset=0`

```json
{
  "code": 200,
  "message": "Verify stats fetched successfully",
  "data": {
    "range": {
      "days": 30,
      "offset": 0,
      "from": "2026-03-28T00:00:00.000Z",
      "to": "2026-04-26T23:59:59.999Z",
      "bucket": "day"
    },
    "summary": {
      "challenges": 2400000,
      "challengesDelta": 20,
      "verified": 2200000,
      "verifiedDelta": 11,
      "failed": 142000,
      "failedDelta": -85,
      "avgDurationMs": 5000,
      "avgDurationDelta": -12,
      "passRate": 93.9
    },
    "trend": [
      { "date": "2026-04-25", "challenges": 120, "verified": 110, "failed": 7 },
      { "date": "2026-04-26", "challenges": 98, "verified": 90, "failed": 5 }
    ],
    "geoSupported": true,
    "topCountries": [
      { "name": "US", "count": 85200, "percent": 30.1 },
      { "name": "GB", "count": 25400, "percent": 9.0 }
    ],
    "topNetworks": [
      { "name": "Comcast Cable Communications", "asn": 7922, "count": 20200, "percent": 7.1 }
    ],
    "topReasons": [
      { "reason": "ip mismatch", "count": 1200, "percent": 0.4 },
      { "reason": "challenge expired", "count": 320, "percent": 0.1 }
    ]
  }
}
```

> **`geoSupported`**：只有 Cloudflare Worker 部署为 `true`（地域与运营商来自请求对象上的
> `cf.country` / `cf.asOrganization` / `cf.asn`）。Node 与 Go 部署返回 `false`，且
> `topCountries` / `topNetworks` 恒为空数组，管理面板据此隐藏这两块榜单。
>
> **`topReasons`** 三端都有数据，取窗口内 `event = 'fail'` 的原因计数。
> Top 榜单的 `percent` 为「该条目计数 ÷ 窗口内全部事件数（签发 + 通过 + 失败）」。

**响应（失败）**：
```json
{
  "code": 401,
  "message": "Invalid token"
}
```

## 认证记录明细 (GET `/admin/verify/records`)

> 分页返回认证记录明细，用于排查「某个 IP 为什么一直失败」「某篇文章的认证流失」这类问题。

**查询参数**：
- `page`：页码（可选，默认 1）
- `pageSize`：每页条数（可选，默认 20，上限 100）
- `event`：`all`（默认）| `challenge` | `pass` | `fail`
- `reason`：失败原因精确匹配，例如 `ip mismatch`
- `ip`：来源 IP **前缀**匹配（便于按网段排查），如 `203.0.113.`
- `slug`：文章标识精确匹配
- `days`：时间窗口天数（可选，默认 30；`0` 或 `all` 表示全部历史）

**响应（成功）**：
`GET /admin/verify/records?page=1&pageSize=20&event=fail&days=30`

```json
{
  "code": 200,
  "message": "Verify records fetched successfully",
  "data": {
    "list": [
      {
        "id": 10241,
        "createdAt": "2026-04-26T12:34:56.789Z",
        "event": "fail",
        "reason": "ip mismatch",
        "elapsedMs": 4200,
        "difficulty": 1000000,
        "challengeId": "3Qk9mZ2f1sV0xA",
        "postSlug": "/posts/hello-world",
        "ipAddress": "203.0.113.42",
        "origin": "https://myblog.com",
        "country": "US",
        "network": "Comcast Cable Communications",
        "asn": 7922
      }
    ],
    "total": 142,
    "page": 1,
    "pageSize": 20
  }
}
```

> `createdAt` 为 ISO 8601 UTC 字符串；`elapsedMs` / `difficulty` / `asn` 在无数据时为 `null`；
> `reason` / `challengeId` / `postSlug` / `ipAddress` / `origin` / `country` / `network` 无数据时为空字符串。
> `country` / `network` / `asn` 同样只有 Cloudflare Worker 部署有值。
> `origin` 仅在开启来源域名绑定（`comment_verify_domain_enabled`）后有值；**被域名校验拒绝的请求也会记录**，
> 因此这一列是发现「谁在尝试中转」的直接线索（管理面板「认证记录」页有对应的「来源域名」列）。

**响应（失败）**：
```json
{
  "code": 401,
  "message": "Invalid token"
}
```

## 用户列表 (GET `/admin/stats/users`)

> 按用户名+邮箱唯一标识用户，显示每个用户的评论统计，标记邮箱是否已被拉黑，以及该邮箱是否已通过邮箱验证。

**查询参数**：
- `page`：查询页数（默认 1）
- `limit`：每页用户数（默认 20）
- `search`：搜索关键字（可选），按昵称或邮箱模糊匹配（不区分大小写）
- `verified`：按邮箱验证状态筛选（可选）。`all`（默认，不筛选）/ `true`（仅已验证）/ `false`（仅未验证）
- `linkStatus`：按**网站链接状态**筛选（可选，默认 `all`）。`dormant`（休眠）/ `trusted`
  （人工确认或本人确认且未过期）/ `normal`（正常）/ `none`（从未留过链接）；
  无法识别的取值不筛选。**过滤发生在分页之前**，`pagination.totalPage` 反映筛选后的集合

> `linkStatus` 的四种状态互斥，判定顺序就是上面列出的顺序（同一口径也用于面板的筛选下拉框）。

> **判定口径**：只要 `EmailVerification` 表中存在该邮箱 `verified = 1` 的记录即视为「已验证」，
> 与提交评论时跳过邮箱验证的判定完全一致（邮箱为精确匹配，大小写敏感）。
> 验证记录不会过期，因此用户验证过一次后，后续评论都不再需要重复验证。

**响应（成功）**：
`GET /admin/stats/users?search=张三`
`GET /admin/stats/users?verified=false`

```json
{
  "code": 200,
  "message": "Users fetched successfully",
  "data": {
    "users": [
      {
        "author": "张三",
        "email": "zhangsan@example.com",
        "url": "https://zhangsan.example.com",
        "urlDormant": false,
        "urlTrustedUntil": "",
        "urlTrustedSource": "",
        "commentCount": 15,
        "approvedCount": 12,
        "pendingCount": 2,
        "deletedCount": 1,
        "firstCommentDate": "2024-01-01T00:00:00.000Z",
        "lastCommentDate": "2026-04-27T10:00:00.000Z",
        "blacklisted": false,
        "emailVerified": true,
        "emailVerifiedAt": "2026-04-20T08:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalPage": 2
    }
  }
}
```

> `blacklisted` 为 `true` 表示该用户的邮箱已在邮箱黑名单中，无法再提交评论。
>
> `url` / `urlDormant`（1.8.0 新增）是「网站链接」列的数据源，口径与公开评论区的同名字段一致
> （见 [link_security.md](../link_security.md) 第 2 节）：
> `url` 是该用户（**按归一化邮箱识别身份**，跨文章聚合）**最近一次留下的非空个人网址**，
> 从没留过链接时为空串；`urlDormant` 表示该链接当前是否「休眠」
> （功能开启 && 有网址 && 该邮箱最后一条评论距今**严格大于** `link_dormant_days` 天 &&
> 该链接未被管理员人工确认；
> `rejected` / `deleted` 的评论不算「来过」）。功能关闭时 `urlDormant` 恒为 `false`，但 `url` 照常下发。
>
> `urlTrustedUntil`（同批新增）是该 `(邮箱, 网址)` 的**人工确认到期时间**（ISO 8601 UTC）；
> 未确认或确认已过期时为空串。确认有效期间 `urlDormant` 恒为 `false`
> （见 [link_security.md](../link_security.md) 第 2.4 节）。
>
> `urlTrustedSource` 是确认来源：`admin`（管理员在用户列表人工确认）/ `self`
> （评论者本人从提醒邮件里确认）；无确认时为空串。

## 用户的评论列表 (GET `/admin/stats/users/comments`)

> 获取指定用户的所有评论详情

**查询参数**：
- `author`：作者昵称（必需）
- `email`：邮箱（必需）
- `page`：查询页数（默认 1）

**响应（成功）**：
```json
{
  "code": 200,
  "message": "User comments fetched successfully",
  "data": {
    "comments": [
      {
        "id": 123,
        "pubDate": "2025-10-23T10:00:00Z",
        "postSlug": "/posts/my-article",
        "author": "张三",
        "email": "zhangsan@example.com",
        "url": null,
        "avatar": "https://open.motues.top/avatar?name=f0c3acd8a5e2b954b76bfd774a667cf1&mode=cravatar&variant=beam",
        "ipAddress": "192.168.1.1",
        "os": "Windows 10",
        "browser": "Chrome 96",
        "contentText": "写得真好！",
        "contentHtml": "<p>写得真好！</p>",
        "status": "approved"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "totalPage": 2
    }
  }
}
```

> `avatar` 与 `/admin/comments/list` 同口径：按来源配置生成，不受 `avatar_enabled` 影响。

**响应（失败）**：
```json
{
  "code": 400,
  "message": "author and email are required"
}
```

---
