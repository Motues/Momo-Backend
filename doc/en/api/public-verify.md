# Public API · Verification

> Category: Public API / Email and human verification · Index: [API documentation index](../api.md)

## Verify email (GET `/api/verify-email/verify`)

HTML page (not JSON) opened from the email verification link. **Query parameters**: `token` (required), `email` (required). Success displays "邮箱验证成功！共 N 条评论已通过审核。"; failure displays the specific error reason (invalid link, expired, etc.).

## Human verification (Invisible verification · Protocol v2)

`comment_verify_enabled` (default `"false"`) is the switch; `comment_verify_provider` is `"pow"` (default, HashWX) or `"turnstile"` / `"hcaptcha"` / `"cap"` (third-party, section 8). PoW flow: `POST /api/verify/challenge` obtains a challenge → layer 1 HashWX (and, when enabled, the layer 2 program and environment collection) → `POST /api/verify/solution` exchanges for a `ticket` → comment submission carries `verify_ticket` for validation. Origin domain binding (`comment_verify_domain_enabled`, off by default) is an optional third gate (section 6); under a third-party provider, difficulty and the layer 2 switch do not take effect, while the rest is reused. Protocol v2 is incompatible with v1 (section 9).

### 2. Layer 1: HashWX proof of work

The algorithm is [tevador/hashwx](https://github.com/tevador/hashwx) v1.0.0 (LGPL-3.0). The server stores no challenge state: `c` is derived from the signing secret and `cid` (base64url of 16 random bytes); parameters `count = 4`, `n = 65536`, `d = round(总难度 / count)`, `nonce` is a u64 and is transmitted as a decimal string in JSON; total difficulty comes from `comment_verify_difficulty`, meaning the total number of hash computations the visitor must complete.

### 3. Layer 2: Instrumentation environment challenge

Issued and validated only when `comment_verify_instr_enabled = "true"`. The program is a flat integer array where every 3 integers are `[opcode, a, b]`, with 24 opcodes and a maximum of 240 operations; the client must execute it in a real DOM and obtain the same `regs` as the server-side shadow model (fixed vector `doc/vectors/instrumentation-v2.json`), and the program tears down the entire tree at the end. The challenge sends `instr: { ops, fonts: 17 }`; the answer `instr` is `{ regs, env, lw, lh, tm }`.

**Environment vector `env`**: `cd` (`navigator.webdriver`: `-1` undefined / `0` false / `1` true), `ua` / `br` (UA / brands, each truncated to 300), `ge` (`1` Blink / `2` Gecko / `3` WebKit / `0` unknown), `dm` (`deviceMemory`, `-1` when unsupported), `tm` (17 font stack widths), `lw` / `lh` (32px layout probe width/height), `iw` / `ih` / `ow` / `oh` (viewport/window), `sw` / `sh` (screen), `ex` (`isExtended`: `1` yes / `0` no / `-1` unsupported, missing treated as `0`), `mob` (mobile), `nt` (native method tampering mask: `1` canvas / `2` webgl / `4` permissions).

**Verdict** (when `comment_verify_block_automated = "false"`, log only and do not block): automation rules include `webdriver_true`, `webdriver_stripped`, `headless_token`, `layout_zero`, `gecko_contradiction`, `window_exceeds_screen`, `geometry_quantized`, `viewport_override`; risk flags `native_tamper`, `few_font_metrics`, `ua_missing`, `window_exceeds_screen_unverified` never block.

### 4. Issue challenge (POST `/api/verify/challenge`)

**Request body**: `{ "post_slug", "post_url" }`; `post_url` is optional and is used together with `Origin` / `Referer` for origin validation (when domain binding is enabled, all declared origins must match the allowlist).

**Response (verification enabled)**: `200`, `message: "Challenge issued"`, `data`: `enabled: true`, `version: 2`, `provider: "pow"`, `post_slug`, `challenge_id`, `prefix`, `sig`, `expires_in: 600`, `pow: { algo: "hashwx", c, d: 250000, n: 65536, count: 4 }`, optional `instr: { ops, fonts: 17 }` (present only when layer 2 is enabled). `prefix` is a base64url-encoded payload with fixed field order `{"v":2,"cid":…,"iph":…,"slug":…,"iat":…}`, and `sig` is HMAC-SHA256; when domain binding is enabled, `org` is appended at the end; when disabled, it is absent. The payload `slug` and the answer `post_slug` are sanitized by the same rule (`checkContent` followed by truncation to 200 Unicode code points; see `doc/vectors/sanitize-v2.json`); a mismatch returns `reason: "slug mismatch"`; `c` is not part of the signature but is derived from `(secret, cid)` during validation. Valid for 10 minutes and bound to the source IP.

**Response (verification disabled)**: `200`, `message: "Verification disabled"`, `data: { "enabled": false, "version": 2 }`; the frontend should not render the verification box.

### 5. Submit solution (POST `/api/verify/solution`)

**Request body (PoW)**: `{ "post_slug", "post_url", "prefix", "sig", "nonces": ["…"], "elapsed_ms", "hp", "instr": { "regs": [...], "env": {...}, "lw": ..., "lh": ..., "tm": [...] } }`. `nonces` is an array of u64 decimal strings corresponding to the sub-challenges, and its length must equal `pow.count`; `post_url` must match the challenge domain, otherwise `domain mismatch`; `hp` is the honeypot field (field name taken from `verify_honeypot`), left empty by real users, and a non-empty value is rejected as `honeypot`; `instr` is required when layer 2 is enabled (`regs` is compared against the result; the rest is used to judge the environment). Minimum solve time is 50ms, and the maximum is the challenge validity period. The third-party request body is `{ "post_slug", "post_url", "provider_token", "challenge_id"?, "elapsed_ms"?, "hp"? }`, with no need for `prefix` / `sig` / `nonces` / `instr`.

**Response (success)**: `200`, `message: "Verification passed"`, `data: { "enabled": true, "version": 2, "ticket": "…", "expires_in": 300 }`. The `v: 2` ticket is valid for 5 minutes and bound to the source IP, `post_slug`, and (when enabled) the origin domain `org`.

**Response (failure)**: `403`, `message: "Verification failed"`, `reason` is for debugging and logs only: layer 1 `missing challenge`, `bad signature`, `malformed prefix`, `malformed payload`, `PROTOCOL_OUTDATED`, `slug mismatch`, `domain required`, `domain mismatch`, `challenge expired`, `challenge from the future`, `ip mismatch`, `implausible timing`, `challenge already used`, `malformed spec`, `malformed challenge`, `solution count mismatch`, `bad nonce`, `insufficient work`; layer 2 `malformed registers`, `program result mismatch`, `automated browser detected: <规则名列表>`; third-party `missing provider token`, `malformed provider token`, `provider verification failed`, `provider hostname mismatch`, `provider unavailable`; honeypot `honeypot`; when the origin is not in the allowlist or the allowlist is unavailable, the API layer returns `403 DOMAIN_NOT_ALLOWED` (before work verification). Decision order: signature → JSON parsing → object → protocol version → field shapes → post binding → origin domain binding → freshness → IP → timing → work → replay protection → layer 2 (protocol version comes before field shapes to identify v1; `domain mismatch` does not consume the challenge). Replay protection: challenges are single-use; after a successful exchange or a layer 2 failure, the same `prefix` cannot be reused (layer 2 validation happens after marking the challenge used).

### 6. Origin domain binding (`comment_verify_domain_enabled`)

Off by default. When enabled, challenge issuance, solution exchange, and comment submission all require the origin to match the `allow_origin` allowlist, and the origin domain hash `org` is signed into the challenge and ticket: challenge miss → `403 DOMAIN_NOT_ALLOWED` and no challenge is issued (one `fail` verification record is written); exchange miss → `403 DOMAIN_NOT_ALLOWED`, challenge without `org` → `reason: "domain required"`, mismatch with the challenge `org` → `reason: "domain mismatch"`; comment submission miss → `403 DOMAIN_NOT_ALLOWED`, ticket `org` mismatch → `403 VERIFY_REQUIRED`.

**Origin determination** (same as `origin-v1.json`): take the first parsable http/https origin in the order `Origin` → `Referer` → `post_url`; all declared candidates must match the allowlist; if all are missing or unparsable (`Origin: null`, relative `post_url`, non-http(s)), reject. When `allow_origin` is empty, whitespace-only, or contains `*`, reject instead of allowing (`deny:no_whitelist`); the domain is signed into the chain "challenge → ticket → comment submission". Blocks only browser-side cross-origin use and credential transport; it **does not block** server-side forwarding with forged `Origin` / `Referer` / `post_url` (not a cryptographic boundary). When disabled, payloads contain no `org`; old challenges return `domain required`, and the visitor can merely re-verify.

### 7. Related settings

| Setting | Default | Description |
| --- | --- | --- |
| `comment_verify_enabled` | `"false"` | Master switch |
| `comment_verify_difficulty` | `"1000000"` | Total hash count, range 1000–1000000000, split evenly across 4 sub-challenges; v1 compatibility: values ≤26 use `2^值` (capped at `2^20`); `"0"`, negative, or unparsable values fall back to `1000000`; values below the minimum are clamped to 1000 |
| `comment_verify_instr_enabled` | `"false"` | Layer 2 environment challenge switch |
| `comment_verify_block_automated` | `"false"` | Whether to reject when layer 2 matches automation traits; defaults to logging only |
| `comment_verify_provider` | `"pow"` | `pow` / `turnstile` / `hcaptcha` / `cap`; empty string normalizes to `pow` |
| `comment_verify_turnstile_site_key` / `comment_verify_turnstile_secret_key` / `comment_verify_hcaptcha_site_key` / `comment_verify_hcaptcha_secret_key` / `comment_verify_cap_site_key` / `comment_verify_cap_secret_key` | `""` | Site Key / Secret Key for the three providers (secrets are sensitive and blanked on read/write) |
| `comment_verify_cap_instance_url` | `""` | Base URL of the self-hosted Cap instance (no trailing slash) |
| `comment_verify_cap_widget_url` | `""` | Cap widget script address; empty uses the built-in CDN, self-hosted setups can use `<实例>/assets/widget.js` |
| `comment_verify_domain_enabled` | `"false"` | Origin domain binding switch; reuses `allow_origin`, fail-closed when the allowlist is empty or contains `*` |
| `comment_verify_retention_days` | `"30"` | Retention days: `0` or negative keeps forever, maximum 3650, invalid values treated as 30; expired records are cleaned up lazily |
| `comment_verify_log_challenge` | `"true"` | Whether to log challenge issuance (any value other than `"false"` is recorded) |
| `comment_verify_secret` | auto-generated | Generated on first use and written to `Settings`; not exposed for reading or writing |

### 8. Optional third-party verification (Turnstile / hCaptcha / Cap)

When the provider is `"turnstile"`, `"hcaptcha"`, or `"cap"`, the browser obtains a provider token, and after server-side siteverify the backend still issues the same v2 ticket; `POST /api/comments` still validates only `verify_ticket`.

**Challenge (POST `/api/verify/challenge`)**: still validates the switch and domain binding; on success returns `enabled: true`, `version: 2`, `provider`, `site_key`, `post_slug`, `challenge_id`, with `cap` also returning `cap_api_endpoint` (`<实例地址>/<site_key>/`) and `cap_widget_url` (the setting value; empty uses the built-in CDN); does not send `pow` / `instr` / `prefix` / `sig` / `expires_in`. `challenge_id` is only used for log correlation; when `comment_verify_log_challenge` is true, a `challenge` record is written (`difficulty` is NULL). A missing site key / secret key returns `500 Internal server error` (no fallback to PoW).

**Exchange (POST `/api/verify/solution`)**: request body `{ "post_slug", "post_url", "provider_token", "challenge_id"?, "elapsed_ms"?, "hp"? }`; the provider is determined by the server setting (the request body `provider` is ignored). `provider_token` is required, length 1–8192 after trim: missing/empty string → `missing provider token`, non-string or too long → `malformed provider token`. Order: domain binding → honeypot → token shape → siteverify → hostname → issue ticket.

- Turnstile: POST `https://challenges.cloudflare.com/turnstile/v0/siteverify` (form fields `secret`, `response`, `remoteip`, `action=momo_comment`); if the returned `action` is present, it must equal `momo_comment`.
- hCaptcha: POST `https://api.hcaptcha.com/siteverify` (fields `secret`, `response`, `sitekey`, `remoteip`).
- Cap: POST `<实例地址>/<site_key>/siteverify` (JSON `secret`, `response`); only requires `success === true`, skips hostname validation when `hostname` is not returned; missing configuration also returns `500`; the widget obtains a token via `<cap-widget data-cap-api-endpoint="...">`.
- siteverify must return `success === true`; network error, 5-second timeout, non-2xx, or non-JSON → `provider unavailable`; `success` not true or Turnstile action mismatch → `provider verification failed`.
- When `hostname` is returned and the request can resolve an expected host via `Origin` → `Referer` → `post_url`, a mismatch after ignoring case and port → `provider hostname mismatch`; if it cannot be resolved, skip.

The success response is the same as PoW (`200`, `message: "Verification passed"`, `enabled: true`, `version: 2`, `ticket`, `expires_in: 300`); the ticket is still bound to IP / post / origin domain. Failures are `403 Verification failed` + `reason`, write a `fail` record (`difficulty` is NULL), and never log or store `provider_token` or the Secret Key. Standard hCaptcha has no `action`; the third-party token does not contain `post_slug`, and binding is guaranteed by the ticket; older widgets that receive a challenge without `pow` in third-party mode prompt to upgrade; `verify_version` is still `"2"`.

### 9. Version and compatibility

Protocol v2 is incompatible with v1: challenge fields change to `version`, `pow.{c,d,n,count}`, and optional `instr`; the layer 1 algorithm changes to HashWX (v1 used `SHA256(prefix + ":" + nonce)` leading zero bits); the answer changes to `nonces` (an array of u64 decimal strings); difficulty semantics change to total hash count (1000–1e9); the ticket is `v: 2`; challenges become single-use; minimum solve time is 50ms; optional origin domain binding is added (`org` appended at the end of the payload).

- Old frontend + new backend: v1 `prefix` returns `reason: "PROTOCOL_OUTDATED"`.
- New frontend + old backend: the challenge response has no `pow`; the frontend shows "验证服务版本过旧，请联系博主升级" and disables retries.
- `org` is a backwards-compatible appended field, and `prefix` is opaque to the frontend; old and new frontends both work, but the three backend implementations must be upgraded together.
- The comment list returns `verify_version` (currently `"2"`) for pairing; browsers must support WebAssembly, otherwise "浏览器版本过低，不支持验证" is shown; **v2 provides no pure JS fallback path**.
