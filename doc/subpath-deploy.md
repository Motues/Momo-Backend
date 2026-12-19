# 子路径部署管理面板

> 范围：把编译后的管理面板（`dashboard/dist`）部署在 `/admin/`、`/comments/` 等子路径，
> 而不是站点根路径。评论组件仍按 `apiUrl` 拼接口，不受面板部署路径影响。

## 1. 构建

面板默认假设部署在站点根路径。子路径部署时在构建前设置 `DASHBOARD_BASE`（或 `VITE_BASE`）：

```bash
cd dashboard
DASHBOARD_BASE=/comments/ pnpm build
# Windows PowerShell:
# $env:DASHBOARD_BASE="/comments/"; pnpm build
```

- 值的首尾斜杠会自动补齐；`/` 或不设置表示根路径。
- 构建产物中的脚本、样式、字体都会带上前缀（`/comments/assets/...`），
  主题首帧脚本保持内联，不需要额外配置。
- 面板使用 HTML5 history 路由；服务器需要把子路径下的未知路径回退到
  `<base>/index.html`。全部接口仍由后端的 `/admin/*` 与 `/api/*` 提供。

## 2. 同步到三端静态目录

仓库根目录提供一键同步脚本（会覆盖三端 `public/`）：

```bash
node scripts/sync-dashboard.mjs
# 已单独构建好 dashboard/dist 时跳过构建：
node scripts/sync-dashboard.mjs --no-build
```

## 3. 反向代理示例

### 3.1 管理面板部署在 `/comments/`（同域名 + API 同域根路径）

后端 API 仍在根路径（`/admin/*`、`/api/*`），面板静态资源放在 `/comments/`：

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

登录页的「后端 API 地址」填 `https://momo.example.com`（或 API 独立域名）。

### 3.2 管理面板部署在独立域名 / 独立站点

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

在登录页把 API 地址填为后端域名（例如 `https://api.example.com`），
并确认后端 `allow_origin` 中包含面板域名（写接口来源校验）。

### 3.3 放在 `/admin/` 的注意事项

后端管理接口本身占用 `/admin/**`（例如 `GET /admin/settings`、`POST /admin/login`），
面板页面路由也位于同一前缀时会冲突。因此把面板放在 `/admin/` 时，
请使用**独立子域名**承载面板（推荐），或通过反向代理让面板使用独立源，
并让登录页的 API 地址指向后端源。面板只依赖构建时的 `base` 与登录页填写的 API 地址，
不需要改后端路由。

## 4. Cloudflare / Worker 说明

Worker 的静态资源由 `assets.directory` 提供；子路径部署时同样用
`DASHBOARD_BASE=/comments/` 构建后同步到 `worker/public`，并让 Worker 路由/代理
只处理 `/api/*`、`/admin/*`、`/health`，其余回退到静态资源。
`wrangler.jsonc` 的 `assets.run_worker_first` 无需因面板路径变化而修改。

## 5. 回归检查

```bash
cd dashboard
DASHBOARD_BASE=/comments/ pnpm build
grep -o '/comments/assets/[^"]*' dist/index.html
pnpm test
```
