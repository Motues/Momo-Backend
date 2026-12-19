# 评论数据迁移

> 范围：把第三方评论系统的导出文件转换并导入 Momo 的评论数据。推荐直接在管理面板「数据管理 → 导入其他评论区数据」上传文件：面板会在浏览器本地转换、预览并调用 `POST /admin/data/import/comments`，三端（Node.js / Go / Worker）通用，无需 CLI。
> 接口字段契约见 [api/admin-data.md](api/admin-data.md)，评论字段语义见 [data_table.md](data_table.md)。

## 通过管理面板导入（推荐）

1. 登录管理面板，打开「设置 → 数据管理」。
2. 在「导入其他评论区数据」里选择来源格式（默认自动识别），选择第三方导出文件（Twikoo / Valine / Waline / Artalk 的 JSON/JSONL、WordPress WXR 或 Disqus XML）。
3. 预览可导入/跳过/失败条数与明细；默认跳过与已有评论及文件内重复的评论。
4. 点击「开始导入」，面板会读取已有评论用于父评论 ID 重映射，再调用统一导入接口。

## 命令行工具（可选）

在仓库的 `nodejs/` 目录执行（Node.js >= 22）：

```bash
# 只预览，不写文件、不发请求
node scripts/migrate-comments.mjs ~/twikoo.json --dry-run

# 导出为 Momo comments JSON，再把文件交给管理面板「数据管理」导入
node scripts/migrate-comments.mjs ~/valine.json --out momo-comments.json

# 直接导入服务端（先 GET 导出查询已有评论，再 POST 导入）
MOMO_TOKEN=你的管理员token node scripts/migrate-comments.mjs ~/wordpress.xml \
  --url http://localhost:3000 --skip-duplicates

# 自定义字段映射（可重复 --map）
node scripts/migrate-comments.mjs ~/artalk.json --dry-run \
  --map slug=custom.path --map author=user.name --map email=user.mail
```

- 输入文件也可以写成 `-`，从标准输入读取：`cat twikoo.json | node scripts/migrate-comments.mjs - --dry-run`。
- `--url` 指向后端根地址（不要带 `/admin`，不要带查询参数或锚点）；服务端会按 `/admin/data/export/comments` 与 `/admin/data/import/comments` 调用。
- `--token` 也可以通过环境变量 `MOMO_TOKEN` 或 `MOMO_ADMIN_TOKEN` 提供（推荐）。工具不会把 token 写入输出或错误信息，网络异常中的 token 会被替换为 `***`。
- 脚本接收的位置参数是输入文件；`--dry-run` 优先于 `--out` 与 `--url`，只读取输入、做转换与统计（需要时仍会用 GET 只读查询已有评论）。

## 支持来源与默认映射

`--source` 默认 `auto`，会按文件内容自动识别；无法确定时会报错并提示用 `--source` 指定。

| 来源 (`--source`) | 输入 | 默认识别的关键字段 | 说明 |
| --- | --- | --- | --- |
| `twikoo` | JSON 数组或包装对象 | `_id`、`url`、`nick`、`mail`、`comment`、`link`、`created`、`pid`/`rid`、`isSpam` | `created` 支持毫秒/秒；`isSpam=true` 归为 `pending` |
| `valine` | LeanCloud 导出 JSON（数组或 `{ results: [...] }`） | `objectId`、`comment`、`nick`、`mail`、`link`、`url`、`pid`/`rid`、`createdAt`、`isSpam`/`isDeleted` | `createdAt` 支持 ISO 字符串与 `{ iso }` 日期对象 |
| `waline` | JSON 数组 / 包装对象 / JSONL | `id`、`comment`、`nick`、`mail`、`link`、`url`、`pid`/`rid`、`createdAt`、`status` | 状态 `approved`/`waiting`/`spam`；`deleted` 跳过 |
| `artalk` | JSON 数组 / 包装对象 | `id`、`content`、`nick`、`email`、`link`、`page_url`/`page_key`、`rid`、`created_at`、`is_pending`、`is_deleted` | `is_pending` 转 `pending`，`is_deleted` 跳过 |
| `wordpress` | WXR XML（`<wp:comment>`） | `<link>`/`<wp:post_name>`、`wp:comment_*` 字段 | 通过 `wp:comment_post_id` 关联文章；HTML 正文自动转 Markdown |
| `disqus` | Disqus XML（`<post>` / `<thread>`） | `<thread><link>`、`<message>`、`<author>`、`<createdAt>`、`<thread>`、`<parent>`、`isDeleted`/`isSpam`/`isApproved` | `thread` 的 `<link>` 作为文章 slug（缺失时退回 thread id）；HTML 正文自动转 Markdown |

通用别名也会被自动尝试：文章 slug 兼容 `postSlug`、`post_slug`、`slug`、`url`、`page_url`/`page_key`、`thread`；作者兼容 `author`、`nick`、`name`；邮箱兼容 `email`、`mail`；正文兼容 `contentText`、`content_text`、`content`、`comment`/`message`；时间兼容 `pubDate`、`pub_date`、`created`、`createdAt`、`created_at`、`time`；父评论兼容 `parentId`、`parent_id`、`pid`、`rid`、`comment_parent`、`parent`。

`pid` 与 `rid` 的默认优先级是 `pid` 再 `rid`（Waline 官方定义 `pid` 为父评论、`rid` 为根评论）。若来源的语义不同，可用 `--map parent=rid` 覆盖。JSON 中的嵌套回复（`children` 数组或 `replies` 数组）会被递归展平：子评论未显式给出父评论时使用结构上的父级，未给出文章 slug 时继承父级的 slug。

## 字段映射（`--map`）

`--map 目标=源字段路径` 可重复，覆盖默认取值。源字段路径支持点号与数组下标，例如 `author=user.nick`、`content=payload.blocks[0].text`；若路径不存在，该字段按缺失处理（会进入失败明细，不会悄悄回退默认值）。

| 目标别名（可写这些名字） | 写入 Momo 字段 | 说明 |
| --- | --- | --- |
| `postSlug` / `slug` / `post_slug` | `postSlug` | 文章标识，必需 |
| `author` | `author` | 作者，必需 |
| `email` / `mail` | `email` | 邮箱，必需（除非 `--fallback-email`） |
| `contentText` / `content` / `content_text` | `contentText` | 正文，必需 |
| `pubDate` / `time` / `pub_date` | `pubDate` | 发布时间，必需且需可解析 |
| `status` | `status` | 状态，映射规则见下节 |
| `parentId` / `parent` / `parent_id` | `parentId` | 源父评论 ID，工具会重映射为目标评论 ID |
| `url` / `link` | `url` | 评论者个人网址 |
| `ip` / `ipAddress` | `ipAddress` | 可选 |
| `ua` / `userAgent` | `user_agent` | 可选（仅 Node 导入端读取该字段） |
| `os` / `browser` | `os` / `browser` | 可选 |
| `id` / `sourceId` | 内部源 ID | 用于父子关系匹配，不写进最终评论 |

WordPress 与 Disqus 的 XML 在进入转换前会被解析成扁平字段：WordPress 可用 `comment_id`、`postSlug`、`comment_parent` 等；Disqus 可用 `id`、`postSlug`、`thread`、`authorName`、`authorEmail`、`message`、`parent` 等。

## 归一化规则

### 文章 slug（`--slug-mode path|raw`）

- 默认 `path`：完整 URL 取 `pathname`（保留 query，去掉 hash 与末尾斜杠），例如 `https://blog.example/posts/hello/?utm=1` 变为 `/posts/hello?utm=1`；`/?p=123` 保留为 `/?p=123`。
- 普通路径去掉末尾斜杠（根路径保持 `/`）；`raw` 模式不做 URL 与末尾斜杠处理。
- 来源的评论者网址字段（如 `link`）与文章 URL 字段分开映射，不会把个人网址当成文章 slug。

### 时间

- 数字毫秒直接使用；小于 `1e11` 的数字按秒换算成毫秒；纯数字字符串同理。
- ISO 字符串、`YYYY-MM-DD HH:mm:ss` 形式的时间（无时区时按 UTC 解析）与 LeanCloud `{ __type: "Date", iso: ... }` 都支持。
- 无法解析或缺失的时间会让该条评论失败并出现在失败明细中。

### 状态

| 来源值 | Momo 状态 |
| --- | --- |
| `approved`、`approve`、`publish`、`published`、`1`、`true`、`yes`、`ok`、`normal`、`active` | `approved` |
| `rejected`、`reject`、`refused`、`2` | `rejected` |
| `pending`、`waiting`、`spam`、`hold`、`0`、`false`、未知或空值 | `pending` |

来源内的已删除/非评论条目会直接跳过并计入统计，不写入 Momo：WordPress 的 `trash`/`post-trashed`、`pingback`/`trackback`；Waline/Valine/Twikoo/Artalk 的删除标记；Disqus 的 `isDeleted=true`。垃圾评论（`spam`、`isSpam=true`）不会丢弃，统一归一化为 `pending` 待人工审核。

### 正文格式（`--content-format auto|md|html|text`）

- 默认 `auto`：WordPress 与 Disqus 按 HTML 处理，其余按 Markdown 原文处理。
- `html` 会用轻量正则把 `<p>`、`<br>`、`<strong>`、`<em>`、链接、图片、列表、标题、引用、代码块等转换为 Markdown 文本（Momo 导入时会按 `contentText` 重新渲染 HTML）。`text` 只保留纯文本。
- 这是轻量转换，不保证保留所有复杂 HTML 结构与样式；建议先用 `--dry-run` 抽查。

### 字段长度与缺失字段

- 与服务端导入路径一致的长度上限：`postSlug` 200、`author` 100、`email` 254、`contentText` 2000、`url` 500。超限会在本地校验阶段失败并记录原因。
- 缺少作者或邮箱时默认失败并提示；可用 `--fallback-author`、`--fallback-email` 补齐。缺少文章 slug、正文或无法解析时间时只能通过修复来源或 `--map` 解决。
- 服务端仍会对导入内容执行与前台提交相同的净化（`contentHtml` 不被信任，由 `contentText` 重新渲染）。

## 输出与两种写入方式

### 导出 Momo comments JSON（`--out`）

输出结构与管理面板「导入评论」和 `POST /admin/data/import/comments` 兼容：

```json
{
  "type": "comments",
  "source": "twikoo",
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "total": 2,
  "comments": [
    {
      "postSlug": "/posts/hello",
      "author": "张三",
      "email": "zhangsan@example.com",
      "contentText": "写得真好！",
      "pubDate": "2024-01-02T03:04:05.000Z",
      "status": "approved"
    },
    {
      "postSlug": "/posts/hello",
      "author": "李四",
      "email": "lisi@example.com",
      "contentText": "回复楼上",
      "pubDate": "2024-01-02T03:05:05.000Z",
      "status": "pending",
      "parentId": 1
    }
  ]
}
```

面板导入会读取 `comments` 数组；后端导入接口同样接受顶层 `{ "comments": [...] }`。

### 直接 POST 导入（`--url`）

指定 `--url` 时：

1. 先调用 `GET /admin/data/export/comments`（需要 token）读取已有评论，用于去重与预测新评论的自增 ID；
2. 再调用 `POST /admin/data/import/comments` 提交有效评论；
3. 输出服务端返回的成功/失败数量；服务端的逐条错误（如 `第 2 条缺少 author`）会映射回源记录序号与源 ID；
4. 若准备导入的评论为空，则跳过 POST（Go 端不接受空数组）。

`--url` 与 `--existing-export` 互斥；离线导出/预览时可用 `--existing-export` 提供之前从 Momo 导出的评论文件作为基线。

## 去重（`--skip-duplicates`）

启用后，按以下签名跳过已有评论和本次文件内的重复评论：

- 归一化邮箱（去除首尾空白并转小写）
- 归一化正文（NFKC、合并连续空白、去首尾空白）
- 归一化文章 slug（默认 path 规则）
- 精确到毫秒的发布时间

签名是上述四项的 SHA-256。只要任一项不同就不算重复（不做模糊匹配、不比较作者、不比较状态）。已有评论来源优先为 `GET /admin/data/export/comments`（使用 `--url` 且提供 token 时自动读取），离线时用 `--existing-export <文件>`。如果既没有连接服务端也没有已有导出文件，工具会提示只能跳过本次文件内重复。

被跳过的重复评论如果带有源 ID，工具会把它映射到已有评论（或文件内保留的第一条）的目标 ID，后续回复仍然可以挂到正确父评论上。

## 失败明细、统计与退出码

每次运行输出：来源（自动识别时标注）、源记录数、可导入数量、跳过数量（已删除/非评论）、失败数量、重复跳过数量（启用去重时，区分已有与文件内），以及逐条失败/警告明细：

```text
失败明细（1 条）：
- 第 6 条（源 ID 106）：缺少文章标识 postSlug（可用 --map slug=源字段 映射）
警告（1 条）：
- 第 5 条（源 ID s5）：父评论（源 ID missing）未找到，已作为顶级评论导入
```

退出码：

| 退出码 | 含义 |
| --- | --- |
| `0` | 成功（跳过已删除/重复不算失败） |
| `1` | 参数、文件读取/写入、网络、服务端鉴权等服务错误 |
| `2` | 存在记录校验失败或服务端导入失败；其余有效记录仍会写出/导入 |

`--dry-run` 预览前 `--preview` 条（默认 10，`0` 不打印）。

## 限制与风险

- **父评论 ID 依赖预测**：导入接口不返回新评论 ID。工具按「目标库当前最大 ID + 1」为后续评论顺序预测 ID，并据此重映射 `parentId`。如果目标库最高 ID 的行曾被删除（SQLite `AUTOINCREMENT` 序列不回退）、存在并发写入，或服务端出现意外部分失败导致实际插入数量少于发送数量，后续回复可能指向错误 ID；工具在后一种情况下会输出警告。建议先把评论导入到空库，或直接使用 `--url` 并在导入后抽查回复关系。面板导入 JSON 且未提供 `--existing-export` 时，工具按 ID 从 1 开始估算（会提示）。
- **已删除/非评论条目不会导入**：WordPress 的回收站评论、pingback/trackback，Disqus 已删除评论等会被跳过；`--map` 不能取消跳过规则。
- **只迁移评论**：不迁移文章本身、点赞、设置、验证记录、头像等数据。
- **HTML 转换是近似实现**：WordPress/Disqus 的复杂 HTML（脚本/样式会被移除，表格、嵌套结构等可能降级为纯文本）建议先 dry-run 抽查；`<pre><code>` 以外的复杂代码块可能丢失换行。
- **XML 解析是轻量实现**：使用字符串扫描而非完整 XML 解析器，面向标准 WXR / Disqus 导出；自定义命名空间或非标准结构可能需要先转换输入或使用 `--source`/`--map`。
- **JSON 自动识别**：字段过于稀疏或混合格式时可能无法识别，需显式 `--source`；`--source` 选错时字段映射会不符合预期。
- **时间与时区**：无时区的时间字符串按 UTC 解析；若需要保留原站本地时间，请先在导出文件中生成带时区的时间。
- **单次请求大小**：转换结果全部放在内存中，并一次性 POST；数据量很大时可能受代理请求体大小或内存限制，建议分批源文件或改用 `--out` 后再分批导入。
- **邮箱兜底**：使用 `--fallback-email` 会让所有缺失邮箱的评论共享同一个邮箱，可能影响通知、头像与去重签名，请确认目标站点的隐私与通知策略后再使用。

## 测试

关键转换、字段映射、去重、XML 解析与 CLI 集成测试位于 `nodejs/test/commentMigration.test.ts`（不访问网络与真实文件，文件读写与 `fetch` 通过依赖注入模拟）：

```bash
cd nodejs && pnpm vitest run test/commentMigration.test.ts
```
