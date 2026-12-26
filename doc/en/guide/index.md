# Quick Start

<p class="badge-row">
  <img src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white" alt="Go">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22-5FA04E?logo=node.js&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Cloudflare-Worker-orange?logo=cloudflare" alt="Cloudflare Worker">
</p>

Momo Backend is a lightweight, easy-to-deploy comment system for blogs, made up of a comment widget, backend API and admin dashboard. The comment widget embeds in your blog to display and submit comments, the backend API stores comments and serves the endpoints, and the admin dashboard lets you moderate comments and manage system settings. The backend supports four deployment options — Docker, Node.js, Go and Cloudflare Worker — and the comment widget works with any of them.

## Get Started in Three Steps

### 1. Deploy the Backend

Using Docker is recommended. Download the Compose file and start the service (listens on port `3000` by default, with data stored in `./data`):

```bash
curl -fsSLO https://raw.githubusercontent.com/Motues/Momo-Backend/main/docker-compose.yml
docker compose up -d
```

See [Docker Deployment](./backend/docker.md) for more Docker options, or deploy directly with [Go](./backend/go.md), [Node.js](./backend/nodejs.md) or [Cloudflare Worker](./backend/worker.md).

### 2. Sign In to the Admin Dashboard

Once the service is running, open `http://localhost:3000/admin`. The default username and password are both `momo`. **You must change the password on first login** (the username can be kept). After that you can moderate comments and adjust settings in the dashboard.

### 3. Embed the Comment Widget

Add a container to your blog page, load the CDN script and initialize the widget:

```html
<div id="momo-comment"></div>

<script src="https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.1/dist/momo-comment.min.js"></script>
<script>
  momo.init({
    el: '#momo-comment',
    apiUrl: 'https://api.example.com', // replace with your backend URL
    slugId: 'blog/hello',             // unique identifier for this post
    lang: 'en'                        // widget UI language: zh-cn or en
  });
</script>
```

The CDN version is pinned to the current package version `1.9.1`. Remember to add your blog's origin to the backend's CORS allowlist; for all options, ESM usage and style customization, see [Frontend Deployment](./frontend.md).

## What to Read Next

| Goal | Start here |
| --- | --- |
| Add the comment widget to your blog | [Frontend Deployment](./frontend.md) |
| Deploy the backend with Docker | [Docker Deployment](./backend/docker.md) |
| Deploy with a single Go binary | [Go Deployment](./backend/go.md) |
| Deploy with Node.js | [Node.js Deployment](./backend/nodejs.md) |
| Deploy to Cloudflare Workers | [Worker Deployment](./backend/worker.md) |
| Integrate frameworks, upgrade and operate | [Integrations and Operations](./operations/integrations.md) · [Upgrade Guide](./operations/update.md) · [Comment Migration](./operations/comment-migration.md) |
| Browse API, configuration and data docs | [Reference Docs](../) |

## Interface Preview

| Comment Widget | Admin Dashboard |
| :---: | :---: |
| ![Comment widget](../../images/preview/frontend.jpg) | ![Admin dashboard home](../../images/preview/index.jpg) |
