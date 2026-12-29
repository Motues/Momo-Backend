import { bodyLimit } from "hono/body-limit";
import type { Context, MiddlewareHandler } from "hono";

/** 普通 API / 管理接口请求体上限：1 MiB */
export const BODY_LIMIT_BYTES = 1024 * 1024;
/** 导入接口（/admin/data/import/*）请求体上限：16 MiB */
export const IMPORT_BODY_LIMIT_BYTES = 16 * 1024 * 1024;

export const IMPORT_PATHS = new Set([
  "/admin/data/import/comments",
  "/admin/data/import/settings",
]);

const payloadTooLarge = (c: Context) =>
  c.json({ code: 413, message: "Request body too large" }, 413);

const normalLimit = bodyLimit({ maxSize: BODY_LIMIT_BYTES, onError: payloadTooLarge });
const importLimit = bodyLimit({ maxSize: IMPORT_BODY_LIMIT_BYTES, onError: payloadTooLarge });

/** /api/* 与 /admin/* 的请求体上限中间件（导入接口单独放宽） */
export function requestBodyLimit(): MiddlewareHandler {
  return async (c, next) => {
    const pathname = c.req.path;
    if (!(pathname === "/api" || pathname.startsWith("/api/") || pathname === "/admin" || pathname.startsWith("/admin/"))) {
      return next();
    }
    if (IMPORT_PATHS.has(pathname)) return importLimit(c, next);
    return normalLimit(c, next);
  };
}
