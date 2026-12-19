# API 接口定义

> 本文件是**索引与通用约定**。接口正文按分类拆在 `doc/api/` 下的小文件里，
> **查某个接口时只读对应文件**，不要整份读。全部文档的分类导航见 [doc/README.md](README.md)。

## 通用约定

- 每次请求返回统一结构：`code`（成功 200，业务错误 400，认证错误 401）、`message`、`data`
- 登录成功返回 `token`，管理员接口请求头格式：`Authorization: Bearer <token>`
- token 有效期由设置项 `admin_token_ttl_minutes` 决定（默认 60 分钟，范围 1–43200，不做滑动续期）；
  重启后内存里的 token 全部失效
- token 无效或过期返回 `401`：

  ```json
  {
    "code": 401,
    "message": "Invalid token"
  }
  ```

### 状态码

| 状态码 | 说明 | 典型场景 |
| --- | --- | --- |
| 200 | 请求成功 | 操作成功 |
| 400 | 请求参数错误 | 缺少必填字段、格式不正确、字段超长、非法状态值、非法 IP/CIDR 等 |
| 401 | 未授权 | 未携带 Token 或 Token 失效 |
| 403 | 禁止访问 | 来源不在 `allow_origin` 白名单、IP 被封禁、IP/邮箱在黑名单中、登录失败次数过多、评论点赞功能已关闭 |
| 404 | 资源不存在 | 点赞接口：评论不存在或未通过审核 |
| 429 | 请求过于频繁 | 提交评论冷却（默认同一 IP 60 秒一条，`admin_email` 不受限）、公开列表（默认 120 次/分钟）、点赞（默认 30 次/60 秒）；均可通过 `comment_cooldown_seconds` / `comment_list_rate_*` / `comment_like_rate_*` 设置调整，次数为 0 表示关闭对应限流 |
| 500 | 服务器内部错误 | 未捕获异常、数据库错误等 |
| 503 | 服务不可用 | 健康检查发现数据库不可用（`GET /health`） |

## 文档地图

### 公开接口（无需鉴权）

| 文件 | 接口 |
| --- | --- |
| [api/health.md](api/health.md) | `GET /health`（容器探针，含数据库探测） |
| [api/public-comments.md](api/public-comments.md) | `POST /api/comments`、`GET /api/comments`（`sort` 与字段说明）、`POST` / `DELETE /api/comments/:id/like` |
| [api/public-verify.md](api/public-verify.md) | `GET /api/verify-email/verify`、`POST /api/verify/challenge`、`POST /api/verify/solution`（无感验证协议 v2） |
| [api/public-links.md](api/public-links.md) | `GET /api/link-sync/confirm`、`GET /api/link-dormant/notice`、`POST /api/link-dormant/confirm`、`POST /api/link-dormant/update` |

### 管理接口（`Authorization: Bearer <token>`）

| 文件 | 接口 |
| --- | --- |
| [api/admin-auth.md](api/admin-auth.md) | `POST /admin/login`、`PUT /admin/password`、`POST /admin/logout` |
| [api/admin-settings.md](api/admin-settings.md) | `GET` / `PUT /admin/settings`（全部设置键的语义、默认值与校验）、`POST /admin/settings/test-email` |
| [api/admin-comments.md](api/admin-comments.md) | `GET /admin/comments/list`、`PUT /admin/comments/status`、`PUT /admin/comments/edit` |
| [api/admin-insights.md](api/admin-insights.md) | `GET /admin/stats/overview`、`GET /admin/verify/overview`、`GET /admin/verify/records`、`GET /admin/stats/users`、`GET /admin/stats/users/comments` |
| [api/admin-maintenance.md](api/admin-maintenance.md) | `POST` / `DELETE /admin/links/trust`、`GET /admin/mails`、`POST` / `DELETE /admin/users/blacklist` |
| [api/admin-data.md](api/admin-data.md) | `GET /admin/data/export/comments`、`GET /admin/data/export/settings`、`POST /admin/data/import/comments`、`POST /admin/data/import/settings` |

## 维护约定

- **一个接口一节**（`## 方法 路由`），一节只写一个接口；跨端（Node / Go / Worker）差异必须显式写出
- 改接口的顺序：三端实现与测试 → 对应分类文件 → 涉及表时同步 [data_table.md](data_table.md)
  → 涉及固定口径时同步 [vectors/](vectors/) 与 [vectors/README.md](vectors/README.md)
- 新增分类：在 `doc/api/` 下加文件，并登记到上面的「文档地图」；单文件超过约 500 行就按资源再拆
