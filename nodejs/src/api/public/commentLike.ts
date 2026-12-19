import type { Context } from "hono";
import CommentService from "../../orm/commentService";
import { getClientIP } from "../../utils/security/ip";
import { allowRequest } from "../../utils/security/rateLimit";
import { getSetting } from "../../utils/settings/settings";
import {
  COMMENT_LIKES_ENABLED_KEY,
  hashVisitor,
  resolveCommentLikesEnabled,
} from "../../utils/comment/commentFeatures";
import {
  COMMENT_LIKE_RATE_LIMIT_KEY,
  COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY,
  resolveCommentLikeRateLimit,
  resolveCommentLikeRateWindowSeconds,
} from "../../utils/security/rateLimitConfig";

/**
 * 评论点赞接口（公开、无鉴权）。
 *
 * - `POST   /api/comments/:id/like`  → 点赞（幂等）
 * - `DELETE /api/comments/:id/like`  → 取消点赞（幂等）
 *
 * 口径（三端逐字一致，错误文案 / 状态码见契约）：
 *  - 功能关闭 → 403 `Comment likes are disabled`（fail-closed，只有归一化后为 "true" 才开启）
 *  - id 非正整数 → 400 `Invalid comment id`
 *  - 超限流（30 次 / 60 秒 / IP）→ 429 `Too many requests. Please slow down.`
 *  - 评论不存在或未过审 → 404 `Comment not found`
 *  - 成功 200，`data = { commentId, likeCount, liked }`
 *
 * 身份 = `sha256_hex(原始客户端 IP 字符串)`（沿用 getClientIP，不额外存明文 IP）；
 * 这两个写接口**不做** allow_origin 来源校验，仅限流。
 * 限流检查放在存在性查询之前：先挡在查库之前（不存在的评论同样消耗配额），
 * 这样「刷不存在 id」也不会变成无成本探测。
 */

const MSG_LIKES_DISABLED = "Comment likes are disabled";
const MSG_INVALID_ID = "Invalid comment id";
const MSG_NOT_FOUND = "Comment not found";
const MSG_TOO_MANY = "Too many requests. Please slow down.";

const MSG_LIKED = "Comment liked";
const MSG_UNLIKED = "Comment unliked";

/**
 * 解析路径参数 id：只接受「十进制、无符号」的数字串，且数值 > 0、安全整数。
 *
 * 与 Go / Worker 逐字一致：`"01"` 视为 1（合法），
 * `"+1"` / `"-1"` / `"1.5"` / `"0"` 一律非法（返回 400）。
 */
function parseCommentId(raw: string | undefined): number | null {
  const text = String(raw ?? "");
  if (!/^\d+$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function commentLikeAction(c: Context, liked: boolean): Promise<Response> {
  // 1) 功能总开关（fail-closed）
  if (resolveCommentLikesEnabled(await getSetting(COMMENT_LIKES_ENABLED_KEY)) !== "true") {
    return c.json({ code: 403, message: MSG_LIKES_DISABLED }, 403);
  }

  // 2) id 必须是正整数
  const commentId = parseCommentId(c.req.param("id"));
  if (commentId === null) {
    return c.json({ code: 400, message: MSG_INVALID_ID }, 400);
  }

  // 3) 限流（30 次 / 60 秒 / IP，读写共用同一个桶）
  const ip = getClientIP(c);
  const [limitRaw, windowRaw] = await Promise.all([
    getSetting(COMMENT_LIKE_RATE_LIMIT_KEY),
    getSetting(COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY),
  ]);
  const rateLimit = resolveCommentLikeRateLimit(limitRaw);
  const rateWindowMs = resolveCommentLikeRateWindowSeconds(windowRaw) * 1000;
  if (rateLimit > 0 && !allowRequest(`comments:like:${ip}`, rateLimit, rateWindowMs)) {
    return c.json({ code: 429, message: MSG_TOO_MANY }, 429);
  }

  // 4) 评论必须存在且已过审（pending / rejected / deleted 一律按不存在处理）
  const comment = await CommentService.getCommentById(commentId);
  if (!comment || comment.status !== "approved") {
    return c.json({ code: 404, message: MSG_NOT_FOUND }, 404);
  }

  const visitorHash = hashVisitor(ip);
  if (liked) {
    await CommentService.likeComment(commentId, visitorHash);
  } else {
    await CommentService.unlikeComment(commentId, visitorHash);
  }

  // 幂等：重复 like / unlike 都返回 200 与最新状态
  const likeCount = await CommentService.getLikeCount(commentId);
  return c.json(
    {
      code: 200,
      message: liked ? MSG_LIKED : MSG_UNLIKED,
      data: { commentId, likeCount, liked },
    },
    200
  );
}

/** POST /api/comments/:id/like */
export async function likeComment(c: Context): Promise<Response> {
  return commentLikeAction(c, true);
}

/** DELETE /api/comments/:id/like */
export async function unlikeComment(c: Context): Promise<Response> {
  return commentLikeAction(c, false);
}
