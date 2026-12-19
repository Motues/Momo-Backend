# 公开接口 · 验证

> 分类：公开接口 / 邮箱与人机验证 · 入口：[API 文档索引](../api.md)
> 通用约定（响应格式、鉴权、状态码）见索引；改动接口时三端（Node / Go / Worker）必须同步。

## 验证邮箱（GET `/api/verify-email/verify`）

> 从验证邮件链接中访问，返回 HTML 页面，非 JSON 接口。用于完成邮箱验证流程。

**查询参数**：
- `token`：验证令牌（必需）
- `email`：邮箱地址（必需）

**成功**：返回 HTML 页面，显示"邮箱验证成功！共 N 条评论已通过审核。"

**失败**：返回 HTML 页面，显示具体的错误原因（链接无效、已过期等）。

---

## 人机验证（无感验证 · 协议 v2）

评论区可开启一套 Turnstile 风格的无感验证，由设置项 `comment_verify_enabled` 控制，**默认关闭**。
验证方式由 `comment_verify_provider` 选择：`"pow"`（默认，下面描述的 HashWX 工作量证明）或
`"turnstile"` / `"hcaptcha"` / `"cap"`（可选第三方，契约见「八、可选第三方验证」；`cap` 为自部署 Cap）。开启后（pow 模式）：

1. 前端在加载评论后自动调用 `/api/verify/challenge` 获取挑战
2. 浏览器静默完成**第一层**：HashWX 工作量证明（真人无需任何点击）
3. 若开启第二层，浏览器再执行服务端下发的随机程序并采集环境特征
4. 把两层答案一起提交到 `/api/verify/solution` 换取票据 `ticket`
5. 提交评论时携带该票据，后端校验通过才会写入数据库

> **两层是互补的**：第一层证明「付出了算力」，第二层证明「计算确实发生在浏览器里」。
> 主要成本杠杆是第一层；按上游说明，`undetected-chromedriver` 这类工具驱动**有头**原生 Chrome
> 可以绕过全部自动化检测，因此不要只依赖第二层。
>
> **可选的第三道闸门是来源域名绑定**（`comment_verify_domain_enabled`，默认关闭）：
> 要求挑战签发、答案兑换与评论提交都来自 `allow_origin` 白名单内的域名，并把来源域名哈希
> 签进挑战与票据。详见下面的「六、来源域名绑定」。
>
> 使用第三方 provider 时，PoW 的 `comment_verify_difficulty`、`comment_verify_instr_enabled`、
> `comment_verify_block_automated` 不再生效（被 provider 自身的站点校验取代）；
> 来源域名绑定、认证记录、票据机制与评论提交仍完全复用。

> ⚠️ **协议 v2 是破坏性变更**：`prefix` 载荷、难度语义、答案字段与票据版本都与 v1 不兼容。
> 详见本节末尾的「版本与兼容性」。

### 一、挑战参数如何派生（三端必须逐字节一致）

服务端**不保存任何挑战状态**，所有参数都由（签名密钥, 挑战 id）确定性派生：

```
cid     = base64url(随机 16 字节)                    // 每次签发都不同
c       = SHA256("hashwx:C:" + secret + ":" + cid)   // 32 字节，hex 下发
program = generateProgram(SHA256("instr:prog:" + secret + ":" + cid))
```

> `program` 的生成与解释口径见下面的「第二层」。注意 `secret` 是十六进制字符串，
> 冒号分隔符与字段顺序都属于协议的一部分，改动会让三端互不认可。

### 二、第一层：HashWX 工作量证明

算法来自 [tevador/hashwx](https://github.com/tevador/hashwx) v1.0.0（LGPL-3.0，见 `nodejs/vendor/hashwx/`）。

```
target            = U64_MAX / d                      // 整数除法
seed(i, block)    = SHA256(c(32字节) ‖ u8le(i) ‖ u64le(block))
需要找到 nonce 使得 hash(seed(i, nonce / n), nonce) <= target
block             = nonce / n                        // 整数除法
```

| 参数 | 值 | 说明 |
| --- | --- | --- |
| `count` | 4 | 子挑战个数，把总工作量均分以压平解题耗时的长尾 |
| `d` | `round(总难度 / count)` | 每个子挑战的期望哈希次数 |
| `n` | 65536 | 每个生成函数覆盖的 nonce 数（摊薄内层模块的编译开销） |

> - `nonce` 是 **u64**，JSON 中一律用十进制字符串传输（JS 的 Number 放不下 64 位）。
> - 总难度取自 `comment_verify_difficulty`，**语义是访客需要完成的哈希计算总次数**。
> - 实现要点：compiled 模式需要运行时编译每个索引用一次生成的内层 WASM 模块；
>   服务端只需单次求值，因此统一使用解释模式（实测单次校验 100–150µs）。

### 三、第二层：Instrumentation 环境质询

仅在 `comment_verify_instr_enabled` 为 `"true"` 时下发与校验。

**程序格式**：扁平的整数数组，每 3 个整数一个操作：`[opcode, a, b]`。共 24 个操作码：

| 编号 | 操作 | 语义 |
| --- | --- | --- |
| 0–13 | `CONST` `MOV` `AND` `OR` `XOR` `NAND` `ADD` `SUB` `MUL` `ROTL` `ROTR` `SHL` `SHR` `NOT` | 4 个 32 位有符号寄存器的整数运算（乘法为 32 位溢出截断，移位/旋转按 32 位语义） |
| 14–21 | `DOM_CREATE` `DOM_APPEND` `DOM_SET_TEXT` `DOM_SET_ATTR` `DOM_READ_TEXT` `DOM_READ_ATTR` `DOM_WALK_UP` `DOM_REMOVE` | 在真实 DOM 上建元素树并读写：写入的值都是程序自己算出来的，因此服务端能用「影子模型」独立推算 |
| 22–23 | `PROTO_JOIN` `PROTO_CHARCODE` | 通过真实原型链调用（`Array.prototype.join` / `String.prototype.charCodeAt`） |

- 元素标签候选：`div span p section b i em u`；读写属性名固定为 `data-v`。
- `DOM_WALK_UP(dst, steps)`：从栈顶节点沿 `parentElement` 向上最多 `steps` 步，累加各节点的 `data-v`，再叠加到 `dst`。
- 程序结尾保证把整棵树拆掉，客户端执行完不应留下任何节点。
- 操作码总数上限 240。

**程序生成（确定性 PRNG）**：用 SHA-256 计数器模式扩展种子 —— 把 4 字节大端计数器追加到 32 字节种子后求摘要，每次得到 8 个 32 位字，循环取用即可。刻意不用有状态的 PRNG，避免跨语言的初始化/溢出语义差异。

**期望值**：服务端用「影子 DOM 模型」解释同一段程序得到 `regs`；客户端必须用真实 DOM 执行得到相同结果。两侧语义必须逐位一致，`doc/vectors/instrumentation-v2.json` 是双方共用的固定向量（覆盖全部 24 个操作码）。

**环境向量**（客户端采集，服务端判定）：

| 字段 | 说明 |
| --- | --- |
| `cd` | `navigator.webdriver`：`-1` 表示 `undefined`，`0` 表示 `false`，`1` 表示 `true` |
| `ua` / `br` | `userAgent` 与 `userAgentData.brands` 拼接（各截断到 300 字符） |
| `ge` | 引擎标记：`1`=Blink，`2`=Gecko，`3`=WebKit，`0`=未知 |
| `dm` | `navigator.deviceMemory`，不支持为 `-1` |
| `tm` | 字体度量：同一探测串在 17 个字体栈下的宽度（**原始浮点值，不要取整**，否则会虚增下面的整数量化计数） |
| `lw` / `lh` | 布局探针的宽高（离屏元素，32px 字号） |
| `iw` `ih` `ow` `oh` | 视口与窗口尺寸 |
| `sw` `sh` | 屏幕宽高 |
| `ex` | `screen.isExtended`：`1`=是，`0`=否，`-1`=浏览器不支持该 API（Gecko / WebKit / 老 Chromium）。字段缺失按 `0` 处理 |
| `mob` | 是否移动端 |
| `nt` | 原生方法被改写的位掩码：`1`=canvas，`2`=webgl，`4`=permissions |

**判定规则**（`comment_verify_block_automated` 为 `"false"` 时只记录日志，不拦截）：

| 规则 | 触发条件 | 为何不误伤真人 |
| --- | --- | --- |
| `webdriver_true` | `cd === 1` | 规范定义的自动化标志，没有市售浏览器会设为 true |
| `webdriver_stripped` | Blink 引擎且 `cd === -1` | 真实 Chrome 永远暴露 `false` |
| `headless_token` | UA 或 brands 含 `HeadlessChrome` | 消费级浏览器不含该 token |
| `layout_zero` | `lw <= 0` 或 `lh <= 0` | 真实渲染引擎必然给出正的几何尺寸（jsdom 类环境恒为 0） |
| `gecko_contradiction` | Gecko 引擎却暴露 `deviceMemory` 或 `userAgentData` | Firefox 从未实现这两个 API |
| `window_exceeds_screen` | **仅 Blink 引擎**：`ow > sw + 4` 或 `oh > sh + 4`（`ex === 1` 或 `ex === -1` 时跳过） | 这条规则针对 CDP 的 `Emulation.setDeviceMetricsOverride`，而 CDP 与 `screen.isExtended` 都只在 Chromium 存在；Gecko / WebKit / 未知引擎拿不到扩展屏信号，跨屏与混合 DPI 下必然误伤，因此只记风险标记、不拦截 |
| `geometry_quantized` | 17 条字宽中至少 5 条为整数且至少有 2 个不同整数 | 单一字体系统不会命中；真实引擎返回小数 |
| `viewport_override` | 非移动端、视口与屏幕完全相等、且 `oh > ih`（存在浏览器 UI） | F11 / Fullscreen API 全屏时 `outer === inner`，此时视口占满屏幕是正常的，已跳过；移动端全屏同样跳过 |

只记录、**永不拦截**的风险标记：`native_tamper`（`nt !== 0`）、`few_font_metrics`（字宽采样不足 5 条）、`ua_missing`（UA 为空）、`window_exceeds_screen_unverified`（窗口超出屏幕，但当前引擎无法判断扩展屏，规则不拦截、只记录）。

> `ex` 的三态由新版评论组件下发；更早的组件在 Gecko / WebKit 上仍会发 `0`，
> 但服务端按引擎（`ge`）豁免，因此 Firefox 不会再被这条规则误拦。

> 隐私扩展（Canvas Blocker / Chameleon / Trace 等）会改写 `nt` 涉及的同一批原生方法，
> 所以它只能作为风险标记。已知误报风险：Tor Browser 的字体整数量化仍可能误伤；
> 混合 DPI 多显示器在 Gecko / WebKit 上只记风险标记，不再拦截。

### 四、签发挑战（POST `/api/verify/challenge`）

**请求体**：
```json
{
  "post_slug": "/posts/my-article",
  "post_url": "https://myblog.com/posts/my-article"
}
```

> `post_url` 是可选的第三个来源声明（前端传 `location.href`），与浏览器自动带上的
> `Origin` / `Referer` 一起参与来源校验；开启来源域名绑定时三处**存在的**来源都必须命中白名单。

**响应（开启验证）**：
```json
{
  "code": 200,
  "message": "Challenge issued",
  "data": {
    "enabled": true,
    "version": 2,
    "provider": "pow",
    "post_slug": "/posts/my-article",
    "challenge_id": "7Yb1pQ2wS9kLzXcV3nRf4A",
    "prefix": "eyJ2IjoyLCJjaWQiOiI3WGIxcFEyd1M5a0x6WGNWM25SZjRBIiwiaXBoIjoiYTFiMmMzZDRlNWY2N2E4YiIsImlhdCI6MTczMDAwMDAwMDAwMH0",
    "sig": "5mQ8x1vTn0pLbE2sKd9cRw7yUa4hGf6jZo3iNq8tVm0",
    "expires_in": 600,
    "pow": {
      "algo": "hashwx",
      "c": "a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f801",
      "d": 250000,
      "n": 65536,
      "count": 4
    },
    "instr": {
      "ops": [0, 0, 12345, 14, 0, 0, 15, 0, 0, 17, 0, 0],
      "fonts": 17
    }
  }
}
```

- `instr` 仅在 `comment_verify_instr_enabled` 为 `"true"` 时出现；未开启时该字段整个缺席。
- `provider` 固定为 `"pow"`；第三方模式的响应形状见「八、可选第三方验证」。
- `prefix` 是 base64url 编码的载荷 `{"v":2,"cid":…,"iph":…,"slug":…,"iat":…}`（**字段顺序固定**），由 `sig` 做 HMAC-SHA256 签名。开启来源域名绑定时载荷**末尾追加** `org`（来源域名哈希），即 `{"v":2,…,"iat":…,"org":"…"}`；未开启时该字段整个缺席，形状与旧版本完全一致。
- **挑战绑定文章**：载荷里的 `slug` 就是本次请求的 `post_slug`。提交答案时请求体里的 `post_slug` 必须与它**完全一致**，否则返回 `reason: "slug mismatch"`。
  这是必需的：`/api/verify/solution` 的 `post_slug` 来自未签名的请求体，若不与挑战绑定，一次工作量证明就能在同一 IP 上换成**任意文章**的票据，跨文章防护等于不存在。
  两处必须使用**同一套净化规则**处理 `post_slug`（对 `post_slug` 应用 `checkContent` 后按 **Unicode 码点**截断到 200），否则会出现「同一篇文章两次净化结果不同」的假拒绝。三端口径由 `doc/vectors/sanitize-v2.json` 钉死 —— 注意截断单位是**码点**，不是 UTF-16 码元、也不是字节：按码元切可能切出孤立代理项，按字节切会把多字节字符切成非法 UTF-8，两者都会让三端结果不一致。
- `c` 虽不参与签名，但服务端在校验时会用（密钥, cid）重新派生；用错 `c` 必然被拒。
- 挑战有效期 10 分钟，且与来源 IP 绑定。

**响应（验证已关闭）**：
```json
{
  "code": 200,
  "message": "Verification disabled",
  "data": {
    "enabled": false,
    "version": 2
  }
}
```

> 前端在 `enabled` 为 `false` 时不应渲染验证框。

### 五、提交答案（POST `/api/verify/solution`）

**请求体**：
```json
{
  "post_slug": "/posts/my-article",
  "post_url": "https://myblog.com/posts/my-article",
  "prefix": "eyJ2IjoyLCJjaWQiOiI3WGIxcFEyd1M5a0x6WGNWM25SZjRBIiwi...",
  "sig": "5mQ8x1vTn0pLbE2sKd9cRw7yUa4hGf6jZo3iNq8tVm0",
  "nonces": ["58284", "12901", "77310", "4023"],
  "elapsed_ms": 1840,
  "hp": "",
  "instr": {
    "regs": [16, 0, 45, 0],
    "env": { "cd": 0, "ua": "Mozilla/5.0 …", "ge": 1, "tm": [10.5, 10.75], "lw": 120.5, "lh": 32.25 },
    "lw": 120.5,
    "lh": 32.25,
    "tm": [10.5, 10.75]
  }
}
```

> - `nonces` 是与子挑战一一对应的 **u64 十进制字符串**数组，长度必须等于 `pow.count`。
> - `post_url` 与签发挑战时一样参与来源校验；开启域名绑定时必须与挑战签发的域名一致，否则返回 `domain mismatch`。
> - `hp` 为蜜罐字段，字段名由评论列表接口下发的 `verify_honeypot` 决定。真人始终提交空值；后端一旦发现非空即判定为脚本并直接拒绝。
> - `instr` 在服务端开启第二层时必须携带（`env` / `lw` / `lh` / `tm` 用于环境判定，`regs` 用于程序结果比对）。
> - 最小解题耗时下限为 **50ms**（仅用于拦截预置答案/缓存响应；下限过高会误伤多核高性能机器），上限为挑战有效期。
>
> 使用第三方 provider 时请求体改为 `{ "post_slug", "post_url", "provider_token", "challenge_id"?, "elapsed_ms"?, "hp"? }`，
> 不再需要 `prefix` / `sig` / `nonces` / `instr`；详见「八、可选第三方验证」。

**响应（成功）**：
```json
{
  "code": 200,
  "message": "Verification passed",
  "data": {
    "enabled": true,
    "version": 2,
    "ticket": "eyJ2IjoyLCJpcGgiOiJhMWIyYzNkNGU1ZjY3YThiIiwic2x1ZyI6Ii9wb3N0cy9teS1hcnRpY2xlIiwiaWF0IjoxNzMwMDAwMDAwMDAwLCJleHAiOjE3MzAwMDAzMDAwMDAsImp0aSI6IkxnTjZ4UTJ3In0.9rT2mVpQ4xLbE8sKd1cRw7yUa4hGf6jZo3iNq8tVm0",
    "expires_in": 300
  }
}
```

> 票据（版本 `v: 2`）有效期 5 分钟，绑定来源 IP 与 `post_slug`；开启来源域名绑定时还额外绑定来源域名（载荷末尾的 `org`），前端刷新页面会重新发起验证。

**响应（失败）**：
```json
{
  "code": 403,
  "message": "Verification failed",
  "reason": "insufficient work"
}
```

> `reason` 仅用于调试与日志定位。第一层可能取值：`missing challenge`、`bad signature`、
> `malformed prefix`、`malformed payload`、`PROTOCOL_OUTDATED`、**`slug mismatch`**、
> **`domain required`**、**`domain mismatch`**、`challenge expired`、
> `challenge from the future`、`ip mismatch`、`implausible timing`、`challenge already used`、
> `malformed spec`、`malformed challenge`、`solution count mismatch`、`bad nonce`、`insufficient work`。
> 第二层可能取值：`malformed registers`、`program result mismatch`，
> 以及命中自动化规则时的 `automated browser detected: <规则名列表>`。
> 第三方模式可能取值：`missing provider token`、`malformed provider token`、
> `provider verification failed`、`provider hostname mismatch`、`provider unavailable`。
> 蜜罐命中时为 `honeypot`；**来源不在白名单内（或白名单不可用）时为接口层的 `DOMAIN_NOT_ALLOWED`**（HTTP 403，早于算力校验）。
>
> 判定顺序（顺序会影响返回的 reason）：签名 → JSON 解析 → 是否为对象 → **协议版本** → 字段形状
> → **文章绑定** → **来源域名绑定** → 时效 → IP → 时序 → 工作量 → 防重放 → 第二层。
> 协议版本先于字段形状是刻意的：v1 载荷既没有 `v` 也没有 `slug`，否则会被误判成 `malformed payload`。
> 域名绑定也早于算力：`domain mismatch` **不消耗挑战**（不会写进已用集合），避免一次跨域误报逼真人重新解题。

> **防重放**：挑战是**单次使用**的 —— 兑换成功（或第二层校验失败）之后，同一 `prefix` 不能再提交。
> 第二层校验发生在挑战被标记为已用之后，这是有意的：否则攻击者可以用同一个已通过算力证明的挑战
> 反复更换环境向量，直到凑出一个能通过自动化检测的组合。

### 六、来源域名绑定（`comment_verify_domain_enabled`）

默认**关闭**。开启后，无感验证的**签发、兑换、投评论**三处都要求请求来源命中
`allow_origin` 白名单，并把来源域名的加盐哈希签进挑战与票据：

```
org = hex(SHA256("org:" + secret + ":" + 归一化来源))[:16]   // 与 iph 同构
```

| 环节 | 行为 |
| --- | --- |
| `POST /api/verify/challenge` | 来源不命中 → `403 DOMAIN_NOT_ALLOWED`，**不签发挑战**（只写一条 `fail` 认证记录） |
| `POST /api/verify/solution` | 来源不命中 → `403 DOMAIN_NOT_ALLOWED`；来源与挑战载荷里的 `org` 不一致 → `403 reason: "domain mismatch"` |
| `POST /api/comments` | 来源不命中 → `403 DOMAIN_NOT_ALLOWED`；票据里的 `org` 与本次来源不一致 → `403 VERIFY_REQUIRED` |

**来源如何确定**（三端一致，口径复用 `doc/vectors/origin-v1.json`）：

1. 候选项按 **`Origin` → `Referer` → `post_url`** 的顺序取第一个可解析（http/https）者作为「本次请求代表的来源」；
2. 所有**已声明**的候选项都必须命中白名单，任一不命中即拒绝；
3. 一个候选项都没有、或某个已声明值无法解析（`Origin: null`、相对路径的 `post_url`、非 http(s) scheme）→ 一律拒绝（fail-closed）。

**与写接口的普通来源校验的区别只有两点**（这正是它值得单独开关的原因）：

- **白名单不可用时不是放行而是拒绝**：`allow_origin` 留空 / 只有空白 / 含 `*` 时，
  普通来源校验会 `skip`（保持旧版本行为），而域名绑定 fail-closed
  （判定码 `deny:no_whitelist`）。也就是说「填了 `*` 等于裸奔」在这一层不再成立；
  配置疏漏会让验证整体不可用，面板会就此给出醒目告警。
- **域名被签进凭证**：为 A 域名签发的挑战无法在 B 域名兑换，票据同理。
  一次认证的域名链是 `挑战 → 票据 → 评论提交`。

**它挡得住什么、挡不住什么**（务必如实理解）：

- ✅ 挡住**浏览器侧**的跨域滥用：`fetch` 不允许页面自定义 `Origin`，
  所以「fork 一份组件、把 `apiUrl` 指向别人的后端」在自己的页面上必然带着自己的域名来，
  会被直接拒绝 —— 这是最常见的滥用形态，而且与站点是否配置了 `allow_origin` 无关。
- ✅ 挡住**跨站点搬运凭证**：A 域名算出的挑战/票据不能拿去 B 域名用。
- ⚠️ **挡不住伪造请求头的服务端转发**：`Origin` / `Referer` / `post_url` 都是请求方可以伪造的，
  对方在自己的服务器上补上白名单域名照样能穿过这一层（项目在 `origin.ts` 里对普通来源校验
  有同样的说明）。这道闸门抬高的是滥用成本，**不是密码学边界**；真正的边界需要站点级令牌，
  或 CDN 侧的 TLS/机器人指纹能力。
- ℹ️ 被拒的请求同样会写认证记录（`reason = domain:deny:*`，`origin` = 观测到的域名），
  便于博主在「认证记录」页发现是谁在尝试中转。

> 兼容性：开关关闭时挑战/票据载荷里**完全不出现** `org`，与旧版本逐字节一致；
> 开关中途打开时，手上那份没有 `org` 的挑战会返回 `domain required`（前端重新验证一次即可，属可重试失败）。

### 七、相关设置项

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| `comment_verify_enabled` | `"false"` | 总开关，默认关闭 |
| `comment_verify_difficulty` | `"1000000"` | **访客需要完成的哈希计算总次数**（协议 v2 语义），有效范围 1000–1000000000，按 4 个子挑战均分。**兼容 v1 旧值**：≤26 的值按 `2^值` 迁移（视为旧的前导 0 比特数），且上限钳到 2^20。**`"0"`、负数或解析不出数字时退回默认强度 `1000000`**（视为配置无效，安全的失败方向）；合法但低于下限的值才钳到 1000；`parseInt` 容忍尾部垃圾（与 v1 一致，`"1.5x"` 解析为 `1`） |
| `comment_verify_instr_enabled` | `"false"` | 第二层环境质询开关，默认关闭 |
| `comment_verify_block_automated` | `"false"` | 第二层命中自动化特征时是否拒绝，默认只记录日志 |
| `comment_verify_provider` | `"pow"` | 验证方式：`pow`（默认）/ `turnstile` / `hcaptcha` / `cap`；空串归一为 `pow` |
| `comment_verify_turnstile_site_key` | `""` | Turnstile 公开 Site Key（第三方模式下发到挑战响应） |
| `comment_verify_turnstile_secret_key` | `""` | Turnstile Secret Key（敏感字段，不对外读取/导出置空） |
| `comment_verify_hcaptcha_site_key` | `""` | hCaptcha 公开 Site Key |
| `comment_verify_hcaptcha_secret_key` | `""` | hCaptcha Secret Key（敏感字段，不对外读取/导出置空） |
| `comment_verify_cap_instance_url` | `""` | 自部署 Cap 实例根地址（如 `https://cap.example.com`，无尾斜杠） |
| `comment_verify_cap_site_key` | `""` | Cap 公开 Site Key |
| `comment_verify_cap_secret_key` | `""` | Cap Secret Key（敏感字段，不对外读取/导出置空） |
| `comment_verify_cap_widget_url` | `""` | 可选 Cap 组件脚本地址；留空使用内置 CDN 默认值，完全自托管可填 `<实例>/assets/widget.js` |
| `comment_verify_domain_enabled` | `"false"` | 来源域名绑定开关，默认关闭。复用 `allow_origin` 白名单；白名单为空或含 `*` 时 **fail-closed**（一律拒绝） |
| `comment_verify_retention_days` | `"30"` | 认证记录（`VerifyRecord`）保留天数：`0` 或负数 = 永久保留，上限 3650，非法值按 30 处理；超期记录由三端惰性清理自动删除 |
| `comment_verify_log_challenge` | `"true"` | 是否记录「签发挑战」事件（非 `"false"` 即记录）。关闭后只记录通过/失败，可显著降低写入量，代价是看不到「签发了但没人提交答案」的流失 |
| `comment_verify_secret` | 自动生成 | 服务端签名密钥，首次使用时自动生成并写入 `Settings` 表，不对外提供读写 |

### 八、可选第三方验证（Turnstile / hCaptcha / Cap）

由 `comment_verify_provider` 选择 `"turnstile"`、`"hcaptcha"` 或 `"cap"` 时，浏览器侧不再计算 HashWX，
改由站点组件向 provider 获取 token，后端向 provider 的 siteverify 校验后仍签发同一套 v2 票据。
`POST /api/comments` 契约**完全不变**（仍只校验 `verify_ticket`）。

**挑战（POST `/api/verify/challenge`）**：仍先做 `isVerifyEnabled` 与来源域名绑定校验；
开启第三方时只返回 provider 配置：

```json
{
  "code": 200,
  "message": "Challenge issued",
  "data": {
    "enabled": true,
    "version": 2,
    "provider": "turnstile",
    "site_key": "0x4AAAAA...",
    "post_slug": "/posts/my-article",
    "challenge_id": "7Yb1pQ2wS9kLzXcV3nRf4A"
  }
}
```

- 不下发 `pow` / `instr` / `prefix` / `sig` / `expires_in`。
- `challenge_id` 只用于 `VerifyRecord` 日志串联，不参与安全判定。
- `comment_verify_log_challenge` 为 true 时仍写一条 `challenge` 认证记录，`difficulty` 记为 NULL。
- 已启用第三方但 site key / secret key 缺失时 fail-closed 返回 500（`Internal server error`），不降级为 PoW。

Cap 模式（`provider: "cap"`）在挑战响应里额外返回 `cap_api_endpoint` 与 `cap_widget_url`：

```json
{
  "code": 200,
  "message": "Challenge issued",
  "data": {
    "enabled": true,
    "version": 2,
    "provider": "cap",
    "site_key": "<cap-site-key>",
    "cap_api_endpoint": "https://cap.example.com/<cap-site-key>/",
    "cap_widget_url": "https://cdn.jsdelivr.net/npm/cap-widget@0.1.69",
    "post_slug": "/posts/my-article",
    "challenge_id": "7Yb1pQ2wS9kLzXcV3nRf4A"
  }
}
```

- `cap_api_endpoint` 为 `<实例地址>/<site_key>/`；`cap_widget_url` 取 `comment_verify_cap_widget_url`，留空时为内置 CDN 地址。
- 浏览器加载 `cap_widget_url` 对应的 Cap 组件脚本，通过 `<cap-widget data-cap-api-endpoint="...">` 完成验证，`solve` 事件拿到 token 后按下方第三方兑换请求提交。

**兑换（POST `/api/verify/solution`）**：
请求体为 `{ "post_slug", "post_url", "provider_token", "challenge_id"?, "elapsed_ms"?, "hp"? }`。
provider 由服务端当前设置决定，请求体里的 `provider` 字段被忽略。`provider_token` 必填、trim 后长度 1–8192：
缺失/空串返回 reason `missing provider token`，非字符串或超长返回 `malformed provider token`。
校验顺序：来源域名绑定 → 蜜罐 → provider token 形状 → 调用 siteverify → hostname 校验 → 签发票据。

- Turnstile：POST `https://challenges.cloudflare.com/turnstile/v0/siteverify`，
  `application/x-www-form-urlencoded` 字段 `secret` / `response` / `remoteip` / `action=momo_comment`；
  provider 返回的 `action` 存在时必须等于 `momo_comment`。
- hCaptcha：POST `https://api.hcaptcha.com/siteverify`，字段 `secret` / `response` / `sitekey` / `remoteip`。
- Cap：POST `<实例地址>/<site_key>/siteverify`（`application/json`，字段 `secret` / `response`）；服务端只要求返回 `success === true`，Cap 未返回 `hostname` 时跳过 hostname 校验。配置缺失同样 fail-closed 返回 500。
- 服务端对 siteverify 的响应要求 `success === true`；网络错误、5 秒超时、非 2xx 或非 JSON 响应返回
  `reason: "provider unavailable"`，`success` 不为 true / Turnstile action 不匹配返回 `provider verification failed`。
- 若 provider 返回 `hostname`，且本次请求按现有 `Origin` → `Referer` → `post_url` 规则能解析出期望来源 host，
  两者（忽略大小写、端口）不一致时返回 `reason: "provider hostname mismatch"`；无法解析时跳过。
- 成功仍返回与 PoW 相同的 `200 { "message": "Verification passed", "data": { "enabled": true, "version": 2, "ticket", "expires_in": 300 } }`；
  票据仍由现有 `createTicket(ip, postSlug, orgHash)` 生成并绑定 IP / 文章 / 来源域名，评论提交仍用 `verify_ticket`。
- 失败沿用 `403 { "message": "Verification failed", "reason": "..." }`；认证记录写 `fail`，`difficulty` 记为 NULL，
  `reason` 记录上述原因；服务端绝不把 `provider_token` / Secret Key 写入日志或数据库。

> 与 PoW 的差异：第三方 token 本身不携带 `post_slug`，文章/IP/域名绑定由最终签发的票据保证；
> 标准 hCaptcha 没有 Turnstile 的 `action` 字段。旧版评论组件在第三方模式收到没有 `pow` 的挑战时
> 会提示后端版本过旧，需升级组件；全局协议号 `verify_version` 仍为 `"2"`。

### 九、版本与兼容性

| 项目 | 协议 v1（包版本 1.5.0 及更早） | 协议 v2（包版本 1.6.0 起） |
| --- | --- | --- |
| 挑战响应字段 | `difficulty`（前导 0 比特数） | `version`、`pow.{c,d,n,count}`、可选 `instr` |
| 第一层算法 | `SHA256(prefix + ":" + nonce)` 前导 0 比特 | HashWX（一次性生成函数） |
| 答案字段 | `nonce`（单个） | `nonces`（u64 十进制字符串数组） |
| 难度语义 | 前导 0 比特数（8–26） | 总哈希计算次数（1000–1e9） |
| 票据版本 | `v: 1` | `v: 2` |
| 挑战重放 | 按 `cid:nonce` 去重 | 挑战单次使用 |
| 最小解题耗时 | 300ms | 50ms |
| 来源域名绑定 | 无 | 可选（载荷末尾追加 `org`，默认关闭） |

- **旧前端 + 新后端**：旧前端签发的 `prefix` 载荷 `v` 为 1，新后端返回 `reason: "PROTOCOL_OUTDATED"` 而不是笼统的失败原因。
- **新前端 + 旧后端**：挑战响应里没有 `pow`，新前端会显示「验证服务版本过旧，请联系博主升级」，并禁用无效的重试按钮。
- **`org` 字段是向后兼容的追加**：`prefix` 对前端是不透明串（前端只原样回传），因此
  旧版前端配新版后端、新版前端配旧版后端都能工作；只有三端**服务端实现**之间必须同步升级，否则
  一端签发的挑战在另一端无法通过域名绑定（这与协议 v2 的其它口径要求相同）。
- 评论列表接口下发 `verify_version`（当前为 `"2"`），便于前端做前后端配套判断。
- 浏览器需要支持 WebAssembly（第一层必需）；不支持时前端会提示「浏览器版本过低，不支持验证」。**v2 不提供纯 JS 降级路径**。


---
