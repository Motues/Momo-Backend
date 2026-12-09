# 公开接口 · 链接安全

> 分类：公开接口 / 链接安全 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 确认链接同步（GET `/api/link-sync/confirm`）

> 从**链接同步确认邮件**里点开的链接，返回 HTML 页面，非 JSON 接口。
> 用于把某位评论者的**所有历史评论**的个人网址改成他新提交的网址。
> 口径见 [link_security.md](../link_security.md)；令牌一次性、24 小时有效。

**查询参数**：
- `token`：确认令牌（必需）
- `email`：邮箱地址（必需，必须与令牌匹配）

**结果页文案**：

| 情形 | 文案 |
|---|---|
| 缺少参数 | `缺少确认参数` |
| 令牌/邮箱不匹配 | `确认链接无效` |
| 已经确认过 | `该链接同步已完成` |
| 已过期 | `确认链接已过期，请重新提交评论以获取新的确认邮件` |
| 正常 | `链接同步完成！共 N 条历史评论的网址已更新` |

> 批量更新只改 `url` 字段（不动评论正文），跳过 `rejected` / `deleted` 与本来没有网址的评论，
> 幂等（重复确认不会产生额外写入）。

---

## 休眠链接提醒页 (GET `/api/link-dormant/notice?token=`)

> 休眠提醒邮件里的按钮指向的中文 HTML 页（**不需要登录**：邮件令牌即凭据，24 小时之外的
> 有效期见下）。页面显示当前链接，并提供「我仍在使用」与「提交新链接」两个表单。
>
> 提醒邮件本身只在**三个条件同时满足**时才会发出：`link_security_enabled = "true"` &&
> `link_dormant_notice_enabled = "true"` && `verify_base_url` 非空（SMTP 可用且
> `email_enabled != "false"`）。提醒开关默认关闭；API 地址为空时即使打开提醒开关也不会发信。
> **不再依赖 `email_verify_enabled`**。详见 [link_security.md](../link_security.md) 第 2.7 节。

**响应**：`200` + `text/html`（中文页面）。令牌缺失/未知/已过期时同样是 HTML，文案分别为
`缺少提醒参数。` / `该提醒已失效或已处理。` / `该提醒已过期，请在评论区留言或等待新的提醒邮件。`

## 确认链接仍在使用 (POST `/api/link-dormant/confirm?token=`)

> 为该 `(邮箱, 网址)` 写一条 `link_dormant_days` 天的确认（来源 `self`）并删除提醒记录，
> 链接随即恢复正常。响应是 HTML 结果页（`确认成功！该链接已恢复正常，{N} 天内不会再标记为休眠。`）。

## 提交新链接 (POST `/api/link-dormant/update?token=`)

> 表单字段 `url`（`application/x-www-form-urlencoded`）。`url` 必须过 `sanitizeUrl`
> **且以 `http://` / `https://` 开头**，否则返回
> `新链接格式不正确，请填写以 http:// 或 https:// 开头的网址。` 且不改任何评论。
> 成功后批量改写该邮箱历史评论的链接（口径同 `/api/link-sync/confirm`）并为新链接写本人确认，
> 结果页为 `链接更新成功！共 {count} 条历史评论的网址已更新。`
> 或 `新链接与现有链接相同，未做修改。`
