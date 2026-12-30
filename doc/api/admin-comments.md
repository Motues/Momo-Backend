# 管理接口 · 评论管理

> 分类：管理接口 / 评论管理 · 入口：[API 文档索引](../api.md)
> 以下接口均需 `Authorization: Bearer <token>`。

## 修改评论状态 (PUT `/admin/comments/status`)

**请求参数**（query）：`id`（必需正整数）、`status`（必需：`approved` / `pending` / `rejected` / `deleted`）。

**级联**：`deleted` / `pending` 连同子孙评论修改；`approved` / `rejected` 仅本条。

**成功**：`200 Comment status updated`。
**失败**：`400` `Invalid comment id` / `Invalid status. Allowed: pending, approved, rejected, deleted`；`404 Comment not found`。

## 修改评论内容 (PUT `/admin/comments/edit`)

**请求体**：`id` 必填；`post_slug`、`author`、`email`、`content_text`、`content_html`、`url`、`is_pinned`、`is_featured`、`blogger_liked` 至少一个，未传不修改。

- `post_slug` 必须是字符串，保存前去除两端空白且不能为空（`400 post_slug is required`），长度上限 200 个 Unicode 码点（超出返回 `400 Field length limit exceeded`）。
- `is_pinned` / `is_featured` / `blogger_liked` 接受布尔或 `0`/`1`，落库 `0/1`，否则 `400 Invalid field type`。
- 除 `post_slug` 仅去除两端空白外，其余文本均净化；仅传 `content_text` 时自动渲染并净化 `content_html`；长度上限 `author` 100、`email` 254、`content_text` 2000、`content_html` 50000、`url` 500。
- 三个标记仅在公开列表对应开关开启时下发；置顶优先。

**成功**：`200 Comment updated`。
**失败**：`400` `Invalid request parameters`（缺少 `id`）/ `No fields to update` / `Invalid field type` / `post_slug is required` / `Field length limit exceeded`；`404 Comment not found`。

## 批量迁移评论所属文章 (PUT `/admin/comments/post-slug`)

**请求体**：`from_slug`（旧文章标识）与 `post_slug`（新文章标识）均为必填字符串。

- 将 `post_slug = from_slug` 的**全部评论**（`approved` / `pending` / `rejected` / `deleted`）原子改为新标识；评论 `id`、`parent_id`、状态、点赞等保持不变，回复链完整保留，新标识下已有评论会与新迁入的评论合并。
- 两个标识保存前都去除两端空白；`from_slug` 不能为空（`400 from_slug is required`），`post_slug` 不能为空（`400 post_slug is required`），`post_slug` 上限 200 个 Unicode 码点（超出 `400 Field length limit exceeded`），且两个标识不能相同（`400 from_slug and post_slug must be different`）。
- 只迁移 `Comment` 表，不修改 `VerifyRecord.post_slug` 或 `EmailVerification.post_slug`。

**成功**：`200 Comments migrated successfully`，`data: { "updated": 2 }`（无匹配评论时 `updated` 为 `0`）。
**失败**：`400` `Invalid request parameters` / `from_slug is required` / `post_slug is required` / `Field length limit exceeded` / `from_slug and post_slug must be different`。

## 管理员回复 (POST `/admin/comments/reply`)

**请求体**：`post_slug`（≤200 码点）、`content`（≤2000 码点）必填（净化 + Markdown 渲染同公开提交）；`parent_id` 可选正整数，父评论须存在且同 `post_slug`；作者 `admin_name`，邮箱取第一管理员邮箱。

**成功**：`200 Reply posted`，`data: { "id": 124 }`。
**失败**：`400` `post_slug and content are required` / `Field length limit exceeded` / `Invalid parent_id` / `Parent comment not found` / `Admin email is not configured`。

> 文章是否关闭评论（手动关闭或自动关闭）不影响管理员回复；关闭只拦截公开提交 `POST /api/comments`。

## 获取所有评论 (GET `/admin/comments/list`)

**查询参数**：`page`（默认 1）；`status`（`approved`/`pending`/`deleted`，为空不筛选）；`postSlug`（精确匹配，`trim` 为空不筛选）；`keyword`（匹配作者/邮箱/正文，ASCII 不区分大小写）；`from`/`to`（Unix 毫秒，按 `pub_date`，非法/缺失忽略）；`sort`（`newest`/`oldest`，默认 `newest`，非法同默认）。

**成功**：`200 Comments fetched successfully`，`data`：`comments[]`（`id`、`pubDate`、`postSlug`、`author`、`email`、`url`、`avatar`、`ipAddress`、`os`、`browser`、`contentText`、`contentHtml`、`status`、`likeCount`、`isPinned`、`isFeatured`、`bloggerLiked`）与 `pagination`（`page`、`limit`=10、`totalPage`）。

> `avatar` 按来源配置生成，不受 `avatar_enabled` 影响（[avatar.md](../avatar.md)）。`likeCount` 无论点赞开关都下发（无赞 `0`；`blogger_liked = 1` 时 +1，[comment_features.md](../comment_features.md) 第 5 节）；`GET /admin/stats/users/comments` **不含**该字段。

**失败**：`400 Invalid query parameters`。

## 获取手动关闭评论的文章 (GET `/admin/posts/closed`)

> 列出手动关闭评论的文章（`ClosedPost` 表）；自动关闭按 `comment_close_after_days` 实时推导、不落库，不在本列表里。规则见 [public-comments.md](./public-comments.md)。

**成功**：`200 Closed posts fetched`，`data`：`list[]`（`postSlug`、`createdAt`）与 `total`；按 `created_at DESC, post_slug ASC` 排序。

## 手动关闭文章评论 (POST `/admin/posts/close`)

**请求体**：`{ "post_slug": "..." }`：`post_slug` 必填字符串，保存前去除两端空白，长度上限 200 个 Unicode 码点；非法 JSON 返回 `400 Invalid request body`，缺失 / 空串返回 `400 post_slug is required`，超长返回 `400 Field length limit exceeded`。

**成功**：`200 Post closed`，`data: { postSlug, closed: true, changed }`；已关闭时幂等返回 `changed: false`。

## 恢复文章评论 (DELETE `/admin/posts/close`)

**查询参数**：`post_slug`（必填，校验同上；缺失 / 空串 `400 post_slug is required`，超长 `400 Field length limit exceeded`）。

**成功**：有记录 `200 Post reopened`、`data: { postSlug, closed: false, changed: true }`；未关闭 `200 Post is not closed`、`data: { postSlug, closed: false, changed: false }`。

> 三个接口均需 `Authorization: Bearer <token>`（失败 `401 Invalid token`）；面板「基本设置 → 按文章关闭评论」提供自动关闭天数与手动关闭文章管理。
