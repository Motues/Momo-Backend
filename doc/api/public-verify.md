# 公开接口 · 验证

> 分类：公开接口 / 邮箱与人机验证 · 入口：[API 文档索引](../api.md)

## 验证邮箱（GET `/api/verify-email/verify`）

从验证邮件链接访问的 HTML 页面（非 JSON）。**查询参数**：`token`（必需）、`email`（必需）。成功显示「邮箱验证成功！共 N 条评论已通过审核。」；失败显示具体错误原因（链接无效、已过期等）。

**限流**：与 `/api/link-sync/confirm`、`/api/link-dormant/*` 共享同一个固定令牌桶（同 IP 每 60 秒最多 30 次）；超限返回 `429` + `{"code":429,"message":"Too many requests. Please slow down."}`。

## 人机验证（无感验证 · 协议 v2）

`comment_verify_enabled`（默认 `"false"`）控制开关；`comment_verify_provider` 为 `"pow"`（默认，HashWX）或 `"turnstile"` / `"hcaptcha"` / `"cap"`（第三方，第八节）。PoW 流程：`POST /api/verify/challenge` 取挑战 → 第一层 HashWX（及开启时的第二层程序与环境采集）→ `POST /api/verify/solution` 换 `ticket` → 评论提交携带 `verify_ticket` 校验。来源域名绑定（`comment_verify_domain_enabled`，默认关闭）是可选第三道闸门（第六节）；第三方 provider 下难度与第二层开关不生效，其余复用。协议 v2 与 v1 不兼容（第九节）。

### 二、第一层：HashWX 工作量证明

算法为 [tevador/hashwx](https://github.com/tevador/hashwx) v1.0.0（LGPL-3.0）。服务端不保存挑战状态：`c` 由签名密钥与 `cid`（随机 16 字节的 base64url）派生；参数 `count = 4`、`n = 65536`、`d = round(总难度 / count)`，`nonce` 为 u64、JSON 中用十进制字符串；总难度取 `comment_verify_difficulty`，语义为访客需完成的哈希计算总次数。

### 三、第二层：Instrumentation 环境质询

仅 `comment_verify_instr_enabled = "true"` 时下发与校验。程序为扁平整数数组，每 3 个整数为 `[opcode, a, b]`，24 个操作码，上限 240 个操作；客户端须在真实 DOM 执行并由服务端影子模型比对得到相同 `regs`（固定向量 `doc/vectors/instrumentation-v2.json`），程序结尾拆除整棵树。挑战下发 `instr: { ops, fonts: 17 }`；答案 `instr` 为 `{ regs, env, lw, lh, tm }`。

**环境向量 `env`**：`cd`（`navigator.webdriver`：`-1` undefined / `0` false / `1` true）、`ua` / `br`（UA / brands，各截断 300）、`ge`（`1` Blink / `2` Gecko / `3` WebKit / `0` 未知）、`dm`（`deviceMemory`，不支持 `-1`）、`tm`（17 个字体栈宽度）、`lw` / `lh`（32px 布局探针宽高）、`iw` / `ih` / `ow` / `oh`（视口/窗口）、`sw` / `sh`（屏幕）、`ex`（`isExtended`：`1` 是 / `0` 否 / `-1` 不支持，缺失按 `0`）、`mob`（移动端）、`nt`（原生方法改写掩码：`1` canvas / `2` webgl / `4` permissions）。

**判定**（`comment_verify_block_automated = "false"` 时只记日志不拦截）：自动化规则包括 `webdriver_true`、`webdriver_stripped`、`headless_token`、`layout_zero`、`gecko_contradiction`、`window_exceeds_screen`、`geometry_quantized`、`viewport_override`；风险标记 `native_tamper`、`few_font_metrics`、`ua_missing`、`window_exceeds_screen_unverified` 永不拦截。

### 四、签发挑战（POST `/api/verify/challenge`）

**限流**：按客户端 IP 限流，默认 60 次/60 秒（`verify_challenge_rate_limit` / `verify_challenge_rate_window_seconds`，`0` 关闭）；超限返回 `429` + `{"code":429,"message":"Too many requests. Please slow down."}`，不签发挑战、不写认证记录，且早于请求体解析与验算。

**请求体**：`{ "post_slug", "post_url" }`；`post_url` 可选，与 `Origin` / `Referer` 一起做来源校验（开启域名绑定时所有已声明来源均须命中白名单）。

**响应（开启验证）**：`200`，`message: "Challenge issued"`，`data`：`enabled: true`、`version: 2`、`provider: "pow"`、`post_slug`、`challenge_id`、`prefix`、`sig`、`expires_in: 600`、`pow: { algo: "hashwx", c, d: 250000, n: 65536, count: 4 }`、可选 `instr: { ops, fonts: 17 }`（仅第二层开启时出现）。`prefix` 为 base64url 编码、字段顺序固定的载荷 `{"v":2,"cid":…,"iph":…,"slug":…,"iat":…}`，`sig` 为 HMAC-SHA256；开启域名绑定时末尾追加 `org`，关闭时不出现。载荷 `slug` 与答案 `post_slug` 均按同一规则净化（`checkContent` 后按 Unicode 码点截断到 200，见 `doc/vectors/sanitize-v2.json`），不一致返回 `reason: "slug mismatch"`；`c` 不参与签名，但校验时由 `(secret, cid)` 派生。有效期 10 分钟，绑定来源 IP。

**响应（验证关闭）**：`200`，`message: "Verification disabled"`，`data: { "enabled": false, "version": 2 }`；前端不应渲染验证框。

### 五、提交答案（POST `/api/verify/solution`）

**限流**：按客户端 IP 限流，默认 30 次/60 秒（`verify_solution_rate_limit` / `verify_solution_rate_window_seconds`，`0` 关闭）；超限返回 `429` + `{"code":429,"message":"Too many requests. Please slow down."}`，不进入验算、不写认证记录。

**请求体（PoW）**：`{ "post_slug", "post_url", "prefix", "sig", "nonces": ["…"], "elapsed_ms", "hp", "instr": { "regs": [...], "env": {...}, "lw": ..., "lh": ..., "tm": [...] } }`。`nonces` 为对应子挑战的 u64 十进制字符串数组，长度须等于 `pow.count`；`post_url` 须与挑战域名一致，否则 `domain mismatch`；`hp` 为蜜罐字段（字段名取自 `verify_honeypot`），留空，非空拒绝为 `honeypot`；第二层开启时 `instr` 必填（`regs` 比对结果，其余判定环境）。最小解题耗时 50ms，上限为挑战有效期。第三方请求体为 `{ "post_slug", "post_url", "provider_token", "challenge_id"?, "elapsed_ms"?, "hp"? }`，无需 `prefix` / `sig` / `nonces` / `instr`。

**响应（成功）**：`200`，`message: "Verification passed"`，`data: { "enabled": true, "version": 2, "ticket": "…", "expires_in": 300 }`。票据 `v: 2` 有效期 5 分钟，绑定来源 IP、`post_slug` 与（开启时的）来源域名 `org`。

**响应（失败）**：`403`，`message: "Verification failed"`，`reason` 仅用于调试与日志：第一层 `missing challenge`、`bad signature`、`malformed prefix`、`malformed payload`、`PROTOCOL_OUTDATED`、`slug mismatch`、`domain required`、`domain mismatch`、`challenge expired`、`challenge from the future`、`ip mismatch`、`implausible timing`、`challenge already used`、`malformed spec`、`malformed challenge`、`solution count mismatch`、`bad nonce`、`insufficient work`；第二层 `malformed registers`、`program result mismatch`、`automated browser detected: <规则名列表>`；第三方 `missing provider token`、`malformed provider token`、`provider verification failed`、`provider hostname mismatch`、`provider unavailable`；蜜罐 `honeypot`；来源不在白名单或不可用时返回接口层 `403 DOMAIN_NOT_ALLOWED`（早于算力）。判定顺序：签名 → JSON 解析 → 对象 → 协议版本 → 字段形状 → 文章绑定 → 来源域名绑定 → 时效 → IP → 时序 → 工作量 → 防重放 → 第二层（协议版本先于字段形状以识别 v1；`domain mismatch` 不消耗挑战）。防重放：挑战单次使用，兑换成功或第二层失败后同一 `prefix` 不可再用（第二层校验在标记已用后）。

### 六、来源域名绑定（`comment_verify_domain_enabled`）

默认关闭。开启后，挑战签发、答案兑换、评论提交都要求来源命中 `allow_origin` 白名单，并把来源域名哈希 `org` 签进挑战与票据：挑战不命中 → `403 DOMAIN_NOT_ALLOWED` 且不签发（写一条 `fail` 认证记录）；兑换不命中 → `403 DOMAIN_NOT_ALLOWED`，挑战无 `org` → `reason: "domain required"`，与挑战 `org` 不一致 → `reason: "domain mismatch"`；评论提交不命中 → `403 DOMAIN_NOT_ALLOWED`，票据 `org` 不一致 → `403 VERIFY_REQUIRED`。

**来源判定**（同 `origin-v1.json`）：按 `Origin` → `Referer` → `post_url` 取第一个可解析的 http/https 来源，所有已声明候选项均须命中白名单；全缺或不可解析（`Origin: null`、相对 `post_url`、非 http(s)）一律拒绝。`allow_origin` 为空、仅空白或含 `*` 时拒绝而不放行（`deny:no_whitelist`）；域名被签入「挑战 → 票据 → 评论提交」。仅挡浏览器侧跨域与凭证搬运，**挡不住**伪造 `Origin` / `Referer` / `post_url` 的服务端转发（非密码学边界）。关闭时载荷无 `org`，旧挑战返回 `domain required`，重新验证即可。

### 七、相关设置项

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| `comment_verify_enabled` | `"false"` | 总开关 |
| `comment_verify_difficulty` | `"1000000"` | 哈希总次数，范围 1000–1000000000，按 4 个子挑战均分；兼容 v1：≤26 按 `2^值`（封顶 `2^20`）；`"0"`、负数或无法解析回落 `1000000`；低于下限钳到 1000 |
| `comment_verify_instr_enabled` | `"false"` | 第二层环境质询开关 |
| `comment_verify_block_automated` | `"false"` | 第二层命中自动化特征时是否拒绝；默认只记日志 |
| `comment_verify_provider` | `"pow"` | `pow` / `turnstile` / `hcaptcha` / `cap`；空串归一为 `pow` |
| `comment_verify_turnstile_site_key` / `comment_verify_turnstile_secret_key` / `comment_verify_hcaptcha_site_key` / `comment_verify_hcaptcha_secret_key` / `comment_verify_cap_site_key` / `comment_verify_cap_secret_key` | `""` | 三家 provider 的 Site Key / Secret Key（Secret 敏感，读写处均置空） |
| `comment_verify_cap_instance_url` | `""` | 自部署 Cap 实例根地址（无尾斜杠） |
| `comment_verify_cap_widget_url` | `""` | Cap 组件脚本地址；留空用内置 CDN，自托管可填 `<实例>/assets/widget.js` |
| `comment_verify_domain_enabled` | `"false"` | 来源域名绑定开关；复用 `allow_origin`，白名单为空或含 `*` 时 fail-closed |
| `comment_verify_retention_days` | `"30"` | 保留天数：`0` 或负数永久保留，上限 3650，非法值按 30；超期惰性清理 |
| `comment_verify_log_challenge` | `"true"` | 是否记录签发挑战（非 `"false"` 即记录） |
| `comment_verify_secret` | 自动生成 | 首次使用生成并写入 `Settings`，不对外读写 |
| `verify_challenge_rate_limit` | `"60"` | 挑战签发限流次数（`0–100000`，`0` 关闭） |
| `verify_challenge_rate_window_seconds` | `"60"` | 挑战签发限流窗口（`1–86400` 秒） |
| `verify_solution_rate_limit` | `"30"` | 答案校验限流次数（`0–100000`，`0` 关闭） |
| `verify_solution_rate_window_seconds` | `"60"` | 答案校验限流窗口（`1–86400` 秒） |

### 八、可选第三方验证（Turnstile / hCaptcha / Cap）

provider 为 `"turnstile"`、`"hcaptcha"` 或 `"cap"` 时，浏览器获取 provider token，后端 siteverify 后仍签发同一套 v2 票据；`POST /api/comments` 仍只校验 `verify_ticket`。

**挑战（POST `/api/verify/challenge`）**：仍校验开关与域名绑定；成功返回 `enabled: true`、`version: 2`、`provider`、`site_key`、`post_slug`、`challenge_id`，`cap` 另含 `cap_api_endpoint`（`<实例地址>/<site_key>/`）与 `cap_widget_url`（设置值，留空用内置 CDN）；不下发 `pow` / `instr` / `prefix` / `sig` / `expires_in`。`challenge_id` 仅用于日志串联；`comment_verify_log_challenge` 为 true 时写 `challenge` 记录（`difficulty` 为 NULL）。site key / secret key 缺失时返回 `500 Internal server error`（不降级 PoW）。

**兑换（POST `/api/verify/solution`）**：请求体 `{ "post_slug", "post_url", "provider_token", "challenge_id"?, "elapsed_ms"?, "hp"? }`；provider 以服务端设置为准（请求体 `provider` 忽略）。`provider_token` 必填、trim 后 1–8192：缺失/空串 → `missing provider token`，非字符串或超长 → `malformed provider token`。顺序：域名绑定 → 蜜罐 → token 形状 → siteverify → hostname → 签发票据。

- Turnstile：POST `https://challenges.cloudflare.com/turnstile/v0/siteverify`（表单 `secret`、`response`、`remoteip`、`action=momo_comment`）；返回 `action` 存在时须等于 `momo_comment`。
- hCaptcha：POST `https://api.hcaptcha.com/siteverify`（字段 `secret`、`response`、`sitekey`、`remoteip`）。
- Cap：POST `<实例地址>/<site_key>/siteverify`（JSON `secret`、`response`）；只要求 `success === true`，未返回 `hostname` 时跳过 hostname 校验；配置缺失也返回 `500`；组件用 `<cap-widget data-cap-api-endpoint="...">` 取 token。
- siteverify 须 `success === true`；网络错误、5 秒超时、非 2xx 或非 JSON → `provider unavailable`；`success` 非 true 或 Turnstile action 不匹配 → `provider verification failed`。
- 返回 `hostname` 且请求按 `Origin` → `Referer` → `post_url` 可解析出期望 host 时，忽略大小写与端口后不一致 → `provider hostname mismatch`；无法解析跳过。

成功响应同 PoW（`200`、`message: "Verification passed"`、`enabled: true`、`version: 2`、`ticket`、`expires_in: 300`），票据仍绑定 IP / 文章 / 来源域名；失败 `403 Verification failed` + `reason`，写 `fail` 记录（`difficulty` 为 NULL）；不记录 `provider_token` 或 Secret Key。标准 hCaptcha 无 `action`；第三方 token 不含 `post_slug`，绑定由票据保证；旧版组件在第三方模式收到无 `pow` 的挑战会提示升级；`verify_version` 仍为 `"2"`。

### 九、版本与兼容性

协议 v2 与 v1 不兼容：挑战字段改为 `version`、`pow.{c,d,n,count}` 与可选 `instr`；第一层算法改为 HashWX（v1 为 `SHA256(prefix + ":" + nonce)` 前导 0 比特）；答案改为 `nonces`（u64 十进制字符串数组）；难度语义改为总哈希次数（1000–1e9）；票据 `v: 2`；挑战单次使用；最小解题耗时 50ms；新增可选来源域名绑定（载荷末尾追加 `org`）。

- 旧前端 + 新后端：v1 `prefix` 返回 `reason: "PROTOCOL_OUTDATED"`。
- 新前端 + 旧后端：挑战响应无 `pow`，前端提示「验证服务版本过旧，请联系博主升级」并禁用重试。
- `org` 为向后兼容的末尾追加字段，`prefix` 对前端不透明；新旧前端组合均可用，但三端服务端需同步升级。
- 评论列表下发 `verify_version`（当前 `"2"`）供配对；浏览器需支持 WebAssembly，否则提示「浏览器版本过低，不支持验证」，**v2 不提供纯 JS 降级路径**。
