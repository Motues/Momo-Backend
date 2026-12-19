/**
 * POST / DELETE /api/comments/:id/like —— 评论点赞 / 取消点赞。
 *
 * 口径（doc/comment_features.md 第 3 节）：身份 = sha256_hex(客户端 IP)；like / unlike 幂等；
 * 功能关闭 403、id 非正整数 400、评论不存在/未过审 404、超限流 429，文案三端逐字一致。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { api } from '../helpers/http';
import {
	allCommentLikes,
	countCommentLikes,
	createSchema,
	seedComment,
	seedSettings,
} from '../helpers/db';
import { allowRequest } from '../../src/utils/security/rateLimit';

const ENABLED = { comment_likes_enabled: 'true' } as const;

/** 与 handler 同口径的访客身份 */
async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return Array.from(new Uint8Array(digest))
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('');
}

beforeEach(createSchema);

const like = (id: number | string, ip = '203.0.113.61') =>
	api(`/api/comments/${id}/like`, { method: 'POST', ip });
const unlike = (id: number | string, ip = '203.0.113.61') =>
	api(`/api/comments/${id}/like`, { method: 'DELETE', ip });

describe('POST / DELETE /api/comments/:id/like —— 功能开关', () => {
	it('默认关闭时 POST / DELETE 都返回 403（三端逐字一致的文案）', async () => {
		const id = await seedComment();
		for (const res of [await like(id), await unlike(id)]) {
			expect(res.status).toBe(403);
			expect(res.body).toEqual({ code: 403, message: 'Comment likes are disabled' });
		}
		expect(await allCommentLikes()).toHaveLength(0);
	});

	it('开关是脏值时 fail-closed：仅归一化后 "true" 才开启', async () => {
		await seedSettings({ comment_likes_enabled: 'yes' });
		const id = await seedComment();
		expect((await like(id)).status).toBe(403);
	});
});

describe('POST /api/comments/:id/like —— 点赞', () => {
	beforeEach(async () => {
		await seedSettings({ ...ENABLED });
	});

	it('点赞成功返回 200 与最新状态，并写入 sha256(IP) 身份（不存明文）', async () => {
		const id = await seedComment();
		const ip = '203.0.113.62';
		const res = await like(id, ip);
		expect(res.status).toBe(200);
		expect(res.body).toEqual({
			code: 200,
			message: 'Comment liked',
			data: { commentId: id, likeCount: 1, liked: true },
		});

		const rows = await allCommentLikes();
		expect(rows).toHaveLength(1);
		expect(rows[0].comment_id).toBe(id);
		expect(rows[0].visitor_hash).toBe(await sha256Hex(ip));
		expect(rows[0].visitor_hash).not.toContain(ip);
		// created_at 是 Unix 毫秒整数（与 Comment.pub_date 口径一致）
		expect(Number.isInteger(rows[0].created_at)).toBe(true);
		expect(rows[0].created_at).toBeGreaterThan(1_600_000_000_000);
	});

	it('重复点赞幂等：仍然 200，计数不变、不新增行', async () => {
		const id = await seedComment();
		const first = await like(id);
		const second = await like(id);
		expect(first.body.data).toEqual({ commentId: id, likeCount: 1, liked: true });
		expect(second.status).toBe(200);
		expect(second.body.data).toEqual({ commentId: id, likeCount: 1, liked: true });
		expect(await countCommentLikes(id)).toBe(1);
	});

	it('不同 IP 各自计数（每 IP 去重）', async () => {
		const id = await seedComment();
		expect((await like(id, '203.0.113.63')).body.data.likeCount).toBe(1);
		expect((await like(id, '203.0.113.64')).body.data.likeCount).toBe(2);
		expect((await like(id, '203.0.113.63')).body.data.likeCount).toBe(2);
		expect(await countCommentLikes(id)).toBe(2);
	});

	it('点赞只影响目标评论', async () => {
		const first = await seedComment({ author: 'A' });
		const second = await seedComment({ author: 'B' });
		await like(first);
		expect(await countCommentLikes(first)).toBe(1);
		expect(await countCommentLikes(second)).toBe(0);
	});

	it('博主赞过（blogger_liked=1）的评论点赞数在访客赞基础上 +1', async () => {
		const id = await seedComment({ blogger_liked: 1 });
		const ip = '203.0.113.70';
		const res = await like(id, ip);
		expect(res.status).toBe(200);
		expect(res.body.data).toEqual({ commentId: id, likeCount: 2, liked: true });
		const unliked = await unlike(id, ip);
		expect(unliked.body.data).toEqual({ commentId: id, likeCount: 1, liked: false });
	});
});

describe('DELETE /api/comments/:id/like —— 取消点赞', () => {
	beforeEach(async () => {
		await seedSettings({ ...ENABLED });
	});

	it('取消点赞返回 200 与 Comment unliked，liked=false', async () => {
		const id = await seedComment();
		await like(id, '203.0.113.65');
		const res = await unlike(id, '203.0.113.65');
		expect(res.status).toBe(200);
		expect(res.body).toEqual({
			code: 200,
			message: 'Comment unliked',
			data: { commentId: id, likeCount: 0, liked: false },
		});
		expect(await countCommentLikes(id)).toBe(0);
	});

	it('重复取消点赞幂等：不报错，计数保持 0', async () => {
		const id = await seedComment();
		const first = await unlike(id);
		const second = await unlike(id);
		for (const res of [first, second]) {
			expect(res.status).toBe(200);
			expect(res.body.data).toEqual({ commentId: id, likeCount: 0, liked: false });
		}
	});

	it('取消点赞只删本人那一行，其它人的赞不受影响', async () => {
		const id = await seedComment();
		await like(id, '203.0.113.66');
		await like(id, '203.0.113.67');
		const res = await unlike(id, '203.0.113.66');
		expect(res.body.data.likeCount).toBe(1);
		expect(await countCommentLikes(id)).toBe(1);
	});
});

describe('POST / DELETE /api/comments/:id/like —— 参数校验与错误', () => {
	beforeEach(async () => {
		await seedSettings({ ...ENABLED });
	});

	it.each(['0', '-1', '1.5', 'abc', '1e3', ' '])('id=%s 返回 400', async (raw) => {
		const res = await like(encodeURIComponent(raw), '203.0.113.68');
		expect(res.status).toBe(400);
		expect(res.body).toEqual({ code: 400, message: 'Invalid comment id' });
	});

	it('评论不存在返回 404', async () => {
		const res = await like(99999);
		expect(res.status).toBe(404);
		expect(res.body).toEqual({ code: 404, message: 'Comment not found' });
	});

	it.each(['pending', 'rejected', 'deleted'])('status=%s 的评论视为不存在（404）', async (status) => {
		const id = await seedComment({ status });
		const res = await like(id);
		expect(res.status).toBe(404);
		expect(res.body).toEqual({ code: 404, message: 'Comment not found' });
	});

	it('超限流（30 次 / 60 秒 / IP）返回 429，key 为 comments:like:<ip>', async () => {
		const id = await seedComment();
		const ip = '203.0.113.69';
		// 先把该 IP 的窗口填到 29，避免真的发 30 次请求
		for (let i = 0; i < 29; i++) {
			expect(allowRequest(`comments:like:${ip}`, 30, 60_000)).toBe(true);
		}
		// 第 30 次仍然放行
		expect((await like(id, ip)).status).toBe(200);
		// 第 31 次被限流
		const limited = await like(id, ip);
		expect(limited.status).toBe(429);
		expect(limited.body).toEqual({
			code: 429,
			message: 'Too many requests. Please slow down.',
		});
	});

	it('限流按 IP 隔离', async () => {
		const id = await seedComment();
		const blockedIp = '203.0.113.70';
		for (let i = 0; i < 30; i++) {
			allowRequest(`comments:like:${blockedIp}`, 30, 60_000);
		}
		expect((await like(id, blockedIp)).status).toBe(429);
		expect((await like(id, '203.0.113.71')).status).toBe(200);
	});

	it('点赞接口不做 allow_origin 来源校验（仅限流）', async () => {
		// 后端没有任何 allow_origin 配置，也不带 Origin / Referer 头，仍然可以点赞
		const id = await seedComment();
		const res = await api(`/api/comments/${id}/like`, {
			method: 'POST',
			ip: '203.0.113.72',
			headers: { origin: 'https://not-in-whitelist.example.com' },
		});
		expect(res.status).toBe(200);
	});

	it('CORS 允许 DELETE（预检返回的 Allow-Methods 含 DELETE）', async () => {
		await seedSettings({ allow_origin: 'https://a.com' });
		const res = await api('/api/comments/1/like', {
			method: 'OPTIONS',
			headers: {
				origin: 'https://a.com',
				'access-control-request-method': 'DELETE',
			},
		});
		expect(res.response.headers.get('access-control-allow-methods')).toContain('DELETE');
	});
});
