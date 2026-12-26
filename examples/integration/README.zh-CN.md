# Momo 评论组件接入示例

[English](./README.md) | **简体中文**

这些示例演示在常见静态站与框架中加载 `@motues/momo-comment`（单文件 IIFE）：

- [Hugo](#hugo)
- [Hexo](#hexo)
- [Astro](#astro)
- [Next.js](#nextjs)
- [Vue 3](#vue-3)
- [React](#react)
- [Svelte](#svelte)
- [Angular](#angular)

所有示例的最小用法相同：引入 CDN 脚本后调用 `window.momo.init`，
把 `apiUrl` 换成你的 Momo 后端地址，`slugId` 换成文章唯一标识。
不要在 `apiUrl` 末尾加斜杠。

```html
<script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.1/dist/momo-comment.min.js"></script>
<div id="momo-comment"></div>
<script>
  momo.init({ el: '#momo-comment', apiUrl: 'https://api.example.com', slugId: 'blog/hello-world' });
</script>
```

> 单文件 IIFE 构建已把样式内联进 JS（具体以当前版本的 `dist/momo-comment.min.js` 为准）；
> 如果存在独立 CSS 产物，请按发布的 `dist/` 目录实际文件引用。

## Hugo

模板文件见 [hugo/layouts/partials/momo-comments.html](./hugo/layouts/partials/momo-comments.html)。
在 `layouts/_default/single.html`（或主题对应模板）中需要评论的位置加入：

```go-html-template
{{ if .Params.comments | default true }}
  {{ partial "momo-comments.html" . }}
{{ end }}
```

`slugId` 使用 `.File.UniqueID`（或 `.RelPermalink`）保证文章切换时唯一。

## Hexo

在主题的 `layout/post.ejs`（或 `_partial/article.ejs`）文章末尾加入：

```ejs
<%- partial('_partial/momo-comments', { slugId: 'post/' + page.slug || page.path, title: page.title }) %>
```

主题 `layout/_partial/momo-comments.ejs` 内容见 [hexo/momo-comments.ejs](./hexo/momo-comments.ejs)。

## Astro

把 [astro/MomoComments.astro](./astro/MomoComments.astro) 放到 `src/components/`，在文章页使用：

```astro
---
import MomoComments from '../components/MomoComments.astro';
const slugId = `blog/${Astro.params.slug}`;
---
<MomoComments apiUrl="https://api.example.com" slugId={slugId} title={Astro.props.title} />
```

## Next.js

把 [nextjs/MomoComments.tsx](./nextjs/MomoComments.tsx) 放到组件目录，在文章页使用：

```tsx
import MomoComments from '@/app/components/MomoComments';

export default function PostPage({ params }: { params: { slug: string } }) {
  return <MomoComments apiUrl="https://api.example.com" slugId={`blog/${params.slug}`} title="文章评论" />;
}
```

## Vue 3

把 [vue/MomoComments.vue](./vue/MomoComments.vue) 放到组件目录，在文章页使用：

```vue
<script setup>
import MomoComments from '../components/MomoComments.vue';
</script>

<template>
  <MomoComments api-url="https://api.example.com" :slug-id="`blog/${$route.params.slug}`" title="文章评论" />
</template>
```

组件会按唯一 ID 复用同一个脚本标签，切换文章时销毁旧实例并重新初始化。

## React

把 [react/MomoComments.tsx](./react/MomoComments.tsx) 放到组件目录，在页面中使用：

```tsx
import MomoComments from './components/MomoComments';

export default function PostPage({ slug }: { slug: string }) {
  return <MomoComments apiUrl="https://api.example.com" slugId={`blog/${slug}`} title="文章评论" />;
}
```

## Svelte

把 [svelte/MomoComments.svelte](./svelte/MomoComments.svelte) 放到组件目录，在文章页使用：

```svelte
<script lang="ts">
  import MomoComments from '$lib/components/MomoComments.svelte';
  export let slug: string;
</script>

<MomoComments apiUrl="https://api.example.com" slugId={`blog/${slug}`} title="文章评论" />
```

## Angular

把 [angular/momo-comments.component.ts](./angular/momo-comments.component.ts) 放到组件目录，在独立组件或模块中导入 `MomoCommentsComponent` 后使用：

```ts
import { Component } from '@angular/core';
import { MomoCommentsComponent } from './components/momo-comments.component';

@Component({
  selector: 'app-post',
  standalone: true,
  imports: [MomoCommentsComponent],
  template: `<momo-comments [apiUrl]="apiUrl" [slugId]="'blog/' + slug" title="文章评论" />`,
})
export class PostComponent {}
```

## 接入检查清单

- 后端 `allow_origin` 包含站点域名（写接口会校验 Origin/Referer/post 来源）；
- 生产环境使用 HTTPS 的 `apiUrl`，避免混合内容；
- 评论容器 ID 在全页唯一；单页应用切换文章时按组件生命周期销毁并重建（后续实例 API 见发布说明）；
- 首次接入可先在测试站点验证评论提交、审核与点赞开关。
