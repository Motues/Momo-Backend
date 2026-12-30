# 公开接口 · 评论

> 分类：公开接口 / 评论与点赞 · 入口：[API 文档索引](../api.md)

## 提交评论（POST `/api/comments`）

请求体 JSON：`post_slug`、`author`、`email`、`content` 必填非空字符串；`url`、`parent_id`、`post_url`、`post_title` 可选；`notify_reply`、`admin_key`、`verify_ticket` 可选。

| 字段 | 说明 |
| --- | --- |
| `post_slug` / `author` / `email` / `content` | 文章标识 / 昵称 / 邮箱 / Markdown 正文；上限 200 / 100 / 254 / 2000 字符，非字符串或超长返回 `400` |
| `url` | 个人网址，上限 500；仅接受 `http:`、`https:`、`mailto:` 或无协议相对路径，其他协议（`javascript:`、`vbscript:`、`data:` 及控制字符变体）丢弃为空；后台编辑与导入同规则 |
| `parent_id` / `post_title` | 父评论 id / 文章标题（邮件用），均可选 |
| `post_url` | 页面绝对地址，用于通知邮件「查看回复」链接及来源校验（自定义前端传 `window.location.href`） |
| `notify_reply` | 可选布尔值（默认开启）：`false` 将邮箱加入回复通知退订列表，`true` 移出；非布尔值返回 `400 notify_reply must be a boolean` |
| `admin_key` | 管理员评论密钥开启且邮箱为管理员邮箱时需要；错误返回 `403 Invalid admin key` |
| `verify_ticket` | 仅 `comment_verify_enabled = "true"` 时需要，由 `/api/verify/solution` 下发；第三方 provider 同字段 |

必填缺失/为空返回 `400 post_slug, author, email, and content are required`；超长返回 `400 Field too long (content ≤ 2000, author ≤ 100, email ≤ 254, url ≤ 500, post_slug ≤ 200)`；请求体无法解析返回 `400 Invalid request body`。

**服务端来源校验**：`allow_origin` 非空且不含 `*` 时，`Origin`、`Referer`、`post_url` 中所有已声明来源都须命中白名单且至少一个可解析，否则 `403`（`reason: "ORIGIN_NOT_ALLOWED"`，`message: "Request source is not allowed. Add this site to the allow-origin list in the dashboard."`），不写评论、不发邮件；校验先于限流、黑名单、人机验证与发信。CORS 只约束浏览器读取，服务端转发不受约束。白名单可为完整来源或裸主机名（归一化大小写、尾斜杠、默认端口；裸主机名忽略 scheme/端口；不支持通配符子域）；`Origin: null`、相对 `post_url`、非 `http(s)` 或全缺均不可解析。口径见 `doc/vectors/origin-v1.json`。

**来源域名绑定**：`comment_verify_domain_enabled` 默认关闭；开启后先做更严校验：`allow_origin` 为空或含 `*` 也不放行（fail-closed），且票据须与本次请求同域；不命中返回 `403`（`reason: "DOMAIN_NOT_ALLOWED"`，`message` 同上）。详见 [public-verify.md](./public-verify.md)「六、来源域名绑定」。

**评论关闭**：文章被手动关闭（命中 `ClosedPost`）或开启自动关闭（`comment_close_after_days > 0` 且该文章已有至少一条任意状态的评论，`MIN(pub_date) + N × 86400000 ≤ 当前时间`）时，公开提交在来源校验之后、限流 / 黑名单 / 人机验证 / 发信之前返回 `403`（`reason: "COMMENTS_CLOSED"`，`message: "Comments are closed for this post"`）。没有评论的文章不会自动关闭；管理员回复 `POST /admin/comments/reply` 不受影响；手动关闭 / 恢复接口见 [admin-comments.md](./admin-comments.md)。

**人机验证**：`comment_verify_enabled = "true"` 时须有有效 `verify_ticket`，否则 `403` `Human verification failed or expired`（`reason: "VERIFY_REQUIRED"`）；管理员密钥验证通过的博主豁免。

**限流**：同 IP 60 秒内只能提交一条，超出 `429 Time limit exceeded`；`email` 为管理员邮箱时不受此限制。

**审核与垃圾规则**：`comment_auto_approve = "false"` 时评论为 `"pending"`，审核通过后公开；其他取值先过垃圾规则，命中任一规则转 `"pending"`，否则 `"approved"`：`comment_spam_keywords`（正文/昵称/网址，不区分大小写）、`comment_spam_max_links`（正文 `http(s)://` 与裸 `www.` 链接 + 个人网址计 1）、`comment_spam_min_length`（正文 Unicode 码点数）、`comment_spam_duplicate_window`（同 IP 时间窗内正文重复）。四项默认 `"0"`；管理员密钥验证通过的博主不受影响。

**邮箱验证**：`email_verify_enabled = "true"` 且 SMTP 已配置时：须先填 `verify_base_url`，否则 `PUT /admin/settings` 返回 `400 邮箱验证开启时必须填写 API 地址`；未验证邮箱的评论置 `"pending"` 并自动发验证邮件；验证通过后该邮箱待审核评论自动变 `"approved"`，后续按 `comment_auto_approve` 发布；响应 `message` 变为 `Comment submitted! Verification email sent. Please check your inbox.`。

**响应**：成功 `200`，`message: "Comment submitted successfully"`；失败 `400 Invalid request body` 及上述校验文案、`403`（`Your IP has been blocked`、`Your email has been blocked`、`Invalid admin key`、来源校验、`COMMENTS_CLOSED`、`VERIFY_REQUIRED`）、`429 Time limit exceeded`。

## 获取评论（GET `/api/comments`）

> 仅返回 `status = 'approved'` 的评论。

**查询参数**：`post_slug`（必需，缺失 `400 post_slug is required`）、`page`（默认 1，夹取 1–100000；超过上界返回空页并回显夹取后的页码）、`limit`（默认 20，夹取 1–50；非正数/非数字回落 20）、`nested`（默认 `true`）、`sort`（`oldest` / `newest` / `hottest`；缺省或非法回落后台默认排序；`comment_sort_options` 只控制前台按钮，不限制 `sort`；点赞关闭时 `hottest` 等价于 `newest`）。

**排序与分页**：根评论 `oldest` 按 `pub_date ASC, id ASC`，`newest` 按 `pub_date DESC, id DESC`，`hottest` 按 `likeCount DESC, pub_date DESC, id DESC`；嵌套回复永远 `pub_date ASC, id ASC`；`nested=false` 时整表按所选排序。分页作用于根评论（嵌套）或整表（扁平）；父评论未通过审核或不存在时，其已审核子评论按顶层评论返回（三端一致）。公开列表在 SQL 层完成根评论分页，只取当前页根评论及其子孙回复。详见 [comment_features.md](../comment_features.md) 第 2 节。

**限流与隐私**：同 IP 每分钟最多 120 次，超出 `429`；客户端 IP 判定见各后端 README 的 `TRUST_PROXY` 说明。响应不含邮箱；`admin_email_hash` / `admin_email_hashes` 仅在 `admin_comment_key_enabled = "true"` 时下发，否则为空字符串 / 空数组。

**响应**：`code: 200`、`message: "Comments fetched successfully"`，`data` 含 `comments`、`pagination { page, limit, totalPage }` 及 `blogger_badge_enabled`、`blogger_badge_text`、`placeholder_name`、`placeholder_email`、`placeholder_content`、`placeholder_url`、`admin_comment_key_configured`、`verify_enabled`、`verify_honeypot`、`verify_version`（`"2"`）、`emoji_enabled`、`emoji_cdn_url`、`emoji_cdn_urls`、`admin_email_hash` / `admin_email_hashes`、`comment_likes_enabled`（默认 `"false"`，仅 `"true"` 开启，fail-closed）、`comment_sort_order`（生效默认排序）、`comment_sort_switchable`（默认 `"true"`，仅 `"false"` 关闭）、`comment_sort_options`（数组，默认 `["newest","oldest"]`，按显示顺序，点赞关闭不含 `hottest`）、`comments_closed`（布尔值，始终存在；手动关闭或自动关闭时为 `true`）；后五者始终存在，前三个为字符串。

> 评论组件读取 `comments_closed`：为 `true` 时隐藏主评论表单与回复入口，并显示 `comments.closed` 文案（「评论已关闭」/「Comments are closed」）；已发布评论仍正常展示。关闭判定口径见上文「评论关闭」。

**评论对象字段**（`nested=true` 含 `replies` 递归数组；`nested=false` 含 `parentId`）：

| 字段 | 说明 |
| --- | --- |
| `id` / `pubDate` / `contentText` / `contentHtml` / `author` | 评论 id、ISO 时间、纯文本、HTML 内容、昵称 |
| `url` | 个人网址（经协议白名单） |
| `avatar` | 按邮箱与头像设置（`avatar_enabled` / `avatar_source` / `avatar_custom_url`）生成；关闭时统一默认头像，见 [avatar.md](../avatar.md) |
| `parentId` / `replies` | 扁平结构父评论 id / 嵌套结构子评论数组 |
| `isBlogger` | 邮箱是否命中管理员邮箱列表 |
| `urlDormant` | 链接安全：个人网址处于「休眠」时为 `true`；功能关闭、无网址、无法判定或管理员确认未过期时恒为 `false`，见 [link_security.md](../link_security.md) 第 2 节 |
| `isPinned` / `isFeatured` / `bloggerLiked` | 对应开关 `comment_pin_enabled` / `comment_featured_enabled` / `blogger_like_enabled` 开启且评论被置顶 / 精选 / 标为博主赞（置顶评论在顶层排序优先） |
| `likeCount` | **仅 `comment_likes_enabled = "true"` 时下发**（关闭时不存在）：点赞数，含博主赞 +1，无点赞为 `0` |
| `liked` | **仅 `comment_likes_enabled = "true"` 时下发**：当前请求者（按客户端 IP 哈希，与点赞接口同口径）是否已赞 |

## 公开评论数（GET `/api/comments/count`）

> 只统计 `status = 'approved'` 的评论；与公开列表共用限流。

**查询参数**：`post_slug`（必需，trim 后不能为空）。成功 `200`，`message: "Comment count fetched"`，`data: { "count": 12 }`；缺少 `post_slug` 返回 `400 post_slug is required`；超出限流返回 `429 Too many requests. Please slow down.`。

## 回复通知退订页（GET `/api/comments/unsubscribe`）

回复通知邮件中的链接，`token` 为 HMAC 签名的一次性退订凭据：有效返回 `200 text/html` 并写入退订列表（「已退订回复通知」）；缺失/无效返回 `400 text/html`（「退订链接无效」）。规则见 [notifications.md](../notifications.md)。

## 评论点赞（POST `/api/comments/:id/like`）

公开、无鉴权、**幂等**：重复点赞返回 `200` 与最新状态；**不做** `allow_origin` 来源校验（只限流）。`id` 为十进制正整数（`"01"` 视为 1；`0`、负数、小数、非数字返回 `400 Invalid comment id`）。

**成功响应**：`200`，`message: "Comment liked"`，`data: { "commentId": 12, "likeCount": 3, "liked": true }`；`likeCount` 为最新总数（含博主赞 +1），`liked` 恒为 `true`。访客身份为 `sha256_hex(原始客户端 IP)`，每 IP 每条评论一票；限流同 IP **30 次 / 60 秒**，超出 `429 Too many requests. Please slow down.`。

**失败响应**（按判定顺序）：功能关闭 `403 Comment likes are disabled` → id 非法 `400 Invalid comment id` → 限流 `429 Too many requests. Please slow down.` → 评论不存在或非 `approved` `404 Comment not found`。

## 取消评论点赞（DELETE `/api/comments/:id/like`）

公开、无鉴权、**幂等**：重复取消返回 `200` 与最新状态，未点赞也不报错；路径参数、限流（与 `POST` 共用 30 次 / 60 秒桶）、来源校验与失败响应同 `POST`。成功响应：`200`，`message: "Comment unliked"`，`data: { "commentId": 12, "likeCount": 2, "liked": false }`。
