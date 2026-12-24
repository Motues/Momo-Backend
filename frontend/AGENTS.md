# frontend —— 评论组件（@motues/momo-comment）

本文件只写 `frontend/` 子仓库内验证过的事实；全仓契约、三端同步与提交规范以根目录 [`../AGENTS.md`](../AGENTS.md) 为准，不在这里重复。

## 1. 定位

- Svelte 5 编写的评论组件：列表、嵌套回复、点赞、排序、表情、Markdown 预览、无感人机验证。
- 以 `@motues/momo-comment` 发布（`package.json` 当前版本 1.9.0），产物包含单个 IIFE 脚本（CDN 引入）与 ESM 入口（npm 引入）。
- 不绑定具体后端：所有请求都发往 `momo.init({ apiUrl })` 指向的地址，符合三端同一 HTTP 契约。
- 浏览器入口 `src/main.ts` 仍暴露 `window.momo.init(...)`；另提供 ESM 入口 `src/index.ts`
  （`package.json` 的 `exports`）与轻量 Web Component 封装 `src/web-component.ts`。

## 2. 目录地图

| 路径 | 职责 |
| --- | --- |
| `src/main.ts` | IIFE 入口：挂 `window.momo`、导入样式并转出默认入口 |
| `src/api.ts` | `init` 实现：选择器/DOM 元素解析、实例生命周期（`update`/`destroy`）、宿主回调与事件；`getCommentCount` 评论数查询 |
| `src/index.ts` | ESM 入口：默认导出与 `init` / `getCommentCount` / `defineMomoElement` / 类型导出 |
| `src/types.ts` | 公共选项、实例与渲染钩子类型 |
| `src/web-component.ts` | `<momo-comments>` Web Component 封装（`defineMomoElement`） |
| `src/comment/` | `Comments.svelte` 表单/列表/meta 解析；`CommentItem.svelte` 单条评论、递归回复、点赞、移动端拍平 |
| `src/emoji/` | `EmojiPicker.svelte` 浮动面板（portal 到 body）；`owo.ts` 拉取/合并 owo.json 与缓存；`render.ts` 把 `:name:` 水合成内联小图 |
| `src/verify/` | `SilentVerify.svelte` 挑战→解题→换票据（PoW 或第三方人机验证）；`captcha.ts`/`CaptchaVerify.svelte` 懒加载 Turnstile/hCaptcha 并渲染 widget；`hashwx*.ts` 工作量证明；`instrumentation.ts` DOM 环境质询；`sha256.ts` 同步摘要 |
| `src/i18n/` | `translation.ts` 精确查找 + `zh-cn` 回退；`key.ts` 键契约；`language/{zh-cn,en}.ts` |
| `src/utils/` | `validate.ts` 表单校验、`markdown.ts`、`reveal.ts` 入场、`time.ts`、`avatar.ts`、`notify.ts`、`commentAnchor.ts` |
| `src/style/main.css` | 唯一全局样式：Tailwind 入口、`--momo-*` 设计令牌、暗色、reveal、表情图 |
| `tests/` | vitest 用例（21 个 `*.test.js`）；`helpers.js` 提供评论对象、`matchMedia`、`jsonResponse` 与 alert 替身 |
| `scripts/vendor-hashwx.js` | 由 `vendor/hashwx/hashwx.wasm` 生成内联 `src/verify/hashwxWasm.ts`（校验 SHA-256，生成物勿手改） |
| `vendor/hashwx/` | 上游 wasm、commit 与 LGPL-3.0 许可证；`files` 字段会把 `vendor/` 一起发布 |
| `test/index.html` | 手工联调页（被 `.gitignore` 忽略），加载 `../dist/momo-comment.min.js`，可切暗色 |
| `dist/` | `pnpm build` 产物 `momo-comment.min.js`（IIFE）与 `momo-comment.esm.js`（ESM），被 `.gitignore` 忽略 |

## 3. 常用命令

在 `frontend/` 下执行：

```bash
pnpm install
pnpm build        # vite build + vite build --mode esm → dist/momo-comment.min.js（IIFE）与 momo-comment.esm.js（ESM，CSS/Worker/wasm 全部内联）
pnpm test         # vitest run，tests/**/*.test.js，happy-dom
pnpm test:watch
pnpm test:coverage
```

- **没有 `dev` 脚本**（`package.json` 只有 build/test/test:watch/test:coverage）：不要写 `pnpm dev`。本地联调先 `pnpm build`，再用静态服务器打开 `test/index.html`（该目录被 `.gitignore` 忽略，只存在于工作区）。
- `dist/` 被 `.gitignore` 忽略但在 `files` 里，且没有 `prepublishOnly`：发布前必须手动 `pnpm build`。
- 只跑一个文件：`pnpm test tests/theme.test.js`（`vitest run` 会接收额外参数）。
- `pnpm test:watch` 监听开发；`pnpm test:coverage` 把报告写进被 `.gitignore` 忽略的 `coverage/`。
- 更新 HashWX 上游时用 `node scripts/vendor-hashwx.js` 重新生成 `src/verify/hashwxWasm.ts`，脚本会校验 wasm 的 SHA-256。
- CDN 只引一个文件，脚本加载后 `window.momo` 可用：

```html
<script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@<version>/dist/momo-comment.min.js"></script>
<script>momo.init({ el: '#momo-comment', apiUrl: 'https://api.example.com', slugId: 'blog/x' });</script>
```

`src/main.ts` 的选项：`el`（CSS 选择器或 DOM 元素） / `apiUrl` / `slugId` 必填，`lang`、`title`、`reveal`、`press`、`notify`、`hooks`、`onReady`、`onSubmitSuccess`、`onError` 可选；`apiUrl` 不要带尾斜杠（代码直接拼 `${apiUrl}/api/...`）。`init` 返回 `{ update({ slugId, title }), destroy() }`，同一容器重复初始化会先清理旧实例。

公开查询方法：`window.momo.getCommentCount({ apiUrl, postSlug })`（ESM 默认对象/命名导出一致）→ `GET /api/comments/count?post_slug=<slug>`，返回 `Promise<number>`；参数非空校验失败、HTTP 非 200 或 `data.count` 非数字都会 reject。

## 4. 关键约定

- **与 `../Momo/src/components/comment/**` 对齐**：类名、令牌、HTML 契约保持一致，样式才能整段复制。`CommentItem.svelte` 与 Momo 版只差 import 路径和 `press` 透传；`Comments.svelte` 额外有 `apiUrl` / `reveal` / `press` props、`momo_comment_user_info` 存储键和 reveal 初始化；`owo.ts`、`render.ts`、`hashwx*.ts`、`sha256.ts` 逐字节相同。同步改动时两边一起改。
- **776px 断点**：移动端拍平、表情面板自动收起用 `matchMedia('(max-width: 776px)')`，第三方验证容器的响应式样式也用同断点；涉及处：`CommentItem.svelte`、`EmojiPicker.svelte`、`SilentVerify.svelte`、`CaptchaVerify.svelte`，改动时保持同步。
- **入场动画**：模板写 `data-reveal="rise"`，**禁用 `data-aos`**；只有顶层评论带这个属性，回复跟随根评论一起浮出。脚本 `utils/reveal.ts` 只加 `.is-revealed`，样式挂在 `.comment-container.is-reveal-on` 闸门下；`reveal: false` 时不初始化观察器。
- **按压反馈开关**：`press`（默认 `true`）关闭时容器带 `is-press-off`，只禁用组件内 `:active` 按压反馈（按钮 / 链接 / 排序 / 头像 / 表情 / 验证重试 / toast 关闭 / 回复父评论下划线），hover 与入场动画不变；表情面板 portal 到 body、toast 挂到 body，各自也接收 `press` 并带自己的 `is-press-off`。
- **设计令牌**：数值只在 `src/style/main.css`；模板用 `rounded-[var(--momo-radius-sm)]`（默认 6px）、`text-[var(--text-color-70)]` 等任意值引用。圆角/动画默认值挂在 `:where(:root)`，颜色在 `.comment-container` 上以 `var(--momo-*, 默认值)` 落地，宿主覆盖同名变量即可。
- **多语言**：调用统一 `t('comments.xxx')`，`src/i18n/key.ts` 是键契约，`zh-cn` 是回退语言；新增文案要同步 `key.ts`、`zh-cn.ts`、`en.ts` 与测试键集快照。
- **暗色模式**：宿主在 `html`/`body` 挂 `[data-theme="dark"]`；未挂时验证配色跟随 `prefers-color-scheme`，`[data-theme="light"]` 可把验证配色锁回浅色。
- **`apiUrl` prop**：`momo.init` → `Comments` → `CommentItem`/`SilentVerify` 逐层传，所有请求拼 `${apiUrl}/api/...`；不要写死域名或补斜杠。
- **请求/响应口径不同**：请求体是 snake_case（`post_slug`、`post_url`、`post_title`、`parent_id`、`verify_ticket`），响应里的评论对象是 camelCase（`contentHtml`、`contentText`、`pubDate`、`parentId`、`likeCount`、`liked`、`isBlogger`、`urlDormant`）；不要做“统一命名”的重构。
- **表单校验**：`utils/validate.ts` 返回错误码而不是文案；昵称 ≤100、邮箱 ≤254 且匹配 `EMAIL_PATTERN`、网址可空但须 `^https?://\S+$` 且 ≤500、正文 ≤2000 字符且 ≤1000 单词。提交统一 trim，主表单与回复表单共用同一套规则。
- **正文渲染链**：`marked`（原始 HTML 被转义）→ `DOMPurify.sanitize` → `{@html}`；表情水合只对文本节点用 `createElement` 建 `<img>`，`src` 来自白名单校验过的 `EmojiSet.images`，不拼 HTML。
- **本地状态**：`momo_comment_user_info`（昵称/邮箱/网址）、`momo_comment_draft`（草稿）、`momo_comment_sort`（排序）、`momo_emoji_cache_v1:<source>`（表情缓存，7 天 TTL / 6 小时校验）；改键名等于丢掉访客已有状态。
- **交互行为**：点赞先乐观更新、失败回滚；`likeCount` 只在 >0 时显示；排序按钮仅在 `comment_sort_switchable === 'true'` 且选项 ≥2 时出现；`VERIFY_REQUIRED` 时重置票据并重试验证，不清空输入。
- **验证 UI**：仅当 `verify_enabled` 为真时渲染 `SilentVerify`；`verifyReady = !verifyEnabled || verifyTicket !== null`，未放行时主表单与回复按钮都禁用。
- **第三方人机验证**：挑战 `data.provider` 为 `turnstile` / `hcaptcha` 时校验非空 `site_key` 与 `challenge_id`，懒加载官方 explicit 脚本（去重、失败可重试），按当前主题（`data-theme` 或 `prefers-color-scheme`）与语言渲染 widget；token 回调后提交 `{ post_slug, post_url, provider_token, challenge_id, elapsed_ms, hp }` 换票据，过期/错误立即清票据，卸载或重试时调用官方 `remove`。`provider` 缺省或为 `pow` 时仍走现有 PoW。
- **管理员密钥**：`admin_comment_key_configured === 'true'` 且当前邮箱的 SHA-256（`toLowerCase().trim()`，`crypto.subtle`）命中 `admin_email_hashes` 时，主表单才显示 `admin-key` 输入框。
- **表情加载**：只有 `emoji_enabled !== 'false'` 且来源列表非空才渲染按钮；先用 7 天本地缓存同步水合，正文出现 `:name:` 时在空闲时段预取，6 小时后 SWR 静默校验。
- **链接安全**：评论带 `urlDormant === true` 时链接不直接跳转，只显示 `link-dormant-tip` 浮窗；文案 `comments.linkDormantTip`，配色沿用现有变量。

## 5. 与后端的同步点

- 公开契约以 `doc/api/public-comments.md`、`doc/comment_features.md`、`doc/emoji.md`、`doc/api/public-verify.md` 为准。列表 meta 的 `blogger_badge_*`、`placeholder_*`、`admin_comment_key_configured`、`admin_email_hashes`（旧 `admin_email_hash`）、`verify_enabled`/`verify_honeypot`/`verify_version`、`emoji_enabled`/`emoji_cdn_urls`（旧 `emoji_cdn_url`）、`comment_likes_enabled`/`comment_sort_*` 任一改名、改类型或改语义，都要三端 + doc + 本组件解析一起改。
- 点赞与排序：`likeCount`/`liked` 只在 `comment_likes_enabled=true` 时下发；`hottest` 只在开启点赞时进入 `comment_sort_options`；回复始终按时间升序。前端把访客选择记在 `localStorage.momo_comment_sort`，记忆值不在新选项内时回落后端默认值。
- 验证协议 v2：挑战在 `data.pow.{c,d,n,count}` + 可选 `instr`（`provider` 缺省/ `pow`），或第三方模式下在 `data.provider`/`site_key`/`challenge_id`；PoW 提交 `prefix`/`sig`/`nonces`，第三方提交 `provider_token`/`challenge_id` 换票据；`verify/instrumentation.ts` 的操作码与字体栈必须与 `nodejs/src/utils/verify/instrumentation.ts` 一致。后端列表下发 `verify_version: "2"`，返回 `PROTOCOL_OUTDATED` 时组件提示升级。包版本（1.9.x）与协议版本（v2）不是一回事。
- 写接口：`POST /api/comments` 提交 `post_slug`/`author`/`email`/`url`/`content`/`parent_id`/`post_url`/`post_title`/`admin_key`/`verify_ticket`（不再发送 `notify_reply`）；点赞是 `POST /api/comments/:id/like`（幂等，返回最新 `likeCount`/`liked`）。字段增删同样要三端 + doc + 本组件联动。

## 6. 测试与验收

- `vitest.config.js`：`happy-dom`、只收 `tests/**/*.test.js`、30s 超时、v8 coverage。**用例放 `tests/`，不要放 `test/`**（后者被 `.gitignore` 忽略）。
- 所有网络调用用 `vi.stubGlobal('fetch', ...)` / `tests/helpers.js` 替换，测试离线运行，不连真实后端、CDN 或 SMTP。
- 合入前至少跑 `pnpm test`；改 `src/style/main.css` 时 `tests/theme.test.js` 会按文本断言 token、暗色、reveal，以及「普通 CSS 里禁止 `:global(`」。
- `tests/` 按模块拆分：`comments.test.js`、`comment-item.test.js`、`silent-verify.test.js`、`emoji-*.test.js`、`theme.test.js`、`main-entry.test.js` 等；`theme.test.js` 直接读源码文件做文本断言，改 CSS/模板时最容易撞上。
- `tests/main-entry.test.js` 覆盖 `window.momo`、默认语言、`slugId` 请求参数、`reveal:false` 与 `press:false`；改 `src/main.ts` 必须跑它。
- 用例直接 import `src/*.svelte` / `src/*.ts`，不读 `dist/`；改源码即可测试，不需要先 build。
- `npm publish` 通过 GitHub Actions 的 npm Trusted Publishing（OIDC）发布：工作流 `.github/workflows/publish-npm.yml` 由 `v*` 标签或手动 `workflow_dispatch` 触发，无需 `NPM_TOKEN`；`package.json` 的 `repository.url` 必须与 GitHub 仓库一致。npmjs.com 的 Trusted Publisher 需配置 Organization/user、Repository、Workflow filename（`publish-npm.yml`）并允许 `npm publish`。改版本号、打 tag 与手动发布都不要自行执行；只有用户明确要求时才发布。

## 7. 常见坑

- **Svelte 5，但组件仍是 legacy 写法**：`export let`、`$:`、`createEventDispatcher`、`on:`，没有 runes。不要只把一个组件改成 `$props`/`$state`：父组件绑定、`tests/` 里的 `events` 与 `on:` 断言会一起坏。入口用 `mount(Comments, ...)`，不是 `new Comments(...)`。
- **样式作用域**：`<style>` 只作用于本组件；`{@html}` 出来的 Markdown 必须写 `.comment-content :global(h1)` 这类选择器。反过来 `src/style/main.css` 是普通 CSS（`main.ts` 直接 import），**不能**写 `:global(...)`，否则浏览器把整条规则当未知伪类丢掉。
- **CDN 单文件构建**：Vite lib + IIFE，Svelte `css: 'injected'` + `vite-plugin-css-injected-by-js`；HashWX Worker 用 `?worker&inline`，wasm 以 base64 内联在 `verify/hashwxWasm.ts`。不要新增外部 `.wasm`/CSS/`<link>` 资源，否则 CDN 与本地构建分叉。
- **浏览器专用，无 SSR**：`main.ts` 顶层执行 `window.momo = momo` 并调用 `mount`，没有 SSR/hydration 分支；不要把它接进 Node 渲染链路。
- **表情面板 portal 到 `document.body`**：`.comment-container` 上的 `--text-color` 等变量不会继承，`EmojiPicker.svelte` 用 `THEME_VARS` 复制成内联样式；新增主题变量时要同步这个列表。
- **i18n 只做精确 key 查找**：只注册 `zh-cn` / `en`，`en-US`、`ZH-CN`、`EN` 都会回退到中文；新增语言要改 `translation.ts` 的 `translations`，并同步 `key.ts` 与 `tests/i18n.test.js`。
- **localStorage 键有 `momo_` 前缀**：Momo 站点的用户信息键是 `comment_user_info`，本包是 `momo_comment_user_info`；从 Momo 复制这段代码时不要连前缀一起改掉，否则老访客的昵称/邮箱不会回填。
- **`notify()` 默认仍是包了 try/catch 的 `alert`**；`momo.init({ notify })` 可切到 `'toast'` 或自定义函数，提交成功/失败、点赞失败都走它。
- **`momo.init` 返回实例**：`update({ slugId, title })` 切换文章、`destroy()` 卸载；同一容器重复 `init` 会先清理旧实例，不会重复挂载。
- **提交按钮条件**：昵称、邮箱、正文非空 + 正文长度合法 + `verifyReady`；主表单 `canSubmit` 与回复 `canSubmitReply` 是两份实现，改一处要同时改另一处和测试。
- **没有 UI 组件库**：样式是手写 Tailwind（`@import "tailwindcss"` 自带 preflight）+ `main.css`；不要再叠加全局重置或组件库，避免污染宿主页面。
