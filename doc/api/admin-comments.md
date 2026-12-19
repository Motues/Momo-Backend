# 管理接口 · 评论管理

> 分类：管理接口 / 评论管理 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 修改评论状态 (PUT `/admin/comments/status`)

**请求参数**：
- `id`：评论ID（必需）
- `status`：评论状态，仅允许 `approved`、`pending`、`rejected`、`deleted`（必需）

**级联语义**（三端一致）：
- `deleted` / `pending`：**连同全部子孙评论一起修改**（递归更新所有回复）
- `approved` / `rejected`：只修改本条评论

**响应（成功）**：
`PUT/admin/comments/status?id=...&status=...`

```json
{
  "code": 200,
  "message": "Comment status updated"
}
```

**响应（失败）**：

```json
{
  "code": 400,
  "message": "Invalid status. Allowed: pending, approved, rejected, deleted"
}
```

```json
{
  "code": 404,
  "message": "Comment not found"
}
```

> **三端一致**：`id` 不存在时统一返回 **404**（若在读取后被并发删除也会得到该响应）。
> `deleted` / `pending` 的级联更新同样以「目标评论是否存在」为准，不存在即 404。

## 修改评论内容 (PUT `/admin/comments/edit`)

**请求体**：
```json
{
  "id": 123,
  "author": "新作者名",
  "email": "new@example.com",
  "content_text": "修改后的纯文本内容",
  "content_html": "<p>修改后的HTML内容</p>",
  "url": "https://example.com",
  "is_pinned": true,
  "is_featured": false,
  "blogger_liked": true
}
```

> `id` 为必填字段，其余字段至少传一个，未传的字段不会被修改。
> `is_pinned` / `is_featured` / `blogger_liked` 为可选布尔标记（写入为 `0/1`）；公开列表只在对应开关开启时下发这些标记，置顶评论排在已开启排序的最前面。

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Comment updated"
}
```

**响应（失败）**：
```json
{
  "code": 400,
  "message": "Invalid request parameters"
}
```

```json
{
  "code": 400,
  "message": "No fields to update"
}
```

```json
{
  "code": 404,
  "message": "Comment not found"
}
```

> **三端一致**：`id` 不存在时统一返回 **404**（若在读取后被并发删除也会得到该响应）。


## 管理员回复 (POST `/admin/comments/reply`)

> 以管理员身份在指定文章下发表一条直接通过的评论（可选回复某条父评论）。

**请求体**：
```json
{
  "post_slug": "/posts/my-article",
  "content": "感谢反馈！",
  "parent_id": 123
}
```

- `post_slug` 与 `content` 必填（分别 ≤200 / ≤2000 码点，`content` 会执行与公开提交相同的净化与 Markdown 渲染）
- `parent_id` 可选正整数；父评论必须存在且与 `post_slug` 属于同一文章
- 作者取 `admin_name`，邮箱取解析后的第一管理员邮箱；未配置管理员邮箱返回 `400 Admin email is not configured`

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Reply posted",
  "data": { "id": 124 }
}
```

**响应（失败）**：`400 post_slug and content are required`、`400 Field length limit exceeded`、`400 Invalid parent_id`、`400 Parent comment not found`、`400 Admin email is not configured`。

## 获取所有评论 (GET `/admin/comments/list`)

**查询参数**：
- `page`：查询页数（默认 1）
- `status`：按状态筛选（可选，取值：`approved`、`pending`、`deleted`，为空返回全部）
- `postSlug`：按文章标识**精确匹配**筛选（可选，`trim` 后为空表示不筛选；数据统计页「热门文章 Top 5」点击某一行即跳到这里）
- `keyword`：关键词（可选，trim 后匹配作者 / 邮箱 / 正文，SQLite `LIKE` ASCII 不区分大小写）
- `from` / `to`：Unix 毫秒时间范围（可选；非法/缺省忽略），按 `pub_date` 过滤
- `sort`：`newest`（默认）或 `oldest`；非法值回落 `newest`

**响应（成功）**：
`GET /admin/comments/list&page=1`
或过滤：`GET /admin/comments/list?page=1&status=pending`
或按文章：`GET /admin/comments/list?page=1&postSlug=/posts/my-article`

```json
{
  "code": 200,
  "message": "Comments fetched successfully",
  "data": {
    "comments": [
      {
        "id": 123,
        "pubDate": "2025-10-23T10:00:00Z",
        "postSlug": "/posts/my-article",
        "author": "张三",
        "email": "zhangsan@example.com",
        "url": "https://example.com",
        "avatar": "https://open.motues.top/avatar?name=f0c3acd8a5e2b954b76bfd774a667cf1&mode=cravatar&variant=beam",
        "ipAddress": "192.168.1.1",
        "os": "Windows 10",
        "browser": "Chrome 96.0.4664.110",
        "contentText": "写得真好！",
        "contentHtml": "<p>写得真好！</p>",
        "status": "approved",
        "likeCount": 3,
        "isPinned": false,
        "isFeatured": false,
        "bloggerLiked": false
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "totalPage": 1
    }
  }
}
```

> `avatar` 按头像来源配置（`avatar_source` / `avatar_custom_url`）生成，**不受 `avatar_enabled` 影响**：
> 开关只约束访客可见的公开评论列表，管理面板需要它来识别评论者（见 [avatar.md](../avatar.md)）。
>
> `likeCount` 为评论点赞数：**无论点赞总开关是否开启都下发**（无点赞为 `0`），
> 并计入博主赞（`blogger_liked = 1` 时额外 +1），只对当页评论做一次聚合查询。
> 见 [comment_features.md](../comment_features.md) 第 5 节。
> 用户详情里的评论列表（`GET /admin/stats/users/comments`）**不含**该字段。

**响应（失败）**：

```json
{
  "code": 400,
  "message": "Invalid query parameters"
}
```
