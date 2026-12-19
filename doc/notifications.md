# 通知事件、Webhook 与退订

> 范围：邮件事件开关、回复通知退订与访客偏好、失败邮件重试队列、Webhook 告警事件。
> 设置键的读写与校验口径见 [api/admin-settings.md](api/admin-settings.md)；邮件渲染见 [mail.md](mail.md)。

## 1. 邮件事件开关

两个字符串开关（写入只允许 `true` / `false` / 空串，归一化为小写；读取 fail-open：只有明确 `false` 才关闭）：

| 设置键 | 默认值 | 说明 |
| --- | --- | --- |
| `email_notify_new_comment` | `"true"` | 新评论通知邮件（发给通知邮箱） |
| `email_notify_reply` | `"true"` | 回复通知邮件（发给被回复者） |

全局开关 `email_enabled` 仍是最上层闸门；任一事件开关为 `false` 时对应邮件静默跳过（不写 MailLog）。

## 2. 回复通知退订与访客偏好

- `POST /api/comments`（含回复）可带可选布尔字段 `notify_reply`；类型非布尔值返回 `400 notify_reply must be a boolean`。
- 提交时若显式传 `notify_reply`，服务端会更新该邮箱的回复通知偏好（`false` 写入退订列表，`true` 移出）。
- 回复通知邮件底部会追加一次性退订链接：`GET /api/comments/unsubscribe?token=...`（返回简单 HTML 结果页；无效 token 返回 400）。
- token 使用服务端内部随机密钥做 HMAC-SHA256 签名（`reply_unsubscribe_secret` 与 `reply_notify_opt_out` 是**内部设置键**，不在读写白名单与导出快照中）。
- 已退订邮箱不再收到回复通知（父评论邮箱与当前提交邮箱相同的情况同样不发）。
- 自带评论组件不再提供通知偏好开关，也不再读写 `localStorage.momo_comment_notify_reply` 或发送
  `notify_reply`；API 调用方仍可显式传该字段控制退订偏好。

## 3. 失败邮件重试队列

- 底层发信失败时除写 `MailLog`（`status = failed`）外，还会把邮件载荷写入内部设置键 `mail_retry_queue`（最多保留最近 20 封）。
- 重试策略：最多 3 次，首次等待 5 分钟，之后指数退避（5 / 15 分钟级别）；由 `GET /admin/mails` 等入口惰性触发处理（三端均无定时任务）。
- 重试成功会写新的 `sent` 日志；再次失败且未超过上限会更新尝试次数与下次时间，超过上限则丢弃。
- 队列内容包含邮件正文 HTML，属于内部运行数据，不参与设置导出/导入。

## 4. Webhook 事件

设置键（`email` 组）：

| 设置键 | 默认值 | 校验 |
| --- | --- | --- |
| `webhook_url` | `""` | 空串表示关闭；非空必须是长度 ≤500 的 http/https 绝对地址，不能含控制字符 |
| `webhook_type` | `"auto"` | `auto` / `feishu` / `dingtalk` / `discord` / `telegram` |
| `webhook_events` | `"new_comment,pending_comment,verify_failed,mail_failed"` | 逗号分隔，只允许这四个 token；归一化按固定顺序输出 |

事件：

| 事件 | 触发时机 |
| --- | --- |
| `new_comment` | 新评论创建且状态为 `approved` |
| `pending_comment` | 新评论创建且状态为 `pending`（审核关闭 / 命中垃圾规则 / 待邮箱验证等） |
| `verify_failed` | 认证记录写入 `fail` 事件（无感验证失败） |
| `mail_failed` | 底层 SMTP 发送失败（已写入 MailLog） |

Webhook 请求为 `POST application/json`，5 秒级超时（Node/Worker 使用 fetch，Go 使用 http.Client），失败只写日志不影响业务响应。消息主体为 `[Momo] <title>\n<details>`：

- `feishu`：`{ "msg_type": "text", "content": { "text": "..." } }`
- `dingtalk`：`{ "msgtype": "text", "text": { "content": "..." } }`
- `discord`：`{ "content": "..." }`（截断 1900 字符）
- `telegram`：`{ "chat_id": "<URL query 中的 chat_id>", "text": "..." }`（截断 4000 字符；请在 Webhook URL 的 query 里带 `chat_id`）
- `auto`：按 URL 主机/路径关键字识别（feishu/larksuite、dingtalk、discord、telegram），无法识别按通用类型处理
- 通用类型：`{ "event": "...", "message": "..." }`

## 5. 相关接口

- `GET /api/comments/count?post_slug=...`：返回 `{ code: 200, message: "Comment count fetched", data: { count } }`，只统计 `approved` 评论；应用公开列表限流。
- 管理端会话与登录历史见 [api/admin-auth.md](api/admin-auth.md)；失败邮件重试队列与 MailLog 见 [api/admin-maintenance.md](api/admin-maintenance.md)。
