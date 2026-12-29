/**
 * 三端统一的安全响应头（与 Node / Go 逐字一致）。
 *
 * Worker 的静态管理面板由 Cloudflare Assets 的 `_headers` 下发 CSP；
 * 这里覆盖 Worker 自己返回的 API 响应与 HTML 结果页。
 */
export const X_CONTENT_TYPE_OPTIONS = 'nosniff';
export const REFERRER_POLICY = 'strict-origin-when-cross-origin';
export const X_FRAME_OPTIONS = 'DENY';
export const RESULT_PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const RESULT_PATHS = new Set([
  '/api/verify-email/verify',
  '/api/link-sync/confirm',
  '/api/link-dormant/notice',
  '/api/link-dormant/confirm',
  '/api/link-dormant/update',
]);

export function securityHeadersMiddleware() {
  return async (c: any, next: any) => {
    c.header('X-Content-Type-Options', X_CONTENT_TYPE_OPTIONS);
    c.header('Referrer-Policy', REFERRER_POLICY);
    c.header('X-Frame-Options', X_FRAME_OPTIONS);
    if (RESULT_PATHS.has(c.req.path)) {
      c.header('Content-Security-Policy', RESULT_PAGE_CSP);
    }
    await next();
  };
}
