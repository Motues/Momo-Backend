import type { Context } from "hono";
import CommentService from "../../orm/commentService";
import { checkKey, countCodePoints, extractToken, sanitizeHtml, checkContent } from "../../utils/security/security";
import { parseMarkdown } from "../../utils/core/markdown";
import { getSetting } from "../../utils/settings/settings";
import { getAdminEmailList } from "../../utils/settings/adminEmails";
import { getClientIP } from "../../utils/security/ip";

const MAX_CONTENT = 2000;
const MAX_POST_SLUG = 200;

/** 管理员回复：以管理员身份在指定文章下发表一条已通过评论（可选父评论） */
export default async (c: Context): Promise<Response> => {
  const authHeader = c.req.header("Authorization") || "";
  const key = extractToken(authHeader);
  if (!key || !checkKey(key)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const postSlug = typeof body?.post_slug === "string" ? body.post_slug.trim() : "";
  const rawContent = typeof body?.content === "string" ? body.content.trim() : "";
  const content = checkContent(rawContent);
  if (!postSlug || !content) {
    return c.json({ code: 400, message: "post_slug and content are required" }, 400);
  }
  if (countCodePoints(postSlug) > MAX_POST_SLUG || countCodePoints(content) > MAX_CONTENT) {
    return c.json({ code: 400, message: "Field length limit exceeded" }, 400);
  }

  let parentId: number | null = null;
  if (body?.parent_id !== undefined && body?.parent_id !== null && body?.parent_id !== "") {
    const parsed = Number(body.parent_id);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return c.json({ code: 400, message: "Invalid parent_id" }, 400);
    }
    const parent = await CommentService.getCommentById(parsed);
    if (!parent || parent.post_slug !== postSlug) {
      return c.json({ code: 400, message: "Parent comment not found" }, 400);
    }
    parentId = parsed;
  }

  const admins = await getAdminEmailList();
  const email = (admins[0] || (await getSetting("admin_email")) || "").trim();
  if (!email) {
    return c.json({ code: 400, message: "Admin email is not configured" }, 400);
  }
  const author = (await getSetting("admin_name")) || "momo";
  const contentHtml = sanitizeHtml(await parseMarkdown(content));
  const created = await CommentService.createComment({
    pub_date: Date.now(),
    post_slug: postSlug,
    author,
    email,
    ip_address: getClientIP(c),
    content_text: content,
    content_html: contentHtml,
    parent_id: parentId,
    status: "approved",
  });

  return c.json({ code: 200, message: "Reply posted", data: { id: created.id } });
};
