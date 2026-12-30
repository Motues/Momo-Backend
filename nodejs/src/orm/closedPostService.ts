import { sql } from "drizzle-orm";
import { db, schema } from "./client";
import { asc, desc, eq } from "drizzle-orm";
import { getSetting } from "../utils/settings/settings";
import {
  COMMENT_CLOSE_AFTER_DAYS_KEY,
  isPostClosedState,
  resolveCommentCloseAfterDays,
} from "../utils/comment/commentClose";

/** 文章是否已关闭评论（手动关闭列表 或 首条评论 N 天后自动关闭） */
export async function isPostClosed(postSlug: string, nowMs: number = Date.now()): Promise<boolean> {
  const manual = db.get(sql`SELECT 1 AS closed FROM "ClosedPost" WHERE "post_slug" = ${postSlug}`) as
    | { closed: number }
    | undefined;
  const first = db.get(
    sql`SELECT MIN("pub_date") AS first FROM "Comment" WHERE "post_slug" = ${postSlug}`
  ) as { first: number | null } | undefined;
  const closeAfterDays = resolveCommentCloseAfterDays(await getSetting(COMMENT_CLOSE_AFTER_DAYS_KEY));
  return isPostClosedState({
    manualClosed: manual !== undefined,
    firstCommentAt: first?.first ?? null,
    closeAfterDays,
    nowMs,
  });
}

export interface ClosedPostRow {
  postSlug: string;
  createdAt: string;
}

export async function listClosedPosts(): Promise<ClosedPostRow[]> {
  const rows = db
    .select()
    .from(schema.closedPosts)
    .orderBy(desc(schema.closedPosts.created_at), asc(schema.closedPosts.post_slug))
    .all() as unknown as { post_slug: string; created_at: string }[];
  return rows.map((row) => ({ postSlug: row.post_slug, createdAt: row.created_at }));
}

export async function closePost(postSlug: string): Promise<boolean> {
  const result = db
    .insert(schema.closedPosts)
    .values({ post_slug: postSlug, created_at: new Date().toISOString() })
    .onConflictDoNothing()
    .run();
  return Number(result.changes ?? 0) > 0;
}

export async function reopenPost(postSlug: string): Promise<boolean> {
  const result = await db
    .delete(schema.closedPosts)
    .where(eq(schema.closedPosts.post_slug, postSlug))
    .run();
  return Number(result.changes ?? 0) > 0;
}
