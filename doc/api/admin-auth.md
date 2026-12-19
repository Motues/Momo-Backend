# 管理接口 · 认证

> 分类：管理接口 / 登录与凭据 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 登录 (POST `/admin/login`)

**请求体**：
```json
{
  "name": "momo",
  "password": "momo"
}
```

> 初始默认凭据为 `momo`/`momo`，首次登录后系统会要求修改。

**响应（成功）**：

```json
{
  "code": 200,
  "message": "Login successful",
  "token": "<token>",
  "needChangePassword": false
}
```

> `needChangePassword` 为 `true` 时表示正在使用默认凭据，建议立即修改。

**响应（失败）**：

```json
{
  "code": 401,
  "message": "Invalid username or password"
}
```

```json
{
  "code": 403,
  "message": "IP is blocked due to multiple failed login attempts"
}
```

> 凭据错误返回 HTTP 401（与普通 token 失效同码，但面板对 `/admin/login`、`/admin/password` 不做会话过期跳转，而是展示具体原因）；
> 连续登录失败达到阈值后返回 HTTP 403，三端文案统一为上面这句。

## 修改管理员凭据 (PUT `/admin/password`)

> 修改管理员用户名和密码。修改后当前 token 将失效，需重新登录。

**请求体**：
```json
{
  "old_name": "momo",
  "old_password": "momo",
  "new_name": "newadmin",
  "new_password": "newpassword123"
}
```

> `new_password` 可以省略或传空字符串：此时只修改用户名，保留当前密码（不会对历史短密码做 8 位校验，
> 也不会重置密码哈希）。若 `new_name` 与 `old_name` 相同且未提供新密码，则返回 400。
> 提供 `new_password` 时仍按 C10 校验至少 8 位。

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Admin credentials updated successfully. Please login again."
}
```

**响应（失败）**：
```json
{
  "code": 401,
  "message": "Current credentials are incorrect"
}
```

```json
{
  "code": 400,
  "message": "New password must be at least 8 characters"
}
```

> 最小长度三端统一为 **8 位**（C10）。

```json
{
  "code": 400,
  "message": "New password must not be the default password or the username"
}
```

> 新密码不能等于默认密码 `momo`，也不能与旧用户名或新用户名相同（先于长度校验执行）。
> 仅修改用户名时可不传 `new_password`（见上文），此时不做该密码校验。

## 当前会话与登录历史 (GET `/admin/security/sessions`)

> 返回当前有效的管理员会话列表（不含 token 明文）与最近 50 条登录历史。

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Sessions fetched",
  "data": {
    "sessions": [
      {
        "id": "a1b2c3d4e5f60708",
        "current": true,
        "ip": "203.0.113.10",
        "userAgent": "Mozilla/5.0 ...",
        "user": "momo",
        "createdAt": "2026-01-01T00:00:00.000Z",
        "expiresAt": "2026-01-01T01:00:00.000Z"
      }
    ],
    "history": [
      {
        "time": "2026-01-01T00:00:00.000Z",
        "username": "momo",
        "ip": "203.0.113.10",
        "userAgent": "Mozilla/5.0 ...",
        "success": true,
        "reason": ""
      }
    ]
  }
}
```
> 登录失败/封禁尝试也会写入历史（`success: false`，`reason` 为 `invalid_credentials` 或 `ip_blocked`）；Node/Go 会话在重启后失效，登录历史落库保留。

## 吊销全部会话 (POST `/admin/security/sessions/revoke-all`)

> 立即使全部已签发 token（包括当前会话）失效；调用方随后应清除本地 token 并重新登录。

**响应（成功）**：
```json
{
  "code": 200,
  "message": "All sessions revoked"
}
```

---

## 登出 (POST `/admin/logout`)

> 吊销当前 token。修改密码时后端也会吊销**全部**已签发的 token。

**请求头**：`Authorization: Bearer <token>`

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Logged out"
}
```

**响应（失败）**：
```json
{
  "code": 401,
  "message": "Invalid token"
}
```

---
