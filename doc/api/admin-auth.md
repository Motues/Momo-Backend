# 管理接口 · 认证

> 分类：管理接口 / 登录与凭据 · 入口：[API 文档索引](../api.md)
> 除登录外均需 `Authorization: Bearer <token>`。

## 登录 (POST `/admin/login`)

**请求体**：`name`、`password`（须为字符串，否则 `400 name and password must be strings`）；默认 `momo`/`momo`。

**成功**：`200`：`code: 200`、`message: Login successful`、`token: <token>`、`needChangePassword`（`true` = 默认凭据）；token 有效期 `admin_token_ttl_minutes`（默认 60，1–43200）。

**失败**：`401 Invalid username or password`；失败过多 `403 IP is blocked due to multiple failed login attempts`。

## 修改管理员凭据 (PUT `/admin/password`)

**请求体**（成功后吊销全部已签发 token）：`old_name`、`old_password`、`new_name`（必填）、`new_password`（可省略/空串：只改用户名并保留密码，不重置哈希、不校验长度）。
- `new_password` 至少 8 位，不能等于 `momo`、旧/新用户名（先于长度校验）。
- `new_name` 同 `old_name` 且无新密码时返回 `400`。

**成功**：`200 Admin credentials updated successfully. Please login again.`
**失败**：`400` `old_name, old_password, new_name, new_password are required` / `New password must not be the default password or the username` / `New password must be at least 8 characters`；`401 Current credentials are incorrect`。

## 当前会话与登录历史 (GET `/admin/security/sessions`)

**成功**：`200 Sessions fetched`，`data`：`sessions[]`（有效会话，不含 token 明文：`id`/`current`/`ip`/`userAgent`/`user`/`createdAt`/`expiresAt`）、`history[]`（最近 50 条：`time`/`username`/`ip`/`userAgent`/`success`/`reason`）。

> 失败/封禁尝试也记入历史（`success: false`，`reason`: `invalid_credentials` / `ip_blocked`）；Node/Go 会话重启失效，历史保留。

## 吊销全部会话 (POST `/admin/security/sessions/revoke-all`)

> 吊销全部 token（含当前会话），随后清除本地 token 重新登录；`200 All sessions revoked`。

## 登出 (POST `/admin/logout`)

> 吊销当前 token（改密吊销全部）；`200 Logged out`；无效 token `401 Invalid token`。
