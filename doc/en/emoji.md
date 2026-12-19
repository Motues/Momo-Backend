# Emoji (owo.json sources)

The comment emoji panel uses only OwO-format sources: administrators configure a set of OwO URLs (`owo.json`-shaped, at most 5), and each visitor's browser fetches them directly and merges them in configured order into one panel. This site neither proxies nor stores any emoji content.

This file is the single source of truth for the format and configuration. Validation in the three backends (Node / Go / Worker) must match item by item; the contract is pinned by `doc/vectors/emoji-v3.json` (multi-source, current) and `doc/vectors/emoji-v2.json` (single-source, compatibility).

> **Contract v3 (1.8.0)**: adds `emoji_cdn_urls` (JSON array, at most 5 URLs, merged in order). The legacy key `emoji_cdn_url` (single URL) remains compatible and is used as a fallback only when `emoji_cdn_urls` parses to empty. The public API adds the `emoji_cdn_urls` array while keeping `emoji_cdn_url` = the first URL in the array.
>
> **Contract v2 (1.7.0)**: removes `Settings.emoji_packs` and `GET /api/emoji`, replaced by `emoji_enabled` + configurable source URLs.

---

## 1. Three settings keys

| Key | Default (when unset) | Description |
|---|---|---|
| `emoji_cdn_urls` | `[]` | OwO-format URL array (JSON array string, at most 5, see section 2). Merged in array order; fetched directly by visitor browsers; this site does not proxy |
| `emoji_cdn_url` | `https://open.motues.top/emoji/owo.json` | Legacy key (single URL): used as fallback only when `emoji_cdn_urls` parses to empty; since v3 the panel no longer provides a separate input for it, but still writes it on save (= the first URL) for compatibility with older versions |
| `emoji_enabled` | `"true"` | Whether to show the emoji button in comments |

- All three are strings; `emoji_cdn_urls` is the string form of a JSON array (e.g. `["https://a/owo.json","https://b/owo.json"]`).
- Write paths: `PUT /admin/settings`, `POST /admin/data/import/settings` (same validation).
- Read paths: `GET /api/comments` emits `emoji_enabled` / `emoji_cdn_urls` (array) / `emoji_cdn_url` (= the first URL); `GET /admin/settings?type=emoji` returns `emoji_enabled` + `emoji_cdn_urls` (plus the compatibility `emoji_cdn_url`).
- When the URL array is empty (unset) → fall back to `emoji_cdn_url` first, then to the default source if still empty; to disable emoji use `emoji_enabled = "false"`.

## 2. owo.json format

The top level is an object; **each key is the name of a tab**, and key order is the tab-bar order. Example structure:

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

| Field | Required | Description |
|---|---|---|
| Top-level key | ✅ | Tab label; 1–32 characters recommended; must not be blank |
| `type` | ❌ | `emoji` / `emoticon` / `image`; when omitted or unrecognized, treated as `image` |
| `container` | ✅ | Emoji array, at least 1 entry |
| `container[].icon` | ✅ | For `emoji`/`emoticon`, the text to insert; for `image`, a strict `<img src="…">` |
| `container[].text` | ❌ | Hover tooltip; for `image` entries also used as the basis for shortcode derivation, see section 5 |

| type | `icon` form | Inserted on click | Stored in comment body |
|---|---|---|---|
| `emoji` | Unicode emoji, e.g. `😂` | inserts `icon` directly | `😂` |
| `emoticon` | Kaomoji, e.g. `OωO` | inserts `icon` directly | `OωO` |
| `image` | `<img src="…">` | inserts shortcode `:name:` | `:name:` |

`image` entries do not write `<img>` into the comment body: comments go through Markdown rendering + server-side sanitization, and `data:` images are stripped by sanitization. They are stored uniformly as the `:name:` shortcode and replaced by an inline thumbnail when the frontend renders; after a source change they degrade gracefully to plain text rather than a broken image.

**HTML entities in text emoji**: if `icon` or `text` of an `emoji` / `emoticon` entry contains HTML entities, the frontend decodes one layer before inserting when building panel data, then still applies the same length and angle-bracket filtering (entries that decode to `<` / `>` are discarded).

### Official source and "taking a single tab"

The default source `https://open.motues.top/emoji/owo.json` contains 5 tabs (`颜文字` / `Emoji` / `Bilibili` / `QQ` / `小黑盒`). The site supports selecting only one tab via a query parameter; for this project it is just an ordinary URL (the frontend `fetch`es it as-is):

```text
https://open.motues.top/emoji/owo.json?group=Emoji
```

## 3. Validation and normalization

### 3.1 Write path (strict)

| Key | Rule | When not satisfied |
|---|---|---|
| `emoji_enabled` | After normalization (`trim` + lowercase), only `""` / `"true"` / `"false"` are allowed; the normalized value is stored on write | `400`, message `emoji_enabled 只能是 true 或 false` |
| `emoji_cdn_urls` | After `trim`, empty means "unset" (stored as `[]`); otherwise it must be a JSON array whose every item is a string; after `trim`-ing items and dropping empty strings, at most 5, each matching `^https?://[^"<>]+$` (case-insensitive) and ≤ 500 code points; the normalized JSON array is stored on write | `400`, messages in the table below |
| `emoji_cdn_url` | After `trim`, empty means "unset"; otherwise it must match `^https?://[^"<>]+$` (case-insensitive) and be ≤ 500 code points; surrounding whitespace is stripped on write | `400`, message `emoji_cdn_url 不能超过 500 个字符` / `emoji_cdn_url 只允许 http/https 地址` |

`emoji_cdn_urls` error messages (byte-for-byte identical across all three backends):

| Case | Message |
|---|---|
| Not valid JSON / not an array | `emoji_cdn_urls 必须是 JSON 数组` |
| Array has a non-string item | `emoji_cdn_urls 的每一项都必须是字符串` |
| More than 5 after dropping empty strings | `emoji_cdn_urls 最多 5 个地址` |
| An item is not http/https | `emoji_cdn_urls 只允许 http/https 地址` |
| An item exceeds 500 code points | `emoji_cdn_urls 不能超过 500 个字符` |

- Length is always measured in **Unicode code points** (not bytes, nor UTF-16 code units).
- `null` / `undefined` are treated as "not provided" and pass validation.
- Invalid values always return `400` and are not persisted; if any key in the same request is invalid, the whole batch is not persisted.
- `emoji_packs` has been removed from the allowlist: `PUT /admin/settings` returns `Setting "emoji_packs" is not allowed`; the import endpoint silently ignores unknown keys (not persisted, returns 200).

### 3.2 Read path (lenient)

Reads use the same contract (identical across the three backends; pinned by the fixture's `resolve` section):

```
urls    = parseRead(storedUrls)                        # see below; keep at most the first 5
if urls is empty: urls = [trim(storedCdnUrl) or DEFAULT]    # fall back to legacy key, then default
enabled = (trim+lowercase(storedEnabled) === "false") ? "false" : "true"
legacyOut = urls[0]                                    # emoji_cdn_url sent to older frontends
```

`parseRead` tolerance rules (the read path is deliberately more lenient than the write path; legacy dirty values must not break the panel/comments as a whole):

1. `null` / `undefined` / empty string / whitespace only → `[]`;
2. not valid JSON, or JSON is not an array → `[]`;
3. non-string items in the array are dropped; string items that are empty after `trim` are dropped;
4. the result is truncated to the first 5 (order preserved).

Empty/whitespace-only URL array → fall back to the legacy key; if the legacy key is also empty → fall back to the default source; an empty or unrecognized switch → **fail-open as enabled**; legacy dirty values such as `FALSE` / `False` are also treated as off; when disabled, URLs are still emitted.

### 3.3 Merging multiple sources

Visitor browsers fetch URLs in `emoji_cdn_urls` array order and merge them into one owo object:

- top-level tabs are ordered by first appearance;
- when different sources contain a tab with the same name, later sources append their `container` to the tab that appeared first (no new tab is created);
- shortcode deduplication follows section 5: duplicate names within a tab or against an earlier tab get `-2` / `-3`… appended, ensuring each entry hydrates back to its own image;
- if one source fails to fetch (network / CORS / invalid JSON), only that source is dropped; the rest merge as usual, and the panel shows a retry entry for "some sources failed to load"; only when all fail does it fall back to the local cache;
- sources with different types can be mixed; each tab renders according to its own `type`;
- when same-name tabs merge, the first-appearing tab's `type` is kept: mixing `emoji`/`emoticon` and `image` under the same tab name means image entries appended by the latter are handled according to the former's type (rendered as text). Use different tab names when both renderings are needed.

## 4. Panel-side online validation (OwO format guardrail)

Before saving in the admin panel, the panel uses the browser to `fetch` each configured URL and checks whether it has the owo.json shape (each URL is judged independently): the top level must be an object (not an array / string) with at least one tab; each tab's value must be an object and `container` must be an array; each item must be an object and `icon` a non-empty string; if `type` exists it must be `emoji` / `emoticon` / `image`; at least one tab must satisfy all of the above (if none qualify, it is "not owo.json").

Validation is about **shape**: a tab with an empty `container` array still counts as valid shape; it just shows no emoji entries, and the frontend skips empty tabs when building tabs (different from the section 2 output convention "container at least 1 entry").

| Result | Panel behavior |
|---|---|
| Passed | Shows the summary "Validation passed: N sources / T tabs / M emoji" (T/M are sums across sources) |
| Definitely not owo.json (fetch succeeded but shape is wrong) | Shows `Entry k: <first reason>`, blocks saving |
| Fetch failed (network / CORS blocked) | Shows "Entry k cannot be validated online (possibly blocked by CORS restrictions); saving is still allowed", allows saving |

This validation is only a guardrail for administrators, not a security boundary. URLs are entered by administrators and the frontend hands them to `fetch` and `<img>`; the backend only performs the shape validation in section 3.1 (fetching third-party URLs server-side would introduce SSRF and save latency, so it is deliberately not done). The only exception is notification emails: so that `:name:` shows as an image in emails, the sending path fetches the same set of URLs once server-side (with timeout, response-size limit, and in-memory cache; on failure it degrades to text); see [`mail.md`](./mail.md).

## 5. Shortcode derivation

`image` entries are represented as `:name:` in comments. `name` is derived by the frontend using fixed rules (the same function in the panel and the renderer):

1. lowercase `text`, replace non-`[a-z0-9]` characters with `-`, collapse consecutive `-`, and trim leading/trailing `-`; if the result matches `^[a-z0-9][a-z0-9-]{0,31}$`, use it directly (e.g. `tv_doge` → `tv-doge`, `doge` → `doge`);
2. otherwise take the 8 hex digits of the FNV-1a 32-bit hash of `src` and form `e-<8hex>` (e.g. `https://open.motues.top/static/emoji/bilibili/3dea3d8c3ebf19f4734afbe32c62f4a158cd3ebd.png` → `e-3fb127fe`). Hydration happens on the render path and needs a synchronous hash, so WebCrypto SHA-1 is deliberately not used (`crypto.subtle` does not exist in non-secure contexts);
3. duplicate names within the same pack get `-2`, `-3`… appended;
4. for cross-pack duplicate names, the pack earlier in the tab bar claims the name first, and later packs get `-2`, `-3`… appended (every entry must hydrate back to its own image). The hydration side is still "first come, first served", so an existing `:doge:` in old comments does not break; it simply keeps pointing to the earlier pack's image.

> In the default source, `Bilibili` and `QQ` have 33 same-named emoji (`doge` / `sob` / `heart-eyes` …); the former are static PNGs and the latter are animated GIFs. If packs shared names across packs, an animated image chosen from the QQ panel would become Bilibili's static image in the comment body; therefore later packs append a suffix, e.g. QQ's `doge` → `:doge-2:`, while `Bilibili`'s `:doge:` stays unchanged. The cost is that suffix names depend on tab order: if the administrator later removes the earlier pack, `:doge-2:` in old comments degrades to plain text (`:doge:` does not have this problem).

Shortcodes match only the lowercase form (regex `:[a-z0-9][a-z0-9-]{0,31}:`), and require the character before the name not to be a letter/digit and the character after it not to be a digit (so `12:30:45` is not replaced, while `:doge:followed by text` is still replaced); text inside `<code>` / `<pre>` is not replaced either. Unmatched shortcodes remain as plain text.

## 6. Frontend loading strategy

- **Cache**: on first paint, synchronously hydrate from the owo.json cache in `localStorage` (7-day usable period; the cache key is the normalized JSON of the **entire URL list**); zero requests when the cache hits.
- **Prefetch**: if the cache is missing/expired and the comment body actually contains `:name:` shortcodes, automatically prefetch owo.json once during idle time after first paint; when it arrives, upgrade shortcodes to emoji, with no need for the user to open the panel first.
- **Background validation (stale-while-revalidate)**: 7 days is the usable period, not the freshness period; if the cache is in use and more than 6 hours (`EMOJI_REVALIDATE_MS`) have passed since the last validation, silently fetch the sources once more during idle time. Only replace the UI when content changed (compare the merged result with the cache as JSON); if unchanged, only update the timestamp; if any source fails, do not replace the UI, but still push back the validation time to keep the 6-hour retry cadence. Requests use `cache: 'no-cache'` to avoid hitting the browser HTTP cache directly. When the panel opens, the same rule decides whether to validate; the panel header's "Refresh emoji" button manually triggers a `force` fetch (bypassing localStorage and the browser HTTP cache).
- **Image refresh and request scope**: positions already hydrated as `<img class="momo-emoji">` are updated to the new set's URLs; when the page has no `:name:` shortcodes, no third-party emoji requests are made for the body (a pure reading page makes zero third-party requests), except when the user actively refreshes in the panel or opens a panel due for refresh. Prefetch/validation and the panel share module-level caching and in-flight deduplication.
- **Partial failure**: successful sources render as usual, and the panel footer shows "Some sources failed to load (retryable)"; if all fail, fall back to the old cache (marked stale); if no source can be fetched and there is no cache, show a retryable error state.
- When `emoji_enabled = "false"`, do not render the emoji button and do not fetch any URL; custom emoji packs and `GET /api/emoji` have been removed, and the frontend no longer makes any emoji requests to this site.

**Make updates take effect immediately**: change source URLs in the admin panel to versioned URLs (e.g. `https://open.motues.top/emoji/owo.json?v=20261025`). Both the cache key and the module-level cache key are the JSON of the entire URL list, so any URL change invalidates everything and also bypasses the origin's 1-hour CDN cache; the cost is having to bump the version manually.

## 7. Examples

```text
emoji_cdn_urls = []                                                        # default source (falls back to default when unset)
emoji_cdn_urls = ["https://open.motues.top/emoji/owo.json?group=Emoji"]    # keep only the Emoji tab
emoji_cdn_urls = ["https://cdn.example.com/emoji/owo.json", "https://other.example.com/emoji/owo.json"]  # merge two self-hosted sources; same-name tabs append to the tab that appeared first
emoji_enabled = "false"                                                    # disable emoji
emoji_cdn_url = "https://cdn.example.com/owo.json"                         # legacy key still works, same behavior as v2
```
