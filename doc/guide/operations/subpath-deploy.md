# 子路径部署管理面板

> 面向已部署用户：把编译后的管理面板（`dashboard/dist`）放在 `/comments/` 等子路径，而不是站点根路径。
> 评论组件仍按 `apiUrl` 拼接口，不受面板部署路径影响。

## 1. 构建

面板默认按站点根路径构建。子路径部署时在构建前设置 `DASHBOARD_BASE`（或 `VITE_BASE`）：

```bash
cd dashboard
DASHBOARD_BASE=/comments/ pnpm build
# Windows PowerShell:
# $env:DASHBOARD_BASE="/comments/"; pnpm build
```

- 值的首尾斜杠会自动补齐；`/` 或不设置表示根路径。
- 构建产物中的脚本、样式、字体都会带上前缀（如 `/comments/assets/...`）；主题首帧脚本保持内联，不需要额外配置。
- 面板使用 HTML5 history 路由，服务器需要把子路径下的未知路径回退到 `<base>/index.html`。
- 管理接口仍由后端的 `/admin/*` 与 `/api/*` 提供，不需要修改后端路由。

## 2. 复制到各端静态目录

把 `dashboard/dist` 的内容复制到后端静态目录：

| 部署方式 | 静态目录 |
| --- | --- |
| Node.js | `nodejs/public/` |
| Go | `go/public/` |
| Cloudflare Worker | `worker/public/` |

仓库根目录的脚本会先构建，再把 `dashboard/dist` 覆盖同步到这三个 `public/`：

```bash
node scripts/sync-dashboard.mjs
# 已单独构建好 dashboard/dist 时跳过构建：
node scripts/sync-dashboard.mjs --no-build
```

## 3. Nginx 反向代理（面板在 `/comments/`）

后端 API 保持在同域根路径（`/admin/*`、`/api/*`），面板静态资源放在 `/comments/`：

```nginx
server {
    listen 80;
    server_name momo.example.com;

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    location /admin/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    location /health {
        proxy_pass http://127.0.0.1:3000;
    }

    # 管理面板静态文件（DASHBOARD_BASE=/comments/ 构建）
    location /comments/ {
        alias /srv/momo/dashboard/dist/;
        try_files $uri $uri/ /comments/index.html;
    }
}
```

登录页的「后端 API 地址」填 `https://momo.example.com`。

## 4. 独立域名与 `/admin/` 注意事项

独立域名或独立站点可以用最简静态配置：

```nginx
server {
    listen 80;
    server_name panel.example.com;

    root /srv/momo/dashboard/dist;
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

- 登录页把 API 地址填为后端域名（如 `https://api.example.com`），并在后端 `allow_origin` 中加入面板域名。
- 不要把面板页面放在与后端相同的 `/admin/` 路径下：后端管理接口本身占用 `/admin/**`（如 `GET /admin/settings`、`POST /admin/login`），会与面板页面路由冲突。
- 需要使用 `/admin/` 时，推荐用独立子域名承载面板，或通过反向代理把面板放到独立源；面板只依赖构建时的 `base` 与登录页填写的 API 地址，不需要改后端路由。

## 5. Cloudflare Worker

Worker 的静态资源由 `wrangler.jsonc` 的 `assets.directory` 提供。子路径部署时同样按第 1 节用 `DASHBOARD_BASE` 构建，然后同步到 `worker/public`：

```bash
node scripts/sync-dashboard.mjs --no-build
```

该命令会同时覆盖三端 `public/`；如果只想更新 Worker，请只复制到 `worker/public/`。Worker 路由只处理 `/api/*`、`/admin/*`、`/health`，其余回退到静态资源；`assets.run_worker_first` 无需因面板路径变化而修改。Worker 部署方式见 [Cloudflare Worker](../backend/worker.md)。
