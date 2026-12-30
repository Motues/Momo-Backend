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

> 导出完整设置快照：全部 **86** 个可写设置键都会出现在 `settings` 里；库中不存在的键按**生效默认值**补全（如 `email_secure` 缺省为 `"false"`），口径见 [`vectors/settings-export-v1.json`](https://github.com/Motues/Momo-Backend/blob/main/doc/vectors/settings-export-v1.json)。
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
- `postSlug`（或 `post_slug`）、`author`、`email`、`contentText`（或 `content_text`）必填；字段校验、净化、长度上限、`status`、`pub_date` 等与下文一致。
- `pubDate`（或 `pub_date`）：同时接受 Unix 毫秒整数（`1712345678901`）与 ISO 字符串（`2025-10-23T10:00:00.000Z`）；无法解析时使用当前时间。
- `status`：缺省为 `pending`。
- `clientKey`（或 `client_key`）：可选的临时唯一 key，字符串 trim 后为 1–200 个 Unicode 码点；同一请求内不能重复。格式非法（非字符串、空串/全空白、超长）该条失败；重复时按数组顺序首个通过校验的条目占用该 key，后续重复条目失败。未提供或为 `null` 视为没有临时 key。
- `parentKey`（或 `parent_key`）：可选的父评论临时 key，格式与 `clientKey` 相同；必须指向同一请求中某条将成功导入评论的 `clientKey`。找不到时该条不导入并失败（不会静默变为顶级评论）；指向自身也失败；父评论自身失败时，依赖它的子评论同样失败。父评论排在子评论之后也能正确解析。
- 旧字段 `id` / `parentId`（或 `parent_id`）继续兼容：按「源 `id` → 新 id」映射回填 `parentId`（子评论排在前也可还原），找不到映射保留原 `parentId`（兼容部分导入或引用目标库已有 id 的旧文件）。
- 优先级：`clientKey` / `parentKey` 优先于 `id` / `parentId`（提供 `parentKey` 时忽略 `parentId`）；同一字段同时提供驼峰与下划线写法时以驼峰字段为准（`clientKey`、`parentKey`、`parentId`）。

**逐条错误文案**（前缀统一为 `第 N 条`，三端一致）：
- `第 N 条导入失败，请检查数据格式`：`clientKey` / `parentKey` 非字符串、空/全空白或超过 200 个 Unicode 码点，或旧 `parentId` 格式非法。
- `第 N 条导入失败，clientKey 重复`
- `第 N 条导入失败，父评论 clientKey 未找到`
- `第 N 条导入失败，父评论不能指向自身`
- 必填字段缺失与字段超长沿用原有逐条文案（如 `第 3 条缺少 postSlug`、`第 N 条字段超出长度限制`）。

**成功**：`200`，`message` 为 `导入完成，成功 N 条`（有失败时形如 `导入完成，成功 8 条，失败 2 条`），`data`：
- `imported`：成功条数
- `idMap`：对象，键为每条成功导入评论的 `clientKey`（若有）与源 `id` 的字符串形式（若有）→ 新 id（数字）；只包含成功导入的行，始终返回（无可用 key 时为 `{}`）。`clientKey` 与源 `id` 不会互相重命名；若两者恰好同名则后写入者覆盖同一键，建议迁移脚本使用不与源数字 id 冲突的 key。
- `errors[]`：部分失败时的逐条错误（如 `第 3 条缺少 postSlug`、`第 7 条导入失败，请检查数据格式`）

**原子性与并发**：
- 校验/净化/解析按条收集错误，失败条目不影响其他有效条目；所有通过校验的有效行在数据库层整批原子写入（含 `parent_id` 回填），要么全部成功、要么全部回滚。
- Node 先异步净化，再用 better-sqlite3 同步事务完成全部插入与 `parent_id` 回填；Go 用 sqlx 事务包裹写入并在 HTTP 层加进程内互斥锁；Worker 用 D1 单次 `batch()` 原子写入：读取 `MAX(id)` 后为有效行分配显式连续 id（显式写入 `INTEGER PRIMARY KEY`，SQLite 会同步 `AUTOINCREMENT` 序列），构造 SQL 时直接写入已解析的 `parent_id`，若并发导致冲突则有限重试（重新读取 `MAX(id)` 重新构造 batch）。
- 若数据库事务/批次失败，整批回滚且不留下半批数据，三端统一返回 `500` `{ "code": 500, "message": "导入失败" }`。
- 并发说明：串行化只保证单进程内（Node/Go 的进程内锁或事件循环；多实例部署时由数据库事务保证单请求原子）；Worker 依赖 D1 batch 的原子性与冲突重试，不跨实例串行化整个请求。

## 导入系统设置 (POST `/admin/data/import/settings`)

> 请求体上限 **16 MiB**（其余 `/api`、`/admin` 接口为 1 MiB）；超限返回 `413` + `{"code":413,"message":"Request body too large"}`。

> 导入之前导出的设置 JSON（键 → 字符串对象；无效返回 `400 请提供有效的设置数据`）。

**字段契约**：
- 仅白名单键会被写入，其余忽略；文件里没有的键不删除，也不补默认值。
- 空串**会照写**（用于清空）；例外是 `email_password`、`admin_comment_key`、`comment_verify_turnstile_secret_key`、`comment_verify_hcaptcha_secret_key` 与 `comment_verify_cap_secret_key`（留空 = 未修改，不覆盖已有值）。
- 其余键与 `PUT /admin/settings` 同校验/归一化；`ip_blacklist` 须为合法 IP/CIDR JSON 数组，否则整批 `400`。

**成功**：`200` `设置导入完成，已更新 N 项`，`data.updated[]` 为本次写入的键名列表。
