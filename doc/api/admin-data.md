# 管理接口 · 数据导出与导入

> 分类：管理接口 / 数据备份 · 入口：[API 文档索引](../api.md)
> 以下接口均需 `Authorization: Bearer <token>`；通用响应格式见索引。

## 导出评论数据 (GET `/admin/data/export/comments`)

> 导出全部评论（`pub_date` 升序）为 JSON，用于备份或迁移。

**查询参数**：无

**成功**：`200` `Comments exported`，`data`：
- `exportedAt`、`type: "comments"`、`version`（当前后端版本）、`total`、`comments[]`
- `comments[]`：`id`、`pubDate`、`postSlug`、`author`、`email`、`url`、`ipAddress`、`os`、`browser`、`contentText`、`contentHtml`、`parentId`、`status`

## 导出系统设置 (GET `/admin/data/export/settings`)

> 导出完整设置快照：全部 **84** 个可写设置键都会出现在 `settings` 里；库中不存在的键按**生效默认值**补全（如 `email_secure` 缺省为 `"false"`），口径见 [`vectors/settings-export-v1.json`](https://github.com/Motues/Momo-Backend/blob/main/doc/vectors/settings-export-v1.json)。
> `admin_name` 正常导出，保证「导出 → 导入」往返后管理员身份不丢失。
> 敏感键 `email_password`、`admin_comment_key`、`comment_verify_turnstile_secret_key`、`comment_verify_hcaptcha_secret_key`、`comment_verify_cap_secret_key` 一律置空；`sensitiveOmitted` 列出库中原有非空值而被置空的键，导入后手工补填。
> `emoji_cdn_urls` 为空或缺失时按「旧单地址键 `emoji_cdn_url` → 内置默认源」解析后导出**生效列表**（导入时列表优先）。

**查询参数**：无

**成功**：`200`，`message` 为 `Settings exported. Sensitive fields (email_password, admin_comment_key, comment_verify_turnstile_secret_key, comment_verify_hcaptcha_secret_key, comment_verify_cap_secret_key) are blanked; please fill them in manually after importing.`；`data`：
- `exportedAt`、`type: "settings"`、`version`（当前后端版本）、`sensitiveOmitted[]`、`settings`（键 → 字符串值）

> 导入时上述 5 个敏感键为空串表示「未修改」；其余键只写文件里出现的（不补默认值、不删除文件里没有的键）。

## 导入评论数据 (POST `/admin/data/import/comments`)

> 请求体上限 **16 MiB**（其余 `/api`、`/admin` 接口为 1 MiB）；超限返回 `413` + `{"code":413,"message":"Request body too large"}`。

> 导入之前导出的评论 JSON。与前台提交相同净化：`author` / `contentText` 去除脚本与危险标签，`url` 经协议白名单校验，`contentHtml` **不会被采信**，由 `contentText` 重新渲染并净化生成；字段长度上限同提交评论。

**请求体**：`{ "comments": [ { ... } ] }`；缺少 `comments` 数组返回 `400 请求体须包含 comments 数组`。

**字段契约**：
- `postSlug`（或 `post_slug`）、`author`、`email`、`contentText`（或 `content_text`）必填。
- `pubDate`（或 `pub_date`）：同时接受 Unix 毫秒整数（`1712345678901`）与 ISO 字符串（`2025-10-23T10:00:00.000Z`）；无法解析时使用当前时间。
- `status`：缺省为 `pending`。
- `id` / `parentId`（或 `parent_id`）：导出含源 `id` 与父 `parentId`；导入重新分配自增 id，按「源 `id` → 新 id」映射回填 `parentId`（子评论排在前也可还原），找不到映射保留原 `parentId`（兼容部分导入或引用目标库已有 id 的旧文件）。

**成功**：`200`，`message` 为 `导入完成，成功 N 条`（有失败时形如 `导入完成，成功 8 条，失败 2 条`），`data`：
- `imported`：成功条数
- `errors[]`：部分失败时的逐条错误（如 `第 3 条缺少 postSlug`、`第 7 条导入失败: ...`）

## 导入系统设置 (POST `/admin/data/import/settings`)

> 请求体上限 **16 MiB**（其余 `/api`、`/admin` 接口为 1 MiB）；超限返回 `413` + `{"code":413,"message":"Request body too large"}`。

> 导入之前导出的设置 JSON（键 → 字符串对象；无效返回 `400 请提供有效的设置数据`）。

**字段契约**：
- 仅白名单键会被写入，其余忽略；文件里没有的键不删除，也不补默认值。
- 空串**会照写**（用于清空）；例外是 `email_password`、`admin_comment_key`、`comment_verify_turnstile_secret_key`、`comment_verify_hcaptcha_secret_key` 与 `comment_verify_cap_secret_key`（留空 = 未修改，不覆盖已有值）。
- 其余键与 `PUT /admin/settings` 同校验/归一化；`ip_blacklist` 须为合法 IP/CIDR JSON 数组，否则整批 `400`。

**成功**：`200` `设置导入完成，已更新 N 项`，`data.updated[]` 为本次写入的键名列表。
