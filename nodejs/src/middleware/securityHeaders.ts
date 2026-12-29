import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Context, MiddlewareHandler, Next } from "hono";

/**
 * 三端统一的安全响应头（与 Go / Worker 逐字一致）。
 *
 * 除 CSP 外所有响应都返回同样的三个基础头；HTML 响应额外附加 CSP：
 *  - 管理面板：（首帧内联主题脚本用 SHA-256 hash 放行）
 *  - 验证结果 / 链接提醒等内联样式页面：更窄的页面策略
 */
export const X_CONTENT_TYPE_OPTIONS = "nosniff";
export const REFERRER_POLICY = "strict-origin-when-cross-origin";
export const X_FRAME_OPTIONS = "DENY";

/** 验证结果页 / 链接确认页 / 休眠提醒页共用的 CSP（仅内联样式与站内表单，不加载脚本） */
export const RESULT_PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

/** 提取 HTML 中的内联 <script> 内容并计算 CSP SHA-256 hash（base64） */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptPattern.exec(html)) !== null) {
    const attrs = match[1] ?? "";
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const content = match[2] ?? "";
    const hash = crypto.createHash("sha256").update(content, "utf8").digest("base64");
    hashes.push(`'sha256-${hash}'`);
  }
  return hashes;
}

/** 按 dashboard index.html 生成管理面板 CSP（三端同一口径） */
export function buildDashboardCsp(indexHtml: string): string {
  const hashes = inlineScriptHashes(indexHtml);
  const scriptSrc = hashes.length > 0 ? `'self' ${hashes.join(" ")}` : "'self'";
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: http: https:",
    "font-src 'self' data:",
    "connect-src 'self' http: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}

const RESULT_PATHS = new Set([
  "/api/verify-email/verify",
  "/api/link-sync/confirm",
  "/api/link-dormant/notice",
  "/api/link-dormant/confirm",
  "/api/link-dormant/update",
]);

/** 是否为返回服务端 HTML 结果页的公开 API 路径 */
export function isResultHtmlPath(pathname: string): boolean {
  return RESULT_PATHS.has(pathname);
}

/**
 * 是否为管理面板 HTML 路径（含 SPA history 路由）。
 * 排除 /api、/admin、/health 以及带扩展名的静态资源（assets 等）。
 */
export function isDashboardHtmlPath(pathname: string): boolean {
  if (
    pathname === "/health" ||
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  ) {
    return false;
  }
  if (RESULT_PATHS.has(pathname)) return false;
  if (pathname === "/" || pathname === "/index.html") return true;
  if (pathname.startsWith("/assets/")) return false;
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  return !lastSegment.includes(".");
}

export function applyBaseSecurityHeaders(c: Context): void {
  c.header("X-Content-Type-Options", X_CONTENT_TYPE_OPTIONS);
  c.header("Referrer-Policy", REFERRER_POLICY);
  c.header("X-Frame-Options", X_FRAME_OPTIONS);
}

/** 读取 public/index.html 并生成管理面板 CSP；面板不存在时返回 null */
export function readDashboardCsp(publicRoot: string): string | null {
  try {
    return buildDashboardCsp(fs.readFileSync(path.join(publicRoot, "index.html"), "utf-8"));
  } catch {
    return null;
  }
}

export function securityHeadersMiddleware(publicRoot: string): MiddlewareHandler {
  return async (c, next) => {
    applyBaseSecurityHeaders(c);
    const pathname = c.req.path;
    if (isResultHtmlPath(pathname)) {
      c.header("Content-Security-Policy", RESULT_PAGE_CSP);
    } else if (isDashboardHtmlPath(pathname)) {
      const csp = readDashboardCsp(publicRoot);
      if (csp) c.header("Content-Security-Policy", csp);
    }
    await next();
  };
}
