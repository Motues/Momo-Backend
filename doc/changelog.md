# 更新记录（数据库与设置）

> 记录每个版本对**数据库结构**与**设置键**的影响，以及升级时是否需要手工执行 SQL；只改代码、不碰库与设置键的版本不登记。
> 升级步骤见 [更新指南](./guide/operations/update.md)；新增版本时同步更新「版本速查」与 `dashboard/src/utils/updateGuide.js` 的 `DATABASE_CHANGES`。

## 版本速查

| 版本 | 数据库变更 | 需要手工 SQL |
| --- | --- | --- |
| `v1.9.2` | 新增公开评论列表与认证明细复合索引；新增 `WebhookLog` / `ClosedPost` 表 | 否，三端自迁移自动补表 / 补索引 |
| `v1.9.0` | 新增 `AdminLoginHistory` 表；`Comment` 加 `is_pinned` / `is_featured` / `blogger_liked` 列 | 否，三端自迁移自动补表 / 补列 |
| `v1.8.6` | 新增 `CommentLike` 表 | 否，三端自迁移自动补表 |
| `v1.8.0` | 新增 `LinkSyncRequest` / `TrustedLink` / `DormantNotice` / `MailLog`，`TrustedLink` 加 `source` 列 | 否，自迁移补表 / 补列 |
| `v1.6.1` | `VerifyRecord` 加 `origin` 列 | 否，自迁移补列 |
| `v1.6.0` | 新增 `VerifyRecord` 表 | 否，自迁移补表 |
| `v1.4.0` | 新增 `EmailVerification` 表；`Setting` 表改名为 `Settings` | Node.js 需执行迁移脚本 |
| `v1.3.0` | 新增 `Settings` 表 | 否 |

> 「不需要手工 SQL」指三端启动时自迁移会补齐；若自迁移失败，或你的库跳过了自迁移，按对应版本的 SQL 手工执行。

## `v1.9.2` 版本

**数据库变更**：
- 新增公开评论列表与认证明细复合索引：`Comment(post_slug, status, pub_date, id)`、`Comment(parent_id)`、`VerifyRecord(post_slug, created_at)`、`VerifyRecord(ip_address, created_at)`。Node.js / Go 自迁移 `0011_public_list_indexes`，Worker `0012_public_list_indexes`；均为 `CREATE INDEX IF NOT EXISTS`，无需手工 SQL。
- 新增 `WebhookLog` 表（Webhook 投递日志，面板「邮件通知设置 → Webhook」近期投递的数据源）：Node.js / Go 自迁移 `0012_webhook_log`，Worker `0013_webhook_log`；均为 `CREATE TABLE IF NOT EXISTS` + 索引，无需手工 SQL。
- 新增 `ClosedPost` 表（手动关闭评论的文章列表）：Node.js / Go 自迁移 `0013_closed_post`，Worker `0014_closed_post`；`CREATE TABLE IF NOT EXISTS`，无需手工 SQL。自动关闭按 `comment_close_after_days` 与首条评论时间实时推导，不落库。

```sql
CREATE INDEX IF NOT EXISTS idx_comment_post_status_date ON "Comment"("post_slug", "status", "pub_date", "id");
CREATE INDEX IF NOT EXISTS idx_comment_parent ON "Comment"("parent_id");
CREATE INDEX IF NOT EXISTS idx_vr_slug_created ON "VerifyRecord"("post_slug", "created_at");
CREATE INDEX IF NOT EXISTS idx_vr_ip_created ON "VerifyRecord"("ip_address", "created_at");

-- Webhook 投递日志：只记真正尝试过的推送，不保存 Webhook URL 与消息正文；默认保留 30 天
CREATE TABLE IF NOT EXISTS "WebhookLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "event" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "status_code" INTEGER,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "created_at" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wl_created ON "WebhookLog"("created_at");
CREATE INDEX IF NOT EXISTS idx_wl_event ON "WebhookLog"("event");
CREATE INDEX IF NOT EXISTS idx_wl_status ON "WebhookLog"("status");

-- 手动关闭评论的文章：命中即关闭公开提交；自动关闭按首条评论时间实时推导，不落库
CREATE TABLE IF NOT EXISTS "ClosedPost" (
    "post_slug" TEXT NOT NULL PRIMARY KEY,
    "created_at" TEXT NOT NULL
);
```

- **升级**：Node.js / Go 替换代码并重启，自迁移 `0011_public_list_indexes`、`0012_webhook_log`、`0013_closed_post` 自动补齐；Worker 部署后首次请求触发 `0012_public_list_indexes`、`0013_webhook_log`、`0014_closed_post`，也可在 D1 控制台执行上方 SQL（同 `worker/schemas/comment.sql`）。
- **新增设置键（无需 SQL）**：`verify_challenge_rate_limit`（`"60"`，0 关闭）、`verify_challenge_rate_window_seconds`（`"60"`）、`verify_solution_rate_limit`（`"30"`，0 关闭）、`verify_solution_rate_window_seconds`（`"60"`）；`comment_close_after_days`（`"0"`，basic 组，0–3650，`0` 关闭，按文章首条评论时间自动关闭）；`webhook_log_retention_days`（`"30"`，email 组，0–3650，`0` 永久保留）。`webhook_events` 默认值扩展为全部 8 个事件：`new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted`。系统设置导出快照随之变为 **86** 个键。
- **其他行为变化**：三端统一安全响应头（管理面板 CSP + 验证结果页 CSP）、普通请求体上限 1 MiB / 导入接口 16 MiB（超限 413 JSON）、未匹配 `/api/*` 与鉴权后 `/admin/*` 返回 JSON 404、缺失面板返回 503 JSON；`/api/verify/challenge`、`/api/verify/solution` 新增可配置限流，邮件令牌/链接确认类端点共享 30 次/分钟固定令牌桶；分页 `page` 夹取到 1–100000，公开评论列表改为 SQL 层分页，父评论不可见的已审核子评论按顶层展示。
- **Webhook 与评论关闭**：Webhook 扩展为 8 个事件（评论状态真正变化、邮箱验证自动通过、休眠提醒发送成功、邮件重试耗尽等），每次实际投递写 `WebhookLog`（保留天数可配），新增 `POST /admin/settings/test-webhook` 与 `GET /admin/webhook/logs`；失败邮件重试队列处理时保留未到期项，队列项耗尽时触发 `mail_retry_exhausted`。新增按文章手动关闭 / 恢复评论接口（`GET /admin/posts/closed`、`POST` / `DELETE /admin/posts/close`）、自动关闭设置 `comment_close_after_days`、公开提交 `403 COMMENTS_CLOSED` 与公开列表 `comments_closed` 字段（管理员回复不受影响）。
- **评论导入与管理面板**：评论导入支持 `clientKey` / `parentKey` 临时父评论映射与 `idMap` 返回，有效行整批原子写入（详见 [api/admin-data.md](./api/admin-data.md)）；管理面板新增英文（`en-US`）全量界面翻译，默认仍为 `zh-CN`，顶栏与登录页可切换并持久化到 `localStorage.momo_dashboard_locale`。
- **响应形状统一**：Go / Worker 的公开评论嵌套模式不下发 `parentId`、叶子始终带 `replies: []`，扁平模式保留 `parentId`（顶层为 `null`）且不下发 `replies`；后台评论列表、用户评论与评论导出的可空字段统一回落空串（`url` 为空时省略）。`GET /admin/stats/overview` 的 `topCommenters` 并列排序统一为最近评论时间降序、再按 `author` / `email` 升序。

## `v1.9.0` 版本

**数据库变更**：
- 新增 `AdminLoginHistory` 表（管理员登录历史，面板「账号安全」页的数据源）：Node.js / Go 自迁移 `0009_admin_login_history`，Worker `0010_admin_login_history`。
- `Comment` 新增 `is_pinned` / `is_featured` / `blogger_liked` 三列（置顶 / 精选 / 博主赞标记，默认 0）：Node.js / Go 自迁移 `0010_comment_lifecycle`，Worker `0011_comment_lifecycle`。
其余改动只写进既有 `Settings` 表（首次保存自动出现），无需 SQL。字段与语义见 [data_table.md](./data_table.md)，评论生命周期与计数口径见 [comment_features.md](./comment_features.md)，通知与 Webhook 见 [notifications.md](./notifications.md)。

```sql
-- 管理员登录历史：created_at 为 Unix 毫秒整数；登录成功 / 失败 / 封禁都会写入
CREATE TABLE IF NOT EXISTS "AdminLoginHistory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "created_at" INTEGER NOT NULL,
    "username" TEXT NOT NULL DEFAULT '',
    "ip" TEXT NOT NULL DEFAULT '',
    "user_agent" TEXT NOT NULL DEFAULT '',
    "success" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_alh_created ON "AdminLoginHistory"("created_at");

-- 评论生命周期与博主赞标记：旧库逐列执行，默认 0
ALTER TABLE "Comment" ADD COLUMN "is_pinned" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Comment" ADD COLUMN "is_featured" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Comment" ADD COLUMN "blogger_liked" INTEGER NOT NULL DEFAULT 0;
```

- **升级**：Node.js / Go 替换代码并重启，自迁移 `0009_admin_login_history` 与 `0010_comment_lifecycle` 自动补表 / 补列；Worker 部署后首次请求触发 `0010_admin_login_history` 与 `0011_comment_lifecycle`，也可在 D1 控制台执行上方 SQL（同 `worker/schemas/comment.sql`）。
- **兼容**：全部为纯新增表 / 列，旧库可继续使用；三个生命周期开关默认 `"false"`（fail-closed），未开启时公开列表不展示对应标记，已有评论数据不受影响。
- **新增设置键（无需 SQL）**：
  - 评论生命周期：`comment_pin_enabled`、`comment_featured_enabled`、`blogger_like_enabled`（默认均为 `"false"`，fail-closed）。
  - 可配置限流与登录保护：`comment_cooldown_seconds`（`"60"`，`0` 关闭冷却）、`comment_list_rate_limit`（`"120"`）、`comment_list_rate_window_seconds`（`"60"`）、`comment_like_rate_limit`（`"30"`）、`comment_like_rate_window_seconds`（`"60"`）、`login_attempt_limit`（`"5"`）、`login_lockout_minutes`（`"30"`）、`login_attempt_window_minutes`（`"10"`）。
  - 通知与 Webhook：`email_notify_new_comment`（`"true"`）、`email_notify_reply`（`"true"`）、`webhook_url`（`""`，空串关闭）、`webhook_type`（`"auto"`）、`webhook_events`（`"new_comment,pending_comment,verify_failed,mail_failed"`）。
  - 第三方人机验证：`comment_verify_provider`（`"pow"`，取值 `pow` / `turnstile` / `hcaptcha` / `cap`）、`comment_verify_turnstile_site_key`、`comment_verify_turnstile_secret_key`、`comment_verify_hcaptcha_site_key`、`comment_verify_hcaptcha_secret_key`、`comment_verify_cap_instance_url`、`comment_verify_cap_site_key`、`comment_verify_cap_secret_key`、`comment_verify_cap_widget_url`（默认均为空串；三个 Secret Key 为敏感字段，导出时置空并登记进 `sensitiveOmitted`）。
  - 旧库读不到按默认值处理；`VerifyRecord.difficulty` 在第三方模式记 NULL，其余字段口径不变。系统设置导出快照随之变为 **80** 个键；契约见 [api/public-verify.md](./api/public-verify.md)、[api/admin-settings.md](./api/admin-settings.md) 与 [notifications.md](./notifications.md)。

## `v1.8.6` 版本

**数据库变更**：新增 `CommentLike` 表（评论点赞）；其余改动只写进既有 `Settings` 表（首次保存自动出现），无需 SQL。字段与语义见 [data_table.md](./data_table.md)，点赞 / 排序口径见 [comment_features.md](./comment_features.md)。

```sql
-- 评论点赞：身份是 sha256(原始客户端 IP)，不存明文 IP；同一访客对同一评论最多一行
CREATE TABLE IF NOT EXISTS "CommentLike" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "comment_id" INTEGER NOT NULL,
    "visitor_hash" TEXT NOT NULL,   -- sha256_hex(原始客户端 IP)
    "created_at" INTEGER NOT NULL   -- Unix 毫秒（与 Comment.pub_date 口径一致）
);
-- 唯一索引同时是「重复点赞幂等」的落点（INSERT OR IGNORE / ON CONFLICT DO NOTHING）
CREATE UNIQUE INDEX IF NOT EXISTS idx_cl_comment_visitor ON "CommentLike"("comment_id", "visitor_hash");
CREATE INDEX IF NOT EXISTS idx_cl_comment ON "CommentLike"("comment_id");
```

- **升级**：Node.js / Go 替换代码并重启，自迁移 `0008_comment_like` 自动补表；Worker 部署后首次请求触发 `0009_comment_like`，也可在 D1 控制台执行上方 SQL（同 `worker/schemas/comment.sql`）。
- **兼容**：纯新增表，`comment_likes_enabled` 默认 `"false"`，未开启点赞不写行；缺表只影响点赞接口与 `likeCount` / `liked`，评论浏览、发表、审核不受影响。
- **新增设置键（无需 SQL）**：`comment_likes_enabled`（默认 `"false"`，fail-closed）、`comment_sort_order`（默认 `"oldest"`，本版新增 `hottest`）、`comment_sort_switchable`（默认 `"true"`，fail-open）、`comment_sort_options`（默认 `"newest,oldest"`）、`admin_token_ttl_minutes`（默认 `"60"`，面板可调 1–43200）。旧库读不到按默认值处理，升级不会开放点赞或改变默认排序；导出快照变为 **55** 个键。

## `v1.8.0` 版本

**数据库变更**：新增 `LinkSyncRequest` / `TrustedLink` / `DormantNotice` / `MailLog` 四张表，并给 `TrustedLink` 增加 `source` 列。字段与语义见 [data_table.md](./data_table.md)，链接安全口径见 [link_security.md](./link_security.md)。

```sql
-- 历史链接批量更新：email 为归一化（trim + 小写）后的身份凭据
CREATE TABLE IF NOT EXISTS LinkSyncRequest (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    new_url TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,              -- ISO 8601 UTC，24 小时
    confirmed INTEGER NOT NULL DEFAULT 0,  -- 0/1，单次使用
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lsr_email ON LinkSyncRequest(email);
CREATE INDEX IF NOT EXISTS idx_lsr_token ON LinkSyncRequest(token);

-- 休眠链接的确认放行（有效期 = 确认时的 link_dormant_days 天）
CREATE TABLE IF NOT EXISTS TrustedLink (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    url TEXT NOT NULL,                     -- 已过 sanitizeUrl，与评论 url 逐字相等才算命中
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'admin'   -- admin = 管理员确认；self = 本人从提醒页确认
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tl_email_url ON TrustedLink(email, url);
CREATE INDEX IF NOT EXISTS idx_tl_email ON TrustedLink(email);

-- 休眠提醒邮件的状态机：同一 (email, url) 只留一行，重复提醒刷新 token 并累加 notify_count
CREATE TABLE IF NOT EXISTS DormantNotice (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    url TEXT NOT NULL,
    last_comment_at INTEGER NOT NULL,      -- 锚点：该邮箱最后一条评论的毫秒时间戳
    token TEXT NOT NULL UNIQUE,            -- 提醒页令牌，确认 / 换链接后即失效
    expires_at TEXT NOT NULL,
    notified_at TEXT NOT NULL,
    notify_count INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dn_email_url ON DormantNotice(email, url);
CREATE INDEX IF NOT EXISTS idx_dn_token ON DormantNotice(token);
CREATE INDEX IF NOT EXISTS idx_dn_email ON DormantNotice(email);

-- 外发邮件日志：只记真正尝试过的发送，默认保留 30 天
CREATE TABLE IF NOT EXISTS MailLog (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,                    -- verify / link_sync / dormant_notice / comment_notify / reply_notify / test
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL,                  -- sent / failed
    error TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ml_created ON MailLog(created_at);
CREATE INDEX IF NOT EXISTS idx_ml_status ON MailLog(status);
```

- **升级**：Node.js / Go 替换代码并重启，自迁移自动补表 / 补列；Worker 部署后首次请求触发自迁移，也可把上方 SQL 粘到 D1 控制台执行（同 `worker/schemas/comment.sql`）。
- **旧库补列**：若库中已有 1.8.0 开发期间建的 `TrustedLink`（没有 `source` 列），补一句 `ALTER TABLE TrustedLink ADD COLUMN source TEXT NOT NULL DEFAULT 'admin';`。
- **兼容**：全部改动为纯新增，不升级也不会坏；缺 `MailLog` 只是面板「邮件管理」无数据，缺 `DormantNotice` 只是不发休眠提醒邮件，休眠判定本身不变。
- **新增设置键（无需 SQL）**：`link_dormant_notice_enabled`（默认 `"false"`，链接进入休眠时发提醒邮件；运行时还要求 `link_security_enabled="true"`、`verify_base_url` 非空且 SMTP 可用，不依赖 `email_verify_enabled`）与 `mail_log_retention_days`（默认 `"30"`，`0` 永久，上限 3650）。旧库读不到按默认值处理，升级不会突然给历史评论者发提醒，日志保留天数与旧版一致。

## `v1.6.1` 版本

**数据库变更**：`VerifyRecord` 新增 `origin` 列（来源域名绑定记录，也是面板「认证记录」页「来源域名」列的数据来源）；其余改动只写进既有 `Settings` 表，无需 SQL。

```sql
-- 来源域名绑定：记录本次认证（含被拒的请求）来自哪个域名
-- 新库由建表 DDL 直接带上该列，旧库执行下面这一句即可
ALTER TABLE "VerifyRecord" ADD COLUMN "origin" TEXT;
```

- **升级**：Node.js / Go 替换代码并重启，自迁移 `0002_verify_record_origin` 自动补列（新库已由建表 DDL 带上该列，迁移按已应用跳过）；Worker 部署后由自迁移补列，也可按上方 SQL 在 D1 控制台手工执行。
- **说明**：该列记录来源域名（被域名校验拒绝的请求同样记录），与 IP 一样受 `comment_verify_retention_days` 保留天数约束。

## `v1.6.0` 版本

**数据库变更**：新增 `VerifyRecord` 表（评论无感验证认证记录，也是面板「认证记录」页数据来源）；人机验证的其余改动只写进既有 `Settings` 表，无需 SQL。

```sql
-- 评论无感验证（人机验证）的认证记录：一次认证最多三条（challenge / pass / fail），用 challenge_id 串联
CREATE TABLE IF NOT EXISTS VerifyRecord (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,   -- 事件时间，Unix 毫秒整数
    event TEXT NOT NULL,           -- challenge 签发 / pass 通过 / fail 失败
    reason TEXT,                   -- 失败原因，其余为 NULL
    elapsed_ms INTEGER,            -- 客户端上报的求解耗时
    difficulty INTEGER,            -- 本次生效的总期望哈希次数
    challenge_id TEXT,             -- 挑战 cid，串联同一次认证
    post_slug TEXT,
    ip_address TEXT,
    country TEXT,                  -- 仅 Cloudflare Worker 部署有值
    network TEXT,                  -- 仅 Cloudflare Worker 部署有值
    asn INTEGER                    -- 仅 Cloudflare Worker 部署有值
);
CREATE INDEX IF NOT EXISTS idx_vr_created ON VerifyRecord(created_at);
CREATE INDEX IF NOT EXISTS idx_vr_event ON VerifyRecord(event);
CREATE INDEX IF NOT EXISTS idx_vr_cid ON VerifyRecord(challenge_id);
```

- **升级**：Node.js / Go 替换代码并重启，建表以 `CREATE TABLE IF NOT EXISTS` 在启动时执行；Worker 由自迁移 `0002_verify_record_table` 补表，也可按上方 SQL 在 D1 控制台手工执行。
- **兼容**：`comment_verify_difficulty` 旧值在读取时自动迁移（≤26 视为 v1 前导 0 比特数，按 `2^值` 换算，上限 2^20），无需手工改配置；包版本 1.6.0 与协议版本 v2 独立，验证改为两层（HashWX + Instrumentation，第二层默认关闭）。
- **说明**：表记录访客 IP（仅管理后台可见），默认保留 **30** 天，超期由三端自动清理；可在「系统设置 → 安全设置 → 人机验证」调整保留天数（`0` = 永久）或关闭记录签发事件。未开启 `comment_verify_enabled` 时不产生记录。

## `v1.4.0` 版本

**Node.js 重构**：从 Koa + Prisma 迁移至 Hono + Drizzle ORM；原 Prisma model `Setting`（表 `Setting`）改为表名 `Settings`，升级前需执行：

```bash
node scripts/migrate-settings-table.js
```

**新增邮箱认证**：新增 `EmailVerification` 表：

```sql
CREATE TABLE IF NOT EXISTS EmailVerification (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    post_slug TEXT,
    post_title TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    verified_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ev_email ON EmailVerification(email);
CREATE INDEX IF NOT EXISTS idx_ev_token ON EmailVerification(token);
```

## `v1.3.0` 版本

新增 `Settings` 表：

```sql
CREATE TABLE IF NOT EXISTS Settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
);
```
