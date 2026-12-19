# Public API · Link Security

> Category: Public API / Link security · Index: [API documentation index](../api.md)

## Confirm link sync (GET `/api/link-sync/confirm`)

HTML page (not JSON) opened from the **link sync confirmation email**: changes all historical comment URLs of the commenter to the new URL; the token is one-time and valid for 24 hours; see [link_security.md](../link_security.md) for the contract.

**Query parameters**: `token` (required), `email` (required; must match the token). Result page: missing parameters `缺少确认参数`; token/email mismatch `确认链接无效`; already confirmed `该链接同步已完成`; expired `确认链接已过期，请重新提交评论以获取新的确认邮件`; success `链接同步完成！共 N 条历史评论的网址已更新`. Only `url` is changed; comments with `rejected` / `deleted` status and comments without a URL are skipped; idempotent.

## Dormant link notice page (GET `/api/link-dormant/notice?token=`)

Chinese HTML page opened from the reminder email button; **no login required**, the email token is the credential; shows the current link and two forms, "我仍在使用" and "提交新链接". Reminder emails are sent only when `link_security_enabled` and `link_dormant_notice_enabled` are both `"true"`, `verify_base_url` is non-empty, and SMTP is available (`email_enabled != "false"`) (off by default; see [link_security.md](../link_security.md) section 2.7). Response `200 text/html`; missing/unknown/expired token messages are `缺少提醒参数。` / `该提醒已失效或已处理。` / `该提醒已过期，请在评论区留言或等待新的提醒邮件。`

## Confirm link still in use (POST `/api/link-dormant/confirm?token=`)

Writes a self-confirmation for `(邮箱, 网址)` lasting `link_dormant_days` days and deletes the reminder record; the link recovers immediately; returns an HTML result page: `确认成功！该链接已恢复正常，{N} 天内不会再标记为休眠。`

## Submit new link (POST `/api/link-dormant/update?token=`)

Form field `url` (`application/x-www-form-urlencoded`), which must pass `sanitizeUrl` and start with `http://` / `https://`; otherwise returns `新链接格式不正确，请填写以 http:// 或 https:// 开头的网址。` without changing any comments. On success, bulk-updates the historical comment URLs for that email (same as `/api/link-sync/confirm`) and writes a new-link confirmation; the result page is `链接更新成功！共 {count} 条历史评论的网址已更新。` or `新链接与现有链接相同，未做修改。`
