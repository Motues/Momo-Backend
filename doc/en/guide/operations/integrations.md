# Site Integration Examples

> For sites that have already deployed the Momo backend: embed the comment widget in blogs or frameworks such as Hugo, Hexo, Astro and Next.js.
> Runnable templates live in [examples/integration](https://github.com/Motues/Momo-Backend/tree/main/examples/integration); see [examples/integration/README.md](https://github.com/Motues/Momo-Backend/blob/main/examples/integration/README.md) for the full guide.

## Minimal integration

1. Load the comment widget script on the page: use the CDN, or serve `frontend/dist/momo-comment.min.js` yourself.
2. Add a unique container, for example `<div id="momo-comment"></div>`.
3. Call `momo.init()` with `el`, `apiUrl` and `slugId` (optionally `title` and `lang`).
4. Make sure the backend `allow_origin` includes your site's domain; use HTTPS in production.

```html
<script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.0/dist/momo-comment.min.js"></script>
<div id="momo-comment"></div>
<script>
  momo.init({
    el: '#momo-comment',
    apiUrl: 'https://api.example.com',
    slugId: 'blog/hello-world'
  });
</script>
```

- `apiUrl` must not end with a slash; use the backend root URL. The widget appends API paths itself.
- `slugId` is usually the post permalink or a stable path identifier; keep it consistent for the same post.
- Use only one comment container per page; in single-page apps, re-initialize with the new `slugId` when switching posts.
- Include the script only once; for custom notifications, callbacks or hooks, see [Frontend deployment](../frontend.md).

## Common platforms

| Platform | Example file | Integration |
| --- | --- | --- |
| Hugo | `examples/integration/hugo/layouts/partials/momo-comments.html` | Include the partial from the post template; use `.File.UniqueID` or `.RelPermalink` for `slugId` |
| Hexo | `examples/integration/hexo/momo-comments.ejs` | Include the partial in the theme's post template; use `post/<slug>` for `slugId` |
| Astro | `examples/integration/astro/MomoComments.astro` | Zero-dependency client script loading; drop it into any `.astro` page and pass `apiUrl` and `slugId` |
| Next.js | `examples/integration/nextjs/MomoComments.tsx` | `'use client'` component that loads the script dynamically and recreates the container when `slugId` changes |
| Vue / React / Svelte / Angular | `examples/integration/{vue,react,svelte,angular}/` | Component wrappers that reuse the script tag by unique ID and destroy the old instance when switching posts |

See [examples/integration/README.md](https://github.com/Motues/Momo-Backend/blob/main/examples/integration/README.md) for the minimal snippets and wiring for each platform; copy the components from the corresponding directory as needed.

> The single-file IIFE build inlines styles into the JS, so no extra CSS is required. The npm package also provides an ESM entry; see [Frontend deployment](../frontend.md).

## Pre-deployment checks

- The backend is deployed and reachable: see [Node.js](../backend/nodejs.md), [Go](../backend/go.md), [Cloudflare Worker](../backend/worker.md), and [Docker](../backend/docker.md).
- Widget options and styles: see [Frontend deployment](../frontend.md).
- API and field conventions: see [API overview](../../api.md) and [Comments API](../../api/public-comments.md).
- Comment submissions validate the origin domain; `allow_origin` must list your site's domain or the request returns 403. See [Admin settings API](../../api/admin-settings.md).
- Upgrading the backend may require updating the widget's CDN reference: see [Update Guide](./update.md) and [Changelog](../../changelog.md).

Deploying the dashboard under a subpath does not affect widget integration; see [Dashboard subpath deployment](./subpath-deploy.md).
