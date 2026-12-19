# 通知邮件的内容渲染

本文件是邮件正文渲染口径的唯一事实来源。三端（Node / Go / Worker）必须逐条一致。

> **1.8.0 变更**：通知邮件不再只发纯文本正文，而是发送渲染后的 HTML：Markdown 图片、链接、表情包短代码都会按评论区的样子显示在邮件里。

---

## 1. 有哪几封邮件

| 邮件 | 收件人 | 正文来源 | 自定义模板 |
|---|---|---|---|
| 新评论通知 | `notify_email`（见 [`admin_emails.md`](./admin_emails.md)） | 评论的 `content_html` + 短代码水合 | `notification_template` |
| 回复通知 | 被回复评论的作者邮箱 | 回复的 `content_html`、原评论的 `content_html` + 水合 | `reply_template` |
| 邮箱验证 / 链接同步确认 / 休眠链接提醒 | 评论者本人 | 内置模板（不含评论正文；休眠提醒含提醒页链接） | ❌ |
| 测试邮件 | `notify_email` | 内置模板 | ❌ |

> **API 地址（`verify_base_url`）**：邮箱验证、链接同步确认、休眠提醒三封邮件里的链接都由它拼出。地址为空时：邮箱验证无法开启（写入被拒），链接同步 / 休眠提醒也不会发信（即使开关打开）。新评论通知 / 回复通知不使用该地址（`{{postUrl}}` 来自评论提交时的 `post_url`）。休眠链接提醒见 [`link_security.md`](./link_security.md) 第 2.7 节：链接进入休眠时提醒本人「仍在用 / 换新链接」，由公开评论列表的读取路径惰性触发（三端都没有定时任务）。

## 1.1 事件开关、退订与失败重试

事件级开关 `email_notify_new_comment` / `email_notify_reply`（默认 `"true"`，仅明确 `"false"` 关闭）分别控制新评论通知与回复通知；回复通知邮件尾部附带退订链接（`GET /api/comments/unsubscribe?token=...`），已退订邮箱不再收到回复通知，API 调用方仍可提交 `notify_reply: false` 退订（自带评论组件已移除该复选框，不再发送 `notify_reply`）；底层发信失败除写 `MailLog` 外会进入失败重试队列（`mail_retry_queue`，最多 3 次，指数退避，由邮件列表等入口惰性触发）。Webhook 等告警事件见 [`notifications.md`](./notifications.md)。

## 2. 占位符

**回复模板**（`reply_template`）：

| 占位符 | 值 | 转义 |
|---|---|---|
| `{{toName}}` `{{replyAuthor}}` `{{postTitle}}` `{{postUrl}}` `{{parentComment}}` `{{replyContent}}` | 纯文本 | HTML 转义 |
| `{{parentCommentHtml}}` `{{replyContentHtml}}` | 渲染后的 HTML | 不转义（原样插入） |

**通知模板**（`notification_template`）：

| 占位符 | 值 | 转义 |
|---|---|---|
| `{{postTitle}}` `{{postUrl}}` `{{commentAuthor}}` `{{commentContent}}` | 纯文本 | HTML 转义 |
| `{{commentContentHtml}}` | 渲染后的 HTML | 不转义（原样插入） |

- 旧的纯文本占位符保留且语义不变，只为兼容既有自定义模板；默认模板已改用 `*Html` 占位符。
- 未匹配的 `{{...}}` 保持原样（与既有 `applyTemplate` 语义一致）。

## 3. 「渲染后的 HTML」怎么来

`content_html` 取库里已经净化过的写入产物（各端 Markdown + 净化管线）；先做一次短代码水合（见第 4 节），把 `:name:` 替换成 `<img>`，再插入模板（`*Html` 占位符原样插入，不做二次转义）。

不二次转义的理由：`content_html` 是本站生成的净化产物（不是访客原文），三端写入路径都已过滤脚本/事件属性/危险协议；水合注入的 `<img src>` 只接受 `https://` 与 `data:image/{png,jpeg,gif,webp};base64,…` 白名单（与前端 `safeImageUrl` 同一口径）。邮件 HTML 的攻击面与评论区一致。

## 4. 服务端短代码水合（邮件专用）

评论区表情由访客浏览器拉取 owo.json 后水合；邮件没有浏览器，由发信路径自己拉取一次：

| 项 | 口径 |
|---|---|
| 数据源 | 解析后的 `emoji_cdn_urls`（见 [`emoji.md`](./emoji.md) 第 3.2/3.3 节），按顺序拉取并合并；`emoji_enabled = "false"` 时不水合（与评论区一致：关掉表情就看不到表情图） |
| 超时 / 上限 / 缓存 | 单次拉取 3 秒；响应体上限 1 MiB（超出即放弃该来源）；进程/isolate 内存缓存，TTL 10 分钟（按地址列表做键） |
| 失败 | 丢该来源（全部失败则整张映射为空），短代码原样保留为文字，邮件照常发出 |
| 短代码推导 | 与前端完全一致：`text` 归一化合法就用它，否则 `e-<FNV-1a 32 位 8 位十六进制>`；同标签重名、跨标签重名追加 `-2`/`-3`…… |
| 可水合的项 | 只有 `type` 为 `image`（或缺省/未知按 image）的项；图片地址只接受 `https://…` 或 `data:image/{png,jpeg,gif,webp};base64,…`，其余丢弃 |
| 替换范围 / 边界 | 只在文本节点上替换；`<code>` / `<pre>` / `<script>` / `<style>` / `<textarea>` 内部不替换；名称前一个字符不能是字母/数字、后一个字符不能是数字（`12:30:45` 不受影响） |
| 注入的标签 | `<img src="…" alt=":name:" title=":name:" style="max-width:1.5em;max-height:1.5em;vertical-align:-0.25em;margin:0 1px;">` |

## 5. 发信前必须已经在跑的闸门

渲染只发生在已经决定要发信之后，不改变既有闸门顺序（来源校验 / 限流 / 黑名单 / 无感验证 / 邮箱验证都在发信之前，见 [`api/public-verify.md`](./api/public-verify.md)）。`email_enabled = "false"` 时一封都不发。

## 6. 外发邮件日志（管理面板「邮件管理」）

所有邮件都从同一个底层发送函数发出，日志统一记在那里（`MailLog` 表，见 [`data_table.md`](./data_table.md)）：

- 只记真正尝试发送的邮件：SMTP 未配置、`email_enabled = "false"` 导致的「跳过」不记；成功记 `sent`、失败记 `failed` 并带错误信息（截断到 500 字符），错误照旧抛给调用方。一次实际发送 = 一行；多个收件人写在同一行的 `recipient` 里（`", "` 连接）；类型枚举（三端逐字一致）：`verify` / `link_sync` / `dormant_notice` / `comment_notify` / `reply_notify` / `test`。
- 保留天数可配置：设置项 `mail_log_retention_days`（面板「邮件通知设置 → 邮件记录」），默认 30 天，`0` = 永久保留，只能是 0–3650 的整数（写入时存规范化后的十进制，`" 045 "` → `"45"`；非法值写入返回 `400`，读取时按默认 30 天处理）。清理是惰性的：写下一封邮件日志时顺手删掉窗口外的行（走 `idx_ml_created`），`GET /admin/mails` 也只返回窗口内的行并下发 `retentionDays`（`0` 时不设时间下限）；面板按状态/类型筛选、按收件人或主题搜索。

## 7. 管理面板的模板预览（本地渲染）

面板「邮件通知设置 → 邮件模板」的「预览」按钮可直接看效果，不新增后端接口：

| 项 | 口径 |
|---|---|
| 渲染与内容 | 浏览器本地（`dashboard/src/utils/mailTemplates.js`）：预览不发请求、不落库、不发信（首次打开只读一次站点名称）；内容为输入框里当前（可能还没保存）的模板；模板为空回落内置默认模板并标注「正在预览默认模板」；只有空串回落，纯空白串按自定义模板渲染（与三端 `getTemplate(key, "")` 的 `t \|\| fallback` 一致） |
| 占位符与演示数据 | 与第 2 节一致：纯文本先替换并 HTML 转义，`*Html` 后替换且原样插入，未匹配的 `{{...}}` 保持原样；演示数据固定（含 `&` / `<` 的昵称、渲染后 HTML、内联 SVG 示例图）；表情短代码不水合（面板不拉 owo.json，`:name:` 仍是文字，真实发信时才替换） |
| 主题与展示 | 邮件主题用站点名称拼出（`site_name` 从「基本设置」惰性拉取一次；拉不到回落 `Momo Blog`）；`sandbox=""` 的 iframe（模板是管理员自己写的 HTML，预览也不能执行脚本 / 提交表单），可切桌面 640px / 手机 375px |

> **默认模板以 Node 为准**：三端的内置默认模板正文结构一致，只有页脚字号 / 换行位置等细微差别，面板预览照抄 `nodejs/src/utils/mail/email.ts` 的那一份。改动任一端的内置默认模板时，请同步更新 `dashboard/src/utils/mailTemplates.js`，否则管理员看到的预览会和真正发出去的邮件不一样。
