# Comment avatar sources (avatar source)

> Contract version: v1. Cross-language fixed vectors: [`vectors/avatar-v1.json`](https://github.com/Motues/Momo-Backend/blob/main/doc/vectors/avatar-v1.json).
> Node / Go / Worker read the same vectors; drift on any backend fails the corresponding tests.

## 1. Overview

The public comment list (`GET /api/comments` and equivalent endpoints on the three backends) emits an `avatar` field for each comment. The avatar URL is derived server-side from the email address; it is not stored in the database, not proxied, and no request is made to any third party: the default preserves the historical behavior `https://open.motues.top/avatar?name=<md5>&mode=cravatar&variant=beam`; administrators can disable avatars in the panel "System Settings → Avatar Settings" (all comments then show the built-in default avatar), choose a preset source (Gravatar / Cravatar / QQ email avatar), or enter a custom URL template; if any link is missing or invalid, it falls back to the built-in default source (fail-open).

Avatar URLs also appear in two admin endpoints (`/admin/comments/list`, `/admin/stats/users/comments`). The `avatar` in admin endpoints is not affected by `avatar_enabled`: the switch only constrains the visitor-visible public list, while the admin panel always generates it from `avatar_source` / `avatar_custom_url`. Public responses never emit `email` itself (see [`api/public-comments.md`](./api/public-comments.md)).

## 2. Settings keys

| Key | Default | Description |
|---|---|---|
| `avatar_enabled` | `"true"` | Master switch. Only an explicit `"false"` turns it off; when off, every comment emits `defaultAvatarUrl` |
| `avatar_source` | `"default"` | Avatar source; values in the table below |
| `avatar_custom_url` | `""` | Used only when `avatar_source = "custom"`; URL template supporting placeholders |

All three keys are in the admin settings API allowlist: `GET/PUT /admin/settings` (group `type=avatar`), `POST /admin/data/import/settings`, and they appear in the full settings export snapshot (see `doc/vectors/settings-export-v1.json`).

`avatar_enabled` has the same read semantics as `emoji_enabled`: after `trim` + lowercase, only `"false"` is off; empty and unknown values fail open as enabled. Disabling does not clear `avatar_source` / `avatar_custom_url`; re-enabling restores the previous configuration.

When avatars are disabled, the public comment list emits the same built-in default avatar for every comment (inline SVG, zero external requests; the constant in all three backends matches `defaultAvatarUrl` in the vectors byte for byte; the inline SVG is chosen over a static route so that self-built frontends / third-party callers can display it directly without knowing the API URL):

```text
data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCIgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0Ij48cmVjdCB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHJ4PSIzMiIgZmlsbD0iI2U1ZTdlYiIvPjxjaXJjbGUgY3g9IjMyIiBjeT0iMjQiIHI9IjExIiBmaWxsPSIjOWNhM2FmIi8+PHBhdGggZD0iTTEzIDU3YzAtMTAuNSA4LjUtMTkgMTktMTlzMTkgOC41IDE5IDE5IiBmaWxsPSIjOWNhM2FmIi8+PC9zdmc+
```

`avatar_source` values:

| Value | Meaning |
|---|---|
| `default` | Built-in default source (historical URL, `open.motues.top` + `cravatar` + `beam` variant) |
| `gravatar` | Official Gravatar |
| `cravatar` | Cravatar (`cravatar.cn`) |
| `qq` | QQ email avatar (effective only for numeric QQ emails, `numeric@qq.com`; other emails fall back to `default`) |
| `custom` | Use the `avatar_custom_url` template; if the template is empty/invalid, fall back to `default` |

On write, `avatar_source` is `trim`-med + lowercased; an empty string normalizes to `default`.

## 3. Preset templates

| Source | Template |
|---|---|
| `default` | `https://open.motues.top/avatar?name={hash}&mode=cravatar&variant=beam` |
| `gravatar` | `https://gravatar.com/avatar/{hash}?s=200&d=identicon` |
| `cravatar` | `https://cravatar.cn/avatar/{hash}?s=200&d=identicon` |
| `qq` | `https://q1.qlogo.cn/g?b=qq&nk={qq}&s=100` |

## 4. Placeholders

Custom templates allow only the following placeholders (case-sensitive):

| Placeholder | Replacement | Encoding |
|---|---|---|
| `{hash}` | 32 lowercase hex digits of `md5(lower(trim(email)))` | no encoding |
| `{email}` | Normalized email address | percent-encode |
| `{author}` | Commenter nickname (after `trim`) | percent-encode |
| `{qq}` | Numeric part when `email` matches `^\d+@qq\.com$`, otherwise an empty string | no encoding |

- Replacement is single-pass: inserted values are not parsed as template again (`{` and `}` in `{email}` / `{author}` are also percent-encoded).
- If the template contains `{qq}` but the email is not a QQ email, the whole comment falls back to `default` (avoiding meaningless URLs such as `...&nk=&s=100`); a template with no placeholders is valid (equivalent to one fixed site-wide avatar).
- percent-encode rule: keep only `A-Z a-z 0-9 - _ . ~`; all other UTF-8 bytes become `%XX` (uppercase hex); everything outside RFC 3986 unreserved characters is encoded, so all three backends produce byte-identical results for Chinese nicknames, `+`, `@`, etc.

## 5. Read rules (fail-open)

`resolveAvatarConfig(storedSource, storedCustomUrl)`: if `avatar_enabled` normalizes to `"false"` → return the built-in default avatar directly (do not parse the source); otherwise `source = normalize(storedSource)`, unknown or empty → `default`; `source = custom` with an empty/invalid template → `default`; `source = qq` with a non-QQ email → generate from the `default` template; otherwise use the corresponding preset/custom template. The read path does not run write validation: dirty values already in the database only make that request fall back to the default source and never cause the comment list to return 500.

## 6. Write validation

`PUT /admin/settings` and `POST /admin/data/import/settings` share the same validation; error messages are byte-for-byte identical across all three backends:

| Situation | Error message |
|---|---|
| `avatar_source` is not in the value table | `avatar_source 只能是 default / gravatar / cravatar / qq / custom` |
| `avatar_enabled` is not `true` / `false` / empty | `avatar_enabled 只能是 true 或 false` |
| `avatar_custom_url` is not a string | `avatar_custom_url 必须是字符串` |
| Does not start with `http` / `https` | `avatar_custom_url 只允许 http/https 地址` |
| More than 500 characters (counted in code points) | `avatar_custom_url 不能超过 500 个字符` |
| Contains control characters (`0x00-0x1F`, `0x7F`) | `avatar_custom_url 不能包含控制字符` |
| Contains an unsupported `{...}` placeholder | `avatar_custom_url 包含不支持的占位符：{foo}` |
| Effective source is `custom` but the template is empty | `选择自定义头像来源时必须填写头像地址` |

- Validation failure rejects the whole batch and persists nothing.
- Before persisting, `avatar_enabled` / `avatar_source` are `trim`-med + lowercased, and `avatar_custom_url` is `trim`-med.
- "Effective source" = `avatar_source` in this request (if present), otherwise the current value in the database; "effective template" likewise. Therefore "switching the source to `custom` without an address" is blocked, while "switching back to `default` and clearing the template at the same time" is allowed.

## 7. Security notes

- Templates are configured by administrators and are trusted configuration; but they end up in visitors' browsers as `<img src>`, so only `http` / `https` are allowed; protocols such as `javascript:` / `data:` are forbidden; the server does not fetch avatars or check remote reachability, and images are requested directly by visitor browsers.
- `{hash}` is the email MD5, a weak identifier that "anyone who knows the email can compute", consistent with Gravatar's existing semantics; `{email}` / `{author}` are percent-encoded and never concatenated raw into the URL; do not put privacy-leaking query parameters in custom templates (they are visible to all visitors).

## 9. Examples

```text
# Default source (email test@example.com, after case/whitespace normalization)
avatar_enabled = true, avatar_source = default
→ https://open.motues.top/avatar?name=55502f40dc8b7c769880b10874abc9d0&mode=cravatar&variant=beam
# Avatars disabled (avatar_source is kept but no longer applied): data:image/svg+xml;base64,... (the same built-in default avatar for every comment)
# Custom template (arbitrary email and nickname)
avatar_source = custom
avatar_custom_url = https://cdn.example.com/avatar/{hash}.png?email={email}&name={author}
→ https://cdn.example.com/avatar/3f848e3f116808796c3e9bc7a7e2cc44.png?email=%E5%BC%A0%E4%B8%89%40example.com&name=%E5%BC%A0%20%E4%B8%89
# QQ avatar (non-QQ emails fall back to the default source when avatar_source = qq): avatar_source = qq, email 12345@qq.com
→ https://q1.qlogo.cn/g?b=qq&nk=12345&s=100
```
