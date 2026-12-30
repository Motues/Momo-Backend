# 评论点赞 / 排序 / 登录有效期（comment features）

本文件约定评论点赞、评论排序、管理员登录 token 有效期以及管理面板深色模式、界面语言的行为。
三端（Node / Go / Worker）的字段名、默认值、归一化、错误文案与错误优先级必须逐字一致。

---

## 1. 设置键

| 键 | 生效默认值 | 语义 |
|---|---|---|
| `admin_token_ttl_minutes` | `"60"` | 管理员登录 token 有效期（分钟），整数 **1–43200**（最长 30 天） |
| `comment_likes_enabled` | `"false"` | 评论点赞**总开关**，**fail-closed**：只有归一化后等于 `"true"` 才算开启 |
| `comment_sort_order` | `"oldest"` | 评论**默认排序**：`oldest`（最早在前）/ `newest`（最新在前）/ `hottest`（最热门）；未知值回落 `oldest` |
| `comment_sort_switchable` | `"true"` | 访客能否自行切换排序，**fail-open**：只有明确 `"false"` 才关闭 |
| `comment_sort_options` | `"newest,oldest"` | 前台**显示哪些排序方式**，逗号分隔、顺序即按钮顺序；允许 `newest` / `oldest` / `hottest` 的组合；未知值回落默认 |

两个开关的默认语义刻意相反：`comment_likes_enabled` 是新增功能，默认关闭（脏值/空值一律按关闭）；
`comment_sort_switchable` 是既有行为的放宽，默认开启（只有明确 `"false"` 才隐藏排序选择器）。

补充口径：

- `comment_sort_options` 只控制前台按钮展示（以及默认排序的可用性），**不限制**公开接口的 `sort` 参数，隐藏的排序仍可直接请求。
- 点赞关闭（`comment_likes_enabled != "true"`）时，读取路径**始终**把 `hottest` 从生效选项中移除；此时默认排序若为 `hottest`，回落到生效选项的第一个。
- `comment_sort_options` 的存储与下发顺序固定为 `newest → oldest → hottest`，与面板勾选顺序无关。
- 默认排序不要求写入时就命中选项；读取时不命中则回落第一个生效选项。

### 1.1 写入校验（`PUT /admin/settings` 与 `POST /admin/data/import/settings` 同一套）

| 键 | 规则 | 不满足时 |
|---|---|---|
| `comment_likes_enabled` | `trim` + 转小写后只能是 `""` / `"true"` / `"false"` | `400`，`comment_likes_enabled 只能是 true 或 false` |
| `comment_sort_switchable` | 同上 | `400`，`comment_sort_switchable 只能是 true 或 false` |
| `comment_sort_order` | `trim` + 转小写后只能是 `""` / `"oldest"` / `"newest"` / `"hottest"` | `400`，`comment_sort_order 只能是 newest、oldest 或 hottest` |
| `comment_sort_options` | `trim` + 转小写后按逗号拆分（忽略空 token）；每个 token 只能是 `newest` / `oldest` / `hottest`；允许空串 | `400`，`comment_sort_options 只能是 newest、oldest 或 hottest 的组合` |
| `admin_token_ttl_minutes` | **十进制整数**（`^\d+$`，无符号、无小数、无单位），且 **1–43200** | `400`，`admin_token_ttl_minutes 必须是 1-43200 之间的整数` |

- 任一键非法 → **整批拒绝、不落库**，`message` 为上面逐字文案；
- 两个开关、排序与排序选项允许空串（等价于未设置，读取时按默认值回落）；`admin_token_ttl_minutes` 不接受空串；
- `null` / `undefined`（导入文件里缺键）视为未提供，不参与校验；
- 校验顺序固定（点赞开关 → 切换开关 → 排序 → 排序选项 → TTL），多个键非法时错误信息稳定。

### 1.2 写入归一化（落库值）

| 键 | 落库值 |
|---|---|
| `comment_likes_enabled` / `comment_sort_switchable` | `trim` + 小写后的值（`""` / `"true"` / `"false"`） |
| `comment_sort_order` | `trim` + 小写后的值（`""` / `"oldest"` / `"newest"` / `"hottest"`） |
| `comment_sort_options` | 只保留合法值、去重后按固定显示顺序拼接（`"oldest, newest"` → `"newest,oldest"`；空串保持空串） |
| `admin_token_ttl_minutes` | 规范化十进制字符串（`"060"` / `" 60 "` → `"60"`） |

### 1.3 读取归一化（宽容，绝不因为脏值让接口 500）

```
likes_enabled     = (trim+小写(stored) === "true")  ? "true"  : "false"   # fail-closed
sort_switchable   = (trim+小写(stored) === "false") ? "false" : "true"    # fail-open
sort_order        = trim+小写 是 "newest" / "hottest" ? 该值 : "oldest"
sort_options      = 拆逗号 → 只留 newest/oldest/hottest → 去重 → 按 newest,oldest,hottest 排序
                    空串 → "newest,oldest"；点赞关闭时移除 hottest；过滤后为空 → "oldest"
effective_order   = sort_order 命中 sort_options ? sort_order : sort_options 的第一个
token_ttl_minutes = 纯十进制整数（允许一个负号）? 夹取到 1..43200 : 60    # 脏值回落 60，越界夹取
```

- TTL 的数字判定为 `^-?\d+$`：`""` / `"abc"` / `"1.5"` / `"+5"` / `"60m"` / 单个 `-` 都是脏值 → 60；
- 负数与超上限按越界整数处理：`-5` → 1，`999999` → 43200；超出安全整数/`int64` 范围的纯数字同样按超上限夹取，不回落 60。

### 1.4 设置分组

| 分组（`type=`） | 键 |
|---|---|
| `basic` | `comment_likes_enabled`、`comment_sort_order`、`comment_sort_switchable`、`comment_sort_options` |
| `account` | `admin_token_ttl_minutes` |

不新增分组。系统设置导出的 `defaults` 包含这 5 个键。

---

## 2. `GET /api/comments` 的排序与元信息

### 2.1 查询参数 `sort`

- `sort` ∈ `oldest` | `newest` | `hottest`（`trim` + 转小写后比较）；
- 缺省或非法值不报错，回落为生效默认排序（见 2.3）；
- `comment_sort_options` 只控制前台展示，不限制这个参数；
- 点赞关闭时 `hottest` 等价于 `newest`；
- 接口仍公开、无鉴权，受 **120 次 / 分钟 / IP** 限流（超出 `429`）。

### 2.2 排序规则（三端一致）

- **根评论**（`nested=true`）：`oldest` → `pub_date ASC, id ASC`；`newest` → `pub_date DESC, id DESC`；`hottest` → `likeCount DESC, pub_date DESC, id DESC`（同赞新在前）。
- **回复**（`nested=true`，逐层递归）：**永远** `pub_date ASC, id ASC`，不受根排序影响。
- **扁平模式**（`nested=false`）：整个列表按所选排序（`oldest` / `newest` / `hottest`）。
- **分页**作用于已排序结果的根评论（`nested`）或整表（`flat`），不会先分页再排序。
- 同赞评论顺序确定（`pub_date DESC, id DESC`）。

### 2.3 meta 四字段（`data` 顶层，始终存在）

| 字段 | 取值 | 说明 |
|---|---|---|
| `comment_likes_enabled` | `"true"` / `"false"` | 点赞生效值（fail-closed 归一化后） |
| `comment_sort_order` | `"oldest"` / `"newest"` / `"hottest"` | 生效默认排序（设置值不在前台选项内时回落第一项），**不是**本次请求的 `sort` |
| `comment_sort_switchable` | `"true"` / `"false"` | 访客能否自行切换排序（fail-open 归一化后） |
| `comment_sort_options` | `string[]` | 前台显示的排序方式，按显示顺序（默认 `["newest","oldest"]`；点赞关闭时不包含 `hottest`） |

### 2.4 `likeCount` / `liked` 下发条件

- 仅当 `comment_likes_enabled` 生效值为 `"true"` 时，每个评论对象（根评论与回复、`nested` 与 `flat` 两种模式）增加：
  - `likeCount`：`number`，无点赞为 `0`（不是 `null`、不是缺省）；
  - `liked`：`boolean`，**当前请求者本人**是否已赞（身份见第 3 节，与点赞接口同口径）。
- 点赞关闭时这两个字段**完全不下发**（不是 `0` / `false`），旧前端零影响。
- **博主赞计入点赞数**：评论带 `blogger_liked = 1` 时，`likeCount` 在 `CommentLike` 行数基础上额外 **+1**；该计数同时用于公开列表、管理端列表、点赞接口返回值与 `hottest` 排序。是否公开下发 `bloggerLiked` 标记仍由 `blogger_like_enabled` 控制。
- 管理端列表的 `likeCount` 始终下发，口径见第 5 节。

---

## 3. 点赞接口

公开、无鉴权：

- `POST   /api/comments/:id/like` —— 点赞
- `DELETE /api/comments/:id/like` —— 取消点赞

### 3.1 成功响应（HTTP 200）

| 方法 | `message` | `data` |
|---|---|---|
| `POST` | `Comment liked` | `{ "commentId": 12, "likeCount": 3, "liked": true }` |
| `DELETE` | `Comment unliked` | `{ "commentId": 12, "likeCount": 2, "liked": false }` |

- 成功响应始终带**最新**状态：`likeCount` 是执行写入/删除后的总数，`liked` 是本次动作的结果；
- 计数口径与列表一致，已计入 `blogger_liked = 1` 的额外 +1；
- **幂等**：重复 `like` / 重复 `unlike` 都返回 `200` 与最新状态，不报错、不产生重复行。

### 3.2 错误优先级与文案（三端逐字一致）

判定顺序固定为：**功能关闭 403 → id 非法 400 → 限流 429 → 评论不存在/未过审 404**。

| 优先级 | 情形 | HTTP | `message` |
|---|---|---|---|
| 1 | 点赞总开关关闭（`comment_likes_enabled != "true"`） | `403` | `Comment likes are disabled` |
| 2 | `id` 不是十进制正整数 | `400` | `Invalid comment id` |
| 3 | 超出限流（30 次 / 60 秒 / IP） | `429` | `Too many requests. Please slow down.` |
| 4 | 评论不存在，或 `status != 'approved'`（`pending` / `rejected` / `deleted` 一律视为不存在） | `404` | `Comment not found` |

- `id` 解析口径：`^\d+$`（十进制、无符号、无前导 `+` / `-`）且数值 `> 0`、不超过 `Number.MAX_SAFE_INTEGER`；`"01"` 合法（= 1），`"+1"` / `"-1"` / `"1.5"` / `"0"` / `"abc"` 一律 `400`；
- **限流检查排在存在性查询之前**：不存在的 id 同样消耗配额；
- 数据库写入/计数失败返回 `500`（Go 文案为 `Failed to update comment like`）。

### 3.3 身份与幂等

- 访客身份 = `visitor_hash = sha256_hex(原始客户端 IP 字符串)`（小写十六进制）；三端 IP 取值沿用既有 `getClientIP` / `GetClientIP` / `cf-connecting-ip`（Worker 缺省回落 `127.0.0.1`）。
- **只存哈希，不额外存明文 IP**。
- `(comment_id, visitor_hash)` 唯一索引保证每 IP 每评论一票；`unlike` 删除 0 行同样算成功。

### 3.4 限流

- **30 次 / 60 秒 / IP**（`POST` 与 `DELETE` 共用同一个桶）；
- 被限流拒绝的请求不计入新的窗口配额；
- 限流器为进程内内存实现：Node / Go 单进程；Worker 为单 isolate 内存窗口，跨 isolate 不共享计数（尽力而为）。

### 3.5 来源校验与 CORS

- 这两个写接口**不做** `allow_origin` 来源校验（只限流）；
- 三端 CORS 均允许 `DELETE` 方法，浏览器端可直接调用。

---

## 4. 数据库新增表 `CommentLike`

```sql
CREATE TABLE IF NOT EXISTS "CommentLike" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "comment_id" INTEGER NOT NULL,
  "visitor_hash" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cl_comment_visitor ON "CommentLike"("comment_id", "visitor_hash");
CREATE INDEX IF NOT EXISTS idx_cl_comment ON "CommentLike"("comment_id");
```

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `comment_id` | INTEGER | NOT NULL | 被点赞的评论 id |
| `visitor_hash` | TEXT | NOT NULL | 访客身份：`sha256_hex(原始客户端 IP 字符串)`，不存明文 IP |
| `created_at` | INTEGER | NOT NULL | 点赞时间（**Unix 毫秒整数**，与 `Comment.pub_date` 口径一致） |

索引：

| 索引名 | 字段 | 说明 |
|---|---|---|
| `idx_cl_comment_visitor` | `comment_id` + `visitor_hash`（**UNIQUE**） | 同一访客对同一评论只有一行：点赞幂等去重的落点 |
| `idx_cl_comment` | `comment_id` | 按评论聚合点赞数 |

迁移与建表：

- 新库由建表 DDL 直接建出（`IF NOT EXISTS`）；旧库由启动自迁移追加纯新增表迁移（Node / Go：`0008_comment_like`；Worker：`0009_comment_like`）；
- 迁移可重复执行，不会重复建表/建索引；
- **删除 / 拒绝评论不级联清理点赞行**：计数只对 `approved` 评论查询，残留行无副作用；评论重新通过审核后点赞数照旧恢复。

---

## 5. 管理端评论列表 `likeCount`

`GET /admin/comments/list` 的每条评论对象新增 `likeCount: number`：

- **无论点赞总开关是否开启都下发**，无点赞为 `0`；
- 同样计入博主赞：`blogger_liked = 1` 时额外 +1；
- `GET /admin/stats/users/comments`（用户详情里的评论列表）**不含** `likeCount`。

---

## 6. 管理员登录 token 有效期

- 登录时读取 `admin_token_ttl_minutes`，token TTL = 该分钟数；脏值回落 **60 分钟**，越界夹取到 **1–43200 分钟**；
- **不做滑动续期**：token 从签发时刻起固定有效，登录响应**不新增字段**；
- 登出（`POST /admin/logout`）与修改密码（`PUT /admin/password`）仍会立即吊销已签发的 token。

---

## 7. 前端评论组件

### 7.1 输入校验

主表单与回复表单共用同一套规则，校验返回错误码、由调用方映射文案：

- 提交前对所有字段 `trim`（不报错）；提交 payload 与写入 localStorage 的用户信息都用 trim 后的值；
- `author`：必填，UTF-16 长度 ≤ 100；缺失 `nameRequired`，超长 `nameTooLong`；
- `email`：必填，匹配 `/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`，长度 ≤ 254；`invalidEmail` / `emailTooLong` / `emailRequired`；
- `url`：可空；非空时匹配 `/^https?:\/\/\S+$/i` 且长度 ≤ 500，**不自动补协议**；`invalidUrl` / `urlTooLong`；
- `content`：trim 后必填，沿用 2000 字符 / 1000 单词上限；`contentRequired` / `contentTooLong`。

交互：

- `blur` 校验该字段、`input` 清除该字段错误；提交时校验全部字段，不合法则不提交并聚焦第一个非法字段（顺序 `author → email → url → content`）；
- 错误提示只保留在评论内容输入区下方一条（`role="alert"`），文案取 `author → email → url → content` 中第一个非空错误码；
- 昵称 / 邮箱 / 网站输入框非法时只变红边框并带 `aria-invalid="true"`，不再各自渲染文案；
- 正文超限在输入过程中实时显示，回到限制内自动消失；
- 不使用 `alert()` 做字段格式提示；提交级错误（网络 / 后端拒绝）保持现有 `notify()`。

### 7.2 点赞 UI

- `comment_likes_enabled === 'true'` 时在操作行渲染点赞按钮：心形图标 + 计数（`likeCount > 0` 时显示）；
- 点击时本地乐观更新 `liked` / `likeCount`，调用 `POST` / `DELETE {apiUrl}/api/comments/{id}/like`；成功后采用服务端返回的 `likeCount` / `liked`，失败（含非 200、429）回滚并提示失败（`likeFailed`）；
- 请求期间按钮禁用，防止连点。

### 7.3 排序 UI

- 读取 meta 的 `comment_sort_options`、`comment_sort_order` 与 `comment_sort_switchable`；
- `sortOrder` 初始取 localStorage 记忆（key `momo_comment_sort`，值只能是当前选项之一），无记忆或记忆失效时用设置默认值；
- 请求 URL 追加 `&sort=${sortOrder}`；
- 仅在 `comment_sort_switchable === 'true'` **且**选项数量 ≥ 2 时，在评论计数标题行右侧渲染排序切换器，按 meta 数组顺序渲染文本按钮（默认“最新”|“最早”，含最热门时为“最新”|“最早”|“最热门”），选中项用 `aria-pressed` 标记；
- 点击切换时重置 `page = 1`、`hasMore` 并重新加载首页，同时写入 localStorage。

---

## 8. 管理面板

### 8.1 深色模式

- 主题偏好保存在 `localStorage.momo_dashboard_theme`，取值 `light` / `dark` / `system`，默认 `system`；
- 顶栏与登录页提供深浅模式切换按钮（`light` / `dark` 二态切换）；`system` 时跟随系统 prefers-color-scheme；
- 邮件预览 iframe 内容保持浅色，不跟随主题。

### 8.2 设置项与评论列表

- 「基本设置」页提供「点赞与标记」「评论排序」「关闭评论」区块：「点赞与标记」集中点赞开关 `comment_likes_enabled` 与置顶 / 精选 / 博主赞开关 `comment_pin_enabled` / `comment_featured_enabled` / `blogger_like_enabled`；「评论排序」配置默认排序 `comment_sort_order`、允许访客切换 `comment_sort_switchable`、前台显示哪些排序方式 `comment_sort_options`（三个复选项，顺序固定为最新 → 最早 → 最热门，至少保留一项；点赞关闭时「最热门」不可选且自动取消，默认排序下拉只列已选项）；「关闭评论」集中自动关闭天数 `comment_close_after_days` 与按文章手动关闭列表。读取走 `GET /admin/settings?type=basic`，保存走 `PUT /admin/settings`；
- 「账户安全」页新增「登录有效期（分钟）」数字输入（1–43200，默认 60），读取 `type=account`，保存时只提交 `admin_token_ttl_minutes`；
- 管理端评论列表新增「点赞数」列（桌面表格 + 移动端卡片），数据来自 `GET /admin/comments/list` 的 `likeCount`（脏值按 `0` 展示）。

### 8.3 界面语言

- 管理面板提供简体中文（`zh-CN`，默认）与英文（`en-US`，全量翻译）两套界面文案；缺失的文案键回退 `zh-CN`；
- 顶栏与登录页提供语言切换按钮，偏好保存在 `localStorage.momo_dashboard_locale`，支持跨标签页同步；
- 语言切换只影响管理面板文案，不改变 API 错误文案、默认邮件模板与评论组件语言。

---

## 9. 示例：从设置到前台表现

```text
# 后台保存
PUT /admin/settings
{ "comment_likes_enabled": "TRUE", "comment_sort_order": "newest", "comment_sort_switchable": "false",
  "comment_sort_options": "hottest, newest" }

# 落库值（归一化后）
comment_likes_enabled   = "true"
comment_sort_order      = "newest"
comment_sort_switchable = "false"
comment_sort_options    = "newest,hottest"

# 访客请求
GET /api/comments?post_slug=/posts/hello&nested=true&sort=oldest

# 生效排序：本次请求的 sort=oldest；meta 里的 comment_sort_order 仍是生效默认值 "newest"
{
  "code": 200,
  "message": "Comments fetched successfully",
  "data": {
    "comments": [{ "id": 12, "author": "张三", "likeCount": 3, "liked": false, "replies": [] }],
    "pagination": { "page": 1, "limit": 20, "totalPage": 1 },
    "comment_likes_enabled": "true",
    "comment_sort_order": "newest",
    "comment_sort_switchable": "false",
    "comment_sort_options": ["newest", "hottest"]
  }
}

# 点赞
POST /api/comments/12/like
→ { "code": 200, "message": "Comment liked", "data": { "commentId": 12, "likeCount": 4, "liked": true } }
```
