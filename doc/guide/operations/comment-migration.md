# 评论数据迁移

> 面向已部署用户：把导出的第三方评论文件迁移到 Momo。推荐在管理面板直接导入，也可使用命令行工具预览、导出或直接导入。
> 导入接口字段契约见 [数据导出与导入](../../api/admin-data.md)，评论字段语义见 [数据库设计](../../data_table.md)。

## 通过管理面板导入（推荐）

1. 登录管理面板，打开「设置 → 数据管理」。
2. 在「导入其他评论区数据」中选择来源格式（默认「自动识别」），选择导出文件。
3. 面板在浏览器本地转换并预览可导入、跳过、失败数量与明细；默认勾选「跳过重复评论」，跳过与已有评论及文件内重复的记录。
4. 点击「开始导入」：面板先读取已有评论用于父评论 ID 重映射，再调用统一导入接口写入。

- 支持文件：Twikoo / Valine / Waline / Artalk 的 JSON、JSONL（`.json` / `.jsonl` / `.ndjson`），WordPress WXR 与 Disqus XML。
- 面板不覆盖已有评论；文件大小上限为 10 MB。
- Node.js / Go / Worker 三端使用同一导入流程。

## 文章标识变更后迁移已有评论

文章标识（`post_slug`）修改后，已有评论不会自动跟随。登录管理面板，在「评论管理」点击「迁移文章评论」，填写旧文章标识和新文章标识并确认：

- 旧标识下的全部评论（包括待审核、已拒绝、已删除）会一次性迁移到新标识，评论 ID、点赞和回复关系保持不变；新标识下已有评论会直接合并。
- 只迁移评论数据，`VerifyRecord` 的认证记录和 `EmailVerification` 的邮箱验证记录不会被修改。
- 接口调用方式见 [评论管理 API](../../api/admin-comments.md) 的 `PUT /admin/comments/post-slug`。

## 支持的来源

| `--source` | 输入 | 关键说明 |
| --- | --- | --- |
| `twikoo` | JSON 数组或包装对象 | `isSpam` 归为待审核；`created` 支持毫秒/秒 |
| `valine` | LeanCloud 导出 JSON（数组或 `{ results: [...] }`） | `createdAt` 支持 ISO 与 `{ iso }` 日期对象 |
| `waline` | JSON 数组 / 包装对象 / JSONL | 状态 `approved` / `waiting` / `spam`；`deleted` 跳过 |
| `artalk` | JSON 数组 / 包装对象 | `is_pending` 转待审核，`is_deleted` 跳过 |
| `wordpress` | WXR XML（`<wp:comment>`） | 按文章关联；HTML 正文转为 Markdown |
| `disqus` | Disqus XML（`<post>` / `<thread>`） | 使用线程链接作为文章 slug；HTML 正文转为 Markdown |

`--source` 默认 `auto`，按文件内容自动识别；无法识别或混合格式时需显式指定。

## 命令行工具

在仓库的 `nodejs/` 目录执行（需要 Node.js >= 22）：

```bash
# 只预览，不写文件、不发请求
node scripts/migrate-comments.mjs ~/twikoo.json --dry-run

# 导出为 Momo comments JSON，再交给管理面板导入
node scripts/migrate-comments.mjs ~/valine.json --out momo-comments.json

# 直接导入服务端（脚本先读取已有评论用于去重/已有父评论映射，再 POST 导入并读取 idMap）
MOMO_TOKEN=你的管理员token node scripts/migrate-comments.mjs ~/wordpress.xml \
  --url http://localhost:3000 --skip-duplicates

# 自定义字段映射（可重复 --map）
node scripts/migrate-comments.mjs ~/artalk.json --dry-run \
  --map slug=custom.path --map author=user.name --map email=user.mail
```

- 输入文件可写成 `-` 从标准输入读取：`cat twikoo.json | node scripts/migrate-comments.mjs - --dry-run`。
- `--url` 填后端根地址（不要带 `/admin`、查询参数或锚点）；token 可用 `--token`，或环境变量 `MOMO_TOKEN` / `MOMO_ADMIN_TOKEN`。导入响应的 `idMap` 会用于校验临时 key 映射并给出提示。
- `--dry-run` 优先于 `--out` 与 `--url`；`--url` 与 `--existing-export` 互斥。

### 常用参数

| 参数 | 说明 |
| --- | --- |
| `--source <来源>` | `auto`（默认）或 `twikoo` / `valine` / `waline` / `artalk` / `wordpress` / `disqus` |
| `--out <文件>` / `--output <文件>` | 导出为 Momo comments JSON |
| `--url <地址>` | 直接导入后端 `POST /admin/data/import/comments` |
| `--token <token>` | 管理员 token；推荐用 `MOMO_TOKEN` |
| `--dry-run` | 只预览统计与明细；`--preview <条数>` 控制预览条数（默认 10，`0` 不打印） |
| `--skip-duplicates` | 按归一化邮箱 + 正文 + 文章 slug + 精确到毫秒的发布时间去重 |
| `--existing-export <文件>` | 离线去重（并识别已有父评论真实 parentId）使用的 Momo 评论导出文件 |
| `--map 目标=源字段路径` | 覆盖默认映射，可重复；目标可用 `slug`、`author`、`email`、`contentText`、`pubDate`、`parentId`、`status` 等 |
| `--slug-mode <path\|raw>` | 默认 `path`：完整 URL 取 pathname（保留 query，去 hash 与末尾斜杠）；`raw` 不做处理 |
| `--content-format <auto\|md\|html\|text>` | 默认 `auto`：WordPress / Disqus 按 HTML 转 Markdown，其余按 Markdown |
| `--fallback-author` / `--fallback-email` | 缺少作者 / 邮箱时的兜底值；不提供则该条失败 |

`--skip-duplicates` 在连接服务端（`--url` + token）或提供 `--existing-export` 时跳过已有评论；两者都没有时只能跳过本次文件内的重复。去重签名不比较作者与状态。

## 归一化与限制

- 时间：支持数字毫秒、小于 `1e11` 的数字按秒换算、ISO 字符串、`YYYY-MM-DD HH:mm:ss` 与 LeanCloud `{ iso }`；无时区按 UTC 解析，无法解析则该条失败。
- 状态：`approved` / `publish` / `published` / `normal` 等归为已通过；`rejected` 归为已拒绝；`pending` / `waiting` / `spam` / 未知或空值归为待审核。来源中的已删除或非评论条目直接跳过；垃圾评论不丢弃，转为待审核。
- 字段上限：`postSlug` 200、`author` 100、`email` 254、`contentText` 2000、`url` 500；超限或缺少必要字段会在本地校验失败。
- 只迁移评论：不迁移文章、点赞、设置、验证记录等；导入后服务端会重新渲染并净化正文。
- 父评论关系通过临时 `clientKey` / `parentKey` 传递：脚本为每条评论生成唯一临时 key（优先使用源 ID，源 ID 缺失或重复时生成稳定唯一 key），`parentKey` 指向父评论的 key；不再按目标库最大 ID 预测 `parentId`。父评论命中已有评论（去重时）会写真实目标 `parentId`；父评论缺失仍按提示作为顶级评论导入。服务端按同批 key 解析父子关系并返回 `idMap`，有效行整批原子写入；存在并发写入或目标库 ID 有空缺时回复关系也不会错位。
- 导入接口的有效行整批原子写入（数据库事务 / D1 batch）：任一写入失败整批回滚并返回 `500 导入失败`；Node/Go 的串行化只保证单进程内，多实例部署时由数据库事务保证单请求原子；Worker 依赖 D1 batch + 冲突重试。
- WordPress / Disqus 的 HTML 转 Markdown 与 XML 解析是轻量转换，复杂结构可能降级；正式导入前先 `--dry-run` 抽查。
- 全部转换结果一次 POST；数据量大时可能受代理请求体大小限制，建议分批或先用 `--out` 导出再分批导入。
- 退出码：`0` 成功，`1` 参数、文件、网络或鉴权等服务错误，`2` 存在记录校验失败或服务端导入失败（其余有效记录仍会处理）。
