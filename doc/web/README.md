# Momo Backend 文档站

本站点使用 [VitePress](https://vitepress.dev/) 构建，提供中文与英文两套文档，部署到 GitHub Pages。本目录只负责站点配置、首页、主题与静态资源。

## 文档结构

- **用户指南**：中文在 `doc/guide/`，英文在 `doc/en/guide/`。侧栏按「快速开始 / 前端部署 / 后端部署（Docker、Go、Node.js、Worker）/ 扩展与运维」组织。
- **参考文档**：中文保留在 `doc/*.md`、`doc/api/*.md`，英文镜像在 `doc/en/`。这些文件同时是仓库内部的契约来源，新增或修改时请保持两边同步。
- 根目录与各模块的 `README.md` 只保留项目/模块简介和入口，不再直接作为站点内容。

中文页面使用 `/doc/` 前缀（如 `/doc/guide/backend/docker`），英文页面使用 `/en/doc/` 前缀（如 `/en/doc/guide/backend/docker`）。站点的路由重写规则在 `.vitepress/config.mts`。

## 本地开发

```bash
cd doc/web
pnpm install
pnpm dev
```

默认按 GitHub Pages 项目页路径 `/Momo-Backend/` 构建与预览，本地访问 `http://localhost:5173/Momo-Backend/`。如需根路径预览：

```bash
DOCS_BASE=/ pnpm dev
```

## 构建

```bash
pnpm build      # 输出到 .vitepress/dist
pnpm preview
```

## 新增或修改页面

1. 中文用户指南写到 `doc/guide/`，并在 `doc/en/guide/` 写对应英文页。
2. 中文参考文档保持在 `doc/` 与 `doc/api/`，英文翻译写到 `doc/en/` 的相同相对路径。
3. 在 `.vitepress/config.mts` 中同步更新中文与英文侧栏；指南和参考文档的链接分别使用根路径与 `/en/` 前缀。
4. 站点首页是 `doc/web/index.md`，英文首页是 `doc/web/en/index.md`。

## 部署

推送 `main` 分支时，`.github/workflows/docs.yml` 会构建并发布到 GitHub Pages。首次使用时在仓库 `Settings → Pages → Build and deployment` 把 Source 设为 `GitHub Actions`。

- 项目页路径（默认）：`base` 为 `/Momo-Backend/`；工作流未设置变量时也会按仓库名自动推导。
- 绑定自定义域名后：先在 `Settings → Pages → Custom domain` 填写域名，再到 `Settings → Secrets and variables → Actions → Variables` 新建 `DOCS_BASE`，值为 `/`，然后重新运行工作流。

`doc/vectors/`、`doc/migrations/`、各模块 `AGENTS.md`、根与模块 `README.md` 不发布到站点；指南里需要引用这些目录时使用 GitHub 绝对链接。
