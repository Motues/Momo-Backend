# API 接口定义

> 本文件是**索引与通用约定**；接口正文按分类拆在 `doc/api/`，全部文档导航见 [文档导航](./)。

## 通用约定

- 响应统一为 `{ code, message, data }`：成功 `code: 200`、业务错误 `400`、认证错误 `401`。
- 登录成功返回 `token`；管理员接口请求头为 `Authorization: Bearer <token>`。
- token 有效期由 `admin_token_ttl_minutes` 决定（默认 60 分钟，范围 1–43200，不滑动续期）；重启后内存中的 token 全部失效。
- token 无效或过期返回 `401`：`{"code":401,"message":"Invalid token"}`。

### 状态码

| 状态码 | 说明与典型场景 |
| --- | --- |
| 200 | 请求成功 |
| 400 | 参数错误：缺少必填字段、格式/长度/状态值/IP/CIDR 非法等 |
| 401 | 未授权：未携带 token 或 token 失效 |
| 403 | 禁止访问：来源不在 `allow_origin` 白名单、IP/邮箱被封禁或拉黑、登录失败过多、评论点赞关闭 |
| 404 | 资源不存在：点赞接口的评论不存在或未通过审核 |
| 429 | 请求过于频繁：提交冷却（默认同 IP 60 秒一条，`admin_email` 不受限）、公开列表（默认 120 次/分钟）、点赞（默认 30 次/60 秒）；由 `comment_cooldown_seconds` / `comment_list_rate_*` / `comment_like_rate_*` 调整，`0` 关闭 |
| 500 | 服务器内部错误：未捕获异常、数据库错误等 |
| 503 | 服务不可用：`GET /health` 发现数据库不可用 |

## 文档地图

### 公开接口（无需鉴权）

| 文件 | 接口 |
| --- | --- |
| [api/health.md](./api/health.md) | `GET /health`（容器探针，含数据库探测） |
| [api/public-comments.md](./api/public-comments.md) | `POST /api/comments`、`GET /api/comments`、`GET /api/comments/count`、`GET /api/comments/unsubscribe`、`POST` / `DELETE /api/comments/:id/like` |
| [api/public-verify.md](./api/public-verify.md) | `GET /api/verify-email/verify`、`POST /api/verify/challenge`、`POST /api/verify/solution`（协议 v2） |
| [api/public-links.md](./api/public-links.md) | `GET /api/link-sync/confirm`、`GET /api/link-dormant/notice`、`POST /api/link-dormant/confirm`、`POST /api/link-dormant/update` |

### 管理接口（`Authorization: Bearer <token>`）

| 文件 | 接口 |
| --- | --- |
| [api/admin-auth.md](./api/admin-auth.md) | `POST /admin/login`、`PUT /admin/password`、`GET /admin/security/sessions`、`POST /admin/security/sessions/revoke-all`、`POST /admin/logout` |
| [api/admin-settings.md](./api/admin-settings.md) | `GET` / `PUT /admin/settings`、`POST /admin/settings/test-email` |
| [api/admin-comments.md](./api/admin-comments.md) | `GET /admin/comments/list`、`PUT /admin/comments/status`、`PUT /admin/comments/edit`、`PUT /admin/comments/post-slug`、`POST /admin/comments/reply` |
| [api/admin-insights.md](./api/admin-insights.md) | `GET /admin/stats/overview`、`GET /admin/verify/overview`、`GET /admin/verify/records`、`GET /admin/stats/users`、`GET /admin/stats/users/comments` |
| [api/admin-maintenance.md](./api/admin-maintenance.md) | `POST` / `DELETE /admin/links/trust`、`GET /admin/mails`、`POST` / `DELETE /admin/users/blacklist` |
| [api/admin-data.md](./api/admin-data.md) | `GET /admin/data/export/comments`、`GET /admin/data/export/settings`、`POST /admin/data/import/comments`、`POST /admin/data/import/settings` |
