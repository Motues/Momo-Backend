# Momo Comment Widget Integration Examples

**English** | [简体中文](./README.zh-CN.md)

These examples show how to load `@motues/momo-comment` (single-file IIFE) in common static sites and frameworks:

- [Hugo](#hugo)
- [Hexo](#hexo)
- [Astro](#astro)
- [Next.js](#nextjs)
- [Vue 3](#vue-3)
- [React](#react)
- [Svelte](#svelte)
- [Angular](#angular)

All examples share the same minimal usage: include the CDN script and call `window.momo.init`,
replacing `apiUrl` with your Momo backend URL and `slugId` with the post's unique identifier.
Do not add a trailing slash to `apiUrl`.

```html
<script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.1/dist/momo-comment.min.js"></script>
<div id="momo-comment"></div>
<script>
  momo.init({ el: '#momo-comment', apiUrl: 'https://api.example.com', slugId: 'blog/hello-world' });
</script>
```

> The single-file IIFE build inlines styles into the JS (check the `dist/momo-comment.min.js` of the current release);
> if a standalone CSS artifact exists, reference the actual files in the published `dist/` directory.

## Hugo

See [hugo/layouts/partials/momo-comments.html](./hugo/layouts/partials/momo-comments.html) for the template file.
Add the following where you want comments in `layouts/_default/single.html` (or the equivalent template in your theme):

```go-html-template
{{ if .Params.comments | default true }}
  {{ partial "momo-comments.html" . }}
{{ end }}
```

`slugId` uses `.File.UniqueID` (or `.RelPermalink`) so it stays unique when switching posts.

## Hexo

Add the following to the end of a post in your theme's `layout/post.ejs` (or `_partial/article.ejs`):

```ejs
<%- partial('_partial/momo-comments', { slugId: 'post/' + page.slug || page.path, title: page.title }) %>
```

The theme's `layout/_partial/momo-comments.ejs` content is in [hexo/momo-comments.ejs](./hexo/momo-comments.ejs).

## Astro

Place [astro/MomoComments.astro](./astro/MomoComments.astro) in `src/components/` and use it on the post page:

```astro
---
import MomoComments from '../components/MomoComments.astro';
const slugId = `blog/${Astro.params.slug}`;
---
<MomoComments apiUrl="https://api.example.com" slugId={slugId} title={Astro.props.title} />
```

## Next.js

Place [nextjs/MomoComments.tsx](./nextjs/MomoComments.tsx) in your components directory and use it on the post page:

```tsx
import MomoComments from '@/app/components/MomoComments';

export default function PostPage({ params }: { params: { slug: string } }) {
  return <MomoComments apiUrl="https://api.example.com" slugId={`blog/${params.slug}`} title="Comments" />;
}
```

## Vue 3

Place [vue/MomoComments.vue](./vue/MomoComments.vue) in your components directory and use it on the post page:

```vue
<script setup>
import MomoComments from '../components/MomoComments.vue';
</script>

<template>
  <MomoComments api-url="https://api.example.com" :slug-id="`blog/${$route.params.slug}`" title="Comments" />
</template>
```

The component reuses the same script tag by unique ID; when switching posts it destroys the old instance and reinitializes.

## React

Place [react/MomoComments.tsx](./react/MomoComments.tsx) in your components directory and use it on the page:

```tsx
import MomoComments from './components/MomoComments';

export default function PostPage({ slug }: { slug: string }) {
  return <MomoComments apiUrl="https://api.example.com" slugId={`blog/${slug}`} title="Comments" />;
}
```

## Svelte

Place [svelte/MomoComments.svelte](./svelte/MomoComments.svelte) in your components directory and use it on the post page:

```svelte
<script lang="ts">
  import MomoComments from '$lib/components/MomoComments.svelte';
  export let slug: string;
</script>

<MomoComments apiUrl="https://api.example.com" slugId={`blog/${slug}`} title="Comments" />
```

## Angular

Place [angular/momo-comments.component.ts](./angular/momo-comments.component.ts) in your components directory, import `MomoCommentsComponent` in a standalone component or module, then use it:

```ts
import { Component } from '@angular/core';
import { MomoCommentsComponent } from './components/momo-comments.component';

@Component({
  selector: 'app-post',
  standalone: true,
  imports: [MomoCommentsComponent],
  template: `<momo-comments [apiUrl]="apiUrl" [slugId]="'blog/' + slug" title="Comments" />`,
})
export class PostComponent {}
```

## Integration checklist

- The backend's `allow_origin` includes your site's domain (write endpoints validate the Origin/Referer/post source);
- Use an HTTPS `apiUrl` in production to avoid mixed content;
- Keep the comment container ID unique on the page; when a single-page app switches posts, destroy and recreate through the component lifecycle (see release notes for the instance API);
- For a first integration, verify comment submission, moderation and the like toggle on a test site.
