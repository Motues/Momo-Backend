# Frontend Deployment

The comment widget `@motues/momo-comment` is built with Svelte 5 and supports CDN single-file loading, ESM / npm and Web Components. The current version is `1.9.0`.

## Prepare the Backend URL and CORS

- Confirm that the backend is deployed and note its accessible URL (for example, `https://api.example.com`); do **not** end `apiUrl` with `/`.
- In the admin dashboard, open **System Settings → Access Control → CORS Settings** (Chinese UI: 系统设置 → 访问控制 → 跨域设置 (CORS)) and add your blog page's origin (scheme + host + port, for example `https://blog.example.com`). Without an allowlist entry the browser blocks cross-origin requests; once an allowlist is configured, comment submissions from unlisted origins are also rejected with 403.

Backend not deployed yet? Start with [Quick Start](./index.md).

## CDN Usage

Save it as an HTML file or paste it directly into your blog template:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>My Blog Post</title>
</head>
<body>
  <h1>Post title</h1>
  <p>Post content…</p>

  <!-- Required: comment container; el must point to this element -->
  <div id="momo-comment"></div>

  <script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.0/dist/momo-comment.min.js"></script>
  <script>
    momo.init({
      el: '#momo-comment',                // required: CSS selector or DOM element
      apiUrl: 'https://api.example.com',  // required: backend URL, no trailing slash
      slugId: 'blog/hello',               // required: unique identifier for this post
      title: 'Hello World',               // optional: post title, defaults to document.title
      lang: 'en',                         // optional: zh-cn (default) or en
      reveal: true,                       // optional: reveal animation on scroll, true by default
      press: true                         // optional: press feedback, true by default
    });
  </script>
</body>
</html>
```

The `1.9.0` in the example matches the current package version; check the compatibility table below before upgrading.

## Initialization Options

| Option | Required | Description |
| --- | --- | --- |
| `el` | Yes | Comment container; a CSS selector or an existing DOM element |
| `apiUrl` | Yes | Backend URL, without a trailing `/` |
| `slugId` | Yes | Unique post identifier, used to separate comment threads |
| `title` | No | Post title; defaults to `document.title` |
| `lang` | No | UI language: `zh-cn` (default) or `en` |
| `reveal` | No | Whether to enable the scroll reveal animation; defaults to `true` |
| `press` | No | Whether to enable press feedback (active color / outline on buttons, links, emoji and verification retry); defaults to `true`; hover and reveal are unaffected when off |
| `notify` | No | Notification style: `'native'` (default, `alert`), `'toast'` or `(message, kind) => void` |
| `hooks` | No | Render hooks: `content(comment, contentHtml)` rewrites the comment HTML, `avatar(comment, defaultAvatar)` returns a custom avatar, and `className(comment, depth)` appends a class to the comment node |

`momo.init()` returns an instance:

- `instance.update({ slugId, title })`: switch posts; changing `slugId` resets pagination and reloads, while changing only `title` sends no request.
- `instance.destroy()`: unmount the widget; calling `momo.init()` again on the same container automatically cleans up the old instance.

For callbacks `onReady` / `onSubmitSuccess` / `onError` and related types, see [types.ts](https://github.com/Motues/Momo-Backend/blob/main/frontend/src/types.ts); for DOM events such as `momo:ready` and the `momo.getCommentCount()` comment-count query, see [api.ts](https://github.com/Motues/Momo-Backend/blob/main/frontend/src/api.ts).

## ESM / npm and Web Component

Install via npm and import it with a bundler:

```bash
npm install @motues/momo-comment
```

```js
import momo, { defineMomoElement } from '@motues/momo-comment';

momo.init({
  el: '#momo-comment',
  apiUrl: 'https://api.example.com',
  slugId: 'blog/hello'
});

defineMomoElement(); // optional: register <momo-comments>
```

Web Component usage (call `defineMomoElement()` first in ESM; call `momo.defineElement()` when using the CDN):

```html
<momo-comments
  api-url="https://api.example.com"
  slug-id="blog/hello"
  lang="zh-cn"
></momo-comments>
```

`<momo-comments>` attributes map to init options and remount when changed: `api-url`, `slug-id`, `lang`, `title`, `reveal`, `press`, `notify` (pass `"false"` or `"0"` to `reveal` / `press` to turn them off; omitting keeps the default on).

## Version Compatibility

Version 1.6.0 introduced breaking changes: the widget and backend must be upgraded together. The package version and the protocol version (v2) are two different things.

| Widget version | Required backend |
| --- | --- |
| 1.5.0 and earlier | v1 backend (legacy SHA-256 verification) |
| 1.6.0 – 1.6.x | v2 backend (HashWX + Instrumentation environment challenge) |
| 1.7.0 – 1.7.x | v2 backend + emoji config contract v2 (`emoji_enabled` / `emoji_cdn_url`) |
| 1.8.0 and later (current: 1.9.0) | v2 backend + emoji config contract v3 (`emoji_cdn_urls` multi-source, falls back to `emoji_cdn_url`) + link security review (`urlDormant` / `admin_email_hashes`) |

## Custom Styles

The widget uses global CSS variables to override colors and border radii. The most commonly used variables are listed below; adjust the example values to match your site:

```css
:root {
  --momo-text-color: #d51111;            /* text color */
  --momo-button-border-color: #e5e5e5;   /* input / button border */
  --momo-button-hover-bg-color: #f5f5f5; /* hover background */
  --momo-link-color: #003b6e;            /* links and accent color */
  --momo-radius-sm: 6px;                 /* input / button radius */
}

/* Dark mode example: set data-theme="dark" on html or body */
[data-theme="dark"] {
  --momo-text-color: #3ad8d8;
  --momo-button-border-color: #2e2e2e;
  --momo-button-hover-bg-color: #3c3c3c;
  --momo-link-color: #fff;
}
```

Setting `data-theme="dark"` on `html` or `body` enables the widget's built-in dark colors (white text, dark borders and light links); without a theme attribute, the verification colors follow the system `prefers-color-scheme`. If your site is light-only, explicitly set `data-theme="light"` on `html` to avoid using bright verification colors when the visitor's system is in dark mode. For more overridable variables (such as `--momo-accent-soft`, `--momo-verify-success-color` and `--momo-verify-error-color`), see [main.css](https://github.com/Motues/Momo-Backend/blob/main/frontend/src/style/main.css).

## Local Build

Requires Node.js >= 22 and pnpm:

```bash
git clone https://github.com/Motues/Momo-Backend.git
cd Momo-Backend/frontend
pnpm install
pnpm build
```

The build output is in `dist/`: `momo-comment.min.js` (IIFE, for direct `<script>` inclusion) and `momo-comment.esm.js` (ESM, for npm / bundlers).
