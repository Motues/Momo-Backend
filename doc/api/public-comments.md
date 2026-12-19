# 公开接口 · 评论

> 分类：公开接口 / 评论与点赞 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 提交评论（POST `/api/comments`）

**请求体**：
```json
{
  "post_slug": "/posts/my-article",
  "author": "张三",
  "email": "zhangsan@example.com",
  "url": "https://example.com",
  "content": "写得真好！",
  "parent_id": null,
  "post_url": "https://blog.example.com/posts/my-article",
  "post_title": "我的文章",
  "notify_reply": true,
  "admin_key": "xxxx",
  "verify_ticket": "eyJ2IjoxLCJpcGgiOi..."
}
```

> `notify_reply` 为可选布尔值（默认按开启处理）：显式 `false` 会将该邮箱加入回复通知退订列表，`true` 会移出；非布尔值返回 `400 notify_reply must be a boolean`。
> `admin_key` 仅在管理员评论密钥开启且邮箱为管理员邮箱时需要；`verify_ticket` 仅在 `comment_verify_enabled` 为 `"true"` 时需要，由 `/api/verify/solution` 下发（与 `comment_verify_provider` 无关：第三方 Turnstile / hCaptcha 也在兑换票据后使用同一个字段）。
> `post_url` 除用于通知邮件里的「查看回复」链接外，还参与**服务端来源校验**（见下方说明），
> 因此自定义前端应传页面的绝对地址（官方组件传的是 `window.location.href`）。

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Comment submitted successfully"
}
```

**响应（失败）**：
```json
{
  "code": 400,
  "message": "Invalid request body"
}
```
```json
{
  "code": 400,
  "message": "Time limit exceeded"
}
```
```json
{
  "code": 403,
  "message": "Your IP has been blocked"
}
```
```json
{
  "code": 403,
  "message": "Your email has been blocked"
}
```
```json
{
  "code": 403,
  "message": "Invalid admin key"
}
```
```json
{
  "code": 403,
  "message": "Request source is not allowed. Add this site to the allow-origin list in the dashboard.",
  "reason": "ORIGIN_NOT_ALLOWED"
}
```
```json
{
  "code": 403,
  "message": "Request source is not allowed. Add this site to the allow-origin list in the dashboard.",
  "reason": "DOMAIN_NOT_ALLOWED"
}
```
```json
{
  "code": 403,
  "message": "Human verification failed or expired",
  "reason": "VERIFY_REQUIRED"
}
```

> 当 `comment_verify_enabled` 设为 `"true"` 时，必须携带有效的 `verify_ticket`，否则返回上面的 `VERIFY_REQUIRED`。
> 使用管理员评论密钥验证通过的博主评论不受此限制。
>
> `DOMAIN_NOT_ALLOWED` 来自**来源域名绑定**（`comment_verify_domain_enabled`，默认关闭）：
> 它比下面的普通来源校验更严，且**排在它前面**执行 —— `allow_origin` 为空或为 `*` 时不会放行，
> 票据还必须与本请求同域。详见「人机验证」章节的「六、来源域名绑定」。

> **服务端来源校验**：`allow_origin` 配置成白名单（非空且不含 `*`）时，提交评论会**先**校验请求声明的来源 ——
> 请求头 `Origin`、请求头 `Referer`、请求体 `post_url` 三者中**所有存在的来源都必须落在白名单内**，
> 且至少要有一个可判定；三者全缺、值无法解析（`Origin: null`、相对地址的 `post_url`、非 `http(s)` 协议）
> 或任一不匹配，一律返回 `403`（`reason: "ORIGIN_NOT_ALLOWED"`），**不写入评论、不发送任何邮件**
> （站长通知、回复通知、邮箱验证邮件都在校验之后）。
>
> 这道校验堵的是「fork 一份前端 + 在自己服务器上转发请求」的用法：CORS 是浏览器机制，
> 只决定浏览器能不能读响应，对服务端到服务端的转发完全无效（对方站点能用你的 SMTP 发信正是这样发生的）。
>
> 白名单条目可写完整来源（`https://a.com`、`http://localhost:17171`）或裸主机名（`a.com`，此时忽略 scheme 与端口）；
> 大小写、尾斜杠与默认端口（`http:80` / `https:443`）会被归一化；**不支持通配符子域**。
> 校验口径由 `doc/vectors/origin-v1.json` 在 Node / Go / Worker 三端钉死。
> 合法部署示例：浏览器直连时 `Origin` 命中即可；若站点自己做了服务端转发（无 `Origin`/`Referer`），
> 只要把页面的 `post_url` 原样透传，同样能通过。

> **评论频率限制**：同一 IP 60 秒内只能提交一条评论，超出返回 `429`。
> **例外**：`email` 等于 `admin_email` 的评论（管理员本人）不受该 60 秒冷却限制。

> 当 `comment_auto_approve` 设为 `"false"` 时，评论提交后状态为 `"pending"`，需在管理后台审核通过后才会公开显示。

> **审核自动化（垃圾规则）**：`comment_auto_approve` 为其它取值（默认开启）时，
> 提交的评论会先过一遍垃圾规则，**命中任一规则 → `"pending"`，未命中 → `"approved"`**：
> - `comment_spam_keywords`：命中的关键词，不区分大小写，检查正文 / 昵称 / 个人网址；
> - `comment_spam_max_links`：正文中的 `http(s)://` 链接与裸 `www.` 链接，加上个人网址字段（计 1）超过该值；
> - `comment_spam_min_length`：正文（按 Unicode 码点、忽略首尾空白）短于该值；
> - `comment_spam_duplicate_window`：同一 IP 在时间窗内提交过**完全相同**的正文。
>
> **四项阈值默认全部为 `"0"`（不启用）**，因此升级后行为与本功能上线前完全一致，不会凭空拦下任何评论；
> 建议按需填写（链接 `3` / 正文 `5` 字符 / 重复 `10` 分钟），或用 `0` 单独关闭某条规则。
> 使用管理员评论密钥验证通过的博主评论不受规则影响，与 `comment_verify_enabled` 的豁免一致。

> **字段长度上限**（超出返回 `400`）：
> `content` ≤ 2000 字符、`author` ≤ 100、`email` ≤ 254、`url` ≤ 500、`post_slug` ≤ 200。
> 字段类型不是字符串时同样返回 `400`。

> **`url` 协议白名单**：仅接受 `http:`、`https:`、`mailto:` 以及不带协议的相对路径，
> 其他协议（`javascript:`、`vbscript:`、`data:` 等，含 `java\nscript:` 这类控制字符变体）
> 会被丢弃为空。后台编辑与数据导入路径同样执行该校验。

> **邮箱验证**：当 `email_verify_enabled` 设为 `"true"` 且 SMTP 已配置时：
> - **必须先填写 `verify_base_url`（API 地址）**：验证邮件里的链接由它拼出；地址为空时
>   `PUT /admin/settings` 会拒绝开启（`400 邮箱验证开启时必须填写 API 地址`）
> - 如果评论者的邮箱尚未验证，评论状态会被设为 `"pending"`
> - 系统会自动发送验证邮件到评论者邮箱
> - 验证通过后，所有来自该邮箱的待审核评论会自动变为 `"approved"`
> - 后续该邮箱的评论将正常发布（遵守 `comment_auto_approve` 设置）
> - 响应消息会变为 `"Comment submitted. Please verify your email to publish the comment."`

## 获取评论（GET `/api/comments`）

> 🔒 仅返回 `status = 'approved'` 的评论

**查询参数**：
- `post_slug`：博客文章唯一标识（必需）
- `page`：查询页数（默认 1）
- `limit`：每页的评论数量（默认 20，最大 50）
- `nested`：评论是否使用嵌套结果返回（默认 true）
- `sort`：排序方式，`oldest`（最早在前）/ `newest`（最新在前）/ `hottest`（最热门）。
  **缺省或非法值不报错**，自动回落为后台设置的生效默认排序。排序规则三端一致：
  - **根评论**：`oldest` → `pub_date ASC, id ASC`；`newest` → `pub_date DESC, id DESC`；
    `hottest` → `likeCount DESC, pub_date DESC, id DESC`（同赞新在前）；
  - **回复**（`nested=true`，逐层递归）：**永远** `pub_date ASC, id ASC`，保持对话顺序，不受根排序影响；
  - **扁平模式**（`nested=false`）：整个列表按所选排序；
  - **分页**作用于已排序结果的根评论（`nested`）/ 整表（`flat`）。
  `comment_sort_options` 只控制前台展示哪些按钮，**不限制** `sort` 参数；点赞关闭时 `hottest`
  等价于 `newest`。
  详细口径（含点赞 meta 与 `likeCount` / `liked` 下发条件）见 [comment_features.md](../comment_features.md) 第 2 节。

> **限流**：同一 IP 每分钟最多请求 120 次，超出返回 `429`。
> 客户端 IP 的判定方式见各后端 README 中的 `TRUST_PROXY` 说明。
>
> **隐私**：响应中不包含评论者邮箱；`admin_email_hash` / `admin_email_hashes` 仅在后台开启「博主评论密钥」
> （`admin_comment_key_enabled = "true"`）时才下发，否则为空字符串 / 空数组。

**响应（成功）**：
`GET /api/comments?post_slug=...&nested=false`

> 下面两份示例均按 `comment_likes_enabled = "true"` 展示：此时每条评论对象才带
> `likeCount` / `liked`。点赞关闭时这两个字段**完全不下发**；`data` 顶层的四个
> `comment_*` 字段无论开关如何都始终存在（其中 `comment_sort_options` 是数组）。

```json
{
  "code": 200,
  "message": "Comments fetched successfully",
  "data": {
    "comments": [
      {
        "id": 123,
        "author": "张三",
        "url": "https://example.com",
        "avatar": "https://example.com/avatar.png",
        "contentText": "写得真好！",
        "contentHtml": "<p>写得真好！</p>",
        "pubDate": "2025-10-23T10:00:00Z",
        "parentId": null,
        "isBlogger": false,
        "urlDormant": false,
        "likeCount": 3,
        "liked": false
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalPage": 1
    },
    "blogger_badge_enabled": "true",
    "blogger_badge_text": "博主",
    "placeholder_name": "输入昵称",
    "placeholder_email": "输入邮箱",
    "placeholder_content": "写下你的评论...",
    "placeholder_url": "https://",
    "admin_comment_key_configured": "false",
    "admin_email_hash": "xxxxx",
    "admin_email_hashes": ["xxxxx", "yyyyy"],
    "verify_enabled": "false",
    "verify_honeypot": "",
    "verify_version": "2",
    "emoji_enabled": "true",
    "emoji_cdn_url": "https://open.motues.top/emoji/owo.json",
    "emoji_cdn_urls": ["https://open.motues.top/emoji/owo.json"],
    "comment_likes_enabled": "true",
    "comment_sort_order": "oldest",
    "comment_sort_switchable": "true",
    "comment_sort_options": ["newest", "oldest"]
  }
}
```

`GET /api/comments?post_slug=...&nested=true`

```json
{
  "code": 200,
  "message": "Comments fetched successfully",
  "data": {
    "comments": [
      {
        "id": 123,
        "author": "张三",
        "url": "https://example.com",
        "avatar": "https://example.com/avatar.png",
        "contentText": "写得真好！",
        "contentHtml": "<p>写得真好！</p>",
        "pubDate": "2025-10-23T10:00:00Z",
        "isBlogger": true,
        "urlDormant": false,
        "likeCount": 3,
        "liked": false,
        "replies": [
          {
            "id": 124,
            "author": "李四",
            "url": "https://example.com",
            "avatar": "https://example.com/avatar.png",
            "contentText": "同意",
            "contentHtml": "<p>同意</p>",
            "pubDate": "2025-10-23T11:00:00Z",
            "isBlogger": false,
            "urlDormant": false,
            "likeCount": 0,
            "liked": false,
            "replies": []
          }
        ]
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalPage": 1
    },
    "blogger_badge_enabled": "true",
    "blogger_badge_text": "博主",
    "placeholder_name": "输入昵称",
    "placeholder_email": "输入邮箱",
    "placeholder_content": "写下你的评论...",
    "placeholder_url": "https://",
    "admin_comment_key_configured": "false",
    "admin_email_hash": "xxxxx",
    "admin_email_hashes": ["xxxxx", "yyyyy"],
    "verify_enabled": "false",
    "verify_honeypot": "",
    "verify_version": "2",
    "emoji_enabled": "true",
    "emoji_cdn_url": "https://open.motues.top/emoji/owo.json",
    "emoji_cdn_urls": ["https://open.motues.top/emoji/owo.json"],
    "comment_likes_enabled": "true",
    "comment_sort_order": "oldest",
    "comment_sort_switchable": "true",
    "comment_sort_options": ["newest", "oldest"]
  }
}
```

**响应（失败）**：

```json
{
  "code": 400,
  "message": "post_slug is required"
}
```
---

## 评论对象字段说明（`GET /api/comments`）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` / `author` / `contentText` / `contentHtml` / `pubDate` | — | 既有字段 |
| `avatar` | string | 评论者头像地址，由服务端按邮箱与 **头像设置**（`avatar_enabled` / `avatar_source` / `avatar_custom_url`）生成；关闭开关时所有评论统一为内置默认头像。见 [avatar.md](../avatar.md) |
| `url` | string \| null | 评论者个人网站（已过协议白名单：http/https/mailto/相对路径） |
| `parentId` | number \| null | 回复的父评论（仅平面结构 `nested=false` 有） |
| `replies` | array | 子评论（仅嵌套结构 `nested=true` 有） |
| `isBlogger` | boolean | 该评论者邮箱是否命中**管理员邮箱列表** |
| `urlDormant` | boolean | **链接安全审查**：该评论的个人网址是否处于「休眠」。功能关闭、没有网址、无法判定、或该链接被管理员**人工确认**且未过期时恒为 `false`（见 [link_security.md](../link_security.md) 第 2 节） |
| `isPinned` | boolean | 已开启 `comment_pin_enabled` 且该评论被管理员置顶；置顶评论在公开列表顶层排序时优先 |
| `isFeatured` | boolean | 已开启 `comment_featured_enabled` 且该评论被管理员标为精选 |
| `bloggerLiked` | boolean | 已开启 `blogger_like_enabled` 且该评论被管理员标记为博主赞 |
| `likeCount` | number | **仅当 `comment_likes_enabled = "true"` 时下发**（关闭时该字段完全不存在）：该评论的点赞数（含博主赞：`blogger_liked = 1` 时额外 +1），无点赞为 `0` |
| `liked` | boolean | **仅当 `comment_likes_enabled = "true"` 时下发**：**当前请求者本人**（按客户端 IP 哈希识别，与点赞接口同口径）是否已赞 |

> `likeCount` / `liked` 只在点赞总开关开启时出现；`nested=true` 时根评论与每层回复都带。
> `likeCount` 已计入 `blogger_liked = 1` 的额外 +1，与 `hottest` 排序、点赞接口返回值同一口径。
> 该口径见 [comment_features.md](../comment_features.md) 第 2.4 节。

> **读取这个接口有一个副作用**：当本页出现「刚进入休眠」的链接时，服务端会**异步**给评论者本人
> 发一封提醒邮件（他可以确认仍在用或换新链接）。邮件不影响响应内容与时延，且同一次休眠只会提醒一次
> （每个请求最多 3 封）。见 [link_security.md](../link_security.md) 第 2.7 节。

`data` 里与评论列表同级的元信息还包含：
- `emoji_cdn_urls`（数组）/ `emoji_cdn_url`（= 第一个地址，兼容旧前端）；
- `admin_email_hashes`（数组，仅管理员密钥开启时下发）/ `admin_email_hash`（= 通知邮箱的哈希，兼容旧前端）；
- `comment_likes_enabled` / `comment_sort_order` / `comment_sort_switchable`（**始终存在、均为字符串**）：
  点赞开关生效值、**生效默认排序**（不是本次请求的 `sort`）、访客能否切换排序；
- `comment_sort_options`（**始终存在、数组**）：前台显示的排序方式，按显示顺序
  （默认 `["newest","oldest"]`；点赞关闭时不包含 `hottest`）。
  见 [comment_features.md](../comment_features.md) 第 2.3 节。

---


## 公开评论数（GET `/api/comments/count`）

> 只统计 `status = approved` 的评论；与应用公开列表共用同一组限流设置。

**查询参数**：`post_slug`（必需，trim 后不能为空）

```json
{
  "code": 200,
  "message": "Comment count fetched",
  "data": { "count": 12 }
}
```

缺少 `post_slug` 返回 `400 post_slug is required`；超出限流返回 `429 Too many requests. Please slow down.`。

## 回复通知退订页（GET `/api/comments/unsubscribe`）

> 回复通知邮件里的链接，`token` 为 HMAC 签名的一次性退订凭据；成功返回简单 HTML 页并写入退订列表。

- 有效 token：`200 text/html`，页面显示「已退订回复通知」
- 缺失/无效 token：`400 text/html`，页面显示「退订链接无效」

退订与偏好规则见 [notifications.md](../notifications.md)。

## 评论点赞（POST `/api/comments/:id/like`）

> 公开、无鉴权。点赞是**幂等**操作：重复点赞返回 `200` 与最新状态，不会产生重复记录。

**路径参数**：
- `id`：评论 id（十进制正整数；`"01"` 视为 1，`0` / 负数 / 小数 / 非数字一律 `400`）

**成功响应（HTTP 200）**：

```json
{
  "code": 200,
  "message": "Comment liked",
  "data": {
    "commentId": 12,
    "likeCount": 3,
    "liked": true
  }
}
```

- `likeCount` 是执行点赞后的**最新**总数，`liked` 恒为 `true`；
- 访客身份 = `sha256_hex(原始客户端 IP 字符串)`，**每个 IP 对同一条评论只能投一票**；
- **限流**：同一 IP **30 次 / 60 秒**（点赞与取消点赞共用同一个桶），超出返回 `429`；
- 这两个点赞写接口**不做** `allow_origin` 来源校验（只限流）；
- 详情见 [comment_features.md](../comment_features.md) 第 3 节。

**失败响应**（按判定顺序：功能关闭 `403` → id 非法 `400` → 限流 `429` → 评论不存在/未过审 `404`）：

```json
{
  "code": 403,
  "message": "Comment likes are disabled"
}
```

```json
{
  "code": 400,
  "message": "Invalid comment id"
}
```

```json
{
  "code": 429,
  "message": "Too many requests. Please slow down."
}
```

```json
{
  "code": 404,
  "message": "Comment not found"
}
```

> 评论不存在、或 `status` 不是 `approved`（`pending` / `rejected` / `deleted`）都按 `404` 处理。

---

## 取消评论点赞（DELETE `/api/comments/:id/like`）

> 公开、无鉴权。**幂等**：重复取消返回 `200` 与最新状态，本来没点过赞也不报错。

**路径参数**：
- `id`：评论 id（同 `POST`，非正整数一律 `400`）

**成功响应（HTTP 200）**：

```json
{
  "code": 200,
  "message": "Comment unliked",
  "data": {
    "commentId": 12,
    "likeCount": 2,
    "liked": false
  }
}
```

**失败响应**：与 `POST` 完全一致（同样的错误文案与优先级 `403` → `400` → `429` → `404`），
示例见上一节。限流桶与 `POST` 共用（30 次 / 60 秒 / IP）。

---
