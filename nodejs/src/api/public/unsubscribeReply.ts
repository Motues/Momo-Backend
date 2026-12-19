import type { Context } from "hono";
import { setReplyNotifyOptOut, verifyReplyUnsubscribeToken } from "../../utils/comment/replyNotify";

/** 回复通知退订页（邮件里的链接）：GET /api/comments/unsubscribe?token=... */
export default async (c: Context): Promise<Response> => {
  const token = String(c.req.query("token") || "").trim();
  const email = await verifyReplyUnsubscribeToken(token);
  const page = (title: string, body: string) =>
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:32px;line-height:1.7;color:#333"><h1>${title}</h1><p>${body}</p></body></html>`;
  if (!email) {
    return c.html(page("退订链接无效", "链接已失效或参数不完整，请回到评论区重新操作。"), 400);
  }
  await setReplyNotifyOptOut(email, true);
  return c.html(page("已退订回复通知", `${email} 将不再收到评论回复通知邮件。`), 200);
};
