import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { getSetting } from '../../utils/settings/settings';
import {
	COMMENT_LIKES_ENABLED_KEY,
	isCommentLikesEnabled,
} from '../../utils/comment/commentFeatures';
import {
	addCommentLike,
	countCommentLikes,
	hashVisitorIp,
	removeCommentLike,
} from '../../utils/comment/commentLike';
import { allowRequest } from '../../utils/security/rateLimit';
import {
	COMMENT_LIKE_RATE_LIMIT_KEY,
	COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY,
	resolveCommentLikeRateLimit,
	resolveCommentLikeRateWindowSeconds,
} from '../../utils/security/rateLimitConfig';

/**
 * 评论点赞 / 取消点赞（公开、无鉴权）。
 *
 * 口径（三端逐字一致，见 doc/comment_features.md 第 3 节）：
 *  - `POST   /api/comments/:id/like`
 *  - `DELETE /api/comments/:id/like`
 *  - 身份 = `sha256_hex(客户端 IP)`（`cf-connecting-ip` 由 Cloudflare 覆写，客户端无法伪造）；
 *  - 幂等：重复 like / 重复 unlike 都返回 200 与**最新**状态；
 *  - 这两个写接口**不做** `allow_origin` 来源校验（只限流），文档里已写明；
 *  - 错误优先级：功能关闭 403 → id 非正整数 400 → 限流 429 → 评论不存在/未过审 404。
 */

/** 客户端 IP：与公开评论列表 / 登录一致，缺省 127.0.0.1 */
function clientIp(c: Context<{ Bindings: Bindings }>): string {
	return c.req.header('cf-connecting-ip') || '127.0.0.1';
}

/** 路径参数 id 必须是正整数（`0` / 负数 / 小数 / 非数字都返回 400） */
function parseCommentId(raw: unknown): number | null {
	if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
	const id = Number(raw);
	return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function handleLikeToggle(
	c: Context<{ Bindings: Bindings }>,
	action: 'like' | 'unlike'
) {
	// 1. 功能关闭（fail-closed：只有归一化后 "true" 才开启）→ 403
	const likesEnabled = isCommentLikesEnabled(
		await getSetting(c.env, COMMENT_LIKES_ENABLED_KEY)
	);
	if (!likesEnabled) {
		return c.json({ code: 403, message: 'Comment likes are disabled' }, 403);
	}

	// 2. id 必须是正整数 → 400
	const commentId = parseCommentId(c.req.param('id'));
	if (commentId === null) {
		return c.json({ code: 400, message: 'Invalid comment id' }, 400);
	}

	// 3. 限流：30 次 / 60 秒 / IP（复用单 isolate 内存滑动窗口，尽力而为）
	const ip = clientIp(c);
	const rateLimit = resolveCommentLikeRateLimit(await getSetting(c.env, COMMENT_LIKE_RATE_LIMIT_KEY));
	const rateWindowMs = resolveCommentLikeRateWindowSeconds(await getSetting(c.env, COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY)) * 1000;
	if (rateLimit > 0 && !allowRequest(`comments:like:${ip}`, rateLimit, rateWindowMs)) {
		return c.json({ code: 429, message: 'Too many requests. Please slow down.' }, 429);
	}

	// 4. 评论必须存在且处于 approved（pending / rejected / deleted 一律视为不存在）
	const comment = await c.env.MOMO_DB.prepare(
		"SELECT id FROM Comment WHERE id = ? AND status = 'approved'"
	)
		.bind(commentId)
		.first<{ id: number }>();
	if (!comment) {
		return c.json({ code: 404, message: 'Comment not found' }, 404);
	}

	const visitorHash = await hashVisitorIp(ip);
	if (action === 'like') {
		await addCommentLike(c.env, commentId, visitorHash);
	} else {
		await removeCommentLike(c.env, commentId, visitorHash);
	}
	const likeCount = await countCommentLikes(c.env, commentId);

	return c.json({
		code: 200,
		message: action === 'like' ? 'Comment liked' : 'Comment unliked',
		data: {
			commentId,
			likeCount,
			liked: action === 'like',
		},
	});
}

/** POST /api/comments/:id/like */
export const likeComment = async (c: Context<{ Bindings: Bindings }>) =>
	handleLikeToggle(c, 'like');

/** DELETE /api/comments/:id/like */
export const unlikeComment = async (c: Context<{ Bindings: Bindings }>) =>
	handleLikeToggle(c, 'unlike');
