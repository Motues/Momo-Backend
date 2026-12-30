import type { Context } from "hono";
import { checkKey, extractToken } from "../../utils/security/security";
import { getQueryClampedNumber, getQueryString } from "../../utils/core/url";
import { listWebhookLogs } from "../../utils/mail/webhookLog";

/**
 * Webhook 投递日志（管理面板「通知设置 → Webhook」）
 *
 * `GET /admin/webhook/logs?page=&pageSize=&status=&event=&search=`
 *
 * 只读列表：保留天数由设置项 webhook_log_retention_days 决定（默认 30 天，0 = 永久保留）。
 * `status` / `event` / `search` 与 `pageSize` 的宽容口径与其它管理端列表一致。
 */
export default async (c: Context): Promise<Response> => {
  const authHeader = c.req.header("Authorization") || "";
  const key = extractToken(authHeader);
  if (!key || !checkKey(key)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }

  const page = getQueryClampedNumber(c.req.query("page"), 1, 1, Number.MAX_SAFE_INTEGER);
  const pageSize = getQueryClampedNumber(c.req.query("pageSize"), 20, 1, 100);
  const data = await listWebhookLogs({
    page,
    pageSize,
    status: getQueryString(c.req.query("status"), "all"),
    event: getQueryString(c.req.query("event"), "all"),
    search: getQueryString(c.req.query("search"), ""),
  });

  return c.json({
    code: 200,
    message: "Webhook logs fetched",
    data,
  });
};
