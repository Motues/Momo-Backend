# 管理接口 · 维护

> 分类：管理接口 / 维护 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 人工确认休眠链接安全 (POST `/admin/links/trust`)

> 管理员在用户列表看过某条休眠链接后，可人工确认它安全：确认期内该链接不再被判为休眠。
> 有效期 = 确认那一刻的 `link_dormant_days` 天，到期自动恢复休眠（读取时实时判断，无定时任务）。
> 粒度是「邮箱 + 网址」——评论者换了新链接需要重新确认。
> 详见 [link_security.md](../link_security.md) 第 2.4 / 2.6 节。

**请求体**：
```json
{
  "email": "zhangsan@example.com",
  "url": "https://zhangsan.example.com"
}
```

> `email` 归一化为 `trim` + 小写，`url` 过 `sanitizeUrl`（只允许 http/https/mailto/相对路径）；
> 任一为空（含 `javascript:` 这类被拦掉的网址）→ `400 email and url are required`。
> 幂等：同一 `(email, url)` 重复确认只刷新 `expires_at`，不新增记录。

**响应（成功）**：

```json
{
  "code": 200,
  "message": "Link trusted successfully",
  "data": {
    "email": "zhangsan@example.com",
    "url": "https://zhangsan.example.com",
    "expiresAt": "2026-11-17T00:00:00.000Z",
    "days": 30
  }
}
```

## 撤销人工确认 (DELETE `/admin/links/trust`)

`DELETE /admin/links/trust?email=zhangsan@example.com&url=https%3A%2F%2Fzhangsan.example.com`

**响应（成功，确有记录）**：

```json
{
  "code": 200,
  "message": "Link trust revoked",
  "data": { "email": "zhangsan@example.com", "url": "https://zhangsan.example.com", "revoked": true }
}
```

**响应（本来就未确认，幂等）**：

```json
{
  "code": 200,
  "message": "Link is not trusted",
  "data": { "email": "zhangsan@example.com", "url": "https://zhangsan.example.com", "revoked": false }
}
```

> 缺少 `email` / `url` → `400 email and url are required`。
> 两个端点都需要管理员 token；鉴权失败时的 401 文案沿用各端既有管理端中间件口径
> （Node / Go 为 `Invalid token`，Worker 为 `Unauthorized` / `Token expired or invalid`）。

## 邮件管理 (GET `/admin/mails`)

> 外发邮件日志：**只记真正尝试发送**的邮件（SMTP 未配置、`email_enabled = "false"`
> 导致的跳过不记），成功与失败都留痕，失败带错误信息。
> 保留天数由设置项 `mail_log_retention_days` 决定（默认 **30 天**，`0` = 永久保留，
> 上限 3650），写入时顺手清理过期行。类型枚举与保留策略见
> [mail.md](../mail.md) 第 6 节。

**查询参数**：
- `page`：页码（可选，默认 1）
- `pageSize`：每页条数（可选，默认 20，上限 100）
- `status`：`all`（默认）/ `sent` / `failed`；无法识别的取值不筛选
- `type`：`all`（默认）/ `verify` / `link_sync` / `dormant_notice` / `comment_notify` / `reply_notify` / `test`；无法识别的取值不筛选
- `search`：对收件人或主题做不区分大小写的模糊匹配（可选）

**响应（成功）**：

```json
{
  "code": 200,
  "message": "Mails fetched successfully",
  "data": {
    "list": [
      {
        "id": 12,
        "type": "dormant_notice",
        "recipient": "sleepy@example.com",
        "subject": "您在 Momo Blog 的个人网站链接已进入休眠",
        "status": "sent",
        "error": "",
        "createdAt": "2026-10-18T13:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "pageSize": 20,
    "retentionDays": 30
  }
}
```

> 按 `created_at DESC, id DESC` 排序；`error` 无值时空串；只返回保留期内的记录
> （`retentionDays = 0` 表示永久保留，此时不设时间下限、返回全部历史）。

## 将用户加入黑名单 (POST `/admin/users/blacklist`)

> 一键将用户加入黑名单：将用户的邮箱写入 `email_blacklist` 设置（不区分大小写），加入后该邮箱将无法提交评论。可在"安全设置"的邮箱黑名单中统一管理。

**请求体**：
```json
{
  "email": "spam@example.com"
}
```

**响应（成功）**：
```json
{
  "code": 200,
  "message": "User added to blacklist",
  "data": {
    "email": "spam@example.com",
    "blacklisted": true
  }
}
```

**响应（重复拉黑）**：
```json
{
  "code": 200,
  "message": "User is already in blacklist",
  "data": {
    "email": "spam@example.com",
    "blacklisted": true
  }
}
```

**响应（失败）**：
```json
{
  "code": 400,
  "message": "email is required"
}
```

## 将用户移出黑名单 (DELETE `/admin/users/blacklist`)

**查询参数**：
- `email`：邮箱地址（必需）

**响应（成功）**：
`DELETE /admin/users/blacklist?email=spam@example.com`

```json
{
  "code": 200,
  "message": "User removed from blacklist",
  "data": {
    "email": "spam@example.com",
    "blacklisted": false
  }
}
```

**响应（不在黑名单中）**：
```json
{
  "code": 200,
  "message": "User is not in blacklist",
  "data": {
    "email": "spam@example.com",
    "blacklisted": false
  }
}
```
