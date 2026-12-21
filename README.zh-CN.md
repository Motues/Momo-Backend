<div align="center">
    <img src="./doc/images/logo.svg" width="84" height="84" alt="Momo Backend">
    <h1>Momo Backend</h1>
    <p><strong>轻量、便捷、易部署的博客评论系统</strong></p>
    <p>
        <img src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white" alt="Docker">
        <img src="https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white" alt="Go">
        <img src="https://img.shields.io/badge/Node.js-%3E%3D22-5FA04E?logo=node.js&logoColor=white" alt="Node.js">
        <img src="https://img.shields.io/badge/Cloudflare-Worker-orange?logo=cloudflare" alt="Cloudflare Worker">
    </p>
</div>

[English](./README.md) | **简体中文**

Momo Backend 是一套自托管的博客评论系统，包含评论组件、后端接口与管理面板。评论数据保存在 SQLite（Node.js / Go）或 Cloudflare D1（Worker）中；三种后端使用同一套接口，评论组件可以任意搭配。

## 主要功能

- 💬 **多级嵌套评论** — 支持无限层级的树形回复，Markdown 编辑，自动渲染 HTML
- 🤖 **两层无感验证** — Turnstile 风格人机验证。第一层是 **HashWX 工作量证明**；第二层是 **Instrumentation 环境质询**。另有蜜罐字段 + IP 绑定票据，无需任何第三方服务
- 🛡️ **安全防护** — IP 封禁、黑名单（IP/邮箱）、XSS 过滤、评论频率限制、管理员评论密钥验证、反向代理真实 IP 识别；可选**来源域名绑定**（挑战签发/答案兑换/评论提交三处都要求来源命中白名单，挡住「把组件搬到别的站点」与跨站点搬运凭证）
- 📧 **邮件通知** — SMTP 配置，新评论及回复自动通知，支持自定义模板与邮箱验证，模板可在面板里**实时预览**（本地渲染，不发信、不保存）；通知邮件发送**渲染后的内容**（图片 / 表情 / 链接）；所有外发邮件都会留痕，管理面板的**邮件管理**页可按状态/类型/收件人筛选与搜索
- 🔗 **链接安全审查** — 长期未再来评论的用户，其历史个人网址自动标记为「休眠」：访客点击只看到「暂时无法由本站跳转访问」的小浮窗，本人再次评论即自动解除
- 📈 **认证记录** — 每一次人机验证的签发/通过/失败、解题耗时与来源 IP/域名都会落库：管理面板提供指标卡、趋势折线、失败原因与地域/运营商 Top 榜（地域数据仅 Cloudflare Worker 部署有），保留期与是否记录签发事件均可配置
- 😀 **表情多来源** — 评论区表情支持最多 5 个 OwO 格式地址（owo.json 同构），按顺序拼接合并成一个面板，由访客浏览器直接拉取；缓存 7 天可用 + 6 小时自动校验，面板可手动刷新
- 🖼️ **评论头像来源** — 后台可一键开启/关闭评论头像（关闭后统一显示内置默认头像），也可选择 Cravatar / Gravatar / Cravatar.cn / QQ 邮箱头像，或用 `{hash}` / `{email}` / `{author}` / `{qq}` 占位符自定义头像地址模板
- 📊 **管理面板** — 评论审核（支持批量操作）、数据概览统计、认证记录分析、邮件管理、用户搜索与黑名单管理、用户详情页、模块化系统设置，内置**更新中心**（按部署方式给出升级步骤）
- ⚡ **多后端支持** — Node.js 、Go 、Cloudflare Worker 三种实现
- 🔄 **数据管理** — JSON 格式导入/导出，方便备份迁移（系统设置为**完整快照**，未修改过的项也按生效默认值导出）
- 🎨 **前端组件** — Svelte 5 构建的轻量评论组件，支持 CDN 引入、多语言、暗色模式和自定义占位符
- 🗄️ **SQLite 存储** — 零配置数据库，无需额外安装数据库服务

## 快速开始

Momo Backend 包含前端和后端两个模块，需要分别进行部署。

### 前端部署

前端即为评论页面，一般集成在博客、论坛等位置，用于提交并展示评论，使用 Svelte 5 开发。

前端可以通过 CDN 引入，也可以自行修改编译成 JS 文件，集成到自己的项目中。如果需要自己设计前端样式，或集成到已有的评论组件中，可参考API 文档自行开发。

### 后端部署

后端用于提供评论存储和管理服务，包括 API 应用和管理面板。API 应用基于 SQLite 数据库，对外提供 RESTful API，目前提供四种部署方式：

* **Docker 版本** — 一键部署，推荐方式
* **Node.js 版本** — 基于 Hono 4 + Drizzle ORM，适合有 Node.js 环境的服务器
* **Go 版本** — 编译为单二进制文件，部署简单性能优异
* **Cloudflare Worker 版本** — 基于 Hono + D1 + KV，无需服务器

> 如需其他平台的部署支持，欢迎提交 Issue。

## 文档

- **中文指南**：[快速开始](./doc/guide/index.md) · [前端部署](./doc/guide/frontend.md)
  - 后端部署：[Docker](./doc/guide/backend/docker.md) · [Go](./doc/guide/backend/go.md) · [Node.js](./doc/guide/backend/nodejs.md) · [Cloudflare Worker](./doc/guide/backend/worker.md)
  - 扩展与运维：[更新指南](./doc/guide/operations/update.md) · [一键更新脚本](./doc/guide/operations/update-script.md) · [子路径部署](./doc/guide/operations/subpath-deploy.md) · [评论数据迁移](./doc/guide/operations/comment-migration.md) · [接入示例](./doc/guide/operations/integrations.md)
- **参考文档**：[API](./doc/api.md) · [数据库设计](./doc/data_table.md) · [更新记录](./doc/changelog.md)
- **English documentation**: [Guide](./doc/en/guide/index.md) · [Reference](./doc/en/README.md)

## 参与开发

各模块的目录结构、开发命令和同步约定见仓库内的 `AGENTS.md`；接口、数据库与功能口径以 [参考文档](./doc/README.md) 为准。

> 欢迎提交 Issue 和 PR，共同完善项目。  
> Made with ❤️ by [Motues](https://wwww.motues.top)
