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

## 管理员回复 (POST `/admin/comments/reply`)

**请求体**：`post_slug`（≤200 码点）、`content`（≤2000 码点）必填（净化 + Markdown 渲染同公开提交）；`parent_id` 可选正整数，父评论须存在且同 `post_slug`；作者 `admin_name`，邮箱取第一管理员邮箱。

**成功**：`200 Reply posted`，`data: { "id": 124 }`。
**失败**：`400` `post_slug and content are required` / `Field length limit exceeded` / `Invalid parent_id` / `Parent comment not found` / `Admin email is not configured`。

## 获取所有评论 (GET `/admin/comments/list`)

**查询参数**：`page`（默认 1）；`status`（`approved`/`pending`/`deleted`，为空不筛选）；`postSlug`（精确匹配，`trim` 为空不筛选）；`keyword`（匹配作者/邮箱/正文，ASCII 不区分大小写）；`from`/`to`（Unix 毫秒，按 `pub_date`，非法/缺失忽略）；`sort`（`newest`/`oldest`，默认 `newest`，非法同默认）。

**成功**：`200 Comments fetched successfully`，`data`：`comments[]`（`id`、`pubDate`、`postSlug`、`author`、`email`、`url`、`avatar`、`ipAddress`、`os`、`browser`、`contentText`、`contentHtml`、`status`、`likeCount`、`isPinned`、`isFeatured`、`bloggerLiked`）与 `pagination`（`page`、`limit`=10、`totalPage`）。

> `avatar` 按来源配置生成，不受 `avatar_enabled` 影响（[avatar.md](../avatar.md)）。`likeCount` 无论点赞开关都下发（无赞 `0`；`blogger_liked = 1` 时 +1，[comment_features.md](../comment_features.md) 第 5 节）；`GET /admin/stats/users/comments` **不含**该字段。

**失败**：`400 Invalid query parameters`。
