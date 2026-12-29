# 公开接口 · 链接安全

> 分类：公开接口 / 链接安全 · 入口：[API 文档索引](../api.md)

## 确认链接同步（GET `/api/link-sync/confirm`）

从**链接同步确认邮件**打开的 HTML 页面（非 JSON）：把该评论者全部历史评论的网址改为新网址；令牌一次性、24 小时有效，口径见 [link_security.md](../link_security.md)。

**限流**：`/api/verify-email/verify`、`/api/link-sync/confirm`、`/api/link-dormant/*` 共享同一个固定令牌桶（同 IP 每 60 秒最多 30 次）；超限返回 `429` + `{"code":429,"message":"Too many requests. Please slow down."}`。

**查询参数**：`token`（必需）、`email`（必需，须与令牌匹配）。结果页：缺少参数 `缺少确认参数`；令牌/邮箱不匹配 `确认链接无效`；已确认 `该链接同步已完成`；过期 `确认链接已过期，请重新提交评论以获取新的确认邮件`；成功 `链接同步完成！共 N 条历史评论的网址已更新`。仅改 `url`，跳过 `rejected` / `deleted` 及无网址评论，幂等。

## 休眠链接提醒页 (GET `/api/link-dormant/notice?token=`)

提醒邮件按钮指向的中文 HTML 页，**无需登录**，邮件令牌即凭据；展示当前链接与「我仍在使用」「提交新链接」两个表单。提醒邮件仅在 `link_security_enabled`、`link_dormant_notice_enabled` 均为 `"true"`、`verify_base_url` 非空且 SMTP 可用（`email_enabled != "false"`）时发出（默认关闭，详见 [link_security.md](../link_security.md) 第 2.7 节）。响应 `200 text/html`；令牌缺失/未知/过期文案分别为 `缺少提醒参数。` / `该提醒已失效或已处理。` / `该提醒已过期，请在评论区留言或等待新的提醒邮件。`

## 确认链接仍在使用 (POST `/api/link-dormant/confirm?token=`)

为该 `(邮箱, 网址)` 写入 `link_dormant_days` 天的本人确认并删除提醒记录，链接随即恢复；返回 HTML 结果页：`确认成功！该链接已恢复正常，{N} 天内不会再标记为休眠。`

## 提交新链接 (POST `/api/link-dormant/update?token=`)

表单字段 `url`（`application/x-www-form-urlencoded`），须通过 `sanitizeUrl` 且以 `http://` / `https://` 开头，否则返回 `新链接格式不正确，请填写以 http:// 或 https:// 开头的网址。` 且不改评论。成功后批量改写该邮箱历史评论网址（同 `/api/link-sync/confirm`）并写入新链接确认；结果页为 `链接更新成功！共 {count} 条历史评论的网址已更新。` 或 `新链接与现有链接相同，未做修改。`
