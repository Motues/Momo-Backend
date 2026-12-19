import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { getSetting } from '../../utils/settings/settings';
import { allowRequest } from '../../utils/security/rateLimit';
import {
  COMMENT_LIST_RATE_LIMIT_KEY,
  COMMENT_LIST_RATE_WINDOW_SECONDS_KEY,
  resolveCommentListRateLimit,
  resolveCommentListRateWindowSeconds,
} from '../../utils/security/rateLimitConfig';

export const getCommentCount = async (c: Context<{ Bindings: Bindings }>) => {
  const postSlug = (c.req.query('post_slug') || '').trim();
  if (!postSlug) return c.json({ code: 400, message: 'post_slug is required' }, 400);
  const ip = c.req.header('cf-connecting-ip') || '127.0.0.1';
  const rateLimit = resolveCommentListRateLimit(await getSetting(c.env, COMMENT_LIST_RATE_LIMIT_KEY));
  const rateWindowMs = resolveCommentListRateWindowSeconds(await getSetting(c.env, COMMENT_LIST_RATE_WINDOW_SECONDS_KEY)) * 1000;
  if (rateLimit > 0 && !allowRequest(`comments:get:${ip}`, rateLimit, rateWindowMs)) {
    return c.json({ code: 429, message: 'Too many requests. Please slow down.' }, 429);
  }
  const row = await c.env.MOMO_DB.prepare(
    "SELECT COUNT(*) as count FROM Comment WHERE post_slug = ? AND status = 'approved'"
  ).bind(postSlug).first<{ count: number }>();
  return c.json({ code: 200, message: 'Comment count fetched', data: { count: Number(row?.count || 0) } });
};
