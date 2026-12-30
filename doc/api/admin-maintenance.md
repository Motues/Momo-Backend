# 管理接口 · 维护

> 分类：管理接口 / 维护 · 入口：[API 文档索引](../api.md)
> 以下接口均需 `Authorization: Bearer <token>`；鉴权失败 401。

## 人工确认休眠链接安全 (POST `/admin/links/trust`)

> 管理员确认后，`link_dormant_days` 天内不再判休眠（到期实时恢复），粒度「邮箱 + 网址」，换新链接需重新确认；详见 [link_security.md](../link_security.md) 第 2.4 / 2.6 节。

**请求体**：`email`、`url`。`email` trim + 小写；`url` 过 `sanitizeUrl`（仅 http/https/mailto/相对路径），任一为空（含被拦网址）返回 `400 email and url are required`；幂等，重复确认只刷新 `expires_at`。

**成功**：`200 Link trusted successfully`，`data: { email, url, expiresAt, days }`（`days` 为生效天数）。

## 撤销人工确认 (DELETE `/admin/links/trust`)

**查询参数**：`email`、`url`（必需，缺少 `400 email and url are required`）。**成功**：有记录 `200 Link trust revoked`、`data: { email, url, revoked: true }`；未确认 `200 Link is not trusted`、`data: { email, url, revoked: false }`。

## 邮件管理 (GET `/admin/mails`)

> 外发邮件日志记录真正尝试发送的邮件（SMTP 未配置或 `email_enabled = "false"` 跳过不记），成功/失败均留痕；保留天数由 `mail_log_retention_days` 决定（默认 30 天，`0` 永久，上限 3650），写入时清理过期，见 [mail.md](../mail.md) 第 6 节。

**查询参数**：`page`（默认 1）、`pageSize`（默认 20，上限 100）、`status`（`all`（默认）/ `sent` / `failed`）、`type`（`all`（默认）/ `verify` / `link_sync` / `dormant_notice` / `comment_notify` / `reply_notify` / `test`）、`search`（收件人或主题模糊匹配，不区分大小写）；未知取值不筛选。

**成功**：`200 Mails fetched successfully`，`data`：`list[]`（`id`、`type`、`recipient`、`subject`、`status`、`error`、`createdAt`）、`total`、`page`、`pageSize`、`retentionDays`；按 `created_at DESC, id DESC` 排序，`error` 无值为空串，仅返回保留期内记录（`retentionDays = 0` 返回全部）。

## Webhook 投递日志 (GET `/admin/webhook/logs`)

> 每次实际尝试 Webhook 投递都会写入 `WebhookLog`（未配置 `webhook_url` 或事件未订阅时不发送也不记录）；只记录投递元数据，**不保存 Webhook URL 与消息正文**。保留天数由 `webhook_log_retention_days` 决定（默认 30 天，`0` 永久保留，上限 3650），写入时清理过期行，见 [notifications.md](../notifications.md) 第 5 节。

**查询参数**：`page`（默认 1）、`pageSize`（默认 20，上限 100）、`status`（`all`（默认）/ `sent` / `failed`）、`event`（`all`（默认）或 8 个事件名 + `test`）、`search`（事件名或错误信息模糊匹配，不区分大小写）；未知取值不筛选。

**成功**：`200 Webhook logs fetched`，`data`：`list[]`（`id`、`event`、`type`、`status`、`statusCode`、`durationMs`、`error`、`createdAt`）、`total`、`page`、`pageSize`、`retentionDays`；按 `created_at DESC, id DESC` 排序，`error` 无值为空串、`statusCode` 无值为 `null`，仅返回保留期内记录（`retentionDays = 0` 返回全部）。

## 将用户加入黑名单 (POST `/admin/users/blacklist`)

> 写入 `email_blacklist`（不区分大小写），加入后无法提交评论。**请求体**：`{ "email": "spam@example.com" }`；缺少邮箱返回 `400 email is required`。

**成功**：新增 `200 User added to blacklist`；重复 `200 User is already in blacklist`；`data: { email, blacklisted: true }`。

## 将用户移出黑名单 (DELETE `/admin/users/blacklist`)

**查询参数**：`email`（必需，缺少 `400 email is required`）。**成功**：移出 `200 User removed from blacklist`；不在黑名单 `200 User is not in blacklist`；`data: { email, blacklisted: false }`。
