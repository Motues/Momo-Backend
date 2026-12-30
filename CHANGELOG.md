# 更新日志 · Changelog

本文件按版本倒序记录每次发布的内容。中文版在前，英文版紧随其后；本次发布没有内容的分区整块省略。

版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)，并与各子项目 `package.json` 的 `version` 一致；日期使用 `YYYY-MM-DD`。

## Unreleased Change

## [1.9.2] - 2026-12-30

### 新增功能

- 评论导入支持 `clientKey` / `parentKey` 临时父评论映射，并返回导入后的 `idMap`；有效行整批原子写入，任一行失败时整批回滚。
- 支持按文章手动关闭 / 恢复评论，并可按文章首条评论时间自动关闭；关闭后公开提交返回 `403 COMMENTS_CLOSED`，公开列表下发 `comments_closed`，评论组件隐藏表单与回复入口并提示已关闭。
- Webhook 事件扩展至 8 个（新增评论通过 / 拒绝、休眠提醒、邮件重试耗尽等触发），新增投递日志、保留天数设置与测试发送接口，管理面板可查看最近投递。
- 管理面板支持英文（`en-US`）界面，缺失文案回退中文；顶栏与登录页可切换语言，并在标签页间同步持久化。
- 无感验证的 challenge / solution 端点新增可配置限流；邮件验证、链接同步确认与休眠提醒端点共享每 IP 30 次 / 分钟的令牌桶。
- 后台新增按文章标识批量迁移评论的 `PUT /admin/comments/post-slug` 接口，管理面板可批量迁移文章评论并自动跟随新标识筛选。

### 体验优化

- 三端统一安全响应头（`nosniff`、`Referrer-Policy`、`X-Frame-Options`，管理面板与验证结果页按各自策略下发 CSP）；普通请求体上限 1 MiB、导入接口 16 MiB，超限返回 JSON 413。
- 未匹配的 `/api/*` 与鉴权后的 `/admin/*` 返回 JSON 404，缺失管理面板返回 503 JSON。
- 公开评论列表改为 SQL 层分页，`page` 夹取到 1–100000。
- 基本设置页重新分组：评论点赞与评论生命周期合并为「点赞与标记」，自动关闭与按文章手动关闭合并为「关闭评论」；设置搜索、中英文文案与文档同步更新。

### 问题修复

- Go 版 SQLite 在每个连接上启用 WAL、外键与 `busy_timeout`，并设置连接池上限，避免仅在单连接生效的 PRAGMA 与并发写入问题。
- 统一三端评论响应形状：嵌套模式省略 `parentId`、叶子始终带 `replies: []`；扁平模式保留 `parentId` 且不下发 `replies`。父评论不可见时已审核子评论按顶层展示，热门评论者并列排序改为最近评论时间降序、再按 `author` / `email` 升序。

### 其他变更

- 新增 `WebhookLog` / `ClosedPost` 表与公开评论列表、认证明细复合索引，三端启动自迁移自动补齐；新增 6 个设置键，无需手工 SQL。系统设置导出快照变为 86 个键。
- 新增三端契约冒烟与评论分页基准脚本；更新 AGENTS、文档与验证向量。

### English

#### Added

- Comment import now maps temporary parent keys via `clientKey` / `parentKey` and returns the imported `idMap`; valid rows are written atomically as one batch and any failure rolls the whole batch back.
- Comments can be closed and reopened per post, and can close automatically based on the post's first comment time. Closed posts return `403 COMMENTS_CLOSED` on public submission, expose `comments_closed` in the public list, and the widget hides the form and reply entry points with a closed notice.
- Webhooks now cover 8 events (including comment approved / rejected, dormant reminder and mail retry exhaustion), with a delivery log, retention setting, test-send endpoint and recent-deliveries list in the dashboard.
- The dashboard now has a complete English (`en-US`) UI with fallback to Chinese; the language can be switched in the top bar and on the login page and is persisted across tabs.
- Verification challenge / solution endpoints have configurable rate limits; email verification, link-sync confirmation and dormant reminder endpoints share a 30 requests/minute per-IP token bucket.
- Added an admin endpoint `PUT /admin/comments/post-slug` to batch-migrate comments to another post slug; the dashboard provides a dialog and follows the new slug after migration.

#### Improved

- Unified security headers across all three backends (`nosniff`, `Referrer-Policy`, `X-Frame-Options`, plus CSP for the dashboard and verification result page); ordinary request bodies are capped at 1 MiB and import endpoints at 16 MiB, returning JSON 413 when exceeded.
- Unmatched `/api/*` and authenticated `/admin/*` routes return JSON 404, and a missing dashboard returns 503 JSON.
- The public comment list now paginates in SQL and clamps `page` to 1–100000.
- The basic settings page groups comment likes with lifecycle marks ("Likes and marks") and auto-close with per-post manual close ("Close comments"); settings search, translations and docs were updated accordingly.

#### Fixed

- Go's SQLite now enables WAL, foreign keys and `busy_timeout` per connection and caps the connection pool, avoiding single-connection PRAGMA and concurrent-write issues.
- Comment response shapes are unified across the three backends: nested mode omits `parentId` and leaves always include `replies: []`; flat mode keeps `parentId` (null at top level) and omits `replies`. Approved children whose parent is invisible are returned as top-level comments, and the `topCommenters` tie-break is latest comment time descending, then `author` / `email` ascending.

#### Other changes

- Added `WebhookLog` and `ClosedPost` tables plus composite indexes for the public comment list and verification records; all three backends create them automatically at startup. Six new settings keys were added, with no manual SQL required; the settings export snapshot is now 86 keys.
- Added contract smoke and comment pagination benchmark scripts; updated AGENTS, docs and verification vectors.

## [1.9.1] - 2026-12-26

### 新增功能

- 评论组件新增按压反馈开关：`momo.init({ press: false })` 与 Web Component `press` 属性可关闭按钮、链接、表情、排序等按下反馈，hover 与入场动画不受影响。
- 后台支持修改评论的来源文章标识，评论详情编辑态可修改 `post_slug`（`PUT /admin/comments/edit`）。

### 体验优化

- 管理面板根据功能开关隐藏对应入口（评论 / 用户页的列、筛选项与按钮），管理员刷新后同步重载功能设置。
- 评论组件 ESM 构建产物进一步压缩，避免 ESM 比 IIFE 多出约 100 kB。
- 管理端日期选择、下拉菜单与筛选输入控件统一为 38px 高度。

### 问题修复

- 同步 Momo 评论组件更新：排序记忆在构建期跳过 `localStorage` 访问，移除 captcha 前校验 `widgetId` 类型，`hashwxCore` 的 `decodeBase64` 返回类型对齐。
- 升级各子项目依赖，修复已知安全漏洞。
- 修复 Cloudflare Workers Builds 使用 pnpm 9 时因 `pnpm-workspace.yaml` 缺少 `packages` 字段导致安装失败的问题。@Junge-lou

### 其他变更

- README 改为英文默认，中文版拆分至 `README.zh-CN.md`；各模块 README 同步双语互链。
- 前端包发布改用 npm Trusted Publishing（OIDC），新增 GitHub Actions 发布工作流。
- 文档、集成示例与 CDN 版本引用同步更新到 1.9.1。

### English

#### Added

- The comment widget gains a press-feedback switch: `momo.init({ press: false })` and the Web Component `press` attribute disable press feedback on buttons, links, emoji, sorting and more while keeping hover and reveal animations.
- Admins can edit a comment's source post slug from the comment detail editor (`PUT /admin/comments/edit`).

#### Improved

- The dashboard hides controls according to feature switches (columns, filters and buttons in comment / user pages) and reloads feature settings when an admin refreshes.
- The widget's ESM bundle is minified further, avoiding the roughly 100 kB overhead over the IIFE build.
- Date pickers, dropdowns and filter inputs in the dashboard share a consistent 38px height.

#### Fixed

- Synced the Momo comment widget updates: sort preference skips `localStorage` at build time, `widgetId` type is checked before removing a captcha, and `hashwxCore`'s `decodeBase64` return type is aligned.
- Upgraded dependencies in all subprojects to fix known security vulnerabilities.
- Fixed Cloudflare Workers Builds failing to install under pnpm 9 because `pnpm-workspace.yaml` lacked a `packages` field. @Junge-lou

#### Other changes

- README files are now English by default, with Chinese versions split into `README.zh-CN.md` and cross-linked per module.
- The frontend package is published via npm Trusted Publishing (OIDC) through a new GitHub Actions workflow.
- Docs, integration examples and CDN version references were updated to 1.9.1.

## [1.9.0] - 2026-12-19

### 新增功能

- 人机验证新增第三方服务支持：Turnstile / hCaptcha / Cap，三端契约一致，可在面板选择验证服务并配置站点密钥；敏感密钥导出时置空。
- 评论生命周期：支持置顶、精选、博主赞与管理员回复，公开列表新增对应标记、排序与计数口径，评论组件补充锚点与回复展示。
- 登录保护与会话管理：新增管理员登录历史 `AdminLoginHistory`、登录失败封禁阈值与窗口配置、会话查询与批量吊销接口，登录有效期可配置。
- 通知与 Webhook：新增新评论 / 回复通知事件开关与回复退订链接，支持飞书、钉钉、Discord、Telegram 与通用 Webhook，失败邮件支持重试队列。
- 评论数据迁移：管理面板与 CLI 支持导入 Twikoo、Valine、Waline、Artalk、WordPress、Disqus 数据，提供去重、统一导出格式与预览导入流程。
- 评论提交、公开列表、点赞与登录尝试限流均可配置。
- 评论组件新增 Web Component 与 ESM 入口，支持实例 `update` / `destroy` 与评论数查询，并提供 Vue / React / Svelte / Angular / Hugo / Hexo / Astro / Next.js 接入示例。

### 体验优化

- 管理面板支持国际化（中文文案资源与跨标签页语言同步）、子路径部署与静态资源同步，并新增全局搜索、日期选择、主题与更新中心、请求错误提示等交互优化。

### 其他变更

- 数据库新增 `AdminLoginHistory` 表与 `Comment` 的 `is_pinned` / `is_featured` / `blogger_liked` 列，新增 25 个设置键，三端启动自迁移自动补齐；系统设置导出快照变为 80 个键。
- 文档重整为指南 / 参考 / 英文站，新增 VitePress 文档站点与 GitHub Pages 工作流。

### English

#### Added

- Third-party human verification: Turnstile / hCaptcha / Cap support with a consistent contract across all three backends; providers and keys are configured in the dashboard, and secret keys are blanked in exports.
- Comment lifecycle: pin, feature, blogger like and admin replies, with corresponding markers and sort / count semantics in the public list, plus anchors and reply rendering in the widget.
- Login protection and session management: an `AdminLoginHistory` table, configurable failed-login ban threshold and window, session listing and bulk revocation endpoints, and a configurable login TTL.
- Notifications and Webhooks: new comment / reply event toggles and reply unsubscribe links, Webhook support for Feishu, DingTalk, Discord, Telegram and generic endpoints, and a retry queue for failed emails.
- Comment data migration: the dashboard and CLI import from Twikoo, Valine, Waline, Artalk, WordPress and Disqus with deduplication, a unified export format and a preview-import flow.
- Configurable rate limits for comment submission, the public list, likes and login attempts.
- The comment widget adds Web Component and ESM entries with instance `update` / `destroy` and comment-count queries, plus integration examples for Vue / React / Svelte / Angular / Hugo / Hexo / Astro / Next.js.

#### Improved

- The dashboard supports i18n (Chinese resources and cross-tab language sync), subpath deployment and static asset sync, with global search, date picker, theme, update center and request error improvements.

#### Other changes

- Database: added the `AdminLoginHistory` table and `is_pinned` / `is_featured` / `blogger_liked` columns on `Comment`; 25 new settings keys were added and all three backends migrate automatically at startup. The settings export snapshot is now 80 keys.
- Docs were reorganized into guides, reference and an English mirror, with a new VitePress documentation site and GitHub Pages workflow.

## [1.8.6] - 2026-12-10

### 新增功能

- 评论点赞：三端新增 `CommentLike` 表与 `POST` / `DELETE /api/comments/:id/like`，`likeCount` / `liked` 仅在点赞开启时下发；管理面板评论列表新增点赞数列。
- 评论排序支持 `sort=hottest`（最热门），并可通过 `comment_sort_options` 配置前台可用排序方式；管理面板可设置默认排序与是否允许访客切换。
- 管理面板支持浅色 / 深色 / 跟随系统主题（登录页也可切换），系统设置页支持全局搜索并定位到具体区块。
- 评论组件支持点赞、排序切换与表单校验（昵称 / 邮箱 / 网址 / 内容长度与格式），错误文案随语言切换。
- 管理员登录有效期可通过 `admin_token_ttl_minutes` 配置（默认 60 分钟，范围 1–43200）。

### 体验优化

- 评论组件样式对齐 Momo 设计规范：使用 `--momo-*` 设计变量、统一类名与 776px 移动端断点，并改用自研 `data-reveal` 入场动画。
- 评论组件入场动画可通过 `reveal: false` 关闭；提交按钮校验条件、父评论跳转高亮、按下反馈与回复表单网址预填同步 Momo 更新。

### 问题修复

- 修复表情面板按钮与评论输入框左边界未对齐的问题。

### 其他变更

- 新增 `CommentLike` 表与 5 个设置键，三端启动自迁移自动建表，无需手工 SQL；系统设置导出快照变为 55 个键。
- API 文档拆分为 `doc/api/*` 分类文件，新增 `AGENTS.md` 与评论功能规格。
- 补齐并升级构建依赖，pnpm 构建白名单生效。

### English

#### Added

- Comment likes: a `CommentLike` table and `POST` / `DELETE /api/comments/:id/like` endpoints; `likeCount` / `liked` are emitted only when likes are enabled, and the dashboard comment list gains a like count column.
- Comment sorting supports `sort=hottest`, and `comment_sort_options` configures which sort modes the widget offers; the dashboard can set the default sort and whether visitors may switch.
- The dashboard supports light / dark / follow-system themes (including the login page), and settings pages have global search with section highlighting.
- The widget supports likes, sort switching and form validation (name / email / URL / content length and format), with localized error messages.
- Admin login TTL is configurable via `admin_token_ttl_minutes` (default 60 minutes, 1–43200).

#### Improved

- The widget's styles now match the Momo design system: `--momo-*` tokens, unified class names and the 776px mobile breakpoint, with a self-hosted `data-reveal` entrance animation.
- The entrance animation can be disabled with `reveal: false`; submit-button validation, parent-comment jump highlighting, press feedback and reply-form URL prefill were synced from Momo.

#### Fixed

- Fixed the emoji panel trigger not aligning with the left edge of the comment input.

#### Other changes

- Added `CommentLike` and 5 settings keys; all three backends create the table automatically at startup with no manual SQL. The settings export snapshot is now 55 keys.
- Split API docs into `doc/api/*`, added `AGENTS.md` and the comment feature spec.
- Upgraded build dependencies and enabled the pnpm build allowlist.

## [1.8.5] - 2026-11-18

### 新增功能

- 新增一键更新脚本 `scripts/update.sh`（Linux / Git Bash）与 `scripts/update.ps1`（Windows PowerShell）：自动识别 Node.js / Go / Worker / Docker 部署，更新到最新或指定 Release，支持国内镜像、备份与回滚。

### 体验优化

- 无感验证成功态配色对齐博主徽章，失败态改为低饱和灰玫瑰红，并新增 `--momo-verify-error-*` 覆盖变量；浅色 / 深色主题下均可读。
- 无感验证的环境检测在 Firefox 多显示器、混合 DPI 或页面缩放下不再误判为自动化，F11 / Fullscreen API 全屏也不再误判；环境向量改为三态以表达浏览器不支持 `screen.isExtended` 的情况。

### 问题修复

- 修复官方表情源颜文字中的 HTML 实体（如 `&quot;`）插入评论后显示为字面量的问题。
- 修复 Worker 的 `/health` 被静态资源回退吞掉的问题，并在配置中显式将 `/health` 交给 Worker 处理。

### 其他变更

- 更新文档与集成示例，补充更新脚本使用说明。

### English

#### Added

- One-click update scripts `scripts/update.sh` (Linux / Git Bash) and `scripts/update.ps1` (Windows PowerShell): auto-detect Node.js / Go / Worker / Docker deployments, update to the latest or a specified Release, and support mirrors, backups and rollback.

#### Improved

- Verification success colors now match the blogger badge, failure uses a low-saturation dusty rose, and `--momo-verify-error-*` override variables were added; both light and dark themes are legible.
- Environment checks no longer misclassify Firefox on multi-monitor / mixed-DPI / zoomed pages as automation, nor F11 / Fullscreen API full-screen mode; the environment vector is now tri-state for browsers without `screen.isExtended`.

#### Fixed

- Fixed HTML entities (such as `&quot;`) in kaomoji from the official emoji source being shown literally after insertion.
- Fixed the Worker `/health` endpoint being swallowed by the static-asset fallback, and explicitly routed `/health` to the Worker in the configuration.

#### Other changes

- Updated docs and integration examples, including a guide for the update scripts.

## [1.8.4] - 2026-10-31

### 新增功能

- 管理面板新增「头像设置」页：总开关、预设来源与自定义 URL 模板，保存前可校验与预览；评论列表、用户评论与详情弹窗展示头像。
- 评论组件按服务端 `avatar` 字段渲染头像，图片使用懒加载 / 异步 / `no-referrer`，加载失败时回退内置默认头像；博主标签换用新配色。
- 三端新增评论头像契约 v1（含文档与向量），公开评论列表与管理接口同步输出头像信息。

### 体验优化

- 公开评论列表的设置读取改为一次快照（每请求由约 20 次逐键查询降为 2 次），Worker 对同页重复邮箱的头像哈希只计算一次。

### 其他变更

- 新增 3 个头像设置键（`avatar_enabled` / `avatar_source` / `avatar_custom_url`），数据表无结构变更；系统设置导出快照扩展至 50 个键，无需手工 SQL。
- 新增头像契约文档 `doc/avatar.md` 与头像向量，更新 API、数据表与 README。

### English

#### Added

- The dashboard has an "Avatar settings" page: master switch, preset source and custom URL template, with validation and preview before saving; avatars appear in the comment list, user comments and detail dialog.
- The widget renders avatars from the server's `avatar` field with lazy / async / `no-referrer` loading and a built-in fallback on error; the blogger badge uses new colors.
- The three backends implement avatar contract v1 (docs and vectors), and avatars are included in the public comment list and admin APIs.

#### Improved

- The public comment list now reads settings as a single snapshot (roughly 20 per-key queries per request reduced to 2), and the Worker computes the avatar hash once per repeated email on a page.

#### Other changes

- Added 3 avatar settings keys (`avatar_enabled` / `avatar_source` / `avatar_custom_url`) with no schema change; the settings export snapshot expands to 50 keys, with no manual SQL required.
- Added `doc/avatar.md` and avatar vectors, and updated API, data table and README docs.

## [1.8.3] - 2026-10-25

### 新增功能

- 管理面板邮件模板支持预览：用当前模板与演示数据在沙箱 iframe 中渲染，可切换桌面 / 手机宽度，不发信。
- 管理面板新增更新中心与升级指南：按 `/health` 返回的运行时信息识别 Node.js / Go / Worker / Docker，只展示对应部署方式的升级步骤；三端 `GET /health` 增加 `runtime` / `container` / `os` / `arch` 字段（503 响应同样携带）。
- 系统设置导出改为完整生效快照：按可写设置键补全未保存过的默认值（47 个键），可更可靠地备份与迁移配置。
- 评论组件表情加载改为 stale-while-revalidate（7 天可用 + 6 小时校验），表情面板新增「刷新表情」，来源更新后页面已显示的表情也会换图。

### 问题修复

- 修复「发送测试邮件」按钮被右侧长说明压窄导致文字换行的问题。
- 修复无感验证成功态在深色模式下颜色不明显的问题，成功态改为跟随浅色 / 深色主题并可用 `--momo-verify-success-*` 覆盖。

### 其他变更

- Worker 发布包不再分发 `wrangler.jsonc`，改为 `wrangler.example.jsonc` 并排除 `.env` / `.dev.vars*` 等私有配置。
- 文档与 API 说明同步更新（更新指南、邮件模板预览、表情缓存与设置导出快照）。

### English

#### Added

- The dashboard can preview email templates with the current template and demo data in a sandboxed iframe, switching between desktop and mobile widths without sending mail.
- The dashboard gains an update center and upgrade guide that identify Node.js / Go / Worker / Docker from the `/health` runtime fields and show only the matching deployment steps; `GET /health` now returns `runtime` / `container` / `os` / `arch` (also in 503 responses).
- Settings export now returns a complete effective snapshot: every writable key receives its effective default when not saved (47 keys), making backup and migration more reliable.
- Widget emoji loading uses stale-while-revalidate (7-day availability plus 6-hour revalidation); the emoji panel has a "Refresh emoji" button, and already-rendered images update when the source changes.

#### Fixed

- Fixed the "Send test email" button wrapping because a long description squeezed it.
- Fixed the verification success state being hard to distinguish in dark mode; it now follows light / dark themes and can be overridden with `--momo-verify-success-*`.

#### Other changes

- Worker release packages no longer ship `wrangler.jsonc`; they ship `wrangler.example.jsonc` and exclude private `.env` / `.dev.vars*` files.
- Updated docs and API descriptions for the update guide, email template preview, emoji caching and settings export snapshot.

## [1.8.2] - 2026-10-24

### 新增功能

- 管理面板评论管理新增「来源文章」列，点击可按文章筛选评论（地址栏保留 `?slug=`）；用户列表整行可进入详情，详情页新增概要卡片；评论列表支持批量通过 / 打回待审 / 删除（失败项保留勾选）。
- 评论组件表情面板改为挂载 `body` + `fixed` 定位，修复移动端被 `overflow-hidden` 裁剪、键盘遮挡与右侧溢出；含表情短代码的页面自动预取 `owo.json` 并水合，不再需要先打开面板。
- 三端新增公开健康检查接口 `GET /health`（数据库不可用时返回 503）；Go 镜像内置 `HEALTHCHECK`，`docker-compose.yml` 增加 healthcheck。

### 体验优化

- 表情小图支持垂直居中（`--momo-emoji-align`），移动端选中表情后自动收起面板。
- 评论组件加载失败只显示当前语言文案，不再拼接触发器抛出的英文异常原文。

### 问题修复

- 修复评论组件加载中与加载失败提示缺少上下留白、表情按钮未渲染时操作按钮未右对齐的问题。

### 其他变更

- 文档与集成说明同步更新（健康检查、表情面板与评论组件加载态）。

### English

#### Added

- The dashboard comment list adds a "Source post" column that filters by post when clicked (keeping `?slug=` in the URL); user rows open a detail page with a summary card; comments can be bulk approved / set pending / deleted (failed items stay selected).
- The widget emoji panel now mounts on `body` with fixed positioning, fixing mobile clipping by `overflow-hidden`, keyboard obstruction and right overflow; pages containing emoji shortcodes prefetch and hydrate `owo.json` without having to open the panel first.
- All three backends expose a public `GET /health` endpoint (503 when the database is unavailable); the Go image has a built-in `HEALTHCHECK` and `docker-compose.yml` adds a healthcheck.

#### Improved

- Emoji images can be vertically centered via `--momo-emoji-align`, and the emoji panel closes automatically after selection on mobile.
- Widget load failures show only the current language's message instead of appending the English exception text thrown by the trigger.

#### Fixed

- Fixed missing vertical spacing in the widget's loading / failure states and misaligned action buttons when the emoji button is hidden.

#### Other changes

- Updated docs and integration notes for health checks, the emoji panel and widget loading states.

## [1.8.1] - 2026-10-22

### 体验优化

- 管理面板将 API 地址（`verify_base_url`）从「邮件通知 → 邮箱验证」移到「基本设置 → 站点信息」，邮箱验证开关移到「基本设置 → 评论审核」；旧接口继续兼容。
- 三端统一 API 地址校验：非空时必须是 http(s) 绝对地址（≤500 字符、不含 query / hash / 账号密码），写入时去除首尾空格与末尾斜杠；`email_verify_enabled` 仅接受 `""` / `"true"` / `"false"`。
- 邮箱验证、历史链接同步与休眠提醒统一要求 API 地址非空，保存设置或导入时整批返回 400；链接同步与休眠提醒不再依赖邮箱验证开关。

### 问题修复

- 修复 Worker 版邮件通知设置页面的逻辑处理问题。

### 其他变更

- 文档同步更新（API、数据表、邮件、链接安全与升级指南）。

### English

#### Improved

- The dashboard moves the API address (`verify_base_url`) from "Mail notifications → Email verification" to "Basic settings → Site information", and the email verification switch to "Basic settings → Comment moderation"; the old API keeps both keys for compatibility.
- Unified API address validation across the three backends: when non-empty it must be an absolute http(s) URL (≤500 characters, no query / hash / credentials), with leading / trailing whitespace and a trailing slash removed; `email_verify_enabled` accepts only `""` / `"true"` / `"false"`.
- Email verification, historical link sync and dormant reminders all require a non-empty API address; saving or importing settings rejects the batch with 400. Link sync and dormant reminders no longer depend on the email verification switch.

#### Fixed

- Fixed logic in the Worker mail notification settings page.

#### Other changes

- Updated docs (API, data table, mail, link security and upgrade guide).

## [1.8.0] - 2026-10-20

### 新增功能

- 表情支持多个 OwO 来源：`emoji_cdn_urls` 最多配置 5 个地址，按顺序拼接合并为一个表情面板；`emoji_cdn_url` 保留为首地址兼容。
- 支持多个管理员邮箱：`admin_emails` 列表中的邮箱都享有博主特权，`notify_email` 指定唯一通知收件人（须命中列表，否则回落第一个），公开评论下发 `admin_email_hashes`。
- 通知 / 回复邮件正文改为渲染后的 HTML，保留图片、表情与链接；新增外发邮件日志 `MailLog` 与管理面板「邮件管理」页，保留天数由 `mail_log_retention_days` 控制（默认 30 天）。
- 链接安全审查：超过设定时间未再评论者的历史个人网址在公开接口标记为休眠（`urlDormant`），访客点击先提示；批量更新历史链接需邮箱确认；链接刚进入休眠可发送提醒邮件（`link_dormant_notice_enabled`）。
- 数据统计新增设备 / 浏览器 / 操作系统 / 国家等分布图。

### 体验优化

- 管理面板设置页拆分并统一为自绘卡片与下拉框：「安全设置」拆成「访问控制」与「人机验证」，新增「链接安全」设置页与侧边栏「邮件管理」入口。

### 其他变更

- 新增 `LinkSyncRequest` / `TrustedLink` / `DormantNotice` / `MailLog` 四张表，`TrustedLink` 带 `source` 列，三端启动自迁移自动补齐，旧库无需手工 SQL。
- 表情多来源、多管理员邮箱、链接安全与统计分布口径由 `doc/vectors/` 向量在三端钉死；前后端组件需同时升级到 1.8.x，评论组件同步 `admin_email_hashes` 与 `urlDormant` 字段。

### English

#### Added

- Multiple OwO emoji sources: `emoji_cdn_urls` takes up to 5 addresses merged in order into one emoji panel; `emoji_cdn_url` is kept as the first address for compatibility.
- Multiple admin emails: every address in `admin_emails` has blogger privileges, `notify_email` selects the single notification recipient (must match the list, otherwise the first entry is used), and public comments expose `admin_email_hashes`.
- Notification / reply emails now send rendered HTML preserving images, emoji and links; a `MailLog` table and dashboard "Mail management" page were added, with retention controlled by `mail_log_retention_days` (default 30 days).
- Link security review: historical personal URLs of commenters inactive beyond the configured period are marked dormant (`urlDormant`) in the public API and show a warning before navigation; bulk historical link updates require email confirmation; a reminder email can be sent when a link becomes dormant (`link_dormant_notice_enabled`).
- Statistics add distribution charts for device / browser / operating system / country.

#### Improved

- Dashboard settings pages are split into self-drawn cards and dropdowns: "Security settings" becomes "Access control" and "Human verification", with new "Link security" settings and a sidebar "Mail management" entry.

#### Other changes

- Added `LinkSyncRequest` / `TrustedLink` / `DormantNotice` / `MailLog` tables, with a `source` column on `TrustedLink`; all three backends migrate automatically at startup and existing databases need no manual SQL.
- Emoji v3, admin emails, link security and stats distribution contracts are pinned by fixtures under `doc/vectors/`; widget and backend must both upgrade to 1.8.x, and the widget syncs `admin_email_hashes` and `urlDormant`.

## [1.7.0] - 2026-10-16

### 新增功能

- 评论区表情改造为契约 v2：只保留 `emoji_enabled` 与 `emoji_cdn_url`（OwO 格式地址），由访客浏览器直接拉取；管理面板新增「表情设置」并在保存前校验地址形状。
- 评论组件新增表情选择器与 `:name:` 短代码水合：图片表情以短代码存储并渲染为内联小图，`<code>` / `<pre>` 内不替换；默认读取 `localStorage` 中的 7 天缓存，首次打开面板才拉取，失败回退旧缓存。
- 管理面板侧边栏底部显示当前版本号并自动检查更新（GitHub Releases，失败回退 jsDelivr / npm，缓存 6 小时）。

### 其他变更

- 破坏性变更：删除 v1 的自定义表情包配置、上传 / 导入导出链路与公开接口 `GET /api/emoji`；`emoji_cdn_url` 留空或缺失时回落默认表情源，旧配置用空串关闭表情的需改设 `emoji_enabled = "false"`。
- 数据库无表结构变更，仅新增 `emoji_enabled` / `emoji_cdn_url` 两个设置键（无需手工 SQL）；前后端组件需同时升级到 1.7.x。
- 新增 `doc/emoji.md` 与表情 v2 向量，更新 API、向量说明与前端 README。

### English

#### Added

- Comment emoji moves to contract v2: only `emoji_enabled` and `emoji_cdn_url` (an OwO-format URL) remain, and the visitor's browser fetches the source directly; the dashboard adds an "Emoji settings" page that validates the address shape before saving.
- The widget adds an emoji picker and `:name:` shortcode hydration: image emoji are stored as shortcodes and rendered as inline images, not replaced inside `<code>` / `<pre>`; a 7-day `localStorage` cache is read first, sources are fetched when the panel first opens, and stale cache is used on failure.
- The dashboard sidebar shows the current version and checks for updates automatically (GitHub Releases with jsDelivr / npm fallbacks, cached for 6 hours).

#### Other changes

- Breaking change: the v1 custom emoji pack configuration, upload / import-export flow and public `GET /api/emoji` endpoint are removed; an empty or missing `emoji_cdn_url` now falls back to the default source, so legacy setups that used an empty string to disable emoji must set `emoji_enabled = "false"`.
- No schema changes; two settings keys (`emoji_enabled` / `emoji_cdn_url`) are added with no manual SQL. Widget and backend must both upgrade to 1.7.x.
- Added `doc/emoji.md` and emoji v2 vectors, and updated API, vector and frontend README documentation.

## [1.6.1] - 2026-10-13

### 新增功能

- 三端写接口新增服务端来源校验：`allow_origin` 非空且不含 `*` 时，请求声明的 `Origin` / `Referer` / 请求体 `post_url` 必须全部命中白名单，否则返回 `403 ORIGIN_NOT_ALLOWED`，不落库也不发信；留空或为 `*` 时不启用。
- 无感验证新增来源域名绑定（`comment_verify_domain_enabled`，默认关闭）：挑战签发、答案兑换与评论提交均要求请求来源命中白名单，并将来源域名哈希签入挑战与票据；白名单为空或含 `*` 时 fail-closed。
- 管理面板「认证记录」页新增「来源域名」列；前端在域名校验失败时给出提示。

### 体验优化

- 来源校验放在限流、黑名单、人机验证与所有发信路径之前，被拒请求不会触发冷却或消耗限流额度。

### 其他变更

- `VerifyRecord` 新增 `origin` 列，三端启动自迁移自动补列，无需手工 SQL。
- 来源校验与域名绑定口径由 `origin-v1.json` / `verify-v2.json` 向量在三端钉死，文档与升级须知同步更新。

### English

#### Added

- Server-side origin validation on write endpoints across all three backends: when `allow_origin` is non-empty and does not contain `*`, the declared `Origin` / `Referer` / body `post_url` must all match the allowlist, otherwise the request returns `403 ORIGIN_NOT_ALLOWED` without writing data or sending email; an empty or `*` allowlist disables this check.
- Verification source-domain binding (`comment_verify_domain_enabled`, off by default): challenge issuance, solution exchange and comment submission all require the request origin to match the allowlist and sign the source-domain hash into challenges and tickets; an empty or `*` allowlist fails closed.
- The dashboard "Verification records" page adds a "Source domain" column; the widget shows a message when domain validation fails.

#### Improved

- Origin validation runs before rate limiting, blacklists, human verification and all mail paths, so rejected requests do not trigger a cooldown or consume rate-limit quota.

#### Other changes

- Added the `origin` column to `VerifyRecord`; all three backends add it through startup migration, with no manual SQL required.
- Origin validation and domain-binding rules are pinned by `origin-v1.json` / `verify-v2.json` across the three backends, with docs and upgrade notes updated.

## [1.6.0] - 2026-10-10

### 新增功能

- 无感验证升级到协议 v2：HashWX WASM 工作量证明 + Instrumentation 环境质询，新增行为向量与内容净化 v2 向量；不再提供纯 JS 降级路径。
- 新增认证记录：三端落库 `VerifyRecord` 表，新增概览与明细分页接口，管理面板新增「认证记录」页（趋势与 Top 榜），并支持保留天数与关闭签发日志。
- 新增审核自动化垃圾规则：敏感关键词、正文链接数、正文最小长度、同 IP 重复内容时间窗，默认均不启用；仅在自动通过开启且评论本会直接通过时判定，命中转待审核，博主评论豁免。
- 三端统一公开评论列表限流为每 IP 120 次 / 分钟（Go 端补齐）。

### 体验优化

- 管理面板图表与下拉框改为自绘组件，移除 echarts 依赖；图表与认证记录的时间标签按浏览器本地时区显示。
- 长文本列自动截断并补充悬停提示，管理端表格样式统一。

### 其他变更

- 数据库新增 `VerifyRecord` 表，三端启动自动建表与自迁移，无需手工 SQL。
- 破坏性变更：人机验证协议升级到 v2，前端组件 `@motues/momo-comment` 与后端必须同时升级；新增垃圾规则口径由 `spam-v1.json` 向量在三端钉死。

### English

#### Added

- Verification moves to protocol v2: HashWX WASM proof of work plus Instrumentation environment challenges, with behavior vectors and sanitize v2 vectors; the pure-JS fallback is removed.
- Verification records: the `VerifyRecord` table is stored on all three backends, with overview and paginated detail endpoints and a dashboard "Verification records" page (trends and top lists); retention days and challenge logging can be configured.
- Automated moderation spam rules: sensitive keywords, body link count, minimum body length and same-IP duplicate content within a time window, all off by default; they apply only when auto-approve is on and a comment would otherwise pass, move matches to pending, and exempt blogger comments.
- Unified public comment list rate limit of 120 requests/minute/IP across all three backends (added on Go).

#### Improved

- Dashboard charts and dropdowns are now self-drawn components and the echarts dependency is removed; chart and verification-record time labels use the browser's local time zone.
- Long text columns in dashboard tables truncate automatically with title tooltips, and table styles are consistent.

#### Other changes

- Added the `VerifyRecord` table; all three backends create it and run startup migrations automatically with no manual SQL.
- Breaking change: verification protocol v2 requires the widget and backend to upgrade together; spam rule semantics are pinned by `spam-v1.json` across the three backends.

## [1.5.0] - 2026-10-08

### 新增功能

- 新增无感验证（人机验证）：访客加载评论后自动完成工作量证明并换取票据，提交评论时校验票据；支持总开关、难度与蜜罐字段配置，默认关闭。
- 用户列表显示邮箱验证状态，并支持按「全部 / 已验证 / 未验证」筛选。

### 体验优化

- 默认邮件模板改用敬语「您」。
- 评论提交成功后只原位刷新评论列表，不再整块闪成加载态，保留已展开回复与滚动位置。
- 管理员邮箱评论不受 60 秒提交冷却限制（IP / 邮箱黑名单与人机验证仍生效）。
- 登录页仅在 API 地址不合法时提示；评论提交失败或回复失败时保留已输入内容，提交成功后可靠清空表单。

### 问题修复

- 安全修复（S1–S22）：新增 `trust_proxy` 开关并默认不信任代理头；评论 URL 增加协议白名单并在编辑、导入与渲染前统一净化；导出设置时置空 SMTP 密码与博主密钥、导入留空不覆盖；修复公开列表泄露邮箱、IP / CIDR 匹配、字段长度上限、后台 XSS 与日志泄露等问题。
- 会话安全：修改密码与登出吊销全部会话并新增 `POST /admin/logout`；Token 比较改用常量时间比较；`allow_origin` 的 `*` 语义三端统一。
- 三端一致性修复（C1–C15）：评论时间戳统一为毫秒并自动迁移旧数据；统计按 UTC 分桶；评论状态级联规则统一；修改密码最小长度为 8 位；分页参数统一夹取；导入导出字段与敏感字段处理对齐。
- 修复不存在的评论 id 返回 500 的问题，三端统一返回 404。

### 其他变更

- 新增 `SchemaMigration` 表与三端启动自迁移机制，历史数据（如 ISO 时间戳）在启动时自动归一化。
- 建立五端自动化测试套件（Node.js / Go / Worker / 管理面板 / 评论组件），并统一文档与配置口径。
- Docker Release 工作流同时推送镜像到 Docker Hub，并支持手动触发。
- 更新文档：信任代理、登出接口、用户列表筛选与导出敏感字段说明。

### English

#### Added

- Invisible human verification: after loading comments, the browser silently completes a proof-of-work challenge and exchanges it for a ticket, which is verified on comment submission; master switch, difficulty and honeypot field are configurable, off by default.
- The user list shows email verification status with an All / Verified / Unverified filter.

#### Improved

- Default email templates now use the polite form "您" (Chinese honorific).
- After a successful comment submission, only the comment list refreshes in place, preserving expanded replies and scroll position instead of flashing a full loading state.
- Comments from admin emails are exempt from the 60-second submission cooldown (IP / email blacklists and human verification still apply).
- The login page warns only when the API address is invalid; failed comment or reply submissions keep the entered content, and successful submissions clear the form reliably.

#### Fixed

- Security fixes (S1–S22), including: a `trust_proxy` switch that defaults to not trusting proxy headers; a URL scheme allowlist for comments with sanitization in editing, import and rendering; SMTP password and blogger key blanked in settings exports and preserved on blank import; and fixes for public comment email leaks, IP / CIDR matching, field length limits, admin XSS and log leaks.
- Session security: changing the password and logging out revoke all sessions, with a new `POST /admin/logout`; tokens are compared in constant time; `allow_origin`'s `*` semantics are unified across the three backends.
- Cross-backend consistency fixes (C1–C15): comment timestamps are unified to milliseconds with automatic migration of old ISO data; statistics bucket by UTC; comment status cascade rules match; the password minimum length is 8; pagination parameters are clamped consistently; import/export fields and sensitive-field handling are aligned.
- Missing comment ids now return 404 instead of 500 on all three backends.

#### Other changes

- Added a `SchemaMigration` table and startup migration mechanism; historical data (such as ISO timestamps) is normalized automatically at startup.
- Added automated test suites for all five modules (Node.js / Go / Worker / dashboard / widget) and unified docs and configuration conventions.
- The Docker Release workflow also pushes images to Docker Hub and supports manual triggers.
- Updated docs for trust proxy, logout, user-list filtering and sensitive fields in exports.

## [1.4.1] - 2026-08-15

### 新增功能

- 用户列表支持按昵称或邮箱搜索，并支持将用户加入 / 移出黑名单。
- 评论组件与相关页面完善输入校验反馈，并在不可提交时禁用对应按钮。

### 体验优化

- 优化评论 UI 与用户详情展示。

### 其他变更

- Worker 新增管理面板构建与完整部署脚本，补充部署说明与配置。@Junge-lou
- 更新文档与发布工作流配置。

### English

#### Added

- The user list supports searching by name or email and adding / removing users from the blacklist.
- The widget and related pages improve validation feedback and disable action buttons when input cannot be submitted.

#### Improved

- Improved the comment UI and user detail display.

#### Other changes

- Added a dashboard build and full deployment script to the Worker, with deployment docs and configuration. @Junge-lou
- Updated docs and release workflow configuration.

## [1.4.0] - 2026-06-02

### 新增功能

- 新增邮箱验证：面板可开启邮箱验证，评论提交前验证邮箱归属，新增邮箱验证邮件与验证链接接口，并同步导入导出。
- 评论回复支持展开 / 收起。

### 体验优化

- 统一评论时间戳格式，优化博主标识样式与国际化文案。

### 其他变更

- Node.js 版架构由 Koa + Prisma 迁移至 Hono + Drizzle。
- 数据库变更：新增 `EmailVerification` 表；`Setting` 表更名为 `Settings`，Node.js 旧库升级前需运行 `node scripts/migrate-settings-table.js`。
- 更新 API、数据表与部署文档。

### English

#### Added

- Email verification: it can be enabled in the dashboard, requires visitors to verify email ownership before commenting, adds verification emails and the verification-link endpoint, and is included in import/export.
- Comment replies can be expanded / collapsed.

#### Improved

- Unified comment timestamp formats and improved blogger badge styling and translations.

#### Other changes

- The Node.js backend migrated from Koa + Prisma to Hono + Drizzle.
- Database changes: added the `EmailVerification` table; renamed `Setting` to `Settings`, and existing Node.js databases must run `node scripts/migrate-settings-table.js` before upgrading.
- Updated API, data table and deployment docs.

## [1.3.6] - 2026-05-23

### 新增功能

- 管理面板评论详情弹窗新增编辑模式，可修改评论的作者、邮箱、内容与网址。
- 评论回复新增管理员评论密钥校验：配置了博主密钥时，管理员邮箱回复需填写正确密钥。

### 问题修复

- 修复 Go 版进程退出时未关闭数据库的问题。

### English

#### Added

- The dashboard comment detail dialog gains edit mode for author, email, content and URL.
- Replies add admin comment key verification: when a blogger key is configured, replies from the admin email must include the correct key.

#### Fixed

- Fixed the Go process not closing the database on exit.

## [1.3.5] - 2026-05-08

### 问题修复

- 修复 Go 版空切片序列化为 `null` 导致前端渲染崩溃的问题，并新增全局错误处理中间件，避免未捕获异常导致服务中断。
- 修复 `marked.parse` 异步调用遗漏、登录失败日志参数错误，以及前端各页面在空值数据下渲染崩溃的问题。
- 加强安全：导入数据时补充 XSS 过滤、过滤 `data:` URI、为用户链接补 `noopener noreferrer`、避免错误信息泄露内部实现细节，并补充空字段请求校验。

### English

#### Fixed

- Fixed Go serializing nil slices as `null` and crashing frontend rendering, and added global error-handling middleware so uncaught exceptions cannot break the service.
- Fixed a missing `await` on `marked.parse` and incorrect parameters in the IP login-failure log, plus frontend page crashes on null data.
- Strengthened security: XSS filtering on imported data, `data:` URI filtering, `noopener noreferrer` on user links, no internal implementation details in error messages, and validation against empty-field requests.

## [1.3.4] - 2026-05-08

### 新增功能

- 新增 Docker 部署文件，镜像支持跨平台构建；默认端口由 17171 调整为 3000。
- 评论组件新增加载动画与分页，单页评论数上限由 2 调整为 20。

### 体验优化

- 设置接口新增 `type` 参数，可按类型筛选配置项。

### 问题修复

- 修复邮箱或密码为空时保存设置覆盖已有密码的问题。

### English

#### Added

- Added Docker deployment files with cross-platform image builds; the default port changes from 17171 to 3000.
- The widget adds a loading animation and pagination, with the page limit increasing from 2 to 20 comments.

#### Improved

- The settings API adds a `type` parameter to filter configuration keys by type.

#### Fixed

- Fixed saving empty email or password fields overwriting existing credentials.

## [1.3.3] - 2026-05-07

### 新增功能

- 新增 IP 与邮箱黑名单，IP 黑名单支持 CIDR 网段。
- 新增评论审核机制，可配置为自动通过或提交后待人工审核。
- 基本设置新增博主标识开关与自定义标签文字，并支持自定义昵称、邮箱、内容与网址输入框占位符。
- 新增管理员评论密钥验证：管理员使用配置的邮箱评论时可凭密钥获得博主身份。

### 体验优化

- 站点设置拆分为「基本设置」「邮件通知」「安全设置」三个独立页面；评论列表展示博主标识；登录页与数据管理页样式调整。

### English

#### Added

- IP and email blacklists, with CIDR range support for IP entries.
- Comment moderation can be configured to auto-approve or hold submissions pending manual review.
- Basic settings add a blogger badge toggle and custom label text, plus custom placeholders for name, email, content and URL inputs.
- Admin comment key verification lets the configured admin email obtain blogger identity with the key.

#### Improved

- Site settings are split into "Basic settings", "Mail notifications" and "Security settings"; the comment list shows the blogger badge; the login page and data management page were restyled.

## [1.3.2] - 2026-05-02

### 新增功能

- 管理面板新增数据管理页，支持评论数据与系统设置的导入 / 导出。
- 统计页趋势图新增时间范围选择（7 天 / 14 天 / 1 个月 / 1 年）。

### 体验优化

- 表单加入实时校验反馈，保存前即可发现输入问题。

### 其他变更

- API 文档补充数据导入导出接口说明，更新升级文档。

### English

#### Added

- The dashboard adds a data management page for importing / exporting comment data and settings.
- The statistics trend chart adds time-range options (7 days / 14 days / 1 month / 1 year).

#### Improved

- Forms provide real-time validation feedback before saving.

#### Other changes

- Updated API docs for the data import/export endpoints and updated the upgrade guide.

## [1.3.1] - 2026-05-01

### 问题修复

- 加强 XSS 防护：前端引入 DOMPurify、后端引入 bluemonday 过滤评论内容。
- 管理员密码改为 bcrypt 哈希存储，提升凭据安全性。
- 改进错误提示的国际化和 IP 地址处理。

### 其他变更

- README 新增「版本更新」章节，说明项目维护状态与更新方式。

### English

#### Fixed

- Strengthened XSS protection with DOMPurify on the frontend and bluemonday on the backend.
- Admin passwords are now stored as bcrypt hashes.
- Improved error message translations and IP address handling.

#### Other changes

- README gains a "Version updates" section describing project maintenance and update methods.

## [1.3.0] - 2026-04-30

### 新增功能

- 新增系统设置页面，站点名称、邮箱、SMTP、跨域等配置改由数据库管理，不再依赖环境变量。
- 管理面板新增「站点设置」与「账户安全」子页面，支持配置 CORS、SMTP、邮件模板，并修改管理员用户名与密码。
- 支持发送测试邮件验证 SMTP 配置；评论邮件通知的错误处理得到改进。
- 登录页界面重构，新增站点图标并更新背景、表单样式与交互体验。

### 其他变更

- 数据库新增 `Settings` 表。
- 更新 README 与升级文档。

### English

#### Added

- Added a system settings page; site name, email, SMTP, CORS and other configuration now live in the database instead of environment variables.
- The dashboard adds "Site settings" and "Account security" pages for CORS, SMTP, mail templates, and changing the admin username and password.
- Supports sending a test email to verify SMTP configuration, and improves error handling for comment notification emails.
- Redesigned the login page and added a site icon with updated background, form styles and interactions.

#### Other changes

- Added the `Settings` database table.
- Updated README and upgrade docs.
