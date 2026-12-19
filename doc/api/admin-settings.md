# 管理接口 · 系统设置

> 分类：管理接口 / 系统设置 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 获取系统设置 (GET `/admin/settings`)

> 获取系统配置项。敏感字段（密码类）返回空字符串。支持按模块筛选。

**查询参数**：
- `type`：按模块筛选（可选）
  - `basic` — 基本设置（站点信息（含 API 地址）、评论审核（含邮箱验证）、博主标识、占位符、评论区（点赞 / 排序））
  - `email` — 邮件通知（SMTP 配置、邮件模板、邮件记录；`email_verify_enabled` / `verify_base_url`
    仍随该组下发以兼容旧面板，新面板不再使用）
  - `security` — 安全设置（CORS、评论密钥、IP/邮箱黑名单）
  - `account` — 账户信息（管理员名称、登录有效期 `admin_token_ttl_minutes`）
  - `emoji` — 表情设置（是否启用、OwO 格式的表情来源地址）
  - `avatar` — 头像设置（头像来源、自定义 URL 模板）
  - 不传则返回全部设置（向后兼容）；未知取值（含 `toString` 等原型链成员名）同样回退为全部设置

**响应（成功）**：
`GET /admin/settings`（返回全部设置）

```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "site_name": "Momo Blog",
    "admin_email": "admin@example.com",
    "allow_origin": "http://localhost:4321,https://example.com",
    "smtp_host": "smtp.example.com",
    "smtp_port": "465",
    "email_user": "notify@example.com",
    "email_password": "",
    "email_secure": "true",
    "email_enabled": "true",
    "email_verify_enabled": "false",
    "reply_template": "",
    "notification_template": "",
    "comment_auto_approve": "true",
    "comment_spam_keywords": "",
    "comment_spam_max_links": "0",
    "comment_spam_min_length": "0",
    "comment_spam_duplicate_window": "0",
    "ip_blacklist": "[\"192.168.1.100\",\"10.0.0.0/8\"]",
    "email_blacklist": "[\"spam@example.com\"]",
    "blogger_badge_enabled": "false",
    "blogger_badge_text": "",
    "placeholder_name": "",
    "placeholder_email": "",
    "placeholder_content": "",
    "placeholder_url": "",
    "admin_comment_key": "",
    "admin_comment_key_enabled": "false",
    "comment_verify_enabled": "false",
    "comment_verify_difficulty": "1000000",
    "comment_verify_instr_enabled": "false",
    "comment_verify_block_automated": "false",
    "comment_verify_provider": "pow",
    "comment_verify_turnstile_site_key": "",
    "comment_verify_turnstile_secret_key": "",
    "comment_verify_hcaptcha_site_key": "",
    "comment_verify_hcaptcha_secret_key": "",
    "comment_verify_cap_instance_url": "",
    "comment_verify_cap_site_key": "",
    "comment_verify_cap_secret_key": "",
    "comment_verify_cap_widget_url": "",
    "comment_verify_domain_enabled": "false",
    "comment_verify_retention_days": "30",
    "comment_verify_log_challenge": "true",
    "trust_proxy": "false",
    "admin_emails": "[\"admin@example.com\"]",
    "notify_email": "admin@example.com",
    "emoji_enabled": "true",
    "emoji_cdn_url": "https://open.motues.top/emoji/owo.json",
    "emoji_cdn_urls": "[\"https://open.motues.top/emoji/owo.json\"]",
    "avatar_enabled": "true",
    "avatar_source": "default",
    "avatar_custom_url": "",
    "link_security_enabled": "false",
    "link_dormant_days": "30",
    "link_sync_enabled": "false",
    "link_dormant_notice_enabled": "false",
    "comment_likes_enabled": "false",
    "comment_sort_order": "oldest",
    "comment_sort_switchable": "true",
    "comment_sort_options": "newest,oldest",
    "admin_token_ttl_minutes": "60"
  }
}
```

> `email_password`、`admin_comment_key`、`comment_verify_turnstile_secret_key`、
> `comment_verify_hcaptcha_secret_key`、`comment_verify_cap_secret_key` 等敏感字段始终返回空字符串。
> `comment_verify_secret` 由系统自动生成，不在任何设置接口的读写白名单内。
>
> 当 `trust_proxy` 出现在返回结果中时，若该开关被环境变量或配置文件强制指定，
> 响应会额外带上 `trust_proxy_override` 字段，取值为 `"env"`（环境变量）、
> `"config"`（Go 的 config.yaml）或 `"worker"`（Cloudflare Worker 形态下该开关无意义），
> 前端据此提示「页面设置不生效」。

**模块筛选示例**：

`GET /admin/settings?type=basic`
```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "site_name": "Momo Blog",
    "admin_email": "admin@example.com",
    "admin_emails": "[\"admin@example.com\"]",
    "notify_email": "admin@example.com",
    "verify_base_url": "https://api.example.com",
    "email_verify_enabled": "false",
    "comment_auto_approve": "true",
    "comment_spam_keywords": "",
    "comment_spam_max_links": "0",
    "comment_spam_min_length": "0",
    "comment_spam_duplicate_window": "0",
    "blogger_badge_enabled": "false",
    "blogger_badge_text": "",
    "placeholder_name": "",
    "placeholder_email": "",
    "placeholder_content": "",
    "placeholder_url": "",
    "comment_likes_enabled": "false",
    "comment_sort_order": "oldest",
    "comment_sort_switchable": "true",
    "comment_sort_options": "newest,oldest"
  }
}
```

`GET /admin/settings?type=email`
```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "smtp_host": "smtp.example.com",
    "smtp_port": "465",
    "email_user": "notify@example.com",
    "email_password": "",
    "email_secure": "true",
    "email_enabled": "true",
    "email_verify_enabled": "false",
    "verify_base_url": "https://api.example.com",
    "mail_log_retention_days": "30",
    "reply_template": "",
    "notification_template": ""
  }
}
```

`GET /admin/settings?type=security`
```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "allow_origin": "http://localhost:4321,https://example.com",
    "admin_comment_key": "",
    "admin_comment_key_enabled": "false",
    "ip_blacklist": "[\"192.168.1.100\",\"10.0.0.0/8\"]",
    "email_blacklist": "[\"spam@example.com\"]",
    "comment_verify_enabled": "false",
    "comment_verify_difficulty": "1000000",
    "comment_verify_instr_enabled": "false",
    "comment_verify_block_automated": "false",
    "comment_verify_provider": "pow",
    "comment_verify_turnstile_site_key": "",
    "comment_verify_turnstile_secret_key": "",
    "comment_verify_hcaptcha_site_key": "",
    "comment_verify_hcaptcha_secret_key": "",
    "comment_verify_cap_instance_url": "",
    "comment_verify_cap_site_key": "",
    "comment_verify_cap_secret_key": "",
    "comment_verify_cap_widget_url": "",
    "comment_verify_retention_days": "30",
    "comment_verify_log_challenge": "true",
    "trust_proxy": "false"
  }
}
```

`GET /admin/settings?type=account`
```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "admin_name": "momo",
    "admin_token_ttl_minutes": "60"
  }
}
```

`GET /admin/settings?type=emoji`（表情设置分组）

```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "emoji_enabled": "true",
    "emoji_cdn_urls": "[\"https://open.motues.top/emoji/owo.json\"]",
    "emoji_cdn_url": "https://open.motues.top/emoji/owo.json"
  }
}
```

`GET /admin/settings?type=link`（链接安全审查分组）

```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "link_security_enabled": "false",
    "link_dormant_days": "30",
    "link_sync_enabled": "false",
    "link_dormant_notice_enabled": "false"
  }
}
```

`GET /admin/settings?type=avatar`（头像设置分组）

```json
{
  "code": 200,
  "message": "Settings fetched",
  "data": {
    "avatar_enabled": "true",
    "avatar_source": "default",
    "avatar_custom_url": ""
  }
}
```

* `emoji_enabled`：是否在评论区显示表情按钮，取 `"true"` / `"false"`（默认 `"true"`）。
  写入时 `trim` + 转小写后落库，只接受 `"true"` / `"false"` / 空串，其余返回 `400`。
* `emoji_cdn_urls`：**OwO 格式来源地址数组**（JSON 数组字符串，最多 5 个，每个必须 `http`/`https`
  且不超过 500 码点）。数组为空表示未配置 → 回落 `emoji_cdn_url` → 再回落默认源。
* `emoji_cdn_url`：契约 v2 的单地址键，v3 起只作为兼容/回落保留（面板不再写它）。
  关闭表情请用 `emoji_enabled = "false"`（关闭后地址照常随评论列表下发，配置不会丢失）。
* 详细口径（含多来源拼接合并与面板保存前的在线校验）见 [emoji.md](../emoji.md)。
* `link_security_enabled` / `link_dormant_days` / `link_sync_enabled` / `link_dormant_notice_enabled`：
  休眠链接、历史链接批量更新与休眠提醒邮件，口径见 [link_security.md](../link_security.md)
  （三个开关 **fail-closed**：只有 `"true"` 才算开启）。
* `avatar_enabled`：评论头像总开关，取 `"true"` / `"false"`（默认 `"true"`）。只有明确 `"false"` 才关闭，
  空串/未知值 fail-open 为开启；关闭后公开评论列表对每条评论统一下发内置默认头像
  （内联 SVG），`avatar_source` / `avatar_custom_url` 不会被清空。
* `avatar_source`：评论区头像来源，取 `"default"` / `"gravatar"` / `"cravatar"` / `"qq"` / `"custom"`
  （默认 `"default"`，即历史的内置 Cravatar + beam 地址）。写入时 `trim` + 转小写，空串归一化为
  `"default"`；未知取值返回 `400`。
* `avatar_custom_url`：仅 `avatar_source = "custom"` 时使用的 URL 模板，支持
  `{hash}` / `{email}` / `{author}` / `{qq}` 四个占位符；必须是 `http` / `https` 地址、不超过 500 码点、
  不含控制字符与未知占位符。选择 `custom` 时模板不能为空。读取路径对未知来源 / 空或非法模板
  **fail-open** 回落到内置默认源。完整口径见 [avatar.md](../avatar.md)。
* `comment_likes_enabled` / `comment_sort_order` / `comment_sort_switchable` / `comment_sort_options`
  （`basic` 组）：评论点赞总开关（默认 `"false"`，**fail-closed**：仅归一化后 `"true"` 开启）、
  默认排序（默认 `"oldest"`，只接受 `"oldest"` / `"newest"` / `"hottest"`，未知值回落 `oldest`）、
  是否允许访客自行切换排序（默认 `"true"`，**fail-open**：仅明确 `"false"` 关闭）、
  前台显示哪些排序方式（默认 `"newest,oldest"`，逗号分隔、顺序即按钮顺序；点赞关闭时
  `hottest` 自动移除）。口径见 [comment_features.md](../comment_features.md) 第 1 节。
* `admin_token_ttl_minutes`（`account` 组）：管理员登录 token 有效期（分钟），默认 `"60"`，
  只接受 **1–43200** 的十进制整数；读取时脏值回落 60、越界夹取到区间内。
  口径见 [comment_features.md](../comment_features.md) 第 6 节。

**响应（失败）**：
```json
{
  "code": 401,
  "message": "Invalid token"
}
```

---

## 更新系统设置 (PUT `/admin/settings`)

> 更新系统配置。SMTP 等配置修改后可能需要重启服务才能完全生效。

**请求体**（所有字段可选，只传需要修改的字段）：
```json
{
  "site_name": "My Blog",
  "admin_email": "newadmin@example.com",
  "smtp_host": "smtp.gmail.com",
  "smtp_port": "587",
  "email_user": "user@gmail.com",
  "email_password": "app-password",
  "email_secure": "false",
  "allow_origin": "https://myblog.com",
  "email_enabled": "true",
  "email_verify_enabled": "false",
  "verify_base_url": "https://api.example.com",
  "reply_template": "<div>Hi {{toName}}，<br>{{replyAuthor}} 回复了您：{{replyContent}}</div>",
  "notification_template": "<div>{{commentAuthor}} 评论了 {{postTitle}}：{{commentContent}}</div>",
  "comment_auto_approve": "false",
  "comment_spam_keywords": "[\"加微信\",\"casino\"]",
  "comment_spam_max_links": "5",
  "comment_spam_min_length": "0",
  "comment_spam_duplicate_window": "60",
  "ip_blacklist": "[\"192.168.1.100\",\"10.0.0.0/8\"]",
  "email_blacklist": "[\"spam@example.com\"]",
  "admin_comment_key_enabled": "true",
  "admin_comment_key": "my-secret-key",
  "comment_verify_enabled": "true",
  "comment_verify_difficulty": "1000000",
  "comment_verify_instr_enabled": "true",
  "comment_verify_block_automated": "false",
  "comment_verify_provider": "turnstile",
  "comment_verify_turnstile_site_key": "0x4AAAAA...",
  "comment_verify_turnstile_secret_key": "turnstile-secret",
  "comment_verify_hcaptcha_site_key": "",
  "comment_verify_hcaptcha_secret_key": "",
  "comment_verify_cap_instance_url": "",
  "comment_verify_cap_site_key": "",
  "comment_verify_cap_secret_key": "",
  "comment_verify_cap_widget_url": "",
  "comment_verify_domain_enabled": "true",
  "comment_verify_retention_days": "30",
  "comment_verify_log_challenge": "true",
  "trust_proxy": "false",
  "admin_emails": "[\"admin@example.com\",\"editor@example.com\"]",
  "notify_email": "admin@example.com",
  "emoji_enabled": "true",
  "emoji_cdn_urls": "[\"https://open.motues.top/emoji/owo.json\"]",
  "emoji_cdn_url": "https://open.motues.top/emoji/owo.json",
  "link_security_enabled": "true",
  "link_dormant_days": "30",
  "link_sync_enabled": "false",
  "link_dormant_notice_enabled": "true",
  "comment_likes_enabled": "true",
  "comment_sort_order": "newest",
  "comment_sort_switchable": "true",
  "comment_sort_options": "newest,oldest,hottest",
  "admin_token_ttl_minutes": "60"
}
```

> **注意**：
> - `email_password` 留空时不覆盖已有密码，仅当传入新值时更新
> - `verify_base_url`：站点对外根地址（API 地址），用于邮箱验证 / 历史链接同步确认 / 休眠提醒邮件里的链接。
>   空串表示未配置；非空必须是 `http(s)://` 开头的绝对地址、≤500 字符、不含 query / hash / 用户名密码，
>   写入时去首尾空格与末尾 `/`。`email_verify_enabled`、`link_sync_enabled`、`link_dormant_notice_enabled`
>   任一开启时该地址不得为空，否则整批返回 `400`（错误文案见下）；清空地址前必须先关闭这些功能。
> - `email_verify_enabled`：只接受 `""` / `"true"` / `"false"`（忽略大小写与两侧空格），其余返回 `400`。
> - `admin_comment_key_enabled` 控制管理员评论密钥的启用/关闭，关闭时自动清除密钥
> - `comment_verify_enabled` 控制评论无感验证的启用/关闭，默认 `"false"`；开启后提交评论必须携带 `verify_ticket`
> - `comment_verify_difficulty` 是**访客需要完成的哈希计算总次数**（协议 v2 语义），默认 `"1000000"`；≤26 的历史值会按 `2^值` 自动迁移
> - `comment_verify_instr_enabled` 开启第二层环境质询，默认 `"false"`；`comment_verify_block_automated` 控制命中自动化特征时是否拒绝，默认 `"false"`（只记录日志）
> - `comment_verify_provider` 选择验证方式：`"pow"`（默认）、`"turnstile"`、`"hcaptcha"`、`"cap"`；写入时 trim + 转小写，空串归一为 `"pow"`，其他值返回 `400 comment_verify_provider 只能是 pow、turnstile、hcaptcha 或 cap`。读取脏值回落 `"pow"`。选择第三方后难度与第二层开关不再生效
> - `comment_verify_turnstile_site_key` / `comment_verify_hcaptcha_site_key` / `comment_verify_cap_site_key` 是对应站点的公开 Site Key；`comment_verify_turnstile_secret_key` / `comment_verify_hcaptcha_secret_key` / `comment_verify_cap_secret_key` 是敏感 Secret Key（读取始终返回空串、写入空串不修改已有值、导入空串跳过、导出置空并登记进 `sensitiveOmitted`）
> - `comment_verify_cap_instance_url` 是自部署 Cap 的实例根地址（如 `https://cap.example.com`，写入去首尾空格与末尾 `/`，非空时须为 http(s) 绝对地址、≤500 字符、不含 query / hash / 用户名密码）；`comment_verify_cap_widget_url` 是可选的 Cap 组件脚本地址（留空使用内置 CDN 默认值，非空时同样要求 http(s) 绝对地址，允许 query、不允许 hash / 用户名密码）
> - **第三方验证跨键校验**：生效的 `comment_verify_enabled` 为 `"true"` 且 provider 为 `turnstile` 时，Turnstile 的 Site Key 与 Secret Key 均不能为空（Secret Key 请求体留空时按库中已有值判断），否则整批返回 `400 Turnstile 验证开启时必须填写 Site Key 和 Secret Key`；provider 为 `hcaptcha` 时文案为 `hCaptcha 验证开启时必须填写 Site Key 和 Secret Key`；provider 为 `cap` 时实例地址、Site Key、Secret Key 均不能为空，否则返回 `400 Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key`。关闭总开关或 provider 为 `pow` 时不要求这些 key
> - `comment_verify_domain_enabled` 开启**来源域名绑定**，默认 `"false"`：挑战签发、答案兑换与评论提交都要求来源命中 `allow_origin` 白名单，白名单为空或含 `*` 时一律拒绝（fail-closed）。它挡的是浏览器侧跨域滥用与跨站点搬运凭证，**挡不住伪造请求头的服务端转发**（见「人机验证」章节第六节）
> - `comment_verify_retention_days` 是认证记录（`VerifyRecord`）的保留天数，默认 `"30"`；`"0"` 表示永久保留，上限 3650
> - `mail_log_retention_days` 是外发邮件日志（`MailLog`）的保留天数，默认 `"30"`；`"0"` 表示永久保留，
>   只能是 0–3650 的整数（否则 `400 mail_log_retention_days 必须是 0-3650 之间的整数`），
>   写入时存规范化后的十进制（`" 045 "` → `"45"`）
> - `comment_verify_log_challenge` 控制是否记录「签发挑战」事件，默认 `"true"`；设为 `"false"` 只记录通过/失败以降低写入量
> - `admin_password` **不在允许写入的字段中**，直接提交会返回 `400`；修改密码请使用 `PUT /admin/password`（需要提供旧凭据）
> - `ip_blacklist` 会被校验格式，必须是「合法 IP 或 CIDR」组成的 JSON 数组，否则返回 `400`
> - `allow_origin`：逗号分隔的来源白名单，同时承担两件事：① 决定 CORS 是否下发
>   `Access-Control-Allow-Origin`（浏览器侧）；② **提交评论时的服务端来源校验**
>   （`Origin` / `Referer` / `post_url` 三处存在的来源都必须命中，否则 `403 ORIGIN_NOT_ALLOWED`，
>   且不落库、不发信）。**留空表示不放开跨域、同时不启用服务端校验**（行为与旧版本一致）；
>   填 `*` 表示允许任意来源，同时关闭服务端校验。
>   白名单条目可写完整来源或裸主机名（忽略 scheme 与端口），不支持通配符子域。
>   管理接口使用 `Authorization: Bearer`，不依赖 Cookie 凭据，因此不会下发 `Access-Control-Allow-Credentials`
> - `trust_proxy`：是否信任反向代理下发的客户端 IP 头（`cf-connecting-ip` / `x-real-ip` / `x-forwarded-for`）。
>   默认 `"false"`，只使用 TCP 连接对端地址；部署在 Nginx / Cloudflare 之后时必须设为 `"true"`。
>   开启后 `x-forwarded-for` 取最右一跳。该项也可由环境变量 `TRUST_PROXY`（Node）或
>   `config.yaml` 中的 `TRUST_PROXY`（Go）强制指定，此时页面设置不生效，详见各后端 README
> - `emoji_enabled` / `emoji_cdn_urls` / `emoji_cdn_url`：评论区表情的启用开关与 **OwO 格式**来源
>   （v3 起是数组，`emoji_cdn_url` 作为回落保留），口径见 [emoji.md](../emoji.md)；
>   `emoji_packs` 已在契约 v2 中删除，提交它会返回 `400`
> - `admin_emails`：管理员邮箱列表（JSON 数组，最多 10 个，trim + 小写 + 去重后落库），
>   列表里的人都是博主；`notify_email`：通知收件邮箱，必须命中该列表（否则 `400`），
>   口径见 [admin_emails.md](../admin_emails.md)
> - `link_security_enabled` / `link_dormant_days` / `link_sync_enabled` / `link_dormant_notice_enabled`：
>   链接安全审查的四个键，口径见 [link_security.md](../link_security.md)；`link_dormant_days` 只能是 1–3650 的整数。
>   `link_sync_enabled` 与 `link_dormant_notice_enabled` **依赖 `verify_base_url`（API 地址）非空**：
>   地址为空时 `PUT` 返回 `400`，运行时即使开关打开也不会发信（**不再依赖 `email_verify_enabled`**）。
>   `link_sync_enabled` 另外仍要求评论者的邮箱存在已验证记录（`EmailVerification.verified = 1`）
> - `comment_likes_enabled` / `comment_sort_switchable`：评论点赞总开关、访客能否自行切换排序。
>   归一化（`trim` + 转小写）后只接受 `""` / `"true"` / `"false"`，否则整批 `400`，
>   文案为 `<key> 只能是 true 或 false`；写入时存归一化后的值。
>   `comment_likes_enabled` 默认 `"false"`（**fail-closed**），`comment_sort_switchable` 默认 `"true"`（**fail-open**）。
> - `comment_sort_order`：评论默认排序，归一化后只接受 `""` / `"oldest"` / `"newest"` / `"hottest"`，
>   否则 `400 comment_sort_order 只能是 newest、oldest 或 hottest`；未知值读取时回落 `oldest`。
> - `comment_sort_options`：前台显示的排序方式，逗号分隔；每个 token 只能是
>   `newest` / `oldest` / `hottest`（忽略大小写与空 token），否则整批
>   `400 comment_sort_options 只能是 newest、oldest 或 hottest 的组合`；空串等价于默认
>   `"newest,oldest"`，写入时按固定显示顺序归一化（`"oldest, newest"` → `"newest,oldest"`）。
>   该配置只控制前台按钮展示，不限制公开接口的 `sort` 参数；点赞关闭时读取路径会移除 `hottest`。
> - `admin_token_ttl_minutes`：管理员登录 token 有效期（分钟），只接受 **1–43200** 的十进制整数，
>   否则 `400 admin_token_ttl_minutes 必须是 1-43200 之间的整数`；写入时存规范化十进制（`"060"` → `"60"`）。
>   以上五个键的完整口径（含读取归一化与错误优先级）见 [comment_features.md](../comment_features.md) 第 1 节。

> **邮件模板可用占位符**（三端一致：替换为 **HTML 转义后**的值，未匹配的 `{{...}}` 保持原样）：
> - 回复模板：`{{toName}}` `{{replyAuthor}}` `{{postTitle}}` `{{parentComment}}` `{{replyContent}}` `{{postUrl}}`
> - 通知模板：`{{postTitle}}` `{{commentAuthor}}` `{{commentContent}}` `{{postUrl}}`
>
> **渲染后的 HTML 占位符**（1.8.0 新增，**不转义**，原样插入；默认模板已改用它们）：
> - 回复模板：`{{replyContentHtml}}`（回复渲染后的 HTML）、`{{parentCommentHtml}}`（原评论渲染后的 HTML）
> - 通知模板：`{{commentContentHtml}}`（评论渲染后的 HTML）
>
> 邮件正文里的 Markdown 图片、链接与 `:name:` 表情短代码都会被渲染成邮件客户端可显示的 HTML
> （表情图由服务端按配置来源拉取后水合），口径见 [mail.md](../mail.md)。

> **新字段说明**：
> - `comment_auto_approve`：评论自动通过开关，`"true"` 表示评论直接显示，`"false"` 表示评论需审核
> - `comment_spam_keywords`：审核自动化的敏感关键词，JSON 数组（最多 200 条、单条最多 100 字，不区分大小写），
>   未设置留空表示不启用该规则；格式非法返回 `400`
> - `comment_spam_max_links`：链接数上限（`0`–`50`，默认 `"0"` 表示不限制）；
>   正文链接 + 个人网址字段（计 1）超过该值即判为垃圾，建议值 `"3"`
> - `comment_spam_min_length`：正文最少字符数（`0`–`2000`，默认 `"0"` 表示不限制），按 Unicode 码点计算，建议值 `"5"`
> - `comment_spam_duplicate_window`：重复内容检测时间窗，单位分钟（`0`–`10080`，默认 `"0"` 表示关闭），建议值 `"10"`
> - `ip_blacklist`：IP 黑名单，JSON 数组格式，支持单个 IP 和 CIDR 网段（如 `"192.168.1.0/24"`）
> - `email_blacklist`：邮箱黑名单，JSON 数组格式，不区分大小写匹配邮箱地址（可通过用户列表一键拉黑）
>
> 四项 `comment_spam_*` 阈值留空表示「未设置，使用默认值（0 = 不启用）」。
> 它们只在 `comment_auto_approve` 为其它取值（即开启自动通过）且评论不是博主评论时才参与判定。

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Settings updated. Some changes may require a restart to take full effect.",
  "smtpChanged": false
}
```

> `smtpChanged` 为 `true` 表示 SMTP 配置有变更。

**响应（失败）**：
```json
{
  "code": 400,
  "message": "Setting \"invalid_key\" is not allowed"
}
```

---

## 发送测试邮件 (POST `/admin/settings/test-email`)

> 向管理员邮箱发送一封测试邮件，验证 SMTP 配置是否正确。

**请求体**：无

**响应（成功）**：
```json
{
  "code": 200,
  "message": "A test email has been sent"
}
```

**响应（失败）**：
```json
{
  "code": 400,
  "message": "SMTP is not configured. "
}
```

```json
{
  "code": 400,
  "message": "Admin email is not configured. "
}
```

```json
{
  "code": 400,
  "message": "The email notification feature is currently disabled. "
}
```

---

---

## 可配置限流、评论生命周期与通知配置

> 下列设置键均同时出现在系统设置导出快照（`doc/vectors/settings-export-v1.json` 当前 76 键）中，三端读写口径一致。

### `security` 组：限流与登录保护

| 键 | 默认 | 范围/说明 |
| --- | --- | --- |
| `comment_cooldown_seconds` | `"60"` | 0–86400；评论提交冷却秒数，0 关闭冷却 |
| `comment_list_rate_limit` | `"120"` | 0–100000；公开列表（含 count）限流次数，0 不限流 |
| `comment_list_rate_window_seconds` | `"60"` | 1–86400 |
| `comment_like_rate_limit` | `"30"` | 0–100000；点赞/取消点赞限流次数，0 不限流 |
| `comment_like_rate_window_seconds` | `"60"` | 1–86400 |
| `login_attempt_limit` | `"5"` | 1–100；登录失败封禁阈值 |
| `login_lockout_minutes` | `"30"` | 1–1440；封禁时长 |
| `login_attempt_window_minutes` | `"10"` | 1–1440；失败计数窗口（距上次失败超过窗口重新计数） |

写入校验：必须是对应范围内的十进制整数（多余前导零会归一化），否则返回 `400 <key> 必须是 min-max 之间的整数`；读取路径脏值回落默认、越界夹取。

### `basic` 组：评论生命周期

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `comment_pin_enabled` | `"false"` | 置顶功能开关（fail-closed）；公开列表置顶优先 |
| `comment_featured_enabled` | `"false"` | 精选标识功能开关（fail-closed） |
| `blogger_like_enabled` | `"false"` | 博主赞/标记功能开关（fail-closed）；标记 `blogger_liked=1` 的评论 `likeCount` 额外 +1 |

写入只接受 `true` / `false` / 空串，非法值返回 `400 <key> 只能是 true 或 false`；关闭时公开列表不展示对应标记（已保存数据保留）。

### `email` 组：事件通知与 Webhook

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `email_notify_new_comment` | `"true"` | 新评论通知邮件事件开关（fail-open，仅 `"false"` 关闭） |
| `email_notify_reply` | `"true"` | 回复通知邮件事件开关（fail-open） |
| `webhook_url` | `""` | 空串关闭；非空必须是长度 ≤500 的 http/https 绝对 URL、不能含控制字符 |
| `webhook_type` | `"auto"` | `auto` / `feishu` / `dingtalk` / `discord` / `telegram` |
| `webhook_events` | `"new_comment,pending_comment,verify_failed,mail_failed"` | 逗号分隔的事件集合；归一化按固定顺序输出 |

错误文案：`webhook_url 只允许 http/https 地址` / `webhook_url 不能超过 500 个字符` / `webhook_url 不能包含控制字符` / `webhook_type 只能是 auto / feishu / dingtalk / discord / telegram` / `webhook_events 只能包含 new_comment / pending_comment / verify_failed / mail_failed`。详见 [notifications.md](../notifications.md)。
