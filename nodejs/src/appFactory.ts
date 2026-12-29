import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import path from "path";
import fs from "fs";

import corsMiddleware from "./middleware/cors";
import router from "./middleware/routes";
import LogService from "./utils/core/log";
import { requestBodyLimit } from "./middleware/bodyLimit";
import { securityHeadersMiddleware } from "./middleware/securityHeaders";

export interface CreateAppOptions {
  /** 管理面板静态文件目录（默认 process.cwd()/public） */
  publicRoot?: string;
}

/** 构造完整 Hono 应用（不启动监听，便于测试直接调用 app.request） */
export function createApp(options: CreateAppOptions = {}): Hono {
  const publicRoot = options.publicRoot ?? path.join(process.cwd(), "public");
  const app = new Hono();

  // 全局错误处理 — 防止内部错误泄露
  app.onError((err, c) => {
    LogService.error("Unhandled error", err);
    return c.json({ code: 500, message: "Internal server error" }, 500);
  });

  // 安全响应头 + 请求体上限
  app.use("*", securityHeadersMiddleware(publicRoot));
  app.use("*", requestBodyLimit());

  // CORS
  app.use("*", corsMiddleware);

  // 静态文件 — 管理面板构建产物
  app.use("/*", serveStatic({ root: publicRoot }));

  // API 路由（在静态文件之后，优先于 SPA fallback）
  app.route("/", router);

  // SPA fallback — 仅管理面板前端路由；/api、/admin、/health 不会被兜底成 HTML
  app.get("*", async (c) => {
    const pathname = c.req.path;
    if (
      pathname === "/health" ||
      pathname === "/api" ||
      pathname.startsWith("/api/") ||
      pathname === "/admin" ||
      pathname.startsWith("/admin/")
    ) {
      return c.json({ code: 404, message: "Not found" }, 404);
    }
    const htmlPath = path.join(publicRoot, "index.html");
    try {
      const html = fs.readFileSync(htmlPath, "utf-8");
      return c.html(html);
    } catch {
      return c.json({ code: 503, message: "Admin panel is not available" }, 503);
    }
  });

  return app;
}

export default createApp;
