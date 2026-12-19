# 管理接口 · 数据导出与导入

> 分类：管理接口 / 数据备份 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 导出评论数据 (GET `/admin/data/export/comments`)

> 导出所有评论为 JSON 格式，用于备份或迁移

**查询参数**：无

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Comments exported",
  "data": {
    "exportedAt": "2026-05-02T10:00:00.000Z",
    "type": "comments",
    "version": "1.0",
    "total": 100,
    "comments": [
      {
        "id": 1,
        "pubDate": "2025-10-23T10:00:00.000Z",
        "postSlug": "/posts/my-article",
        "author": "张三",
        "email": "zhangsan@example.com",
        "url": "https://example.com",
        "ipAddress": "192.168.1.1",
        "os": "Windows 10",
        "browser": "Chrome 96",
        "contentText": "写得真好！",
        "contentHtml": "<p>写得真好！</p>",
        "parentId": null,
        "status": "approved"
      }
    ]
  }
}
```

---

## 导出系统设置 (GET `/admin/data/export/settings`)

> 导出系统设置，不含 `admin_password`/`comment_verify_secret`。
>
> **导出的是完整快照**：全部可写设置键（当前 80 个）都会出现在 `settings` 里。数据库里没有的键
> （从没在面板保存过）按**生效默认值**补全 —— 例如表情的三个键即使从未保存过，
> 也会以 `emoji_enabled: "true"`、`emoji_cdn_urls: ["https://open.motues.top/emoji/owo.json"]`
> 出现在文件里，备份能看出实际生效的配置。默认值口径由
> [`vectors/settings-export-v1.json`](../vectors/settings-export-v1.json) 在三端钉死
> （默认值是后端读取该键时的实际行为，**不是**面板输入框的初值，例如 `email_secure` 缺省为 `"false"`）。
>
> **敏感字段会被置空**：`email_password`、`admin_comment_key`、`comment_verify_turnstile_secret_key`、
> `comment_verify_hcaptcha_secret_key` 与 `comment_verify_cap_secret_key` 出于安全考虑统一导出为空字符串，
> 响应中的 `sensitiveOmitted` 会列出被置空的字段名，导入后需要手工补填。
>
> `admin_name`（管理员用户名）会正常导出，保证「导出 → 导入」往返后管理员身份不丢失。
>
> **表情的跨键回落**：`emoji_cdn_urls` 为空时实际生效的是「旧单地址键 `emoji_cdn_url` → 内置默认源」，
> 因此缺少 `emoji_cdn_urls` 时导出的是**解析后的生效列表**，而不是直接写默认源
> （否则导入时列表优先，会把旧的单地址覆盖掉）。

**查询参数**：无

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Settings exported. Sensitive fields (email_password, admin_comment_key, comment_verify_turnstile_secret_key, comment_verify_hcaptcha_secret_key, comment_verify_cap_secret_key) are blanked; please fill them in manually after importing.",
  "data": {
    "exportedAt": "2026-05-02T10:00:00.000Z",
    "type": "settings",
    "version": "1.0",
    "sensitiveOmitted": [
      "email_password",
      "admin_comment_key",
      "comment_verify_turnstile_secret_key",
      "comment_verify_hcaptcha_secret_key",
      "comment_verify_cap_secret_key"
    ],
    "settings": {
      "site_name": "Momo Blog",
      "admin_email": "admin@example.com",
      "admin_name": "momo",
      "smtp_host": "smtp.example.com",
      "smtp_port": "465",
      "email_user": "notify@example.com",
      "email_password": "",
      "email_secure": "true",
      "allow_origin": "*",
      "email_enabled": "true",
      "admin_comment_key": "",
      "email_verify_enabled": "false",
      "verify_base_url": "https://api.example.com",
      "reply_template": "...",
      "notification_template": "...",
      "emoji_enabled": "true",
      "emoji_cdn_url": "",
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
      "admin_token_ttl_minutes": "60",
      "comment_verify_provider": "pow",
      "comment_verify_turnstile_site_key": "",
      "comment_verify_turnstile_secret_key": "",
      "comment_verify_hcaptcha_site_key": "",
      "comment_verify_hcaptcha_secret_key": "",
      "comment_verify_cap_instance_url": "",
      "comment_verify_cap_site_key": "",
      "comment_verify_cap_secret_key": "",
      "comment_verify_cap_widget_url": "",
      "...": "其余键按默认值补全，共 80 个"
    }
  }
}
```

> 导入时，`email_password` / `admin_comment_key` / `comment_verify_turnstile_secret_key` /
> `comment_verify_hcaptcha_secret_key` / `comment_verify_cap_secret_key` 为空字符串表示「未修改」，不会覆盖数据库中已有的值；
> 其余键只写文件里出现的（导入端不补默认值，也不删除文件里没有的键）。

---

## 导入评论数据 (POST `/admin/data/import/comments`)

> 导入之前导出的评论 JSON 文件数据
>
> **安全说明**：导入路径与前台提交执行相同的净化处理——
> `author`/`contentText` 会去除脚本与危险标签，`url` 会经过协议白名单校验，
> 并且 `contentHtml` **不会被采信**，一律由 `contentText` 重新渲染并净化后生成，防止通过导入文件写入 XSS 载荷。
> 字段长度上限与提交评论一致。
>
> **字段契约**（三端一致）：
> - `pubDate`：同时接受毫秒整数（`1712345678901`）与 ISO 字符串（`2025-10-23T10:00:00.000Z`）；
>   无法解析时使用当前时间。
> - `status`：缺省为 `pending`（与三端表默认值一致，最安全）。
> - `id` / `parentId`：导出文件同时包含源评论 `id` 与父评论 `parentId`。导入会在目标库重新分配
>   自增 id，并建立「源 `id` → 新 id」映射后回填 `parentId`（子评论排在父评论前面也能还原）；
>   找不到映射时保留原 `parentId`（兼容只导入部分评论或引用目标库已有 id 的旧文件）。

**请求体**：
```json
{
  "comments": [
    {
      "postSlug": "/posts/my-article",
      "author": "张三",
      "email": "zhangsan@example.com",
      "contentText": "写得真好！",
      "contentHtml": "<p>写得真好！</p>",
      "pubDate": "2025-10-23T10:00:00.000Z",
      "status": "approved"
    }
  ]
}
```

**响应（成功）**：
```json
{
  "code": 200,
  "message": "导入完成，成功 10 条，失败 0 条",
  "data": {
    "imported": 10
  }
}
```

**响应（部分失败）**：
```json
{
  "code": 200,
  "message": "导入完成，成功 8 条，失败 2 条",
  "data": {
    "imported": 8,
    "errors": [
      "第 3 条缺少必填字段",
      "第 7 条导入失败: ..."
    ]
  }
}
```

---

## 导入系统设置 (POST `/admin/data/import/settings`)

> 导入之前导出的系统设置 JSON 数据
>
> **字段契约**（三端一致）：
> - 只有白名单内的键会被写入，其余键被忽略。
> - 空字符串**会照写**（用于清空某项配置）；例外是 `email_password`、`admin_comment_key`、
>   `comment_verify_turnstile_secret_key`、`comment_verify_hcaptcha_secret_key` 与 `comment_verify_cap_secret_key`，
>   它们留空表示「未修改」（导出时这些字段固定为空串）。
> - `ip_blacklist` 必须是合法的 IP/CIDR JSON 数组，否则整个请求返回 400。

**请求体**：
```json
{
  "site_name": "Momo Blog",
  "smtp_host": "smtp.example.com",
  "smtp_port": "465",
  "email_user": "notify@example.com",
  "email_password": "actual-password"
}
```

**响应（成功）**：
```json
{
  "code": 200,
  "message": "设置导入完成，已更新 5 项",
  "data": {
    "updated": [
      "site_name",
      "smtp_host",
      "smtp_port",
      "email_user",
      "email_password"
    ]
  }
}
```
