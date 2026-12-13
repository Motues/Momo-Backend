# dashboard/ —— 管理面板子仓库

> 只写本子仓库的局部约定。全局契约（三端同步、文档与 fixture、提交规范）见根目录 `AGENTS.md`，不要在此重复。

## 1. 定位

- `dashboard/` 是 Momo Backend 的 Web 管理端：评论 / 用户 / 认证记录 / 邮件 / 统计 / 系统设置；公开评论区的渲染在 `frontend/`，不在本目录。
- 纯前端 SPA（Vue 3.5 + Vue Router 5 + Tailwind 4 + Vite 8），构建后只是一组静态文件。
- 它只调后端 HTTP 接口：管理接口 `/admin/*` 与 `GET /health`；不调用公开的 `/api/*`，也不直接接触数据库。
- 三端（Node / Go / Worker）用各自 `public/` 托管同一份构建产物，因此面板行为、字段名和错误码必须与三端响应保持一致，依据是 `doc/api/*.md`。
- API 基地址由管理员在登录页填写并存入 `localStorage.apiUrl`；同源部署时输入框默认填 `window.location.origin`，地址不能为空。

## 2. 目录地图

- `index.html`：唯一 HTML 入口，含首帧主题内联脚本与 Font Awesome CDN；`src/main.js` 只做 `initTheme()` + 挂载；`src/App.vue` 只有一个 `<router-view>`。
- `src/views/`：路由页面。`Dashboard.vue` 评论管理、`Stats.vue` 统计、`Users.vue` / `UserComments.vue` 用户、`VerifyRecords.vue` 认证记录、`MailManagement.vue` 邮件、`Login.vue` 登录；设置入口 `Settings.vue`（含全局搜索），子页为 `BasicSettings.vue`、`AccountSettings.vue`、`EmailSettings.vue`、`SecuritySettings.vue`、`LinkSecuritySettings.vue`、`VerifySettings.vue`、`EmojiSettings.vue`、`AvatarSettings.vue`、`DataManagement.vue`。`SiteSettings.vue` 未挂路由，是遗留页。
- `src/components/`：无 UI 库，全部手写。`AdminLayout.vue`（侧边栏 / 顶栏 / 主题切换 / 退出）、`CommentList.vue`、`CommentDetailModal.vue`、`SelectMenu.vue`（自绘下拉，替代原生 select）、`BatchActionBar.vue`、`MailPreviewModal.vue`、`VersionBadge.vue` 与 `UpdateGuideModal.vue`（更新中心）、`charts/DonutChart.vue` / `LineAreaChart.vue` / `MultiLineChart.vue`（手绘 SVG）。
- `src/composables/`：`useVersionCheck.js`（检查更新 + 6 小时缓存）、`useElementSize.js`（ResizeObserver 量宽，供图表 viewBox）。
- `src/router/index.js`：路由表、`meta.requiresAuth`、token 守卫、hash 定位（`scrollBehavior` 轮询等待异步区块）；`/settings/site` 只是重定向到 `/settings/basic`。
- `src/utils/`：`request.js`（Axios 封装与拦截器）、`apiUrl.js`（API 地址白名单）、`runtimeInfo.js`（`/health` → 部署方式）、`version.js`（版本解析 / 比较 / 远端查询）、`updateGuide.js`（升级指南静态数据）、`settingsCatalog.js`（设置搜索目录）、`theme.js`、`baseUrl.js`、`mailTemplates.js`、`emails.js`、`emoji.js`、`avatar.js`、`linkSecurity.js`、`batchModeration.js`、`chart.js`、`time.js`、`toast.js`、`userLink.js`。
- `src/assets/`：`logo.svg`。页面样式与主题在 `src/style.css`（Tailwind 入口、调色板变量、`[data-theme="dark"]` 覆盖）。
- `test/`：41 个 `*.test.js` 与 `support/harness.js`；`dist/`、`node_modules/` 被 `.gitignore` 忽略。

## 3. 常用命令

```bash
cd dashboard
pnpm dev            # vite 开发服务器（默认 5173，无代理；API 地址在登录页填写）
pnpm build          # vite build → dashboard/dist，node_modules 单独拆成 vendor chunk
pnpm preview        # 本地预览 dist（仍需能访问后端 API）
pnpm test           # vitest run（happy-dom）
pnpm test:watch     # vitest 监听
pnpm test:coverage  # v8 覆盖率
```

- `dist/` 与三端的 `public/` 都被 `.gitignore` 忽略，不提交；三端从各自 `public/` 提供静态文件：`nodejs/public/`（`serveStatic({ root: "./public" })` + SPA fallback）、`go/public/`、`worker/public/`（`wrangler.jsonc` 的 `assets.directory`）。
- 发布时由 `.github/workflows/release.yml` 先构建 `dashboard/dist` 再打包；本地要更新某一端的静态文件，需手工把 `dist/` 内容复制进去。
- 版本号由 `vite.config.js` / `vitest.config.js` 从 `package.json` 读出并注入 `__APP_VERSION__`；改版本只改 `package.json` 的 `version`。
- `worker/script/build-dashboard.js` 里的 `path.resolve(__dirname, '../dashboard')` 实际指向 `worker/dashboard`（不存在），当前 `pnpm build:dashboard` 不可用；更新 Worker 静态文件请手工复制 `dashboard/dist`。

## 4. 关键约定

- Vue 3.5 `<script setup>` + Vue Router 5（history 模式），页面组件按路由动态 `import` 懒加载。
- Tailwind 4 走 `@tailwindcss/vite`，没有 `tailwind.config.js`；工具类直接写在模板，全局样式和主题集中在 `style.css`。
- 不引入 UI 库：开关、下拉、弹窗、图表、Toast 都是手写（`components/`、`utils/toast.js`、`style.css`）。
- 每个受保护页面用 `<AdminLayout :baseUrl="apiUrl">` 包内容（按需接 `@logout` / `@refresh`），`apiUrl` 取自 `localStorage.apiUrl || window.location.origin`；布局组件负责侧边栏、顶栏标题、主题按钮与退出。
- Axios 统一走 `utils/request.js`：请求前按 `localStorage.apiUrl` 设 `baseURL`（经 `apiUrl.js` 校验，不合法的地址会被丢弃并清除），并加 `Authorization: Bearer <token>`；响应拦截器返回 `res.data`（`{ code, message, data }`），401 清 token 并跳登录。
- 鉴权 token-only：登录后 token 存 `localStorage.token`（另有 `admin_name`、`apiUrl`），路由守卫只判断 token 是否存在；token 是服务端会话，重启后端即全部失效，有效期由 `admin_token_ttl_minutes` 决定。
- 路由守卫不校验 token 是否过期：真正的过期/无效由首个 `401` 触发拦截器清 token 并跳登录，因此不要在页面里重复做登录态判断。
- API 地址有安全约束（`utils/apiUrl.js`）：https 一律允许；http 仅同源或 `localhost` / `127.0.0.1` / `[::1]`；登录时地址非法会直接阻止登录，避免把 token 发到任意主机。
- 深浅色主题：偏好存 `localStorage.momo_dashboard_theme`（仅 `light|dark|system`），有效主题写 `<html data-theme>`；运行期入口是 `utils/theme.js`，`index.html` 里的首帧内联脚本保持等价逻辑，深色由 `style.css` 末尾的 `[data-theme="dark"]` 区段整组覆盖浅色工具类。
- 设置页要同步四处：路由（`router/index.js`）、入口卡片（`Settings.vue`）、搜索目录（`utils/settingsCatalog.js`）、顶栏标题映射（`AdminLayout.vue` 的 `pageTitle`）。「更新中心」由 `VersionBadge.vue` + `UpdateGuideModal.vue` + `composables/useVersionCheck.js` + `utils/version.js` + `utils/updateGuide.js` 组成。
- 测试选择器 `data-test="..."` 是契约：改模板时先全局搜索 `test/` 的引用，不要随意改名。

## 5. 与后端的同步点

- 接口字段：面板直接消费 `/admin/*` 的 `data`（如 `/admin/comments/list`、`/admin/stats/overview`、`/admin/mails`、`/admin/verify/records`、`/admin/data/export/*`）。字段名与语义以 `doc/api/*.md`、`doc/data_table.md` 为准；改字段要同步三端响应与面板。
- 设置键：读取用 `GET /admin/settings?type=basic|email|security|account|emoji|link|avatar`；`PUT /admin/settings` 只提交本页负责的键，白名单外的键会返回 400。页面与分组不是一一对应：`SecuritySettings.vue` 与 `VerifySettings.vue` 共用 `security` 组，`BasicSettings.vue` 额外读 `security` 取管理员密钥，`LinkSecuritySettings.vue` 同时读 `link` 与 `basic`。
- 面板里也有默认值副本（如 `BasicSettings.vue` 的排序 / 垃圾规则归一化、`VerifySettings.vue` 的难度 `1000000`、保留天数 `30`），必须与 `doc/api/admin-settings.md` 的默认值一致。
- `GET /admin/settings` 只返回白名单键；`email_password` / `admin_comment_key` 等敏感键读取时始终返回空串（`admin_password` / `comment_verify_secret` 不在读取白名单里，根本不会出现），面板因此只能「留空表示不修改」。
- `utils/updateGuide.js` 的 `DATABASE_CHANGES` 是跨版本数据库变更的唯一来源，必须与 `doc/changelog.md` 的「版本速查」一一对应；升级步骤文案与 `doc/update.md` 对应（`UPDATE_DOC_URL` 指向后者）。`/health` 的 `runtime` / `container` / `os` / `arch` 决定展示哪套步骤，缺字段时回退为手动选择。
- `utils/mailTemplates.js` 复制了三端内置邮件模板与占位符渲染口径（以 `nodejs/src/utils/mail/email.ts` 为准），改模板要同步 `doc/mail.md` 与面板预览。
- `utils/settingsCatalog.js` 的 `keys` 是后端设置键索引；新增设置区块时同时补视图里的 `id="setting-xxx"`、目录项和 `test/settingsSearch.test.js`。

## 6. 测试与验收

- 统一 `vitest` + `happy-dom`，配置在 `vitest.config.js`：只收集 `test/**/*.test.js`，超时放宽到 30s，`__APP_VERSION__` 与构建注入一致。
- 测试必须离线：网络调用用 `fetch` 替身（版本检查见 `test/versionBadge.test.js`），用例自行清理 `localStorage`，不请求 GitHub / jsDelivr。
- 组件测试用 `@vue/test-utils` + `test/support/harness.js`：`AdminLayoutStub`、内存路由、`pickSelectOption`（自绘下拉不能再用 `setValue`）。
- 应用装配、路由守卫和请求拦截器分别有 `app.test.js`、`router.test.js`、`request.test.js`；主题、更新指南、版本比较各有独立用例（`theme.test.js`、`updateGuide.test.js`、`versionBadge.test.js`）。
- 部分用例直接扫源码守约定：`toggleSwitch.test.js` 检查开关的 `relative` / `shrink-0`，`settingsSearch.test.js` 检查目录 id 真的写在对应 `.vue` 里；改类名或 id 会直接挂测试。
- 没有 e2e。验收跑 `pnpm test` + `pnpm build`，再把 `dist/` 放进某一端的 `public/` 起服务手测。
- `test:coverage` 的统计范围是 `src/**/*.{js,vue}`（见 `vitest.config.js` 的 `coverage.include`）。

## 7. 常见坑

- 设置项全是字符串：布尔用 `true-value="true"` / `false-value="false"`，数字提交前转字符串；脏值在本页归一化（点赞 fail-closed、排序未知值回落 `oldest`、保留天数非法回落 30），不要假定后端已清洗。
- JSON 列（`ip_blacklist`、`email_blacklist`、`comment_spam_keywords`、`admin_emails`）读取时要 `try/catch` + `Array.isArray`，坏数据按空数组处理；`admin_emails` 为空时还要回落到旧键 `admin_email`。
- 通知邮箱必须命中管理员邮箱列表：`BasicSettings.vue` 用 `watch(adminEmails)` 把失效值回落到第一个，列表为空时下拉禁用并提交空串。
- 未保存提示：设置页用 `JSON.stringify` 快照对比 + `onBeforeRouteLeave` 确认 + `beforeunload`；新增可编辑状态必须同时加进 `takeSnapshot()`，否则改动不会被判定为 dirty。
- `request.js` 对 `code === 400` 不弹 toast（由调用方负责）；`BasicSettings.vue` 保存失败只 `console.error`，后端 400（如非法值）在界面上是静默的，排查看 Network / 控制台。
- `AdminLayout.vue` 的 `pageTitle` 缺 `/settings/link` 与 `/settings/avatar`，这两页顶栏显示「管理后台」；新增设置页记得补。
- 主题：不要直接改 `document.documentElement.dataset.theme`，用 `setThemePreference()` / `applyTheme()`；新写的 Tailwind 颜色工具类若没有在 `style.css` 加对应的 `[data-theme="dark"]` 覆盖，深色下仍是浅色值。
- 版本比较不要用字符串或 `latest !== current`：用 `utils/version.js` 的 `compareVersions` / `isNewerVersion`（非法 latest 一律不报更新，预发布版小于同号正式版）；检查失败时 `useVersionCheck` 沿用旧缓存并保留 `error`，别把「检查不到」当成「已是最新」。
- `VersionBadge.vue` 挂载即自动检查（`autoCheck` 默认 true），结果缓存 6 小时在 `localStorage.momo_update_check`；测试里若不想发请求要传 `:auto-check="false"`。
- 设置页 hash 定位依赖 `router/index.js` 的轮询（最多 40 × 50ms），因为部分区块由 `v-if` 异步渲染（头像来源、自定义模板、人机验证后三块）；删掉这些 `id` 会让搜索跳转落到页顶。
- `SiteSettings.vue` 虽未挂路由，仍被 `test/toggleSwitch.test.js` 的源码扫描覆盖；删除它要同步改测试。
- 构建产物引用 `/assets/...` 绝对路径（`vite.config.js` 未设 `base`），面板必须部署在站点根路径；放到子路径会白屏。
- 图表宽度在 happy-dom 中量不到，`useElementSize` 回退 480 × 260；不要在组件里假设真实布局尺寸。
- `request.js` 超时固定 10s，网络/接口错误会统一 toast；页面里另起 `axios.create()` 会绕过 `apiUrl` 白名单校验、token 注入和 401 跳转。
- 界面文案直接写死在模板里，没有 i18n 依赖；新增文案保持简体中文，与现有页面一致。
