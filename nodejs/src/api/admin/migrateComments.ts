import type { Context } from "hono";
import CommentService from "../../orm/commentService";
import { checkKey, extractToken, countCodePoints, MAX_POST_SLUG } from "../../utils/security/security";

/**
 * 按旧文章标识批量迁移评论（PUT /admin/comments/post-slug）。
 *
 * 把旧标识下的全部评论（所有状态）原子改为新标识：只改 post_slug，
 * 评论 id / parent_id / 状态 / 点赞记录都不动，回复链因此完整保留。
 */
export default async (c: Context): Promise<Response> => {
  const authHeader = c.req.header("Authorization") || "";
  const key = extractToken(authHeader);

  if (!key || !checkKey(key)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }

  const body = await c.req.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof body.from_slug !== "string" ||
    typeof body.post_slug !== "string"
  ) {
    return c.json({ code: 400, message: "Invalid request parameters" }, 400);
  }

  const fromSlug = body.from_slug.trim();
  const postSlug = body.post_slug.trim();

  if (!fromSlug) return c.json({ code: 400, message: "from_slug is required" }, 400);
  if (!postSlug) return c.json({ code: 400, message: "post_slug is required" }, 400);
  if (countCodePoints(postSlug) > MAX_POST_SLUG) {
    return c.json({ code: 400, message: "Field length limit exceeded" }, 400);
  }
  if (fromSlug === postSlug) {
    return c.json({ code: 400, message: "from_slug and post_slug must be different" }, 400);
  }

  try {
    const updated = await CommentService.updateCommentsPostSlug(fromSlug, postSlug);
    return c.json({
      code: 200,
      message: "Comments migrated successfully",
      data: { updated },
    });
  } catch (error) {
    return c.json({ code: 500, message: "Failed to migrate comments" }, 500);
  }
};
