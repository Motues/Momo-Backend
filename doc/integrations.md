# 接入示例与生态

> 范围：常见静态站 / 框架如何引入评论组件。可运行的最小模板位于仓库 `examples/integration/`。

| 平台 | 示例文件 | 说明 |
| --- | --- | --- |
| Hugo | `examples/integration/hugo/layouts/partials/momo-comments.html` | 通过 partial 引入，slug 用 `.File.UniqueID` 或永久链接 |
| Hexo | `examples/integration/hexo/momo-comments.ejs` | 在主题文章模板里 partial 引入，slug 用 `post/<slug>` |
| Astro | `examples/integration/astro/MomoComments.astro` | 零依赖客户端脚本加载，可放在任意 `.astro` 页面 |
| Next.js | `examples/integration/nextjs/MomoComments.tsx` | `'use client'` 组件，动态加载脚本并在 slug 变化时重建容器 |

完整用法与检查清单见 [examples/integration/README.md](../examples/integration/README.md)。

核心步骤：

1. 在页面引入评论组件脚本（CDN 或自托管 `frontend/dist/momo-comment.min.js`）；
2. 准备唯一容器（如 `<div id="momo-comment"></div>`）；
3. 调用 `momo.init({ el, apiUrl, slugId, title?, lang? })`；`apiUrl` 不要带尾斜杠；
4. 后端 `allow_origin` 需包含站点域名；生产环境使用 HTTPS。

评论组件仍按 `apiUrl` 拼接口，后端管理面板的子路径部署不影响组件接入；
管理面板子路径部署见 [subpath-deploy.md](./subpath-deploy.md)。
