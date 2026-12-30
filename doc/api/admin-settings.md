# 管理接口 · 系统设置

> 分类：管理接口 / 系统设置 · 入口：[API 文档索引](../api.md)
> 以下接口均需 `Authorization: Bearer <token>`；设置键的值均为字符串。

## 获取系统设置 (GET `/admin/settings`)

**查询参数**：`type`（可选）：`basic` / `email` / `security` / `account` / `emoji` / `avatar` / `link`；不传或未知值（含原型链成员名）返回全部。

**成功**：`200` `Settings fetched`，`data` 为 `键 → 字符串值` 对象。
- 敏感键（`email_password`、`admin_comment_key`、`comment_verify_turnstile_secret_key`、`comment_verify_hcaptcha_secret_key`、`comment_verify_cap_secret_key`）读取恒为空串；`admin_password`、`comment_verify_secret` 不返回；`email_enabled` 缺省也返回 `"true"`。
- `trust_proxy` 被环境变量/配置强制时额外返回 `trust_proxy_override`：`"env"` / `"config"` / `"worker"`（Worker 下无效）。

**失败**：`401 Invalid token`。

## 更新系统设置 (PUT `/admin/settings`)

> 白名单外的键（含 `admin_password`、`comment_verify_secret`）返回 `400 Setting "<key>" is not allowed`。

**请求体**：可写键子集。`email_password` 与三个第三方 Secret Key 留空不修改；`admin_comment_key_enabled` 关闭时清除 `admin_comment_key`；`emoji_cdn_urls` 为空回落 `emoji_cdn_url` → 默认源；`trust_proxy` 立即生效（强制指定时页面值无效）。

**成功**：`200` `Settings updated. Some changes may require a restart to take full effect.`，另带 `smtpChanged`（含 `smtp_host` / `smtp_port` / `email_user` / `email_password` 时 `true`）。
**失败**：`400`（校验文案见下）；`401 Invalid token`。

## 发送测试邮件 (POST `/admin/settings/test-email`)

> 向解析后的通知邮箱（`notify_email`，缺省回落管理员列表第一个）发测试邮件；请求体无。

**成功**：`200 A test email has been sent`。**失败**：`400 Admin email is not configured. `；`400 邮件发送失败，请检查 SMTP 配置`。

## 发送测试 Webhook (POST `/admin/settings/test-webhook`)

> 向当前 `webhook_url` 同步发送一条测试消息，事件名为 `test`；绕过 `webhook_events` 事件过滤，并写入一条 `WebhookLog`（见 [notifications.md](../notifications.md) 第 5 节）。请求体无。

**成功**：`200 Webhook test sent successfully`，`data: { status, statusCode, durationMs, error }`（`status` 为 `sent`；`error` 为空串）。
**失败**：未配置 `webhook_url`（空串）返回 `400 Webhook URL is not configured`（无 `data`）；发送失败返回 `400 Webhook test failed`，`data` 同上（`status` 为 `failed`）；`401 Invalid token`。

## 设置键参考

> 86 个可写键。开关类键（`email_verify_enabled`、`comment_likes_enabled`、`comment_sort_switchable`、`comment_pin_enabled`、`comment_featured_enabled`、`blogger_like_enabled`、`email_notify_new_comment`、`email_notify_reply`、`link_security_enabled`、`link_sync_enabled`、`link_dormant_notice_enabled`、`emoji_enabled`、`avatar_enabled`）只接受 `""` / `"true"` / `"false"`，否则 `400 <key> 只能是 true 或 false`；数值类键（如 `mail_log_retention_days`、`webhook_log_retention_days`、`comment_close_after_days`、`comment_cooldown_seconds` 等）只接受范围内的十进制整数（前导零归一化，空串 / 负数 / 小数拒绝），否则 `400 <key> 必须是 <min>-<max> 之间的整数`；URL 类键（`verify_base_url`、`comment_verify_cap_instance_url`、`comment_verify_cap_widget_url`）错误为 `<key> 必须是 http(s) 开头的完整地址` / `<key> 不能超过 500 个字符`。读取脏值回落默认或夹取；`admin_password`、`comment_verify_secret` 不开放读写，`trust_proxy_override` 仅由 `GET` 下发。

### `basic` 组

- `site_name`（`Momo Blog`）：站点名称
- `admin_email`（空）：旧单管理员邮箱；`admin_emails` 为空时回落此键
- `admin_emails`（`[]`）：管理员邮箱 JSON 数组（≤10 个，trim+小写+去重）；错误 `admin_emails 必须是 JSON 数组` / `admin_emails 的每一项都必须是字符串` / `admin_emails 最多 10 个邮箱` / `admin_emails 包含非法邮箱地址`；列表内为博主（见 [admin_emails.md](../admin_emails.md)）
- `notify_email`（空）：通知收件邮箱，必须命中管理员列表；错误 `notify_email 必须是合法的邮箱地址` / `notify_email 必须在管理员邮箱列表中`
- `verify_base_url`（空）：API 地址；空串允许，否则 http(s) 绝对地址、≤500 字符、无 query/hash/用户名密码，写入去空格与末尾 `/`；`email_verify_enabled` / `link_sync_enabled` / `link_dormant_notice_enabled` 开启时不得为空，错误 `邮箱验证开启时必须填写 API 地址` / `历史链接同步开启时必须填写 API 地址` / `休眠提醒邮件开启时必须填写 API 地址`
- `email_verify_enabled`（`false`）：邮箱验证开关
- `comment_auto_approve`（`true`）：`"true"` 新评论直接通过，`"false"` 转待审核（其他值按通过）
- `comment_spam_keywords`（`[]`）：垃圾关键词 JSON 数组（≤200 条、每条 ≤100 码点、不区分大小写）；错误 `comment_spam_keywords must be a JSON array of at most 200 non-empty strings`
- `comment_spam_max_links`（`0`）：链接数上限 0–50（正文链接 + 个人网址）；错误 `comment_spam_max_links must be an integer between 0 and 50`
- `comment_spam_min_length`（`0`）：正文最少码点数 0–2000；错误 `comment_spam_min_length must be an integer between 0 and 2000`
- `comment_spam_duplicate_window`（`0`）：重复内容时间窗（分钟）0–10080；错误 `comment_spam_duplicate_window must be an integer between 0 and 10080`
- `blogger_badge_enabled`（`false`）/ `blogger_badge_text`（空）：博主标识开关与文字
- `placeholder_name`（空）/ `placeholder_email`（空）/ `placeholder_content`（空）/ `placeholder_url`（空）：评论表单各输入框占位符
- `comment_likes_enabled`（`false`）：点赞总开关，fail-closed；见 [comment_features.md](../comment_features.md) 第 1 节
- `comment_sort_order`（`oldest`）：`oldest` / `newest` / `hottest`；错误 `comment_sort_order 只能是 newest、oldest 或 hottest`；读取未知值回落 `oldest`
- `comment_sort_switchable`（`true`）：访客可切换排序，fail-open
- `comment_sort_options`（`newest,oldest`）：前台排序选项，token 仅 `newest` / `oldest` / `hottest`，空串等价默认；错误 `comment_sort_options 只能是 newest、oldest 或 hottest 的组合`；写入按固定顺序归一，点赞关闭时移除 `hottest`
- `comment_pin_enabled`（`false`）：置顶开关，fail-closed；公开列表置顶优先
- `comment_featured_enabled`（`false`）：精选标识开关，fail-closed
- `blogger_like_enabled`（`false`）：博主赞/标记开关，fail-closed；`blogger_liked = 1` 的评论 `likeCount` 额外 +1
- `comment_close_after_days`（`0`）：按文章自动关闭评论的天数 0–3650，`0` = 关闭；`> 0` 且该文章已有一条任意状态的评论时，首条评论时间（`MIN(pub_date)`）+ N 天 ≤ 当前时间即关闭；无评论的文章不自动关闭；错误 `comment_close_after_days 必须是 0-3650 之间的整数`；读取脏值回落 `0`、超过上限夹取到 3650；手动关闭与之独立，见 [admin-comments.md](./admin-comments.md) 与 [public-comments.md](./public-comments.md)

### `email` 组

- `smtp_host`（空）/ `smtp_port`（`465`）/ `email_user`（空）：SMTP 服务器、端口、用户名
- `email_password`（空）：敏感；留空不修改已有值
- `email_secure`（`false`）：是否使用 SSL/TLS（缺省视为 `false`）
- `email_enabled`（`true`）：发信总开关
- `email_verify_enabled`（`false`）/ `verify_base_url`（空）：同 `basic` 组；`email` 分组也返回
- `mail_log_retention_days`（`30`）：外发邮件日志保留天数 0–3650，`0` = 永久保留
- `webhook_log_retention_days`（`30`）：Webhook 投递日志保留天数 0–3650，`0` = 永久保留；错误 `webhook_log_retention_days 必须是 0-3650 之间的整数`；写入时清理过期行，导入 / 导出与导出快照均支持
- `reply_template`（空）/ `notification_template`（空）：回复 / 新评论通知模板（占位符见下）
- `email_notify_new_comment`（`true`）/ `email_notify_reply`（`true`）：新评论 / 回复通知事件开关，fail-open
- `webhook_url`（空）：空串关闭；非空须为 ≤500 字符的 http(s) 绝对 URL、无控制字符；错误 `webhook_url 只允许 http/https 地址` / `webhook_url 不能超过 500 个字符` / `webhook_url 不能包含控制字符`
- `webhook_type`（`auto`）：`auto` / `feishu` / `dingtalk` / `discord` / `telegram`，空串归一 `auto`；错误 `webhook_type 只能是 auto / feishu / dingtalk / discord / telegram`
- `webhook_events`（全部 8 个：`new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted`）：逗号分隔的事件集合；错误 `webhook_events 只能包含 new_comment / pending_comment / comment_approved / comment_rejected / verify_failed / mail_failed / dormant_notice / mail_retry_exhausted`；写入按固定顺序归一；未配置或空串时按全部 8 个事件投递

### `security` 组

- `allow_origin`（空）：来源白名单（逗号分隔）；空串不放开 CORS 且不启用服务端来源校验，`*` 允许任意来源并关闭校验；支持完整来源或裸主机名，不支持通配符子域；为空或含 `*` 时来源域名绑定拒绝（fail-closed）
- `admin_comment_key`（空）：敏感；关闭 `admin_comment_key_enabled` 时自动清除
- `admin_comment_key_enabled`（`false`）：管理员评论密钥开关
- `ip_blacklist`（`[]`）：合法 IP 或 CIDR 的 JSON 数组；错误 `ip_blacklist must be a JSON array of valid IP or CIDR strings`
- `email_blacklist`（`[]`）：邮箱黑名单 JSON 数组，不区分大小写匹配
- `comment_verify_enabled`（`false`）：无感验证总开关；开启后提交评论必须携带 `verify_ticket`
- `comment_verify_difficulty`（`1000000`）：访客需完成的哈希计算总次数（协议 v2）；≤26 的历史值按 `2^值` 自动迁移
- `comment_verify_instr_enabled`（`false`）/ `comment_verify_block_automated`（`false`）：第二层环境质询开关 / 是否拒绝自动化特征（默认只记录）
- `comment_verify_provider`（`pow`）：`pow` / `turnstile` / `hcaptcha` / `cap`；空串归一 `pow`，其他值 `400 comment_verify_provider 只能是 pow、turnstile、hcaptcha 或 cap`；读取脏值回落 `pow`
- `comment_verify_turnstile_site_key`（空）/ `comment_verify_hcaptcha_site_key`（空）/ `comment_verify_cap_site_key`（空）：对应站点公开 Site Key
- `comment_verify_turnstile_secret_key`（空）/ `comment_verify_hcaptcha_secret_key`（空）/ `comment_verify_cap_secret_key`（空）：敏感；留空不修改已有值
- `comment_verify_cap_instance_url`（空）：Cap 实例根地址；空串允许，否则 http(s) 绝对地址、≤500 字符、无 query/hash/用户名密码，写入去空格与末尾 `/`
- `comment_verify_cap_widget_url`（空）：可选 Cap 组件脚本地址；留空用内置 CDN，非空须为 http(s) 绝对地址（允许 query、无 hash/用户名密码）、≤500 字符
- `comment_verify_domain_enabled`（`false`）：来源域名绑定；挑战签发、答案兑换与评论提交要求来源命中 `allow_origin`，白名单为空或含 `*` 一律拒绝（fail-closed）；不防伪造请求头的服务端转发
- `comment_verify_retention_days`（`30`）：认证记录（`VerifyRecord`）保留天数，`0` = 永久保留，上限 3650
- `comment_verify_log_challenge`（`true`）：记录签发挑战事件；`"false"` 仅记录通过/失败
- `trust_proxy`（`false`）：信任反向代理 IP 头；开启后 `x-forwarded-for` 取最右一跳；可被环境变量 / 配置强制指定
- 限流键：`comment_cooldown_seconds`（`60`，0–86400，`0` 关闭冷却）、`comment_list_rate_limit`（`120`，0–100000，`0` 不限流）、`comment_list_rate_window_seconds`（`60`，1–86400）、`comment_like_rate_limit`（`30`，0–100000，`0` 不限流）、`comment_like_rate_window_seconds`（`60`，1–86400）、`verify_challenge_rate_limit`（`60`，0–100000，`0` 不限流）、`verify_challenge_rate_window_seconds`（`60`，1–86400）、`verify_solution_rate_limit`（`30`，0–100000，`0` 不限流）、`verify_solution_rate_window_seconds`（`60`，1–86400）、`login_attempt_limit`（`5`，1–100）、`login_lockout_minutes`（`30`，1–1440）、`login_attempt_window_minutes`（`10`，1–1440）

> **第三方验证跨键校验**：`comment_verify_enabled = "true"` 时，`turnstile` 须有 Site Key 与 Secret Key（Secret 留空按库中现值），否则 `400 Turnstile 验证开启时必须填写 Site Key 和 Secret Key`；`hcaptcha` 对应 `400 hCaptcha 验证开启时必须填写 Site Key 和 Secret Key`；`cap` 须有实例地址、Site Key 与 Secret Key，否则 `400 Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key`；关闭总开关或 `pow` 不要求。

### `account` 组

- `admin_name`（`momo`）：管理员用户名
- `admin_token_ttl_minutes`（`60`）：登录 token 有效期（分钟），1–43200，写入校验见通用规则；读取脏值回落 60、越界夹取；见 [comment_features.md](../comment_features.md) 第 6 节

### `emoji` 组

- `emoji_enabled`（`true`）：表情开关，fail-open（仅 `"false"` 关闭）；关闭后地址仍随列表下发；见 [emoji.md](../emoji.md)
- `emoji_cdn_urls`（`["https://open.motues.top/emoji/owo.json"]`）：OwO 来源 JSON 数组（≤5 个，http/https、≤500 码点）；空数组回落 `emoji_cdn_url` → 默认源；错误 `emoji_cdn_urls 必须是 JSON 数组` / `emoji_cdn_urls 的每一项都必须是字符串` / `emoji_cdn_urls 最多 5 个地址` / `emoji_cdn_urls 只允许 http/https 地址` / `emoji_cdn_urls 不能超过 500 个字符`
- `emoji_cdn_url`（空）：v2 单地址键，v3 起仅作兼容/回落（面板不再写它）；错误 `emoji_cdn_url 只允许 http/https 地址` / `emoji_cdn_url 不能超过 500 个字符`；详见 [emoji.md](../emoji.md)

### `avatar` 组

- `avatar_enabled`（`true`）：头像总开关，fail-open（仅 `"false"` 关闭）；关闭后公开列表统一下发内置默认头像（内联 SVG），来源配置不清空
- `avatar_source`（`default`）：`default` / `gravatar` / `cravatar` / `qq` / `custom`；空串归一 `default`，非法值 `400 avatar_source 只能是 default / gravatar / cravatar / qq / custom`；读取非法值回落默认源；见 [avatar.md](../avatar.md)
- `avatar_custom_url`（空）：仅 `custom` 使用；支持 `{hash}` / `{email}` / `{author}` / `{qq}`；须 http/https、≤500 码点、无控制字符与未知占位符，`custom` 时必填；错误 `avatar_custom_url 必须是字符串` / `avatar_custom_url 只允许 http/https 地址` / `avatar_custom_url 不能超过 500 个字符` / `avatar_custom_url 不能包含控制字符` / `avatar_custom_url 包含不支持的占位符` / `选择自定义头像来源时必须填写头像地址`；读取非法模板回落内置默认源

### `link` 组

- `link_security_enabled`（`false`）/ `link_sync_enabled`（`false`）/ `link_dormant_notice_enabled`（`false`）：休眠链接 / 历史链接同步 / 休眠提醒邮件开关，均 fail-closed；后两者开启需 `verify_base_url` 非空，`link_sync_enabled` 还要求评论者邮箱有已验证记录（`EmailVerification.verified = 1`）；见 [link_security.md](../link_security.md)
- `link_dormant_days`（`30`）：休眠判定天数 1–3650，写入校验见通用规则；读取脏值回落 30、越界夹取

## 可配置限流、评论生命周期与通知配置

### `security` 组：限流与登录保护

- 登录失败在 `login_attempt_window_minutes` 内累计，达到 `login_attempt_limit` 后封禁 `login_lockout_minutes` 分钟。

### `basic` 组：评论生命周期

- 三个生命周期开关（`comment_pin_enabled`、`comment_featured_enabled`、`blogger_like_enabled`）均 fail-closed；关闭时公开列表不展示对应标记（数据保留）；置顶优先；`blogger_liked = 1` 的评论 `likeCount` 额外 +1。
- `comment_auto_approve = "false"` 时全部评论转 `pending`；否则命中任一垃圾规则（关键词、链接数、正文长度、重复内容，阈值 `0` 不启用）的评论转 `pending`。
- `comment_likes_enabled` 关闭时公开列表不下发 `likeCount` / `liked`；`comment_sort_options` 只影响前台按钮展示，不限制公开接口 `sort`。
- `comment_close_after_days > 0` 时，文章首条评论（任何状态）时间 + N 天 ≤ 当前时间即自动关闭；无评论不自动关闭；手动关闭（`ClosedPost`）独立生效。关闭后公开提交返回 `403`（`reason: "COMMENTS_CLOSED"`），公开列表始终下发 `comments_closed`，管理员回复不受影响。

### `email` 组：事件通知与 Webhook

- `email_notify_*` 为 fail-open（仅 `"false"` 关闭）；Webhook 在 `webhook_url` 非空且事件命中 `webhook_events`（未配置或空串按全部 8 个事件）时 POST JSON，`webhook_type` 空串归一 `auto`；每次实际尝试写入 `WebhookLog`，保留天数由 `webhook_log_retention_days` 决定；面板「邮件通知设置 → Webhook」提供测试按钮、保留天数、事件勾选与最近投递；详见 [notifications.md](../notifications.md)。
- 模板占位符（替换为 **HTML 转义后** 的值，未匹配的 `{{...}}` 保持原样）：回复模板 `{{toName}}` `{{replyAuthor}}` `{{postTitle}}` `{{parentComment}}` `{{replyContent}}` `{{postUrl}}`；通知模板 `{{postTitle}}` `{{commentAuthor}}` `{{commentContent}}` `{{postUrl}}`；不转义的原样 HTML：回复模板 `{{replyContentHtml}}`、`{{parentCommentHtml}}`，通知模板 `{{commentContentHtml}}`。见 [mail.md](../mail.md)。
