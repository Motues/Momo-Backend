# 前端部署

评论组件 `@motues/momo-comment` 使用 Svelte 5 构建，支持 CDN 单文件引入、ESM / npm 与 Web Component 三种用法。当前版本为 `1.9.0`。

## 准备后端地址与跨域

- 确认后端已部署，准备一个可访问的地址（例如 `https://api.example.com`）；`apiUrl` **不要以 `/` 结尾**。
- 在管理面板「系统设置 → 访问控制 → 跨域设置 (CORS)」中加入博客页面的来源（协议 + 域名 + 端口，例如 `https://blog.example.com`）。未加入白名单时浏览器会拦截跨域请求；配置了白名单后，名单外来源的评论提交还会被 403 拒绝。

后端还没部署？先看[快速开始](./index.md)。

## CDN 引入

保存为 HTML 文件或直接放进博客模板：

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>我的博客文章</title>
</head>
<body>
  <h1>文章标题</h1>
  <p>文章正文……</p>

  <!-- 必填：评论容器，el 要指向这个元素 -->
  <div id="momo-comment"></div>

  <script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.0/dist/momo-comment.min.js"></script>
  <script>
    momo.init({
      el: '#momo-comment',                // 必填：CSS 选择器或 DOM 元素
      apiUrl: 'https://api.example.com',  // 必填：后端地址，不要以 / 结尾
      slugId: 'blog/hello',               // 必填：文章唯一标识
      title: 'Hello World',               // 可选：文章标题，默认取 document.title
      lang: 'zh-cn',                      // 可选：zh-cn（默认）或 en
      reveal: true,                       // 可选：滚动入场动画，默认 true
      press: true                         // 可选：按压反馈样式，默认 true
    });
  </script>
</body>
</html>
```

示例中的 `1.9.0` 与当前包版本一致；升级前请对照下方兼容表。

## 初始化选项

| 选项 | 必填 | 说明 |
| --- | --- | --- |
| `el` | 是 | 评论容器，CSS 选择器或已存在的 DOM 元素 |
| `apiUrl` | 是 | 后端地址，不要带结尾的 `/` |
| `slugId` | 是 | 文章唯一标识，用于区分评论区 |
| `title` | 否 | 文章标题，默认使用 `document.title` |
| `lang` | 否 | 界面语言：`zh-cn`（默认）或 `en` |
| `reveal` | 否 | 是否启用滚动上浮入场动画，默认 `true` |
| `press` | 否 | 是否启用按压反馈样式（按钮 / 链接 / 表情等按下变色与描边），默认 `true`；关闭后保留 hover 与入场动画 |
| `notify` | 否 | 提示方式：`'native'`（默认，`alert`）、`'toast'` 或 `(message, kind) => void` |
| `hooks` | 否 | 渲染钩子：`content(comment, contentHtml)` 改写正文 HTML、`avatar(comment, defaultAvatar)` 自定义头像、`className(comment, depth)` 追加评论节点 class |

`momo.init()` 返回实例：

- `instance.update({ slugId, title })`：切换文章；`slugId` 变化会重置分页并重新加载，只改 `title` 不发请求。
- `instance.destroy()`：卸载组件；同一容器重复 `momo.init()` 会自动清理旧实例。

回调 `onReady` / `onSubmitSuccess` / `onError` 与相关类型见 [types.ts](https://github.com/Motues/Momo-Backend/blob/main/frontend/src/types.ts)，容器上的 `momo:ready` 等 DOM 事件与 `momo.getCommentCount()` 评论数查询见 [api.ts](https://github.com/Motues/Momo-Backend/blob/main/frontend/src/api.ts)。

## ESM / npm 与 Web Component

通过 npm 安装后由打包器引入：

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

defineMomoElement(); // 可选：注册 <momo-comments>
```

Web Component 用法（ESM 中先调用 `defineMomoElement()`，CDN 场景调用 `momo.defineElement()`）：

```html
<momo-comments
  api-url="https://api.example.com"
  slug-id="blog/hello"
  lang="zh-cn"
></momo-comments>
```

`<momo-comments>` 的属性对应初始化选项并实时重新挂载：`api-url`、`slug-id`、`lang`、`title`、`reveal`、`press`、`notify`（`reveal` / `press` 传 `"false"` 或 `"0"` 关闭，不传则保持默认开启）。

## 版本兼容

从 1.6.0 起是破坏性变更，组件与后端需要配套升级；包版本与协议版本（v2）是两回事。

| 前端版本 | 需要搭配的后端 |
| --- | --- |
| 1.5.0 及更早 | v1 后端（旧版 SHA-256 无感验证） |
| 1.6.0 – 1.6.x | v2 后端（HashWX + Instrumentation 环境质询） |
| 1.7.0 – 1.7.x | v2 后端 + 表情配置契约 v2（`emoji_enabled` / `emoji_cdn_url`） |
| 1.8.0 及以后（当前 1.9.0） | v2 后端 + 表情配置契约 v3（`emoji_cdn_urls` 多来源，回落 `emoji_cdn_url`）+ 链接安全审查（`urlDormant` / `admin_email_hashes`） |

## 自定义样式

组件通过全局 CSS 变量覆盖颜色与圆角，最常用的几个变量如下（示例值可按站点风格调整）：

```css
:root {
  --momo-text-color: #d51111;            /* 文字颜色 */
  --momo-button-border-color: #e5e5e5;   /* 输入框 / 按钮边框 */
  --momo-button-hover-bg-color: #f5f5f5; /* 悬停底色 */
  --momo-link-color: #003b6e;            /* 链接与强调色 */
  --momo-radius-sm: 6px;                 /* 输入框 / 按钮等圆角 */
}

/* 暗色模式示例：在 html 或 body 上设置 data-theme="dark" */
[data-theme="dark"] {
  --momo-text-color: #3ad8d8;
  --momo-button-border-color: #2e2e2e;
  --momo-button-hover-bg-color: #3c3c3c;
  --momo-link-color: #fff;
}
```

在 `html` 或 `body` 上设置 `data-theme="dark"` 即启用组件自带的深色配色（白字、深色边框、亮色链接）；没有主题标记时，无感验证的配色会跟随系统的 `prefers-color-scheme`。如果站点只有浅色，请在 `html` 上显式设置 `data-theme="light"`，避免访客系统为深色时用到亮色验证配色。更多可覆盖变量（如 `--momo-accent-soft`、`--momo-verify-success-color`、`--momo-verify-error-color`）见 [main.css](https://github.com/Motues/Momo-Backend/blob/main/frontend/src/style/main.css)。

## 本地编译

需要 Node.js >= 22 与 pnpm：

```bash
git clone https://github.com/Motues/Momo-Backend.git
cd Momo-Backend/frontend
pnpm install
pnpm build
```

构建产物位于 `dist/`：`momo-comment.min.js`（IIFE，适合 `<script>` 直接引入）与 `momo-comment.esm.js`（ESM，适合 npm / 打包器引入）。
