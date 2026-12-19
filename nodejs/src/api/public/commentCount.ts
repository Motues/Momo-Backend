import type { Context } from "hono";
import CommentService from "../../orm/commentService";
import { getQueryString } from "../../utils/core/url";
import { getClientIP } from "../../utils/security/ip";
import { allowRequest } from "../../utils/security/rateLimit";
import { getSetting } from "../../utils/settings/settings";
import {
  COMMENT_LIST_RATE_LIMIT_KEY,
  COMMENT_LIST_RATE_WINDOW_SECONDS_KEY,
  resolveCommentListRateLimit,
  resolveCommentListRateWindowSeconds,
} from "../../utils/security/rateLimitConfig";

/** 公开评论数：GET /api/comments/count?post_slug=...（只统计 approved） */
export default async (c: Context): Promise<Response> => {
  const postSlug = getQueryString(c.req.query("post_slug"), "").trim();
  if (!postSlug) {
    return c.json({ code: 400, message: "post_slug is required" }, 400);
  }
  const ip = getClientIP(c);
  const [limitRaw, windowRaw] = await Promise.all([
    getSetting(COMMENT_LIST_RATE_LIMIT_KEY),
    getSetting(COMMENT_LIST_RATE_WINDOW_SECONDS_KEY),
  ]);
  const rateLimit = resolveCommentListRateLimit(limitRaw);
  const rateWindowMs = resolveCommentListRateWindowSeconds(windowRaw) * 1000;
  if (rateLimit > 0 && !allowRequest(`comments:get:${ip}`, rateLimit, rateWindowMs)) {
    return c.json({ code: 429, message: "Too many requests. Please slow down." }, 429);
  }
  const count = await CommentService.countApprovedCommentsBySlug(postSlug);
  return c.json({
    code: 200,
    message: "Comment count fetched",
    data: { count },
  });
};
