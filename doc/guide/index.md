# 快速开始

<p class="badge-row">
  <img src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white" alt="Go">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22-5FA04E?logo=node.js&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Cloudflare-Worker-orange?logo=cloudflare" alt="Cloudflare Worker">
</p>

Momo Backend 是一套轻量、便捷、易部署的博客评论系统，由评论组件、后端 API 与管理面板组成。评论组件嵌入博客展示和提交评论，后端 API 负责评论存储与接口，管理面板用于审核评论和管理系统设置。后端支持 Docker、Node.js、Go 与 Cloudflare Worker 四种部署方式，任选其一，评论组件可搭配任意一套后端。

## 三步开始

### 1. 部署后端

推荐使用 Docker，拉取 compose 文件并启动（默认监听 `3000` 端口，数据保存在 `./data`）：

```bash
curl -fsSLO https://raw.githubusercontent.com/Motues/Momo-Backend/main/docker-compose.yml
docker compose up -d
```

更多 Docker 配置见 [Docker 部署](./backend/docker.md)；也可以直接使用 [Go](./backend/go.md)、[Node.js](./backend/nodejs.md) 或 [Cloudflare Worker](./backend/worker.md)。

### 2. 登录管理面板

启动后打开 `http://localhost:3000/admin`，默认用户名和密码均为 `momo`。**首次登录必须修改密码**（用户名可保留），之后即可在面板里审核评论、调整设置。

### 3. 嵌入评论组件

在博客页面放入容器，引入 CDN 脚本并初始化：

```html
<div id="momo-comment"></div>

<script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.8.6/dist/momo-comment.min.js"></script>
<script>
  momo.init({
    el: '#momo-comment',
    apiUrl: 'https://api.example.com', // 替换为你的后端地址
    slugId: 'blog/hello'              // 文章唯一标识
  });
</script>
```

CDN 版本已锁定为当前包版本 `1.8.6`。记得把博客域名加入后端的跨域白名单；完整选项、ESM 引入与样式定制见 [前端部署](./frontend.md)。

## 接下来看什么

| 想做什么 | 从这里开始 |
| --- | --- |
| 把评论组件接入博客 | [前端部署](./frontend.md) |
| 用 Docker 部署后端 | [Docker 部署](./backend/docker.md) |
| 用 Go 单二进制部署 | [Go 部署](./backend/go.md) |
| 用 Node.js 部署 | [Node.js 部署](./backend/nodejs.md) |
| 部署到 Cloudflare Workers | [Worker 部署](./backend/worker.md) |
| 接入框架、升级与运维 | [扩展与运维](./operations/integrations.md) · [升级指南](./operations/update.md) · [评论数据迁移](./operations/comment-migration.md) |
| 查接口、配置与数据说明 | [参考文档](../) |

## 界面预览

| 评论组件 | 管理面板 |
| :---: | :---: |
| ![评论组件](../images/preview/frontend.jpg) | ![管理面板首页](../images/preview/index.jpg) |
