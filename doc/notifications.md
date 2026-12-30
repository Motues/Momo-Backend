# 通知事件、Webhook 与退订

本文件定义邮件事件开关、回复退订与访客偏好、失败邮件重试队列和 Webhook 事件；设置校验见 [api/admin-settings.md](api/admin-settings.md)，邮件渲染见 [mail.md](mail.md)。

## 1. 邮件事件开关

两个字符串开关（写入只允许 `true` / `false` / 空串，归一化为小写；读取 fail-open：只有明确 `false` 才关闭）：`email_notify_new_comment`（默认 `"true"`，新评论通知邮件，发给通知邮箱）与 `email_notify_reply`（默认 `"true"`，回复通知邮件，发给被回复者）。

全局开关 `email_enabled` 仍是最上层闸门；任一事件开关为 `false` 时对应邮件静默跳过（不写 MailLog）。

## 2. 回复通知退订与访客偏好

- `POST /api/comments`（含回复）可带可选布尔字段 `notify_reply`；类型非布尔值返回 `400 notify_reply must be a boolean`；显式传入时更新该邮箱偏好（`false` 写入退订列表，`true` 移出）。
- 回复通知邮件底部追加一次性退订链接 `GET /api/comments/unsubscribe?token=...`（返回简单 HTML 结果页；无效 token 返回 `400`）；token 用服务端内部随机密钥做 HMAC-SHA256 签名（`reply_unsubscribe_secret` 与 `reply_notify_opt_out` 是内部设置键，不在读写白名单与导出快照中）。
- 已退订邮箱不再收到回复通知（父评论邮箱与当前提交邮箱相同的情况同样不发）；自带评论组件不再提供通知偏好开关，也不再读写 `localStorage.momo_comment_notify_reply` 或发送 `notify_reply`，API 调用方仍可显式传该字段。

## 3. 失败邮件重试队列

- 底层发信失败时除写 `MailLog`（`status = failed`）外，还会把邮件载荷写入内部设置键 `mail_retry_queue`（最多保留最近 20 封，包含邮件正文 HTML，属于内部运行数据，不参与设置导出/导入）。
- 重试策略：最多 3 次，首次等待 5 分钟，之后指数退避（5 / 15 分钟级别）；由 `GET /admin/mails` 等入口惰性触发处理（三端均无定时任务）。处理时未到期（`nextAt` 未到）的队列项原样保留；重试成功写新的 `sent` 日志；再次失败未超过上限则更新尝试次数与下次时间，超过上限（含初始即已用尽）则丢弃并触发 `mail_retry_exhausted` Webhook 事件（见下文）。

## 4. Webhook 事件

Webhook 设置键（`email` 组）：

- `webhook_url`（默认 `""`，空串表示关闭；非空必须是长度 ≤500 的 http/https 绝对地址，不能含控制字符）
- `webhook_type`（默认 `"auto"`，取值为 `auto` / `feishu` / `dingtalk` / `discord` / `telegram`）
- `webhook_events`（默认全部 8 个事件：`"new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted"`；逗号分隔，只允许这 8 个 token，写入按固定顺序归一；错误文案 `webhook_events 只能包含 new_comment / pending_comment / comment_approved / comment_rejected / verify_failed / mail_failed / dormant_notice / mail_retry_exhausted`；未配置或空串时按全部 8 个事件投递）
- `webhook_log_retention_days`（默认 `"30"`，范围 0–3650，`0` = 永久保留；错误文案 `webhook_log_retention_days 必须是 0-3650 之间的整数`；属于 `email` 组，支持导入 / 导出与导出快照）

事件：

- `new_comment`：新评论创建且状态为 `approved`；`pending_comment`：新评论创建且状态为 `pending`（审核关闭 / 命中垃圾规则 / 待邮箱验证等）
- `comment_approved`：评论状态真正变为 `approved`（管理员审核通过，或邮箱验证自动通过该邮箱的待审核评论，每条评论各触发一次）；`comment_rejected`：评论状态真正变为 `rejected`（管理员拒绝）；状态未变化（例如重复点击「通过」）不触发
- `verify_failed`：认证记录写入 `fail` 事件（无感验证失败）
- `mail_failed`：底层 SMTP 发送失败（已写入 MailLog）
- `dormant_notice`：休眠提醒邮件发送成功（已落 `DormantNotice` 记录）
- `mail_retry_exhausted`：失败邮件重试次数用尽、队列项被丢弃

Webhook 请求为 `POST application/json`，5 秒级超时（Node/Worker 使用 fetch，Go 使用 http.Client），失败只写日志与 `WebhookLog`，不影响业务响应。消息主体为 `[Momo] <title>\n<details>`：

- `feishu`：`{ "msg_type": "text", "content": { "text": "..." } }`；`dingtalk`：`{ "msgtype": "text", "text": { "content": "..." } }`；`discord`：`{ "content": "..." }`（截断 1900 字符）
- `telegram`：`{ "chat_id": "<URL query 中的 chat_id>", "text": "..." }`（截断 4000 字符；请在 Webhook URL 的 query 里带 `chat_id`）
- `auto`：按 URL 主机/路径关键字识别（feishu/larksuite、dingtalk、discord、telegram），无法识别按通用类型处理；通用类型为 `{ "event": "...", "message": "..." }`

## 5. Webhook 投递日志与测试发送

- 每次实际尝试推送（配置了 `webhook_url` 且事件命中 `webhook_events`，或测试发送）都会写入 `WebhookLog` 表；未配置 URL 或事件未订阅时不发送也不记录。表列：`id`、`event`、`type`、`status`、`status_code`、`duration_ms`、`error`、`created_at`；**不保存 Webhook URL 与消息正文**（URL 可能携带密钥、正文可能含评论内容）。
- 字段口径：`event` 为 8 个事件名之一或测试事件 `test`；`type` 为解析后的类型（`feishu` / `dingtalk` / `discord` / `telegram` / `generic`）；`status` 为 `sent` / `failed`；`status_code` 网络错误时为 `null`；`duration_ms` 为请求耗时毫秒；`error` 成功为空串、失败截断到 500 字符；`created_at` 为 ISO 8601 UTC 时间。
- 保留天数由 `webhook_log_retention_days` 决定（默认 30 天，`0` 永久保留），写日志时顺带删除过期行；日志列表接口也只返回保留窗口内的记录。
- 测试发送：`POST /admin/settings/test-webhook` 绕过 `webhook_events` 过滤，向当前 `webhook_url` 同步发送事件名为 `test` 的消息并写入 `WebhookLog`；未配置 URL 返回 `400 Webhook URL is not configured`，成功 / 失败返回见 [api/admin-settings.md](api/admin-settings.md)。
- 日志查询：`GET /admin/webhook/logs` 返回 `list`、`total`、`page`、`pageSize`、`retentionDays`，支持按 `status` / `event` 筛选与按事件名或错误信息搜索，见 [api/admin-maintenance.md](api/admin-maintenance.md)。
- 管理面板「邮件通知设置 → Webhook」提供测试按钮、保留天数输入、事件勾选与最近投递列表（数据来自以上接口）。

## 6. 相关接口

`GET /api/comments/count?post_slug=...` 返回 `{ code: 200, message: "Comment count fetched", data: { count } }`，只统计 `approved` 评论并应用公开列表限流；管理端会话与登录历史见 [api/admin-auth.md](api/admin-auth.md)，失败邮件重试队列、MailLog 与 Webhook 投递日志见 [api/admin-maintenance.md](api/admin-maintenance.md)，测试发送见 [api/admin-settings.md](api/admin-settings.md)。
