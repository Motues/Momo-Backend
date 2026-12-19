# 表情（owo.json 来源）

评论区的表情面板只使用 OwO 格式来源：管理员配置一组 OwO 地址（`owo.json` 同构，最多 5 个），访客浏览器直接拉取并按配置顺序拼接合并成一个面板。本站不代理也不存储表情内容。

本文件是格式与配置的唯一事实来源。三端（Node / Go / Worker）校验须逐条一致，口径由 `doc/vectors/emoji-v3.json`（多来源，现行）与 `doc/vectors/emoji-v2.json`（单来源，兼容）钉死。

> **契约 v3（1.8.0）**：新增 `emoji_cdn_urls`（JSON 数组，最多 5 个地址，按顺序拼接合并）。旧键 `emoji_cdn_url`（单地址）继续兼容，仅在 `emoji_cdn_urls` 解析为空时作为回落。公开接口新增 `emoji_cdn_urls` 数组，同时保留 `emoji_cdn_url` = 数组第一个地址。
>
> **契约 v2（1.7.0）**：删除 `Settings.emoji_packs` 与 `GET /api/emoji`，由 `emoji_enabled` + 可修改的来源地址取代。

---

## 1. 三个设置键

| 键 | 默认值（未配置时） | 说明 |
|---|---|---|
| `emoji_cdn_urls` | `[]` | OwO 格式地址数组（JSON 数组字符串，最多 5 个，见第 2 节）。按数组顺序拼接合并；访客浏览器直接拉取，本站不代理 |
| `emoji_cdn_url` | `https://open.motues.top/emoji/owo.json` | 旧键（单地址）：仅在 `emoji_cdn_urls` 解析为空时作为回落；v3 起面板不再单独提供输入，保存时仍同步写入（= 第一个地址）以兼容旧版本 |
| `emoji_enabled` | `"true"` | 是否在评论区显示表情按钮 |

- 三者都是字符串；`emoji_cdn_urls` 是 JSON 数组的字符串形式（如 `["https://a/owo.json","https://b/owo.json"]`）。
- 写入路径：`PUT /admin/settings`、`POST /admin/data/import/settings`（同一套校验）。
- 读取路径：`GET /api/comments` 下发 `emoji_enabled` / `emoji_cdn_urls`（数组）/ `emoji_cdn_url`（= 第一个地址）；`GET /admin/settings?type=emoji` 返回 `emoji_enabled` + `emoji_cdn_urls`（外加兼容用的 `emoji_cdn_url`）。
- 地址数组为空（未配置）→ 先回落 `emoji_cdn_url`，仍为空再回落默认源；关闭表情请用 `emoji_enabled = "false"`。

## 2. owo.json 格式

顶层是对象，**每个键就是一个标签页的名字**，键的顺序就是标签栏顺序。结构示例：

```json
{
  "颜文字": {
    "type": "emoticon",
    "container": [{ "icon": "OωO", "text": "Author: DIYgod" }]
  },
  "Bilibili": {
    "type": "image",
    "container": [{ "icon": "<img src=\"https://open.motues.top/static/emoji/bilibili/3dea3d8c….png\">", "text": "doge" }]
  }
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| 顶层键 | ✅ | 标签页文案，建议 1–32 字符，不可为空白 |
| `type` | ❌ | `emoji` / `emoticon` / `image`；缺省或无法识别时按 `image` 处理 |
| `container` | ✅ | 表情数组，至少 1 项 |
| `container[].icon` | ✅ | `emoji`/`emoticon` 为要插入的文本；`image` 为严格的 `<img src="…">` |
| `container[].text` | ❌ | 悬停提示；`image` 项同时用作短代码推导依据，见第 5 节 |

| type | `icon` 形态 | 点击后插入 | 评论正文存储 |
|---|---|---|---|
| `emoji` | Unicode emoji，如 `😂` | 直接插入 `icon` | `😂` |
| `emoticon` | 颜文字，如 `OωO` | 直接插入 `icon` | `OωO` |
| `image` | `<img src="…">` | 插入短代码 `:name:` | `:name:` |

`image` 项不把 `<img>` 写入评论正文：评论走 Markdown 渲染 + 服务端净化，`data:` 图片会被净化剥掉。统一存 `:name:` 短代码，由前端渲染时替换成内联小图；来源更换后优雅降级为纯文本而非图裂。

**文本表情中的 HTML 实体**：`emoji` / `emoticon` 项的 `icon` 与 `text` 若含 HTML 实体，前端构建面板数据时会先解码一层再插入，随后仍执行相同的长度与尖括号过滤（还原出 `<` / `>` 的项被丢弃）。

### 官方来源与「只取某个标签」

默认源 `https://open.motues.top/emoji/owo.json` 含 5 个标签（`颜文字` / `Emoji` / `Bilibili` / `QQ` / `小黑盒`）。站点支持用查询参数只取其中一个标签，对本项目而言它只是一个普通地址（前端原样 `fetch`）：

```text
https://open.motues.top/emoji/owo.json?group=Emoji
```

## 3. 校验与归一化

### 3.1 写入路径（严格）

| 键 | 规则 | 不满足时 |
|---|---|---|
| `emoji_enabled` | 归一化（`trim` + 转小写）后只能是 `""` / `"true"` / `"false"`；写入时存归一化后的值 | `400`，消息 `emoji_enabled 只能是 true 或 false` |
| `emoji_cdn_urls` | `trim` 后为空视为「未配置」（存 `[]`）；否则必须是 JSON 数组，每一项都是字符串；各项 `trim` 并丢弃空串后最多 5 个，每个都须匹配 `^https?://[^"<>]+$`（大小写不敏感）且 ≤ 500 码点；写入时存归一化后的 JSON 数组 | `400`，消息见下表 |
| `emoji_cdn_url` | `trim` 后为空视为「未配置」；否则须匹配 `^https?://[^"<>]+$`（大小写不敏感）且 ≤ 500 码点；写入时去掉两侧空格 | `400`，消息 `emoji_cdn_url 不能超过 500 个字符` / `emoji_cdn_url 只允许 http/https 地址` |

`emoji_cdn_urls` 的错误文案（三端逐字一致）：

| 情形 | 消息 |
|---|---|
| 不是合法 JSON / 不是数组 | `emoji_cdn_urls 必须是 JSON 数组` |
| 数组里有非字符串项 | `emoji_cdn_urls 的每一项都必须是字符串` |
| 去空后超过 5 个 | `emoji_cdn_urls 最多 5 个地址` |
| 某一项不是 http/https | `emoji_cdn_urls 只允许 http/https 地址` |
| 某一项超过 500 码点 | `emoji_cdn_urls 不能超过 500 个字符` |

- 长度单位一律是 **Unicode 码点**（不是字节，也不是 UTF-16 码元）。
- `null` / `undefined` 视为「未提供」，通过校验。
- 非法取值一律 `400` 且不落库；同一次请求里多个键任一非法则整批不落库。
- `emoji_packs` 已从白名单移除：`PUT /admin/settings` 返回 `Setting "emoji_packs" is not allowed`；导入接口静默忽略未知键（不落库、返回 200）。

### 3.2 读取路径（宽容）

读取时用同一口径（三端一致，fixture 的 `resolve` 段钉死）：

```
urls    = parseRead(storedUrls)                        # 见下；最多取前 5 个
if urls 为空: urls = [trim(storedCdnUrl) or DEFAULT]    # 旧键回落，仍为空回落默认源
enabled = (trim+小写(storedEnabled) === "false") ? "false" : "true"
legacyOut = urls[0]                                    # 下发给旧前端的 emoji_cdn_url
```

`parseRead` 的容错规则（读取路径刻意比写入路径宽松，历史脏值不能让面板/评论区整体不可用）：

1. `null` / `undefined` / 空串 / 只有空白 → `[]`；
2. 不是合法 JSON、或 JSON 不是数组 → `[]`；
3. 数组里非字符串项直接丢弃，字符串项 `trim` 后为空的丢弃；
4. 结果截断到前 5 个（顺序保持）。

地址数组为空/只有空白 → 回落旧键，旧键也为空 → 回落默认源；开关为空或无法识别 → **fail-open 为启用**；`FALSE` / `False` 这类历史脏值同样判为关闭；关闭时地址照常下发。

### 3.3 多来源的拼接合并

访客浏览器按 `emoji_cdn_urls` 的数组顺序依次拉取，合并成一个 owo 对象：

- 顶层标签按「首次出现」的顺序排列；
- 不同来源出现同名标签时，后面的来源把 `container` 追加进先出现的标签（不新建标签页）；
- 短代码去重按第 5 节：同标签内重名、或与更靠前的标签重名时追加 `-2` / `-3`……，保证每个条目都能水合回它自己那张图；
- 某个来源拉取失败（网络 / 跨域 / 非 JSON）时只丢这一个来源，其余照常合并，并在面板里显示「部分来源加载失败」的重试入口；全部失败才回退本地缓存；
- 类型不同的来源可以混合，每个标签各自按自己的 `type` 渲染；
- 同名标签合并后沿用「先出现」标签的 `type`：把 `emoji`/`emoticon` 与 `image` 混进同一个标签名时，后者追加进来的图片项会按前者的类型处理（渲染成文本）。需要两种渲染就使用不同的标签名。

## 4. 面板侧的在线校验（OwO 格式护栏）

后台保存前，面板用浏览器逐条 `fetch` 配置的地址并检查是否为 owo.json 形状（每条地址独立判定）：顶层必须是对象（不能是数组 / 字符串）且至少有一个标签；每个标签的值必须是对象、`container` 是数组；每一项必须是对象且 `icon` 是非空字符串；`type` 若存在必须是 `emoji` / `emoticon` / `image`；至少有一个标签满足以上全部条件（全都不合格视为「不是 owo.json」）。

校验的是**形状**：`container` 为空数组的标签也算形状合格，只是不显示表情项，前端构建标签时会跳过空标签（与第 2 节「container 至少 1 项」的产出约定是两回事）。

| 结果 | 面板行为 |
|---|---|
| 通过 | 汇总显示「校验通过：N 个来源 / T 个标签 / M 个表情」（T/M 是各来源之和） |
| 明确不是 owo.json（拉取成功但形状不对） | 显示「第 k 条：<第一条原因>」，阻止保存 |
| 拉取失败（网络 / 跨域被拦） | 提示「第 k 条无法在线校验（可能被跨域限制拦截），仍可保存」，允许保存 |

这层校验只是给管理员的护栏，不是安全边界。地址由管理员填写，前端交给 `fetch` 与 `<img>`；后端只做第 3.1 节的形状校验（服务端抓取第三方地址会引入 SSRF 与保存延迟，刻意不做）。唯一例外是通知邮件：为了让邮件里的 `:name:` 显示成图片，发信路径会按同一批地址在服务端拉取一次（带超时、响应体上限与内存缓存，失败即降级为文字），见 [`mail.md`](./mail.md)。

## 5. 短代码（shortcode）推导

`image` 项在评论里以 `:name:` 表示。`name` 由前端按固定规则推导（面板与渲染侧同一函数）：

1. 把 `text` 小写化，非 `[a-z0-9]` 的字符替换为 `-`，压缩连续 `-` 并去掉首尾 `-`；结果匹配 `^[a-z0-9][a-z0-9-]{0,31}$` 时直接使用（例：`tv_doge` → `tv-doge`、`doge` → `doge`）；
2. 否则取 `src` 的 FNV-1a 32 位哈希的 8 位十六进制，拼成 `e-<8hex>`（例如 `https://open.motues.top/static/emoji/bilibili/3dea3d8c3ebf19f4734afbe32c62f4a158cd3ebd.png` → `e-3fb127fe`）。水合发生在渲染路径上，需要同步哈希，因此刻意不用 WebCrypto 的 SHA-1（非安全上下文下 `crypto.subtle` 不存在）；
3. 同一包内重名时追加 `-2`、`-3`……；
4. 跨包重名时，标签栏靠前的包先占名，后来的包追加 `-2`、`-3`……（每个条目都必须能水合回它自己那张图）。水合侧仍是「先到先得」，老评论里已有的 `:doge:` 不会图裂，只是继续指向靠前包的那张图。

> 默认源里 `Bilibili` 与 `QQ` 有 33 个同名表情（`doge` / `sob` / `heart-eyes` …），前者是静态 PNG、后者是动图 GIF。若跨包共用名字，QQ 面板选的动图在正文里会变成 Bilibili 的静图；因此后来的包追加后缀，例如 QQ 的 `doge` → `:doge-2:`，`Bilibili` 的 `:doge:` 不变。代价是追加后缀依赖标签顺序：管理员之后删掉靠前的包时，老评论里的 `:doge-2:` 会退化成纯文本（`:doge:` 没有这个问题）。

短代码只匹配小写形式（正则 `:[a-z0-9][a-z0-9-]{0,31}:`），且要求名称前一个字符不是字母/数字、后一个字符不是数字（因此 `12:30:45` 不会被替换，`:doge:紧跟英文` 仍会被替换），同时不替换 `<code>` / `<pre>` 内的文本。未命中的短代码原样保留为纯文本。

## 6. 前端加载策略

- **缓存**：首屏先用 `localStorage` 里的 owo.json 缓存（7 天可用期，缓存键是**整个地址列表**的规范化 JSON）同步水合，命中缓存时零请求。
- **预取**：缓存不存在/已过期且评论正文里确实有 `:name:` 短代码时，首屏渲染后空闲时自动预取一次 owo.json，到达后把短代码升级成表情，用户无需先打开面板。
- **后台校验（stale-while-revalidate）**：7 天是可用期而非新鲜期；缓存在用且距上次校验超过 6 小时（`EMOJI_REVALIDATE_MS`）时，空闲时段静默再拉一次来源。内容变化才替换界面（合并结果与缓存做 JSON 比较），没变只更新时间；任一来源失败不换界面，但同样推后校验时间以维持 6 小时重试节奏。请求带 `cache: 'no-cache'`，避免直接命中浏览器 HTTP 缓存。面板打开时按同一规则决定是否校验；面板头部「刷新表情」按钮手动触发 `force` 拉取（绕过 localStorage 与浏览器 HTTP 缓存）。
- **换图与请求范围**：已水合成 `<img class="momo-emoji">` 的位置会更新为新集合里的地址；页面没有 `:name:` 短代码时不为正文发起任何第三方表情请求（纯阅读页零第三方请求），用户在面板里主动刷新或打开到点的面板不受此限。预取/校验与面板共用模块级缓存与并发去重。
- **部分失败**：成功来源照常渲染，面板底部提示「部分来源加载失败（可重试）」；全部失败时回退旧缓存（并提示 stale）；一个来源都拿不到且没有缓存时显示可重试的错误态。
- `emoji_enabled = "false"` 时不渲染表情按钮、不拉取任何地址；自定义表情包与 `GET /api/emoji` 已删除，前端不再有指向本站的表情请求。

**让更新立刻生效**：在后台把来源地址换成带版本参数的 URL（例如 `https://open.motues.top/emoji/owo.json?v=20261025`）。缓存键与模块级缓存键都是整个地址列表的 JSON，地址一变全部失效，同时绕过源站 1 小时的 CDN 缓存；代价是要人工 bump 版本号。

## 7. 示例

```text
emoji_cdn_urls = []                                                        # 默认源（未配置时回落默认源）
emoji_cdn_urls = ["https://open.motues.top/emoji/owo.json?group=Emoji"]    # 只保留 Emoji 标签
emoji_cdn_urls = ["https://cdn.example.com/emoji/owo.json", "https://other.example.com/emoji/owo.json"]  # 拼接两个自建来源，同名标签追加进先出现的标签
emoji_enabled = "false"                                                    # 关闭表情
emoji_cdn_url = "https://cdn.example.com/owo.json"                         # 旧键仍可用，行为与 v2 一致
```
