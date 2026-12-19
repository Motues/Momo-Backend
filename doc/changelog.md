# 更新记录（数据库与设置）

> 本文件记录每个版本对**数据库结构**和**设置键**的影响，以及升级时是否需要手工执行 SQL。
> 只改代码、不碰库与设置键的版本不在本文件登记。
>
> - 顺序：新版本在上；同一版本内先写库变更，再写设置键与升级方式。
> - 与 `dashboard/src/utils/updateGuide.js` 的 `DATABASE_CHANGES` 一一对应：新增版本节点时两处同改。
> - 升级步骤本身（下载、替换文件、重启）见 [update.md](./update.md)。

## 版本速查

| 版本 | 数据库变更 | 需要手工 SQL |
| --- | --- | --- |
| `v1.8.6` | 新增 `CommentLike` 表 | 否，三端自迁移自动补表 |
| `v1.8.0` | 新增 `LinkSyncRequest` / `TrustedLink` / `DormantNotice` / `MailLog`，`TrustedLink` 加 `source` 列 | 否，自迁移补表 / 补列 |
| `v1.6.1` | `VerifyRecord` 加 `origin` 列 | 否，自迁移补列 |
| `v1.6.0` | 新增 `VerifyRecord` 表 | 否，自迁移补表 |
| `v1.4.0` | 新增 `EmailVerification` 表；`Setting` 表改名为 `Settings` | Node.js 需执行迁移脚本 |
| `v1.3.0` | 新增 `Settings` 表 | 否 |

> 「不需要手工 SQL」指三端启动时自迁移会补齐；若自迁移失败，或你的库跳过了自迁移，按对应版本的 SQL 手工执行。

## 未发布（第三方人机验证）

**数据库变更**：无。复用既有 `Settings` 表，不需要新表、新列或手工 SQL；`VerifyRecord` 的
`difficulty` 在第三方模式记 NULL，其余字段口径不变。

**新增设置键（无需 SQL）**：`comment_verify_provider`（默认 `"pow"`，取值 `pow` / `turnstile` / `hcaptcha` / `cap`）、
`comment_verify_turnstile_site_key`、`comment_verify_turnstile_secret_key`、
`comment_verify_hcaptcha_site_key`、`comment_verify_hcaptcha_secret_key`、
`comment_verify_cap_instance_url`、`comment_verify_cap_site_key`、`comment_verify_cap_secret_key`、
`comment_verify_cap_widget_url`（默认均为空串；三个 Secret Key 为敏感字段）。
系统设置导出快照随之变为 **80** 个键，三个 Secret Key 会置空并登记进 `sensitiveOmitted`。
契约见 [api/public-verify.md](./api/public-verify.md) 的「八、可选第三方验证」与
[api/admin-settings.md](./api/admin-settings.md)；第三方模式不改变 `POST /api/comments` 的
`verify_ticket` 契约。

## `v1.8.6` 版本

**数据库变更**：新增一张表 `CommentLike`（评论点赞）。其余改动只写进既有的 `Settings` 表
（首次保存时自动出现），无需执行任何 SQL。字段与语义见 [data_table.md](./data_table.md)，
点赞 / 排序口径见 [comment_features.md](./comment_features.md)。

| 表 | 用途 |
|---|---|
| `CommentLike` | 评论点赞记录：`(comment_id, visitor_hash)` 唯一，`like` / `unlike` 幂等 |

新库由建表 DDL 一次建出；旧库执行下面这段即可，全部是 `CREATE ... IF NOT EXISTS`：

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

**升级方式**：

| 版本 | 做法 |
|---|---|
| Node.js | 替换代码并重启，启动自迁移 `0008_comment_like` 自动补表 |
| Go | 同上，替换二进制后重启 |
| Worker | 部署后**下一次请求**触发自迁移 `0009_comment_like`；也可以把上面的 SQL 粘到 D1 控制台手工执行（同样内容也在 `worker/schemas/comment.sql` 里） |

> 纯新增表：`comment_likes_enabled` 默认 `"false"`，**未开启点赞时不会写入任何行**；
> 缺这张表只影响点赞接口（`POST` / `DELETE /api/comments/:id/like` 与 `likeCount` / `liked`），
> 评论浏览、发表、审核都不受影响。

**新增设置键（无需 SQL）**：`comment_likes_enabled`（默认 `"false"`，fail-closed）、
`comment_sort_order`（默认 `"oldest"`，本版新增 `hottest` 最热门）、`comment_sort_switchable`
（默认 `"true"`，fail-open）、`comment_sort_options`（默认 `"newest,oldest"`，前台显示哪些排序按钮）、
`admin_token_ttl_minutes`（默认 `"60"`，面板可调 1–43200）。旧库读不到即按默认值处理 ——
升级**不会**突然给访客多出点赞按钮或改变默认排序；系统设置导出快照随之变为 **55** 个键。

## `v1.8.0` 版本

**数据库变更**：新增四张表，并给 `TrustedLink` 增加 `source` 列。字段与语义见
[data_table.md](./data_table.md)，链接安全相关口径见 [link_security.md](./link_security.md)。

| 表 | 用途 |
|---|---|
| `LinkSyncRequest` | 历史链接批量更新的待确认记录（token 一次性、24 小时有效） |
| `TrustedLink` | 休眠链接的确认放行记录（`source` 区分 `admin` / `self`，到期后自动恢复休眠） |
| `DormantNotice` | 休眠提醒邮件的状态机（同一休眠周期只提醒一次，承载提醒页令牌） |
| `MailLog` | 外发邮件日志，面板「邮件管理」的数据源 |

新库由建表 DDL 一次建出（`TrustedLink` 已包含 `source` 列）；旧库执行下面这段即可，
全部是 `CREATE ... IF NOT EXISTS`：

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

**升级方式**：

| 版本 | 做法 |
|---|---|
| Node.js | 替换代码并重启，启动自迁移自动补表 / 补列 |
| Go | 同上，替换二进制后重启 |
| Worker | 部署后**下一次请求**触发自迁移；也可以把上面的 SQL 粘到 D1 控制台手工执行（同样内容也在 `worker/schemas/comment.sql` 里） |

> 若库里已存在 1.8.0 开发期间建的 `TrustedLink`（没有 `source` 列），补一句
> `ALTER TABLE TrustedLink ADD COLUMN source TEXT NOT NULL DEFAULT 'admin';` 即可。
>
> 全部改动都是纯新增，**不升级也不会坏**：缺 `MailLog` 只是面板「邮件管理」没有数据，
> 缺 `DormantNotice` 只是不发休眠提醒邮件，休眠判定本身不变。

**新增设置键（无需 SQL）**：`link_dormant_notice_enabled`（默认 `"false"`，链接刚进入休眠时是否
发提醒邮件，仍依赖 `email_verify_enabled`，邮箱验证未开启时不发信）与 `mail_log_retention_days`
（默认 `"30"`，邮件日志保留天数，`0` = 永久，上限 3650）。两者都由「系统设置」首次保存时写入，
旧库读不到即按默认值处理 —— 升级**不会**突然开始给历史评论者发休眠提醒邮件，日志保留天数也与
旧版本一致。

## `v1.6.1` 版本

**数据库变更**：`VerifyRecord` 表新增一列 `origin`（来源域名绑定记录，也是管理面板「认证记录」页新增的「来源域名」列的数据来源）；其余改动只写进既有的 `Settings` 表（首次保存时自动出现），无需执行任何 SQL。

```sql
-- 来源域名绑定：记录本次认证（含被拒的请求）来自哪个域名
-- 新库由建表 DDL 直接带上该列，旧库执行下面这一句即可
ALTER TABLE "VerifyRecord" ADD COLUMN "origin" TEXT;
```

字段与语义的完整说明见 [data_table.md](./data_table.md)。

**升级方式**：

| 版本 | 做法 |
|---|---|
| Node.js | 替换代码并重启：启动自迁移 `0002_verify_record_origin` 会自动补列（新库已由建表 DDL 带上该列，迁移会按「已应用」跳过） |
| Go | 同上，替换二进制后重启 |
| Worker | 已部署的 D1 由启动自迁移自动补列；也可以按上面的 SQL 在 D1 控制台手工执行 |

> 该列会记录来源域名（**被域名校验拒绝的请求同样记录**），便于在「认证记录」页发现谁在尝试中转。
> 与 IP 一样受 `comment_verify_retention_days` 的保留天数约束。

## `v1.6.0` 版本

**数据库变更**：新增一张表 `VerifyRecord`（评论无感验证的认证记录，也是管理面板侧边栏「认证记录」页的数据来源）；人机验证的其余改动都只写进既有的 `Settings` 表（首次保存时自动出现），无需执行任何 SQL。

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

字段与统计口径的完整说明见 [data_table.md](./data_table.md)；`comment_verify_difficulty` 的旧值会在读取时
自动迁移（≤26 视为 v1 的「前导 0 比特数」，按 `2^值` 换算，上限 2^20），不需要手工改配置。

**升级方式**：

| 版本 | 做法 |
|---|---|
| Node.js | 替换代码并重启即可：建表语句在启动时以 `CREATE TABLE IF NOT EXISTS` 执行，数据库无需手工修改 |
| Go | 同上，替换二进制后重启 |
| Worker | 已部署的 D1 由启动自迁移 `0002_verify_record_table` 自动补表；也可以按上面的 SQL 在 D1 控制台手工执行 |

> 该表会记录访客 IP（仅管理后台可见）。默认保留 **30 天**，超期记录由三端自动清理；
> 在「系统设置 → 安全设置 → 人机验证」里可以调整保留天数（`0` = 永久保留）或关闭「记录签发事件」
> 来降低写入量。未开启无感验证（`comment_verify_enabled`）时不会产生任何记录。

1.6.0 把人机验证从单层 SHA-256 工作量证明换成**两层**方案（注意：**包版本是 1.6.0，而协议版本号是 v2**，两者独立）：

| 层 | 内容 | 说明 |
|---|---|---|
| 第一层 | **HashWX** 工作量证明 | 每次挑战生成一次性函数，GPU 相对 CPU 的吞吐优势从 SHA-256 的约 150 倍降到约 2 倍 |
| 第二层 | **Instrumentation 环境质询** | 服务端下发随机程序，要求浏览器真实执行并回传环境特征；默认关闭 |

## `v1.4.0` 版本

### Node.js 重构

Node.js 后端从 **Koa + Prisma** 迁移至 **Hono + Drizzle ORM**。

Prisma 下 model `Setting`（单数）对应表名 `Setting`，为了与其他版本保持一致，本次重构将表名称改成 `Settings`。

Node.js 版本更新前需要运行迁移脚本，请执行下面的命令

```bash
node scripts/migrate-settings-table.js
```

### 新增邮箱认证功能

添加了 `EmailVerification` 表，SQL 语句如下：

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

添加了 `Settings` 表，SQL 语句如下：

```sql
CREATE TABLE IF NOT EXISTS Settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
);
```

## 维护约定

- 新增版本时：在本文件顶部加一节 → 更新上面的「版本速查」→ 同步 `dashboard/src/utils/updateGuide.js`
  的 `DATABASE_CHANGES`；[update.md](./update.md) 只补升级步骤，不复制库变更内容。
- SQL 必须可直接粘贴执行：只写 `CREATE ... IF NOT EXISTS` / `ALTER TABLE`，并注明新库是否已由建表 DDL 覆盖。
- 只影响代码、不影响库与设置键的版本（例如新增接口、修复逻辑）不登记在本文件。
