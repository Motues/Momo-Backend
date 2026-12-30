import type { Context } from "hono";
import { checkKey, extractToken } from "../../utils/security/security";
import { countCodePoints } from "../../utils/security/security";
import { listClosedPosts, closePost, reopenPost } from "../../orm/closedPostService";

const MAX_POST_SLUG = 200;

function authOk(c: Context): boolean {
  const token = extractToken(c.req.header("Authorization") || "");
  return !!token && checkKey(token);
}

function parseSlug(raw: unknown): { slug: string } | { error: string } {
  if (typeof raw !== "string") return { error: "post_slug is required" };
  const slug = raw.trim();
  if (!slug) return { error: "post_slug is required" };
  if (countCodePoints(slug) > MAX_POST_SLUG) return { error: "Field length limit exceeded" };
  return { slug };
}

/** GET /admin/posts/closed */
export async function listClosedPostList(c: Context): Promise<Response> {
  if (!authOk(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  const list = await listClosedPosts();
  return c.json({
    code: 200,
    message: "Closed posts fetched",
    data: { list, total: list.length },
  });
}

/** POST /admin/posts/close —— 请求体 { post_slug } */
export async function closePostHandler(c: Context): Promise<Response> {
  if (!authOk(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  let body: { post_slug?: unknown } | null;
  try {
    body = (await c.req.json()) as { post_slug?: unknown } | null;
  } catch {
    return c.json({ code: 400, message: "Invalid request body" }, 400);
  }
  const parsed = parseSlug(body?.post_slug);
  if ("error" in parsed) {
    return c.json({ code: 400, message: parsed.error }, 400);
  }
  const changed = await closePost(parsed.slug);
  return c.json({
    code: 200,
    message: "Post closed",
    data: { postSlug: parsed.slug, closed: true, changed },
  });
}

/** DELETE /admin/posts/close?post_slug=... */
export async function reopenPostHandler(c: Context): Promise<Response> {
  if (!authOk(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  const parsed = parseSlug(c.req.query("post_slug"));
  if ("error" in parsed) {
    return c.json({ code: 400, message: parsed.error }, 400);
  }
  const changed = await reopenPost(parsed.slug);
  return c.json({
    code: 200,
    message: changed ? "Post reopened" : "Post is not closed",
    data: { postSlug: parsed.slug, closed: false, changed },
  });
}
