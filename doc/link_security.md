# 链接安全审查（休眠链接 + 历史链接批量更新）

本文件定义链接安全审查的对外口径：休眠链接（第 2 节）与历史链接批量更新（第 3 节）；三端（Node / Go / Worker）必须逐条一致。

---

## 1. 四个设置键

| 键 | 默认值 | 说明 |
|---|---|---|
| `link_security_enabled` | `"false"` | 休眠链接**总开关** |
| `link_dormant_days` | `"30"` | 多久没来评论就算「休眠」，整数 **1–3650** |
| `link_sync_enabled` | `"false"` | 历史链接批量更新开关（运行时还要求 `verify_base_url` 非空 + SMTP 可用 + 该邮箱已通过邮箱验证） |
| `link_dormant_notice_enabled` | `"false"` | 链接进入休眠时是否给评论者发提醒邮件（运行时还要求总开关开启 + `verify_base_url` 非空 + SMTP 可用 + `email_enabled != "false"`，见 2.7） |

> `link_sync_enabled` / `link_dormant_notice_enabled` **不依赖** `email_verify_enabled`：只要填写了 API 地址（`verify_base_url`）就可以发送对应邮件。

**开关一律 fail-closed**：读取时只有归一化（`trim` + 小写）后等于 `"true"` 才算开启，其余一律按关闭处理。

### 1.1 写入校验（`PUT /admin/settings` 与导入接口同一套）

| 键 | 规则 | 不满足时 |
|---|---|---|
| `link_security_enabled` | 归一化后只能是 `""` / `"true"` / `"false"`；写入时存归一化后的值 | `400`，`link_security_enabled 只能是 true 或 false` |
| `link_sync_enabled` | 同上 | `400`，`link_sync_enabled 只能是 true 或 false` |
| `link_dormant_notice_enabled` | 同上 | `400`，`link_dormant_notice_enabled 只能是 true 或 false` |
| `link_dormant_days` | 只能是 **1–3650 的整数**（十进制、无符号、无小数、无单位）；写入时存规范化后的十进制（`" 30 "` / `"0030"` → `"30"`） | `400`，`link_dormant_days 必须是 1-3650 之间的整数` |

### 1.2 读取归一化（宽容）

```
enabled = (trim+小写(stored) === "true") ? "true" : "false"      # fail-closed
days    = 整数且 1..3650 ? 该值 : (大于上限 ? 3650 : 30)          # 脏值回退 30，超上限夹取
```

即 `""` / `"   "` / `"abc"` / `"1.5"` / `"0"` / `"-5"` → 30 天；`"99999"` → 3650 天。

---

## 2. 休眠链接

### 2.1 判定口径（读取时实时推导，不落库）

对**每一条评论**：

```
休眠 = 功能开启
      && 该评论有个人网址（url 非空）
      && 该网址归属的邮箱「最后一条评论」距今 **严格大于** N 天
```

- **身份标识是邮箱**：`lower(trim(email))` 归一化后相同即视为同一个人（与 [admin_emails.md](./admin_emails.md) 同一套归一化）；「最后一条评论」跨文章统计，同一个人在 A 文章评论过、30 天后只在 B 文章评论，他在 A 文章的链接同样立刻解除休眠。
- **计数口径**：`status NOT IN ('rejected', 'deleted')`——`pending`（待审核）也算「来过」；**边界**：`now - lastCommentAt > N * 86400000`（**严格大于**），刚好 N 天不算休眠。
- **查不到最后评论时间**（数据缺失/历史脏值）→ **不标记**（fail-open：宁可照常跳转，也不冤枉活人）；**功能关闭**（`link_security_enabled != "true"`）→ 所有评论一律 `urlDormant = false`，不做任何查询。

### 2.2 公开接口字段

`GET /api/comments` 返回的**每条评论**新增 boolean 字段 `urlDormant`：该评论的个人网址是否处于休眠。功能关闭、无网址、无法判定时恒为 `false`（字段始终存在）；第 2.4 节人工确认有效时同样为 `false`。

管理后台的**评论列表**不新增该字段；管理后台的**用户列表**（`GET /admin/stats/users`）额外下发 `url`（该用户最近一次留下的非空网址）、`urlDormant`（该链接是否休眠）与 `urlTrustedUntil`（第 2.4 节），判定口径与公开接口完全一致。

### 2.3 前端行为

- 评论者昵称与头像上的链接：`urlDormant === true` 时不再是 `<a>`，而是按钮（无休眠徽标）；点击后在昵称旁弹出小浮窗（不是全屏遮罩、不是 `window.confirm`）：文案只有一句 `该评论已经休眠，暂时无法由本站跳转访问`，**没有继续访问的入口**；
- 交互：点外部 / 按 Esc / 滚动或改窗口大小 / 再次点击触发元素 → 关闭；触发元素带同名 `title` 与 `aria-expanded`；
- **不做服务端跳转中转**：本站不代理也不探测目标网址；「不跳转」是界面层拦截，不是密码学边界——评论的原始 `url` 本来就在公开接口里，只承诺评论区不给出口。

### 2.4 人工确认（管理员放行某条休眠链接）

管理员在后台**用户列表**看到「休眠」徽标后，可点徽标在新窗口打开该网址（`rel="noopener noreferrer"`）查看，并在操作列的「确认安全」写入一条 `TrustedLink` 记录。

判定口径：`豁免 = 该 (归一化邮箱, 网址) 存在一条人工确认记录 && expires_at 严格大于 now`；`休眠 = 功能开启 && 未被豁免 && 有个人网址 && 最后评论距今严格大于 N 天`。

- **有效期 = 确认那一刻的 `link_dormant_days` 天**（默认 30）；落库的是绝对时间 `expires_at`，事后改 `link_dormant_days` 不会追溯影响已有确认；
- **粒度是「邮箱 + 网址」**：评论者换了新链接后，旧确认不会放行新地址；**到期自动恢复休眠**（读取时实时比较，无定时任务），**严格大于**才算有效（`expires_at == now` 视为已过期）；
- `expires_at` 只接受写入格式本身（`YYYY-MM-DDTHH:mm:ss.sssZ`，即 `new Date(ms).toISOString()`）：空值 / 简写日期 / 带时区偏移 / 数字串一律**不豁免**（fail-closed）；
- 功能关闭时一切都不标记休眠，但功能关着时写入的记录会在功能开启后按 `expires_at` 生效；面板上「撤销确认」删除记录，该链接立刻回到自动判定。

### 2.5 新表 `TrustedLink`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `email` | TEXT | NOT NULL | 归一化（`trim` + 小写）后的邮箱——与休眠判定的身份口径一致 |
| `url` | TEXT | NOT NULL | 网址（已过 `sanitizeUrl`）；与评论里的 `url` **逐字相等**才算命中 |
| `expires_at` | TEXT | NOT NULL | 到期时间（ISO 8601 UTC，`YYYY-MM-DDTHH:mm:ss.sssZ`） |
| `created_at` | TEXT | NOT NULL | 本次确认时间（同一格式；重复确认会刷新） |
| `source` | TEXT | NOT NULL DEFAULT `'admin'` | 确认来源：`admin` 管理员在用户列表人工确认 / `self` 评论者本人从提醒邮件确认（2.7） |

索引：`idx_tl_email_url`（`email` + `url`，**UNIQUE**，同时作为幂等 upsert 的落点）、`idx_tl_email`（`email`）。新库由建表 DDL 直接建出；旧库由启动自迁移补表（`CREATE TABLE IF NOT EXISTS`，可重复执行）。

### 2.6 管理端点

管理端点（均要求管理员登录）：

- `POST /admin/links/trust`：人工确认某条链接安全；body `{ email, url }`
- `DELETE /admin/links/trust?email=&url=`：撤销人工确认

`POST` 的 `email` 归一化为 `trim` + 小写，`url` 过 `sanitizeUrl`；任一为空 → `400`；成功 → `200 Link trusted successfully`，`data: { email, url, expiresAt, days }`。**幂等**：同一 `(email, url)` 重复确认只刷新 `expires_at`（不新增行），写入 `source = 'admin'`。

`DELETE` 幂等：删掉了 → `200 Link trust revoked`（`data.revoked = true`），本来就没有 → `200 Link is not trusted`（`data.revoked = false`）；缺参数 → `400 email and url are required`。

> 两个端点都要求管理员登录；鉴权失败时的 401 文案沿用各端既有管理端中间件口径：Node / Go 为 `Invalid token`，Worker 为 `Unauthorized` / `Token expired or invalid`。

### 2.7 休眠提醒邮件 + 本人自助页

「链接从正常进入休眠」时，系统可以给评论者本人发一封提醒邮件，他可以确认「仍在用」或直接换新链接。

**发信前提（三端逐条一致）**：

```
发信 = link_security_enabled == "true"
    && link_dormant_notice_enabled == "true"     # 后台「链接安全」页的开关，默认关闭
    && verify_base_url 非空                       # API 地址：提醒邮件里的链接由它拼出
    && SMTP 可用 && email_enabled != "false"      # 由发信函数自己再检查一次
```

- 两个开关按同一套 fail-closed 归一化判定；API 地址只做 `trim` 后非空判定；**不依赖 `email_verify_enabled`**；
- 开关关闭或 API 地址为空时什么都不做：不发信、不查 `DormantNotice`、不落记录；后台已打开提醒开关但 API 地址未填写属于配置不完整，保存设置会被后端拒绝（`休眠提醒邮件开启时必须填写 API 地址`）；
- 三端都没有定时任务（休眠是读取时实时推导的），提醒在读取公开评论列表时**惰性异步触发**，不阻塞响应。

**状态机（`DormantNotice` 表）**：

```
需要发提醒 = 该链接当前休眠
          && ( 没有提醒记录 || 记录已过期（提醒页令牌失效）
               || 记录里的 last_comment_at ≠ 当前该邮箱的最后评论时间 )
```

- 同一个休眠周期只提醒一次（锚点是「该邮箱最后一条评论的时间」）；他后来又评论过 = 新的休眠周期；记录过期后也会再提醒（顺带刷新令牌与有效期）；
- 邮件发送**成功才**写入/刷新 `DormantNotice`；任一前提不满足、SMTP 未配置、`email_enabled = "false"` 或发送失败时不落记录（下次读取会重试），也不影响评论列表响应；**单个请求最多发 3 封提醒**，上限之外的留给后续请求；
- 每次发信都会换新令牌、刷新有效期（旧令牌失效），`notify_count` 累加；提醒页有效期 = 发信时刻 + `link_dormant_days` 天；
- 邮件主题（逐字）：`您在 {siteName} 的个人网站链接已进入休眠`；正文包含问候、说明、完整链接、按钮「查看并确认」+ 明文 URL、两个选项说明、有效期、以及「忽略本邮件即可」。

**公共端点（邮件令牌即凭据，不需要登录；返回中文 HTML 页，不跳转前端）**：

- `GET /api/link-dormant/notice?token=`：提醒页，显示当前链接 + 「我仍在使用」/「提交新链接」两个表单；
- `POST /api/link-dormant/confirm?token=`：确认仍在用 → 恢复正常（写 `TrustedLink`，`source = 'self'`，删除提醒记录）；
- `POST /api/link-dormant/update?token=`：表单字段 `url`，批量改掉该邮箱历史评论的链接 + 为新链接写本人确认 + 删除提醒记录。
- `update` 的 `url` 必须过 `sanitizeUrl` 且以 `http://` / `https://` 开头，否则返回 `新链接格式不正确，请填写以 http:// 或 https:// 开头的网址。` 且不改任何评论；
- 批量改写沿用「历史链接批量更新」的同一口径（`status NOT IN ('rejected','deleted')`、只改本来就有网址且与目标不同的行）；两个动作都是一次性的：完成后提醒记录被删除，同一个令牌再访问就是「该提醒已失效或已处理」；
- 结果页文案（逐字）：`确认成功！该链接已恢复正常，{N} 天内不会再标记为休眠。` / `链接更新成功！共 {count} 条历史评论的网址已更新。` / `新链接与现有链接相同，未做修改。` / `新链接格式不正确，请填写以 http:// 或 https:// 开头的网址。` / `缺少提醒参数。` / `该提醒已失效或已处理。` / `该提醒已过期，请在评论区留言或等待新的提醒邮件。` / `处理失败，请稍后重试。`

---

## 3. 历史链接批量更新

### 3.1 开启条件（全部满足才会发确认邮件）

全部满足才会发确认邮件：① `link_sync_enabled = "true"`（fail-closed）；② `verify_base_url`（API 地址）非空——确认邮件里的链接需要它，**不要求 `email_verify_enabled`**；③ SMTP 可用；④ 提交评论的邮箱已经通过邮箱验证（`EmailVerification.verified = 1`）；⑤ 本次提交的 `url` 非空，且该邮箱存在历史评论（`url` 非空且与本次提交的 `url` 不同，状态为 `status NOT IN ('rejected','deleted')`）。任一条不满足 → 什么都不做，评论照常落库。

### 3.2 流程

评论者提交评论（带新网址 `url=newUrl`），满足 3.1 后写一条待确认记录并异步发确认邮件（不阻塞评论提交，也不改任何历史评论）。邮件链接为 `GET {baseUrl}/api/link-sync/confirm?token=<token>&email=<email>`；校验通过后把该邮箱**所有**历史评论的 `url` 改为 `newUrl`（状态过滤同上），标记已确认，返回 HTML 结果页（与邮箱验证同款样式）。

- 同一邮箱**只保留一条有效待确认记录**：写入新记录时，把该邮箱既有的「未确认且未过期」记录一并作废，保证邮件里的旧链接立刻失效；
- **去重**：同一邮箱 + 同一 `newUrl` 已有未过期未确认记录时不重复发信；
- 确认页与邮箱验证页一样是纯 HTML 结果页（中文文案 + 成功/失败图标），不跳转前端。

**确认邮件（内置模板，不提供自定义模板）**，主题固定为 `确认更新您在 {siteName} 上的历史评论链接`，正文必须包含：

问候语（评论者昵称）；说明「您刚提交了一个新的个人网址，系统将把它同步到您以前的所有评论」；**旧网址 → 新网址** 与页面地址（文章标题/链接，若有）；确认链接（`<a href>` 按钮 + 明文 URL，`word-break: break-all`）；以及「此链接 24 小时内有效。如果您没有提交新网址，请忽略此邮件，您的历史评论不会被修改。」

### 3.3 新表 `LinkSyncRequest`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `email` | TEXT | NOT NULL | 归一化（`trim` + 小写）后的邮箱：**身份凭据** |
| `new_url` | TEXT | NOT NULL | 新网址（已过 `sanitizeUrl`，只可能是 http/https/mailto/相对路径） |
| `token` | TEXT | NOT NULL UNIQUE | 一次性确认令牌（随机生成） |
| `expires_at` | TEXT | NOT NULL | 过期时间（ISO 8601 UTC，**24 小时**） |
| `confirmed` | INTEGER | NOT NULL DEFAULT 0 | 是否已确认（0/1，单次使用） |
| `created_at` | TEXT | NOT NULL | 创建时间（ISO 8601 UTC） |

索引：`idx_lsr_email`（`email`）、`idx_lsr_token`（`token`）。新库由建表 DDL 直接建出；旧库由启动自迁移补表（`CREATE TABLE IF NOT EXISTS`）。

### 3.4 端点

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/link-sync/confirm?token=&email=` | 确认并执行批量更新；返回 HTML 结果页 |

结果页文案（三端一致）：

| 情形 | 结果 |
|---|---|
| 缺少 `token` 或 `email` | 失败：`缺少确认参数` |
| 查不到记录（token/email 不匹配） | 失败：`确认链接无效` |
| `confirmed = 1` | 成功：`该链接同步已完成` |
| 已过期 | 失败：`确认链接已过期，请重新提交评论以获取新的确认邮件` |
| 正常 | 成功：`链接同步完成！共 N 条历史评论的网址已更新` |

### 3.5 安全说明

- **邮箱是唯一身份凭据**：只有能收到该邮箱邮件的人才能确认，冒用邮箱提交新网址只能改到本次提交的那条评论，改不动历史评论；
- 令牌一次性（`confirmed` 置 1 后不可重放）、24 小时有效、不可猜测；端点不需要登录（邮件链接即凭据），不写认证记录、不落 IP；
- 批量更新只改 `url` 字段，不动 `content_html` / `content_text`；
- 更新后 `url != new_url` 的老评论才被写（幂等，重复确认不会产生额外写入）。
