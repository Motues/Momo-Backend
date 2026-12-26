# 接入站点示例

> 面向已部署 Momo 后端的站点：在 Hugo、Hexo、Astro、Next.js 等博客或框架中嵌入评论组件。
> 可运行模板位于 [examples/integration](https://github.com/Motues/Momo-Backend/tree/main/examples/integration)，完整说明见 [examples/integration/README.md](https://github.com/Motues/Momo-Backend/blob/main/examples/integration/README.md)。

## 最短接入

1. 在页面引入评论组件脚本：使用 CDN，或加载自托管的 `frontend/dist/momo-comment.min.js`。
2. 放置唯一容器，例如 `<div id="momo-comment"></div>`。
3. 调用 `momo.init()`，传入 `el`、`apiUrl`、`slugId`（可选 `title`、`lang`）。
4. 确认后端 `allow_origin` 包含站点域名；生产环境使用 HTTPS。

```html
<script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.1/dist/momo-comment.min.js"></script>
<div id="momo-comment"></div>
<script>
  momo.init({
    el: '#momo-comment',
    apiUrl: 'https://api.example.com',
    slugId: 'blog/hello-world'
  });
</script>
```

- `apiUrl` 不要带尾斜杠，填后端根地址；组件会自行拼接接口路径。
- `slugId` 通常用文章永久链接或稳定路径标识，同一文章下保持一致。
- 同一页面只放一个评论容器；单页应用切换文章时按新 `slugId` 重新初始化。
- 脚本只需引入一次；需要自定义提示方式、回调或钩子时，见 [前端部署](../frontend.md)。

## 常见平台

| 平台 | 示例文件 | 接入方式 |
| --- | --- | --- |
| Hugo | `examples/integration/hugo/layouts/partials/momo-comments.html` | 在文章模板中用 partial 引入；`slugId` 可用 `.File.UniqueID` 或 `.RelPermalink` |
| Hexo | `examples/integration/hexo/momo-comments.ejs` | 在主题文章模板里引入 partial；`slugId` 用 `post/<slug>` |
| Astro | `examples/integration/astro/MomoComments.astro` | 零依赖客户端脚本加载，可放进任意 `.astro` 页面，传 `apiUrl` 与 `slugId` |
| Next.js | `examples/integration/nextjs/MomoComments.tsx` | `'use client'` 组件，动态加载脚本并在 `slugId` 变化时重建容器 |
| Vue / React / Svelte / Angular | `examples/integration/{vue,react,svelte,angular}/` | 各自组件封装，按唯一 ID 复用脚本标签，切换文章时销毁旧实例 |

各平台的最小片段与接线方式见 [examples/integration/README.md](https://github.com/Motues/Momo-Backend/blob/main/examples/integration/README.md)，按需复制对应目录中的组件即可。

> 单文件 IIFE 构建已把样式内联进 JS，不需要额外引入 CSS；使用 npm 包时也可以走 ESM 入口，见 [前端部署](../frontend.md)。

## 部署前确认

- 后端已部署且可访问：见 [Node.js](../backend/nodejs.md)、[Go](../backend/go.md)、[Cloudflare Worker](../backend/worker.md)、[Docker](../backend/docker.md)。
- 评论组件参数与样式：见 [前端部署](../frontend.md)。
- 接口与字段约定：见 [API 概览](../../api.md) 与 [评论接口](../../api/public-comments.md)。
- 提交评论会校验来源域名，`allow_origin` 需列出站点域名，否则返回 403；设置项说明见 [系统设置接口](../../api/admin-settings.md)。
- 升级后端时评论组件可能需要同步更新 CDN 引用，见 [更新指南](./update.md) 与 [更新记录](../../changelog.md)。

管理面板的子路径部署不影响上面的组件接入，见 [子路径部署管理面板](./subpath-deploy.md)。
