# 评论点赞 / 排序 / 登录有效期（comment features）

本文件是**评论点赞、评论排序、管理员登录 token 有效期**以及配套的前端交互与面板深色模式的
**唯一事实来源**。三端（Node / Go / Worker）的字段名、默认值、归一化、错误文案与错误优先级必须逐字一致；
前端与面板只消费这里定义的接口契约。

涉及的范围：

1. 五个设置键（`admin_token_ttl_minutes` / `comment_likes_enabled` / `comment_sort_order` /
   `comment_sort_switchable` / `comment_sort_options`）的默认值、语义与写入校验；
2. `GET /api/comments` 新增 `sort` 参数、三端一致的排序规则、4 个 meta 字段与评论对象的
   `likeCount` / `liked`；
3. 新增公开接口 `POST` / `DELETE /api/comments/:id/like`；
4. 新增数据库表 `CommentLike`；
5. 管理端评论列表的 `likeCount`；
6. 管理员登录 token 有效期由设置项决定（默认 60 分钟）；
7. 前端评论组件的输入校验、点赞 UI 与排序 UI；
8. 管理面板的深色模式与新增设置项 / 点赞数列。

设置项的**生效默认值**同时被 `doc/vectors/settings-export-v1.json` 钉住（系统设置导出共 **55** 个键），
本文件的默认值必须与向量文件、三端实现保持一致。

---

## 1. 设置键

| 键 | 生效默认值 | 语义 |
|---|---|---|
| `admin_token_ttl_minutes` | `"60"` | 管理员登录 token 有效期（分钟），整数 **1–43200**（最长 30 天） |
| `comment_likes_enabled` | `"false"` | 评论点赞**总开关**，**fail-closed**：只有归一化后等于 `"true"` 才算开启 |
| `comment_sort_order` | `"oldest"` | 评论**默认排序**：`oldest`（最早在前）/ `newest`（最新在前）/ `hottest`（最热门）；未知值回落 `oldest` |
| `comment_sort_switchable` | `"true"` | 访客能否自行切换排序，**fail-open**：只有明确 `"false"` 才关闭 |
| `comment_sort_options` | `"newest,oldest"` | 前台**显示哪些排序方式**，逗号分隔、顺序即按钮顺序；允许 `newest` / `oldest` / `hottest` 的组合；未知值回落默认 |

两个开关的**默认语义刻意相反**，不要“统一”：

- `comment_likes_enabled` 是新增功能，默认**关闭**（fail-closed）——脏值/空值/大小写变体一律按关闭处理，
  避免因为库里一个脏值把点赞接口意外打开；
- `comment_sort_switchable` 是既有行为的放宽，默认**开启**（fail-open）——只有明确写入 `"false"` 才隐藏
  前台的排序选择器，否则老库升级上来不会突然少一个功能。

补充口径：

- `comment_sort_options` **只控制前台按钮展示**（以及默认排序的可用性），不限制公开接口的 `sort`
  参数——与 `comment_sort_switchable` 只控制 UI 的既有口径一致。隐藏的排序仍可被直接请求。
- `hottest` 依赖点赞计数：`comment_likes_enabled != "true"` 时，读取路径**始终**把它从生效选项中移除，
  即使设置里写了它；此时默认排序若为 `hottest`，会回落到生效选项的第一个。
- `comment_sort_options` 的存储与下发顺序固定为 `newest → oldest → hottest`（与历史「最新在左、
  最早在右」的 UI 一致），与面板勾选顺序无关。
- 默认排序不要求写入时就命中选项（跨键校验会增加 API 复杂度）；读取时若不命中，回落第一个生效选项。

### 1.1 写入校验（`PUT /admin/settings` 与 `POST /admin/data/import/settings` 同一套）

| 键 | 规则 | 不满足时 |
|---|---|---|
| `comment_likes_enabled` | `trim` + 转小写后只能是 `""` / `"true"` / `"false"` | `400`，`comment_likes_enabled 只能是 true 或 false` |
| `comment_sort_switchable` | 同上 | `400`，`comment_sort_switchable 只能是 true 或 false` |
| `comment_sort_order` | `trim` + 转小写后只能是 `""` / `"oldest"` / `"newest"` / `"hottest"` | `400`，`comment_sort_order 只能是 newest、oldest 或 hottest` |
| `comment_sort_options` | `trim` + 转小写后按逗号拆分（忽略空 token）；每个 token 只能是 `newest` / `oldest` / `hottest`；允许空串 | `400`，`comment_sort_options 只能是 newest、oldest 或 hottest 的组合` |
| `admin_token_ttl_minutes` | **十进制整数**（`^\d+$`，无符号、无小数、无单位），且 **1–43200** | `400`，`admin_token_ttl_minutes 必须是 1-43200 之间的整数` |

- 任一键非法 → **整批拒绝、不落库**，`message` 为上面逐字文案（三端一致）；
- 两个开关、排序与排序选项**允许空串**（`""` 等价于「清空/未设置」，读取时按默认值回落）；
  `admin_token_ttl_minutes` **不接受空串**（`""` 返回 `400`，因为 0 分钟没有意义）；
- `null` / `undefined`（导入文件里缺键）视为「未提供」，不参与校验；
- 校验顺序固定（点赞开关 → 切换开关 → 排序 → 排序选项 → TTL），同一次请求里多个键非法时错误信息稳定，
  不依赖 JSON / map 的迭代顺序。

### 1.2 写入归一化（落库值）

| 键 | 落库值 |
|---|---|
| `comment_likes_enabled` / `comment_sort_switchable` | `trim` + 小写后的值（`""` / `"true"` / `"false"`） |
| `comment_sort_order` | `trim` + 小写后的值（`""` / `"oldest"` / `"newest"` / `"hottest"`） |
| `comment_sort_options` | 只保留合法值、去重后按固定显示顺序拼接（`"oldest, newest"` → `"newest,oldest"`；空串保持空串） |
| `admin_token_ttl_minutes` | 规范化十进制字符串（`"060"` / `" 60 "` → `"60"`），与 JS 的 `String(Number(...))` 一致 |

> 写入前一定先过 1.1 的校验，因此合法值归一化后不会改变语义；非法值根本到不了落库这一步。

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

- TTL 的「数字」判定是 `^-?\d+$`：`""` / `"abc"` / `"1.5"` / `"+5"` / `"60m"` / 单个 `-` 都是**脏值** → 60；
- 负数与超上限的大数按**越界整数**处理：`-5` → 1，`999999` → 43200；
  纯数字但超出安全整数/`int64` 范围的超大数同样按「超上限」夹取（而不是回落 60）。

### 1.4 分组与注册点

| 分组（`type=`） | 新增键 |
|---|---|
| `basic` | `comment_likes_enabled`、`comment_sort_order`、`comment_sort_switchable`、`comment_sort_options` |
| `account` | `admin_token_ttl_minutes` |

**不新增分组**（避免面板路由与旧面板兼容成本）。每个后端必须同步以下注册点，缺一不可：

| 注册点 | Node | Go | Worker |
|---|---|---|---|
| 管理设置白名单 | `api/admin/settings.ts` `ALLOWED_SETTINGS` | `utils.IsAllowedSetting` / `AllowedSettingKeys()` | `api/admin/settings.ts` `ALLOWED_SETTINGS` |
| 分组 | `SETTINGS_GROUPS.basic/account` | `GetSettings` 的 `settingsGroups` | `SETTINGS_GROUPS.basic/account` |
| 写入校验 + 归一化 | `utils/comment/commentFeatures.ts` | `pkg/utils/comment/comment_settings.go` | `utils/comment/commentFeatures.ts` |
| 设置导入白名单 | `api/admin/dataImport.ts` | `admin.go` `ImportSettings` allowList | `api/admin/dataImport.ts` |
| 导出默认值 | `utils/settings/settingsExport.ts` | `pkg/utils/settings/settings_export.go` | `utils/settings/settingsExport.ts` |

此外 Go 侧的 `settings_whitelist_test.go` 维护一份「可写设置键」规范清单，新增键必须同时进清单；
`doc/vectors/settings-export-v1.json` 的 `defaults` 同步加入这 5 个键后，导出快照共 **55** 个键。

---

## 2. `GET /api/comments` 的排序与元信息

### 2.1 查询参数 `sort`

- `sort` ∈ `oldest` | `newest` | `hottest`（`trim` + 转小写后比较）；
- **缺省或非法值不报错**，回落为生效默认排序（见 2.3）；
- `comment_sort_options` 只控制前台展示，**不限制**这个参数：未展示的排序仍可直接请求；
- 点赞关闭时 `hottest` 没有计数可用，等价于 `newest`（不影响其他排序）；
- 该接口仍然是公开、无鉴权，且仍受既有 **120 次 / 分钟 / IP** 限流（超出 `429`）。

### 2.2 排序规则（三端完全一致）

- **根评论**（`nested=true`）：
  - `oldest` → `pub_date ASC, id ASC`；
  - `newest` → `pub_date DESC, id DESC`；
  - `hottest` → `likeCount DESC, pub_date DESC, id DESC`（点赞数相同时新在前）。
- **回复**（`nested=true`，逐层递归）：**永远** `pub_date ASC, id ASC`，不受根排序影响
  —— 楼中楼必须保持对话顺序；排序只作用于根评论。
- **扁平模式**（`nested=false`）：整个列表按所选排序（`oldest` / `newest` / `hottest`）。
- **分页**作用于**已排序**结果的根评论（`nested`）或整表（`flat`），不会先分页再排序。
- 实现上三端都先按 `pub_date ASC, id ASC` 得到确定顺序，`newest` 等价于该顺序的完全反转；
  `hottest` 在分页前对全量评论做一次点赞聚合，因此同赞评论的顺序也是确定的（`pub_date DESC, id DESC`）。
- **性能**：`hottest` 只在点赞开启且本次请求确实用到时额外做一次全量点赞聚合
  （Worker 受 D1 参数上限影响按 50 个 id 分批，仍是聚合查询而不是 N+1）；普通排序路径不变。

### 2.3 meta 四字段（`data` 顶层，始终存在）

| 字段 | 取值 | 说明 |
|---|---|---|
| `comment_likes_enabled` | `"true"` / `"false"` | 点赞**生效值**（fail-closed 归一化后） |
| `comment_sort_order` | `"oldest"` / `"newest"` / `"hottest"` | **生效默认排序**（设置值不在前台选项内时回落第一项），注意**不是**本次请求的 `sort` |
| `comment_sort_switchable` | `"true"` / `"false"` | 访客能否自行切换排序（fail-open 归一化后） |
| `comment_sort_options` | `string[]` | 前台显示的排序方式，按显示顺序（默认 `["newest","oldest"]`；点赞关闭时不包含 `hottest`） |

### 2.4 `likeCount` / `liked` 下发条件

- **仅当** `comment_likes_enabled` 生效值为 `"true"` 时，每个评论对象（根评论与回复、`nested` 与
  `flat` 两种模式）增加：
  - `likeCount`：`number`，无点赞为 `0`（不是 `null`、不是缺省）；
  - `liked`：`boolean`，**当前请求者本人**是否已赞（身份见第 3 节，与点赞接口同口径）。
- 点赞**关闭时这两个字段完全不下发**（不是下发 `0` / `false`），旧前端零影响。
- **禁止 N+1**：对本次响应实际返回的评论 id 集合，做**一次聚合查询**取计数 + **一次查询**取本人已赞 id；
  `nested` 模式在分页切片**之后**再递归收集 id。
- `nested=true` 时回复对象同样带这两个字段（递归逐层）。
- **博主赞计入点赞数**：评论带 `blogger_liked = 1`（管理员/博主标记过赞）时，`likeCount` 在
  `CommentLike` 行数基础上额外 **+1**（按一票计）；该计数同时用于公开列表、管理端列表、
  点赞接口返回值与 `hottest` 最热门排序。是否公开下发 `bloggerLiked` 标记仍由
  `blogger_like_enabled` 控制，计数 +1 只看数据库标记是否存在。
- 管理端列表的 `likeCount` 口径不同：**始终下发**，见第 5 节。

---

## 3. 点赞接口

公开、无鉴权：

- `POST   /api/comments/:id/like` —— 点赞
- `DELETE /api/comments/:id/like` —— 取消点赞

### 3.1 成功响应（HTTP 200）

`POST`：

```json
{
  "code": 200,
  "message": "Comment liked",
  "data": {
    "commentId": 12,
    "likeCount": 3,
    "liked": true
  }
}
```

`DELETE`：

```json
{
  "code": 200,
  "message": "Comment unliked",
  "data": {
    "commentId": 12,
    "likeCount": 2,
    "liked": false
  }
}
```

- 成功响应始终带**最新**状态：`likeCount` 是执行写入/删除后的总数，`liked` 是本次动作的结果；
- 计数口径与列表一致：`likeCount` 已计入 `blogger_liked = 1` 的额外 +1；
- **幂等**：重复 `like` / 重复 `unlike` 都返回 `200` 与最新状态，不报错、不产生重复行。

### 3.2 错误优先级与文案（三端逐字一致）

判定顺序**固定**为：**功能关闭 403 → id 非法 400 → 限流 429 → 评论不存在/未过审 404**。

| 优先级 | 情形 | HTTP | `message` |
|---|---|---|---|
| 1 | 点赞总开关关闭（`comment_likes_enabled != "true"`） | `403` | `Comment likes are disabled` |
| 2 | `id` 不是十进制正整数 | `400` | `Invalid comment id` |
| 3 | 超出限流（30 次 / 60 秒 / IP） | `429` | `Too many requests. Please slow down.` |
| 4 | 评论不存在，或 `status != 'approved'`（`pending` / `rejected` / `deleted` 一律视为不存在） | `404` | `Comment not found` |

- `id` 解析口径：`^\d+$`（十进制、无符号、无前导 `+` / `-`）且数值 `> 0`、不超过
  `Number.MAX_SAFE_INTEGER`；因此 `"01"` 合法（= 1），`"+1"` / `"-1"` / `"1.5"` / `"0"` / `"abc"` 一律 `400`；
- **限流检查排在存在性查询之前**：不存在的 id 同样消耗配额，避免被拿来无成本探测评论是否存在；
- 数据库写入/计数失败属于未预期错误，返回 `500`（Go 的文案为 `Failed to update comment like`）。

### 3.3 身份与幂等

- 访客身份 = `visitor_hash = sha256_hex(原始客户端 IP 字符串)`（小写十六进制）；
  三端 IP 取值沿用既有 `getClientIP` / `GetClientIP` / `cf-connecting-ip`（Worker 缺省回落 `127.0.0.1`）。
- **只存哈希，不额外存明文 IP**：点赞表不应该成为又一份可关联的 IP 资产。
- `(comment_id, visitor_hash)` 唯一索引是幂等的落点：`INSERT OR IGNORE`（Node / Go）/ 
  `INSERT ... ON CONFLICT(comment_id, visitor_hash) DO NOTHING`（Worker）；
  `unlike` 删除 0 行同样算成功。
- 每 IP 一票：同一访客对同一评论最多一行。

### 3.4 限流

- **30 次 / 60 秒 / IP**（`POST` 与 `DELETE` 共用同一个桶）；
- 限流 key 形如 `comments:like:<ip>`，与公开评论列表的 `comments:get:<ip>` 互不影响；
- 被限流拒绝的请求不计入新的窗口配额（不会自我延长封禁）；
- 限流器是进程内内存实现（与公开列表 / 登录同一套）：Node / Go 为单进程，
  Worker 为单 isolate 内存窗口，因此 Worker 上是**尽力而为**（跨 isolate 不共享计数）。

### 3.5 来源校验与 CORS

- 这两个写接口**不做** `allow_origin` 来源校验（只限流）：点赞是低价值写操作，
  且不触发发信/落敏感数据，因此没有沿用「提交评论」的 `Origin` / `Referer` / `post_url` 三处校验；
- 三端 CORS 均已允许 `DELETE` 方法（Node Hono 默认；Go 的 `Access-Control-Allow-Methods` 含 `DELETE`；
  Worker 的 `customCors` 允许），浏览器端可直接调用。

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

字段口径：

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 自增 ID |
| `comment_id` | INTEGER | NOT NULL | 被点赞的评论 id |
| `visitor_hash` | TEXT | NOT NULL | 访客身份：`sha256_hex(原始客户端 IP 字符串)`，不存明文 IP |
| `created_at` | INTEGER | NOT NULL | 点赞时间（**Unix 毫秒整数**，与 `Comment.pub_date` 口径一致） |

### 索引

| 索引名 | 字段 | 说明 |
|---|---|---|
| `idx_cl_comment_visitor` | `comment_id` + `visitor_hash`（**UNIQUE**） | 同一访客对同一评论只有一行：点赞幂等去重的落点 |
| `idx_cl_comment` | `comment_id` | 按评论聚合点赞数（列表接口一次 `GROUP BY` 查询） |

### 迁移与建表

- 新库由各端建表 DDL 直接建出（`IF NOT EXISTS`）；旧库由启动自迁移追加纯新增表迁移：
  - Node：`0008_comment_like`（`nodejs/src/orm/migrations.ts`）
  - Go：`0008_comment_like`（`go/internal/repository/sqlite/migrate.go`）
  - Worker：`0009_comment_like`（`worker/src/db/migrations.ts`）
- 迁移可重复执行（`IF NOT EXISTS`），不会重复建表/建索引。

### 其他口径

- **删除 / 拒绝评论不级联清理点赞行**：计数只对 `approved` 评论查询，残留行没有副作用；
  评论重新通过审核后点赞数照旧恢复。
- 列表接口的批量读取：一次 `GROUP BY comment_id` 聚合 + 一次 `visitor_hash + comment_id IN (...)`
  查询（Worker 受 D1 绑定参数数量限制，按 50 个 id 分批；每批仍是一条查询，不是 N+1）。
- 三端实现位置：

| 端 | 数据访问 | 表结构 |
|---|---|---|
| Node.js | `nodejs/src/orm/commentService.ts` | `nodejs/src/orm/schema.ts` + `migrations.ts` |
| Go | `go/internal/repository/sqlite/comment_like.go` | `migrate.go` + `go/internal/model/comment_like.go` |
| Worker | `worker/src/utils/comment/commentLike.ts` | `worker/schemas/comment.sql` + `db/migrations.ts` |

---

## 5. 管理端评论列表 `likeCount`

`GET /admin/comments/list` 的每条评论对象新增 `likeCount: number`：

- **无论点赞总开关是否开启都下发**（管理面板需要看到真实点赞数据），无点赞为 `0`；
- 同样计入博主赞：评论 `blogger_liked = 1` 时 `likeCount` 额外 +1（见第 2.4 节）；
- 只对**当页**评论 id 做一次聚合查询（禁止 N+1）；
- 聚合查询失败属于非预期错误：Go 在管理端 / 公开列表都会按 `0`（及未赞）处理并写服务端日志；
  Node / Worker 交给全局错误处理（点赞数只是展示字段，不应作为业务判断依据）；
- `GET /admin/stats/users/comments`（用户详情里的评论列表）**不含** `likeCount`：
  该字段只在 `/admin/comments/list` 下发，三端保持一致。

---

## 6. 管理员登录 token 有效期

- 登录时读取设置项 `admin_token_ttl_minutes`，token TTL = 该分钟数；
- 读取口径见 1.3：脏值回落 **60 分钟**，越界夹取到 **1–43200 分钟**；
- 三端实现：
  - Node：`generateTempKey(ttlMs)`（缺省参数为 `DEFAULT_ADMIN_TOKEN_TTL_MS` = 60 分钟），
    登录时传 `ttlMinutes * 60 * 1000`；
  - Go：`GenerateTempKey(name string, ttl ...time.Duration)`（缺省 60 分钟，保持旧调用可用），
    登录时传 `time.Duration(ttlMinutes) * time.Minute`；
  - Worker：`KV.put(..., { expirationTtl: ttlMinutes * 60 })`（单位秒，最小 1 分钟 = 60 秒，满足 KV 限制）。
- **不做滑动续期**：token 从签发时刻起固定有效，登录响应**不新增字段**；
- 登出（`POST /admin/logout`）与修改密码（`PUT /admin/password`）仍会立即吊销已签发的 token，语义不变；
- 历史实现硬编码 20 分钟，现已改为「默认 60 分钟、后台可配」。

---

## 7. 前端评论组件（`frontend/`）

### 7.1 输入校验

新增 `frontend/src/utils/validate.ts`，**返回错误码而不是文案**（调用方用 `t('comments.' + code)` 映射），
主表单与回复表单共用同一套规则：

- 提交前对所有字段 `trim`：`trim` 属于自动修正，**不报错**；提交 payload 与写入 localStorage 的
  用户信息都用 trim 后的值；
- `author`：必填；UTF-16 长度 ≤ 100 → 错误码 `nameTooLong`；
- `email`：必填；匹配 `/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`；长度 ≤ 254 → `invalidEmail` / `emailTooLong`；
- `url`：可空；非空时须匹配 `/^https?:\/\/\S+$/i` 且长度 ≤ 500 → `invalidUrl` / `urlTooLong`
  （**不自动补协议**；提示文案要求以 `http://` 或 `https://` 开头）；
- `content`：trim 后必填；沿用 2000 字符 / 1000 单词上限（错误码 `contentTooLong`）；
- 必填缺失按字段区分错误码：`nameRequired` / `emailRequired` / `contentRequired`（面板/调用方 `notify`
  用的 `fillRequired` 只作为「绕过表单直接调用」的兜底文案，不参与字段级校验）。

交互：

- 两个 `<form>` 加 `novalidate`（接管浏览器原生气泡），保留 `type=email` / `type=url` 以便移动端键盘；
- `blur` 校验该字段、`input` 清除该字段错误；提交时校验全部字段，不合法则**不提交**、
  聚焦第一个非法字段（顺序 `author → email → url → content`）；
- **错误提示只保留在评论内容输入区下方一条**（主表单 `#comment-form-error`、回复表单
  `#reply-form-error-{id}`，`role="alert"`）：文案取 `author → email → url → content` 中
  **第一个非空错误码**，覆盖所有字段的非法原因；原先重复的「内容超出限制」提示并入这一条；
- 昵称 / 邮箱 / 网站三个输入框非法时**只变红边框**（`border-red-500`）并带 `aria-invalid="true"`，
  不再各自渲染文案；所有非法输入（含 textarea）的 `aria-describedby` 统一指向上面那条提示的 id；
- 正文超限在**输入过程中**即实时显示（位置仍是内容输入区下方那一条，其他字段错误优先展示），
  回到限制内自动消失；
- 不再用 `alert()` 做字段格式提示；提交级错误（网络 / 后端拒绝）保持现有 `notify()`。

新增 i18n 键（`key.ts` + `zh-cn.ts` + `en.ts` + `tests/i18n.test.js` 的 `CONTRACT_KEYS`）：
`invalidEmail`、`emailTooLong`、`nameTooLong`、`invalidUrl`、`urlTooLong`、`nameRequired`、
`emailRequired`、`contentRequired`、`like`、`liked`、`likeFailed`、`sortLabel`、`sortNewest`（文案「最新」）、
`sortOldest`（文案「最早」）。

### 7.2 点赞 UI

- `loadComments` 解析 meta `comment_likes_enabled`（`=== 'true'`），作为 `likesEnabled` 递归传给
  `CommentItem`；
- 仅开启时在操作行（「回复」按钮旁）渲染点赞按钮：心形图标 + 计数（`likeCount > 0` 时显示）；
- 点击：本地**乐观更新** `liked` / `likeCount`，调用 `POST` / `DELETE {apiUrl}/api/comments/{id}/like`；
  成功后采用服务端返回的 `likeCount` / `liked`；失败（含非 200、429）回滚并
  `notify(t('comments.likeFailed'))`；
- 请求期间按钮 `disabled`，防止连点；
- 列表用 keyed `{#each comments as c (c.id)}`，避免刷新时点赞本地态错位。

### 7.3 排序 UI

- meta 解析 `comment_sort_options`（数组，前台显示的排序方式，默认 `['newest','oldest']`）、
  `comment_sort_order`（生效默认排序）与 `comment_sort_switchable`；
- `sortOrder` 初始取 localStorage 记忆（key `momo_comment_sort`，值只能是当前选项之一），
  无记忆或记忆已不在选项中时用设置默认值；
- 请求 URL 追加 `&sort=${sortOrder}`；
- 仅在 `comment_sort_switchable === 'true'` **且**选项数量 ≥ 2 时，在评论计数标题行右侧渲染排序切换器：
  `role="group"` 容器（`data-test="comment-sort"`，`aria-label={t('comments.sortLabel')}`）内按
  meta 数组顺序渲染文本按钮（默认「最新」|「最早」，加入最热门后为「最新」|「最早」|「最热门」），
  中间用 `|` 竖线分隔（颜色取 `--button-border-color` token，不写死）；
- 按钮文案：`sortNewest` / `sortOldest` / `sortHottest`（最热门），i18n 中英各一份；
- 选中项的按钮用 `--link-color` + `font-semibold` 突出显示，未选中用 `--text-color-70`（灰色）；
  两者都有 `transition-colors` 且 hover 变为 `--link-color`；按钮用 `aria-pressed` 标记当前选中项；
- 点击切换时重置 `page = 1`、`hasMore` 并重新加载首页，同时写入 localStorage；
- 样式只用现有 `--momo-*` token 与内联 Tailwind 工具类，不新增 CSS 变量。

### 7.4 测试

- 新增 `frontend/tests/validate.test.js`（各错误码 / trim 行为）；
- `comments.test.js` / `comment-item.test.js` 中原断言 `alert` 文案的用例改为断言
  「非法字段红边框 + 内容输入区下方统一错误提示」；排序用例改为点击「最新 / 最早」按钮并断言
  `aria-pressed`、选中/未选中样式类、localStorage 与请求 `sort` 参数；
- `i18n.test.js` 的 `CONTRACT_KEYS` 同步新增键。

---

## 8. 管理面板（`dashboard/`）

### 8.1 深色模式

深色模式通过**全局 CSS 覆盖映射**实现，**不改各视图组件里的浅色工具类名**：

- `dashboard/src/style.css` 末尾（不在 `@layer` 内，确保覆盖 Tailwind utilities 层）新增
  「深色模式：调色板覆盖」区段，用 `[data-theme="dark"] .<转义类名>` 覆盖源码中实际出现的颜色工具类
  （含 `hover:` / `focus:` / `active:` / `disabled:` / `peer-checked:` / `group-hover:` / `divide-*` /
  `ring-*` / `placeholder:*` / `bg-white\/80` 等变体与透明度写法）；
- 映射原则：采用**纯中性灰阶**（不偏蓝）——白/浅底 → `#1c1c1c` / `#121212` / `#333333` 层级；
  文字 → `#f5f5f5` / `#d4d4d4` / `#a3a3a3`；边框 → `#333333`；`body` 底色 `#0a0a0a`；
  强调色浅底 → 深色低透明度，文字提到 400/300 档、边框用 700/800 档（强调色本身保持原色相）；
- **分隔线必须按 Tailwind v4 的选择器形态覆盖**：`divide-y` 在 v4 里是
  `:where(.divide-y > :not(:last-child))` 给「除最后一个之外」的子元素加下边框，因此深色覆盖要写成
  `[data-theme="dark"] .divide-gray-100 > :not(:last-child) { border-color: … }`；
  写成 v3 的 `> :not([hidden]) ~ :not([hidden])` 不会命中，列表行的下边框会在深色下残留浅色（近乎白色）；
- `html { color-scheme: light }`、`[data-theme="dark"] { color-scheme: dark }`；
- `dashboard/index.html` 在样式表之前、`<div id="app">` 之前内联一段极简脚本：
  读 `localStorage.momo_dashboard_theme`（`light|dark|system`）计算有效主题并落
  `document.documentElement.dataset.theme`，避免首帧闪白；默认 `system`；
- 新增 `dashboard/src/utils/theme.js`：`THEME_STORAGE_KEY = 'momo_dashboard_theme'`、
  `resolveTheme` / `applyTheme` / `getThemePreference` / `setThemePreference` / `initTheme` /
  `prefersDarkScheme` / `getResolvedTheme`（`initTheme` 幂等，`system` 时监听
  `matchMedia('(prefers-color-scheme: dark)')`，仅在偏好仍是 `system` 时跟随；每次应用主题广播
  `momo-theme-change` 事件，供顶栏图标同步）；
- `dashboard/src/main.js` 挂载前调用 `initTheme()`；
- `AdminLayout.vue` 顶栏右侧新增主题切换按钮（`fa-moon` / `fa-sun`，`aria-label` + `title`，
  只在 `light` / `dark` 间二态切换；`system` 偏好由 `theme.js` 保留）；
- 图表：`style.css` 定义 `--chart-*` 变量（网格、坐标轴、标签、折线、点边框、hover 线、空态、
  tooltip 背景/文字、`--chart-series-1..5`），`components/charts/*.vue`、`views/Stats.vue`、
  `views/VerifyRecords.vue` 把写死颜色改为 `var(--...)`；
- `utils/toast.js` 的内联 hex 改为样式类（`style.css` 增加 `.momo-toast` 及成功/失败/信息变体与深色覆盖），
  对外 API 与文案不变；`views/Login.vue` 的 hex/任意值改为 `--login-*` 变量（浅/深两套），
  并新增右上角深浅模式切换按钮（与顶栏同一套 `theme.js`，二态切换）、输入框
  `--login-input-border` 边框变量（深色下输入框轮廓清晰可见）；
  `CommentDetailModal.vue` 滚动条、`App.vue` body 背景同样改用变量；
- **邮件预览 iframe（`MailPreviewModal.vue`）内容保持浅色**，不跟随主题（邮件产物）；
- `dashboard/test/**` 断言了具体浅色类名：**只允许追加/覆盖，不得删除或替换现有类名**；
  新增 `dashboard/test/theme.test.js` 覆盖偏好读写、system 跟随、`data-theme` 应用与关键覆盖规则。

### 8.2 设置项与评论列表

- `views/BasicSettings.vue` 新增两个独立区块：「评论点赞」（点赞开关 `comment_likes_enabled`）与
  「评论排序」（默认排序 `comment_sort_order`：`oldest` = 最早在前 / `newest` = 最新在前 /
  `hottest` = 最热门；允许访客切换排序 `comment_sort_switchable`；前台显示哪些排序方式
  `comment_sort_options` 用三个复选项配置，顺序固定为最新 → 最早 → 最热门，至少保留一项；
  点赞关闭时「最热门」不可选且自动取消，默认排序下拉只列已选项）；读取走
  `GET /admin/settings?type=basic`，保存走 `PUT /admin/settings`；
- `views/AccountSettings.vue` 新增「登录有效期（分钟）」数字输入（1–43200，默认 60，说明
  「默认 60 分钟，范围 1–43200」），读取 `type=account`，保存时只提交 `admin_token_ttl_minutes`
  这一个键；
- `views/Settings.vue` 不新增入口卡片（沿用「基本设置」/「账户安全」）；
- `components/CommentList.vue` 新增「点赞数」列（桌面表格 + 移动端卡片各一处），
  数据来自 `GET /admin/comments/list` 的 `likeCount`（脏值按 `0` 展示）。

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

# 实际生效排序：本次请求的 sort=oldest；但 meta 里的 comment_sort_order 仍是生效默认值 "newest"
# 响应（节选）
{
  "code": 200,
  "message": "Comments fetched successfully",
  "data": {
    "comments": [
      {
        "id": 12,
        "author": "张三",
        "likeCount": 3,
        "liked": false,
        "replies": []
      }
    ],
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

---

## 10. 验收口径

- 三端字段名、默认值、错误文案（含中文校验文案）、错误优先级逐字一致；
- `settings-export-v1.json` 的 `defaults` 含全部 55 个键，其中 5 个新键的默认值与第 1 节一致；
- `comment_sort_options` 三端归一化结果与错误文案逐字一致；`hottest` 排序在点赞关闭时等价于 `newest`；
- `nodejs && pnpm test`、`worker && pnpm test`、`go test ./...`、`dashboard && pnpm test`、
  `frontend && pnpm test` 全绿；
- 点赞、排序、管理端 `likeCount`、登录 TTL 在三端均有测试覆盖；
- 除本文件与既有 `doc/` 文档外，不改业务逻辑。
