# 数据库设计（SQLite）
> 三端（Node / Go / Worker）的表名、字段与索引一致；SQL 表名为带引号的 PascalCase（仅 `Settings` 为复数）。
> 时间口径：`Comment.pub_date`、`CommentLike.created_at`、`VerifyRecord.created_at` 为 **Unix 毫秒整数**；其余 `expires_at` / `created_at` / `notified_at` 为 ISO 8601 文本。API 响应中的 `pubDate` 统一为 ISO 8601 UTC 字符串。
## 表：`Comment`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `pub_date` | INTEGER | NOT NULL DEFAULT `(CAST(strftime('%s','now') AS INTEGER) * 1000)` | 创建时间（Unix 毫秒整数） |
| `post_slug` | TEXT | NOT NULL | 文章唯一标识（如 `/posts/hello-world`） |
| `author` | TEXT | NOT NULL | 昵称 |
| `email` | TEXT | NOT NULL | 邮箱，用于生成头像（见 `doc/avatar.md`）；不公开 |
| `url` | TEXT | — | 个人网站，可为空 |
| `ip_address` | TEXT | — | 记录 IP 用于反垃圾 |
| `device` | TEXT | — | 设备信息 |
| `os` | TEXT | — | 操作系统 |
| `browser` | TEXT | — | 浏览器 |
| `user_agent` | TEXT | — | 原始 User-Agent |
| `content_text` | TEXT | NOT NULL | 评论内容（纯文本） |
| `content_html` | TEXT | NOT NULL | 评论内容（HTML） |
| `parent_id` | INTEGER | REFERENCES `Comment`(`id`) ON DELETE SET NULL | 父评论 ID（NULL 为顶级评论） |
| `status` | TEXT | DEFAULT 'pending' | `pending` / `approved` / `rejected` / `deleted` |
| `is_pinned` | INTEGER | NOT NULL DEFAULT 0 | 管理员置顶标记（公开列表仅在 `comment_pin_enabled="true"` 时置顶优先） |
| `is_featured` | INTEGER | NOT NULL DEFAULT 0 | 管理员精选标记 |
| `blogger_liked` | INTEGER | NOT NULL DEFAULT 0 | 管理员/博主赞标记 |

- **索引**：`idx_post_slug`（`post_slug`）按文章查询；`idx_status`（`status`）按状态筛选；`idx_comment_post_status_date(post_slug, status, pub_date, id)` 支撑公开列表的过滤、排序与 SQL 分页；`idx_comment_parent(parent_id)` 支撑回复查询与父子级联。
- **外键**：`parent_id` 引用自身 `id`，`ON DELETE SET NULL`（父评论删除后子评论变为顶级评论）。
- **备注**：`status` 三端默认 `'pending'`；应用层写入始终显式带 `status`，旧库修改列默认值需重建表（见 `doc/migrations/0002_status_default_pending.sql`）。三端启动自迁移会把历史 ISO 字符串的 `pub_date` 归一化为毫秒（见 `doc/migrations/README.md`）。
## 表：`CommentLike`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `comment_id` | INTEGER | NOT NULL | 被点赞的评论 id |
| `visitor_hash` | TEXT | NOT NULL | 访客身份 `sha256_hex(原始客户端 IP)`，只存哈希 |
| `created_at` | INTEGER | NOT NULL | 点赞时间（Unix 毫秒整数） |

- **索引**：`idx_cl_comment_visitor(comment_id, visitor_hash)` 唯一索引，点赞 / 取消点赞幂等去重的落点；`idx_cl_comment(comment_id)` 按评论聚合点赞数。
- **写入**：点赞用 `INSERT OR IGNORE`（Worker 为 `ON CONFLICT DO NOTHING`），重复点赞不新增行、不刷新 `created_at`；取消点赞删除 0 行也算成功。删除 / 拒绝评论**不**级联清理点赞行，计数只查 `approved` 评论（口径见 `doc/comment_features.md` 第 4 节）。
- **迁移**：新库由建表 DDL 直接建出（`IF NOT EXISTS`）；旧库由启动自迁移补齐，Node / Go 为 `0008_comment_like`，Worker 为 `0009_comment_like`。
## 表：`Settings`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `key` | TEXT | PRIMARY KEY | 设置项名称 |
| `value` | TEXT | NOT NULL | 设置值（均为字符串） |
| `updated_at` | TEXT/DATETIME | NOT NULL DEFAULT `datetime('now')` | 最后更新时间 |

### 常用设置项
| key | 说明与默认值 / 约束 |
|-----|------|
| `site_name` | 站点名称 |
| `verify_base_url` | API 地址（对外根地址），邮箱/链接/提醒邮件链接由它拼出；空串表示未配置 |
| `email_verify_enabled` | 邮箱验证开关，默认 `"false"`；开启要求 `verify_base_url` 非空 |
| `admin_email` | 管理员邮箱（旧键：`admin_emails` 为空时回落为单元素列表） |
| `admin_emails` | 管理员邮箱 JSON 数组，最多 10 个；trim + 小写 + 去重，列表中的人都视为博主（见 `doc/admin_emails.md`） |
| `notify_email` | 通知收件邮箱；须命中 `admin_emails`，未配置或不在列表时回落列表第一个 |
| `link_security_enabled` | 链接安全审查总开关，默认 `"false"`；fail-closed，仅 `"true"` 开启 |
| `link_dormant_days` | 休眠天数，整数 1–3650，默认 `"30"`（见 `doc/link_security.md`） |
| `link_sync_enabled` | 历史链接批量更新开关，默认 `"false"`；还要求 `verify_base_url` 非空 |
| `link_dormant_notice_enabled` | 休眠提醒邮件开关，默认 `"false"`；还要求 `link_security_enabled="true"` 且 `verify_base_url` 非空 |
| `admin_name` | 管理员用户名 |
| `admin_token_ttl_minutes` | 登录 token 有效期（分钟），默认 `"60"`，仅接受 1–43200 整数；读取时脏值回落 60、越界夹取 |
| `admin_password` | 管理员密码（bcrypt 哈希） |
| `smtp_host` | SMTP 服务器地址 |
| `smtp_port` | SMTP 端口 |
| `email_user` | 邮箱用户名 |
| `email_password` | 邮箱密码 |
| `email_secure` | 是否使用 SSL/TLS 加密 |
| `email_enabled` | 是否启用邮件通知 |
| `mail_log_retention_days` | 邮件日志保留天数，默认 `"30"`；仅 0–3650 整数，`"0"` 为永久保留 |
| `webhook_log_retention_days` | Webhook 投递日志保留天数，默认 `"30"`；仅 0–3650 整数，`"0"` 为永久保留 |
| `webhook_events` | Webhook 事件订阅（逗号分隔），默认全部 8 个：`new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted`；只允许这些 token，写入按固定顺序归一 |
| `reply_template` | 回复通知邮件模板 |
| `notification_template` | 新评论通知邮件模板 |
| `comment_auto_approve` | 是否自动审核通过 |
| `comment_likes_enabled` | 评论点赞总开关，默认 `"false"`；fail-closed，关闭时点赞接口 403 且列表不下发 `likeCount` / `liked` |
| `comment_sort_order` | 默认排序，默认 `"oldest"`；取值 `oldest` / `newest`，未知值回落 `oldest`；回复恒按时间正序 |
| `comment_sort_switchable` | 访客能否切换排序，默认 `"true"`；fail-open，仅明确 `"false"` 关闭 |
| `comment_close_after_days` | 按文章自动关闭评论的天数，默认 `"0"`（关闭）；仅 0–3650 整数；首条评论（任意状态）时间 + N 天 ≤ 当前时间即关闭，无评论不自动关闭；手动关闭见 `ClosedPost` |
| `comment_spam_keywords` | 垃圾关键词 JSON 数组，不区分大小写，命中正文/昵称/网址判为垃圾 |
| `comment_spam_max_links` | 链接数上限，默认 `"0"` 不限制（建议 3）；正文链接 + 个人网址超过即判垃圾 |
| `comment_spam_min_length` | 正文最少字符数，默认 `"0"` 不限制（建议 5），按 **Unicode 码点**计 |
| `comment_spam_duplicate_window` | 重复内容检测窗口（分钟），默认 `"0"` 关闭（建议 10）；同 IP 窗口内相同正文判垃圾 |
| `allow_origin` | 来源白名单：用于 CORS 与写接口服务端校验（`Origin`/`Referer`/`post_url` 须命中，否则 403）；空 = 不放开跨域且不校验，`*` = 任意来源 |
| `ip_blacklist` | IP 黑名单（JSON 数组） |
| `email_blacklist` | 邮箱黑名单（JSON 数组） |
| `blogger_badge_enabled` | 是否启用博主标识 |
| `blogger_badge_text` | 博主标识文字 |
| `placeholder_name` | 昵称输入框占位文字 |
| `placeholder_email` | 邮箱输入框占位文字 |
| `placeholder_content` | 评论内容输入框占位文字 |
| `placeholder_url` | 网址输入框占位文字 |
| `admin_comment_key` | 管理员评论密钥（敏感字段） |
| `admin_comment_key_enabled` | 是否启用管理员评论密钥 |
| `comment_verify_enabled` | 无感验证（人机验证）开关，默认关闭 |
| `comment_verify_difficulty` | 访客需完成的哈希总次数，有效范围 1000–1000000000，默认 1000000；4 个子挑战均分。兼容 v1：≤26 按 `2^值` 迁移（上限 2^20），`"0"`/负数/非数字回落默认 |
| `comment_verify_secret` | 无感验证签名密钥，首次启用自动生成（敏感字段，不对外读写） |
| `comment_verify_instr_enabled` | 是否启用第二层环境质询（Instrumentation），默认关闭 |
| `comment_verify_block_automated` | 第二层命中自动化特征时直接拒绝，默认关闭（仅记录日志） |
| `comment_verify_provider` | 验证方式：`pow`（默认）/ `turnstile` / `hcaptcha` / `cap`；空串归一并脏值回落为 `pow`；第三方模式下难度与第二层开关不生效 |
| `comment_verify_turnstile_site_key` | Turnstile Site Key，默认空串；启用 Turnstile 时与 secret 一起必填 |
| `comment_verify_turnstile_secret_key` | Turnstile Secret Key（敏感，默认空串；读取返回空、写入空不修改、导出置空） |
| `comment_verify_hcaptcha_site_key` | hCaptcha Site Key，默认空串；启用 hCaptcha 时与 secret 一起必填 |
| `comment_verify_hcaptcha_secret_key` | hCaptcha Secret Key（敏感，默认空串；读取返回空、写入空不修改、导出置空） |
| `comment_verify_cap_instance_url` | 自部署 Cap 实例根地址，默认空串；启用 Cap 时与 site key / secret 一起必填 |
| `comment_verify_cap_site_key` | Cap Site Key，默认空串 |
| `comment_verify_cap_secret_key` | Cap Secret Key（敏感，默认空串；读取返回空、写入空不修改、导出置空） |
| `comment_verify_cap_widget_url` | Cap 组件脚本地址（可选，默认空串表示内置 CDN 地址） |
| `comment_verify_domain_enabled` | 来源域名绑定开关，默认关闭；挑战签发、答案兑换、评论提交三处要求来源命中 `allow_origin` 并签入域名哈希。白名单为空或含 `*` 时 fail-closed |
| `comment_verify_retention_days` | 认证记录保留天数，默认 `30`；`0` 或负数永久保留，上限 3650；超期由惰性清理删除 |
| `comment_verify_log_challenge` | 是否记录签发挑战事件（`VerifyRecord.event = 'challenge'`），默认记录（非 `"false"` 即记录） |
| `password_changed` | 是否已修改默认密码 |

- **其余可写键（默认值）**：表情 `emoji_enabled="true"`、`emoji_cdn_url=""`、`emoji_cdn_urls` 默认为内置源 `["https://open.motues.top/emoji/owo.json"]`；头像 `avatar_enabled="true"`、`avatar_source="default"`、`avatar_custom_url=""`；评论区 `comment_pin_enabled` / `comment_featured_enabled` / `blogger_like_enabled` 默认 `"false"`，`comment_sort_options="newest,oldest"`；限流与登录保护 `comment_cooldown_seconds="60"`、`comment_list_rate_limit="120"`、`comment_list_rate_window_seconds="60"`、`comment_like_rate_limit="30"`、`comment_like_rate_window_seconds="60"`、`login_attempt_limit="5"`、`login_lockout_minutes="30"`、`login_attempt_window_minutes="10"`；通知 `email_notify_new_comment="true"`、`email_notify_reply="true"`、`webhook_url=""`、`webhook_type="auto"`；`trust_proxy="false"`。全部 86 键默认值以 `doc/vectors/settings-export-v1.json` 为准。
## 表：`EmailVerification`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `email` | TEXT | NOT NULL | 待验证邮箱 |
| `token` | TEXT | NOT NULL UNIQUE | 验证令牌 |
| `expires_at` | TEXT | NOT NULL | 令牌过期时间 |
| `verified` | INTEGER | NOT NULL DEFAULT 0 | 是否已验证（0/1） |
| `post_slug` | TEXT | — | 关联文章标识（可选） |
| `post_title` | TEXT | — | 关联文章标题（可选） |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | 创建时间 |
| `verified_at` | TEXT | — | 验证通过时间 |

- **索引**：`idx_ev_email(email)`、`idx_ev_token(token)`。
## 表：`LinkSyncRequest`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `email` | TEXT | NOT NULL | 归一化（trim + 小写）邮箱，身份凭据 |
| `new_url` | TEXT | NOT NULL | 新网址（已过 `sanitizeUrl`，仅 http/https/mailto/相对路径） |
| `token` | TEXT | NOT NULL UNIQUE | 一次性确认令牌 |
| `expires_at` | TEXT | NOT NULL | 过期时间（ISO 8601 UTC，24 小时） |
| `confirmed` | INTEGER | NOT NULL DEFAULT 0 | 是否已确认（0/1，单次使用） |
| `created_at` | TEXT | NOT NULL | 创建时间（ISO 8601 UTC） |

- **索引**：`idx_lsr_email(email)` 查询 / 作废同邮箱待确认记录；`idx_lsr_token(token)` 确认端查令牌。
- **写入**：历史链接批量更新的待确认记录（见 `doc/link_security.md` 第 3.3 节）；确认链接打开且 `token` / `email` 匹配后，才把该邮箱所有历史评论的 `url` 改成 `new_url`。同一邮箱只保留一条有效待确认记录（写新记录前删旧未确认记录，旧邮件链接立即失效）；过期未确认记录由写路径惰性清理。
## 表：`TrustedLink`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `email` | TEXT | NOT NULL | 归一化（trim + 小写）邮箱 |
| `url` | TEXT | NOT NULL | 网址（已过 `sanitizeUrl`）；与评论 `url` 逐字相等才算命中 |
| `expires_at` | TEXT | NOT NULL | 到期时间（ISO 8601 UTC，`YYYY-MM-DDTHH:mm:ss.sssZ`）= 确认时刻 + `link_dormant_days` 天 |
| `created_at` | TEXT | NOT NULL | 本次确认时间（同格式；重复确认刷新） |
| `source` | TEXT | NOT NULL DEFAULT `'admin'` | 确认来源：`admin` 管理员在用户列表人工确认 / `self` 评论者本人从提醒邮件确认 |

- **索引**：`idx_tl_email_url(email, url)` 唯一索引，重复确认幂等 upsert 刷新到期时间；`idx_tl_email(email)` 批量取本页确认记录。
- **说明**：休眠链接的人工确认记录（见 `doc/link_security.md` 第 2.4 / 2.5 节）；`(email, url)` 在 `expires_at` 前不再判为休眠，到期自动恢复（读取时实时比较，无定时任务）。
- **过期判定**：`expires_at` 仅接受写入格式本身，格式不符 / 无法解析一律视为已过期（fail-closed）；口径由 `doc/vectors/link-security-v1.json` 的 `trust` 段钉死。
## 表：`DormantNotice`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `email` | TEXT | NOT NULL | 归一化（trim + 小写）邮箱 |
| `url` | TEXT | NOT NULL | 触发休眠的网址 |
| `last_comment_at` | INTEGER | NOT NULL | 该邮箱最后一条评论的毫秒时间戳（判断同一周期） |
| `token` | TEXT | NOT NULL UNIQUE | 提醒页令牌（每次发信换新） |
| `expires_at` | TEXT | NOT NULL | 提醒页有效期（ISO 8601 UTC）= 发信时刻 + `link_dormant_days` 天 |
| `notified_at` | TEXT | NOT NULL | 本次提醒时间（ISO 8601 UTC） |
| `notify_count` | INTEGER | NOT NULL DEFAULT 1 | 该 `(email, url)` 累计提醒次数 |

- **索引**：`idx_dn_email_url(email, url)` 唯一索引（重复提醒刷新令牌与有效期）；`idx_dn_token(token)` 提醒页查找；`idx_dn_email(email)` 按本页邮箱批量取记录。
- **说明**：休眠提醒邮件状态机（见 `doc/link_security.md` 第 2.7 节）；无定时任务，读取公开评论列表时实时推导休眠，满足条件时异步发提醒并落库，保证同一休眠周期只提醒一次（锚点为该邮箱最后评论时间）。确认或换链接后删除记录，旧令牌失效。
## 表：`MailLog`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `type` | TEXT | NOT NULL | `verify` / `link_sync` / `dormant_notice` / `comment_notify` / `reply_notify` / `test` |
| `recipient` | TEXT | NOT NULL | 收件人，多个用 `, ` 连接（一次实际发送 = 一行） |
| `subject` | TEXT | NOT NULL | 实际发出的主题 |
| `status` | TEXT | NOT NULL | `sent` / `failed` |
| `error` | TEXT | — | 失败原因（成功为 NULL，写库前截断到 500 字符） |
| `created_at` | TEXT | NOT NULL | 发送时间（ISO 8601 UTC，`YYYY-MM-DDTHH:mm:ss.sssZ`） |

- **索引**：`idx_ml_created(created_at)` 列表倒序 + 保留期清理；`idx_ml_status(status)` 按成功/失败筛选。
- **说明**：外发邮件日志（管理面板「邮件管理」数据源，见 `doc/mail.md` 第 6 节）；只记真正尝试发送的邮件，SMTP 未配置或 `email_enabled="false"` 导致的跳过不记。发送失败同样记一行（错误仍抛给调用方），默认保留 30 天，写入时顺带清理过期行。
## 表：`WebhookLog`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `event` | TEXT | NOT NULL | 事件名：8 个 Webhook 事件之一或测试事件 `test` |
| `type` | TEXT | NOT NULL | 解析后的 Webhook 类型：`feishu` / `dingtalk` / `discord` / `telegram` / `generic` |
| `status` | TEXT | NOT NULL | `sent` / `failed` |
| `status_code` | INTEGER | — | HTTP 状态码；网络错误或缺省时为 NULL |
| `duration_ms` | INTEGER | NOT NULL DEFAULT 0 | 请求耗时（毫秒） |
| `error` | TEXT | — | 失败原因（成功为 NULL，写库前截断到 500 字符） |
| `created_at` | TEXT | NOT NULL | 投递时间（ISO 8601 UTC） |

- **索引**：`idx_wl_created(created_at)` 列表倒序 + 保留期清理；`idx_wl_event(event)` 按事件筛选；`idx_wl_status(status)` 按成功/失败筛选。
- **说明**：Webhook 投递日志（面板「邮件通知设置 → Webhook」近期投递的数据源，见 `doc/notifications.md` 第 5 节）；只记录真正尝试过的推送，**不保存 Webhook URL 与消息正文**。默认保留 30 天（`webhook_log_retention_days`，`0` 为永久保留），写入时顺带清理过期行。迁移：Node.js / Go `0012_webhook_log`，Worker `0013_webhook_log`。
## 表：`ClosedPost`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `post_slug` | TEXT | PRIMARY KEY | 文章唯一标识 |
| `created_at` | TEXT | NOT NULL | 手动关闭时间（ISO 8601 UTC） |

- **索引**：主键 `post_slug`。
- **说明**：手动关闭评论的文章列表（`POST` / `DELETE /admin/posts/close`，见 `doc/api/admin-comments.md`）；命中即关闭公开提交。自动关闭按 `comment_close_after_days` 与该文章 `MIN(Comment.pub_date)` 实时推导，**不落库**；没有评论的文章不自动关闭。迁移：Node.js / Go `0013_closed_post`，Worker `0014_closed_post`。
## 表：`VerifyRecord`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `created_at` | INTEGER | NOT NULL | 事件时间（Unix 毫秒整数） |
| `event` | TEXT | NOT NULL | `challenge` / `pass` / `fail` |
| `reason` | TEXT | — | 失败原因（如 `honeypot` / `bad signature` / `ip mismatch` / `domain mismatch` / `provider verification failed` 等）；非失败为 NULL |
| `elapsed_ms` | INTEGER | — | 客户端上报的求解耗时（仅 `pass` / `fail`） |
| `difficulty` | INTEGER | — | 本次生效的总期望哈希次数；第三方 provider 模式为 NULL |
| `challenge_id` | TEXT | — | 挑战 cid；签名校验或载荷解析失败时为 NULL |
| `post_slug` | TEXT | — | 关联文章标识 |
| `ip_address` | TEXT | — | 访客完整 IP（仅管理后台可见，按保留天数清理） |
| `origin` | TEXT | — | 归一化来源域名（如 `https://blog.example.com`）；仅 `comment_verify_domain_enabled` 开启时有值，被域名校验拒绝的请求同样记录；空值落 NULL |
| `country` | TEXT | — | 仅 Cloudflare Worker 有值（`cf.country`，ISO 二字码） |
| `network` | TEXT | — | 仅 Cloudflare Worker 有值（`cf.asOrganization`） |
| `asn` | INTEGER | — | 仅 Cloudflare Worker 有值（`cf.asn`） |

- **索引**：`idx_vr_created(created_at)` 时间窗口统计与清理；`idx_vr_event(event)` 按事件筛选/计数；`idx_vr_cid(challenge_id)` 串联同一次认证；`idx_vr_slug_created(post_slug, created_at)` 按文章筛选明细；`idx_vr_ip_created(ip_address, created_at)` 按 IP 前缀筛选明细。
- **说明**：评论无感验证认证记录；一次认证最多三条（`challenge` 签发、`pass` / `fail` 结果），用 `challenge_id` 串联。写入尽力而为（失败只记日志），验证关闭（`comment_verify_enabled != "true"`）时不产生记录。
- **统计口径**（`/admin/verify/overview`，三端一致）：`days = 1` 按小时、`days = 0` 按月（最近 12 个月）、其余按天，统一使用 UTC；`passRate = pass / (pass + fail)`；平均耗时只统计 `pass` 的 `elapsed_ms`；环比 `*Delta` 与紧邻上一个等长窗口比较，上一窗口为空返回 `null`；Top 榜单按窗口内全部事件计数（含签发）。
## 表：`AdminLoginHistory`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `created_at` | INTEGER | NOT NULL | 记录时间（Unix 毫秒整数） |
| `username` | TEXT | NOT NULL DEFAULT '' | 尝试登录的用户名 |
| `ip` | TEXT | NOT NULL DEFAULT '' | 客户端 IP |
| `user_agent` | TEXT | NOT NULL DEFAULT '' | User-Agent |
| `success` | INTEGER | NOT NULL DEFAULT 1 | 1 = 成功，0 = 失败/封禁 |
| `reason` | TEXT | NOT NULL DEFAULT '' | 失败原因：`invalid_credentials` / `ip_blocked`；成功为空串 |

- **索引**：`idx_alh_created(created_at)`。
- **说明与迁移**：管理员登录历史（账号安全页展示），由登录接口在成功/失败/封禁时写入。Node / Go 迁移 `0009_admin_login_history`，Worker 迁移 `0010_admin_login_history`；新库由建表 DDL 直接创建。同批 `0010_comment_lifecycle`（Node / Go）与 `0011_comment_lifecycle`（Worker）为 `Comment` 补 `is_pinned` / `is_featured` / `blogger_liked` 三列。
## 表：`SchemaMigration`
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT | PRIMARY KEY | 迁移标识（如 `0001_pub_date_to_millis`），发布后不可修改 |
| `description` | TEXT | NOT NULL DEFAULT '' | 迁移说明 |
| `applied_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | 执行时间 |

- **说明**：三端启动自迁移的执行记录表（幂等，同一条迁移只执行一次）。迁移定义位于 `nodejs/src/orm/migrations.ts`、`worker/src/db/migrations.ts`、`go/internal/repository/sqlite/migrate.go`；需要重建表的结构变更见 `doc/migrations/`。
