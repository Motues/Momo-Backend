import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { adminToken, api, bearer } from '../helpers/http';
import { createSchema, seedComment, seedSettings, rawSetting } from '../helpers/db';

let token: string;

beforeEach(async () => {
	await createSchema();
	token = await adminToken();
	vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const authed = () => bearer(token);
const closedBody = { post_slug: '/posts/closed', author: '访客', email: 'guest@example.com', content: 'hello' };

describe('按文章关闭评论 - 设置与管理接口', () => {
	it('comment_close_after_days 校验、归一化与导出', async () => {
		const bad = await api('/admin/settings', {
			method: 'PUT',
			headers: authed(),
			body: { comment_close_after_days: 'abc', site_name: '不应写入' },
		});
		expect(bad.status).toBe(400);
		expect(bad.body.message).toBe('comment_close_after_days 必须是 0-3650 之间的整数');
		expect(await rawSetting('site_name')).toBeNull();

		const ok = await api('/admin/settings', {
			method: 'PUT',
			headers: authed(),
			body: { comment_close_after_days: ' 030 ' },
		});
		expect(ok.status).toBe(200);
		expect(await rawSetting('comment_close_after_days')).toBe('30');

		const exported = await api('/admin/data/export/settings', { headers: authed() });
		expect(exported.body.data.settings.comment_close_after_days).toBe('30');

		const imported = await api('/admin/data/import/settings', {
			method: 'POST',
			headers: authed(),
			body: { comment_close_after_days: '7' },
		});
		expect(imported.status).toBe(200);
		expect(await rawSetting('comment_close_after_days')).toBe('7');
	});

	it('关闭、列表、幂等关闭、恢复与未关闭恢复', async () => {
		const auth = await api('/admin/posts/closed');
		expect(auth.status).toBe(401);

		const missing = await api('/admin/posts/close', { method: 'POST', headers: authed(), body: {} });
		expect(missing.status).toBe(400);
		expect(missing.body.message).toBe('post_slug is required');

		const tooLong = await api('/admin/posts/close', {
			method: 'POST',
			headers: authed(),
			body: { post_slug: 'x'.repeat(201) },
		});
		expect(tooLong.status).toBe(400);
		expect(tooLong.body.message).toBe('Field length limit exceeded');

		const first = await api('/admin/posts/close', {
			method: 'POST',
			headers: authed(),
			body: { post_slug: ' /posts/closed ' },
		});
		expect(first.status).toBe(200);
		expect(first.body.message).toBe('Post closed');
		expect(first.body.data).toMatchObject({ postSlug: '/posts/closed', closed: true, changed: true });

		const second = await api('/admin/posts/close', {
			method: 'POST',
			headers: authed(),
			body: { post_slug: '/posts/closed' },
		});
		expect(second.body.data.changed).toBe(false);

		const list = await api('/admin/posts/closed', { headers: authed() });
		expect(list.body.message).toBe('Closed posts fetched');
		expect(list.body.data.total).toBe(1);
		expect(list.body.data.list[0].postSlug).toBe('/posts/closed');

		const reopen = await api('/admin/posts/close?post_slug=%2Fposts%2Fclosed', {
			method: 'DELETE',
			headers: authed(),
		});
		expect(reopen.status).toBe(200);
		expect(reopen.body.message).toBe('Post reopened');
		expect(reopen.body.data).toMatchObject({ postSlug: '/posts/closed', closed: false, changed: true });

		const reopenAgain = await api('/admin/posts/close?post_slug=%2Fposts%2Fclosed', {
			method: 'DELETE',
			headers: authed(),
		});
		expect(reopenAgain.body.message).toBe('Post is not closed');
	});

	it('DELETE 缺少 post_slug 返回 400', async () => {
		const res = await api('/admin/posts/close', { method: 'DELETE', headers: authed() });
		expect(res.status).toBe(400);
		expect(res.body.message).toBe('post_slug is required');
	});
});

describe('按文章关闭评论 - 公开接口', () => {
	it('手动关闭后提交返回 403 COMMENTS_CLOSED，列表 meta 为 true；恢复后可提交', async () => {
		await seedComment({ post_slug: '/posts/closed', status: 'approved' });
		await api('/admin/posts/close', {
			method: 'POST',
			headers: authed(),
			body: { post_slug: '/posts/closed' },
		});
		const list = await api('/api/comments?post_slug=' + encodeURIComponent('/posts/closed'));
		expect(list.body.data.comments_closed).toBe(true);

		const blocked = await api('/api/comments', { method: 'POST', ip: '203.0.113.71', body: closedBody });
		expect(blocked.status).toBe(403);
		expect(blocked.body.message).toBe('Comments are closed for this post');
		expect(blocked.body.reason).toBe('COMMENTS_CLOSED');

		await api('/admin/posts/close?post_slug=' + encodeURIComponent('/posts/closed'), {
			method: 'DELETE',
			headers: authed(),
		});
		const reopened = await api('/api/comments?post_slug=' + encodeURIComponent('/posts/closed'));
		expect(reopened.body.data.comments_closed).toBe(false);
		const ok = await api('/api/comments', { method: 'POST', ip: '203.0.113.72', body: closedBody });
		expect(ok.status).toBe(200);
	});

	it('自动关闭：按文章首条评论时间起算 N 天；无评论不关闭', async () => {
		await seedSettings({ comment_close_after_days: '1' });
		const now = Date.now();
		const empty = await api('/api/comments?post_slug=' + encodeURIComponent('/posts/fresh'));
		expect(empty.body.data.comments_closed).toBe(false);
		const first = await api('/api/comments', {
			method: 'POST',
			ip: '203.0.113.73',
			body: { post_slug: '/posts/fresh', author: 'A', email: 'a@example.com', content: 'first' },
		});
		expect(first.status).toBe(200);

		await seedComment({ post_slug: '/posts/old', pub_date: now - 2 * 86400000, status: 'approved' });
		const oldList = await api('/api/comments?post_slug=' + encodeURIComponent('/posts/old'));
		expect(oldList.body.data.comments_closed).toBe(true);
		const blocked = await api('/api/comments', {
			method: 'POST',
			ip: '203.0.113.74',
			body: { ...closedBody, post_slug: '/posts/old' },
		});
		expect(blocked.status).toBe(403);
		expect(blocked.body.reason).toBe('COMMENTS_CLOSED');

		await seedComment({ post_slug: '/posts/recent', pub_date: now - 30000, status: 'approved' });
		const recent = await api('/api/comments?post_slug=' + encodeURIComponent('/posts/recent'));
		expect(recent.body.data.comments_closed).toBe(false);
	});

	it('管理员回复不受关闭影响', async () => {
		await seedSettings({ admin_email: 'admin@example.com' });
		await seedComment({ post_slug: '/posts/closed', status: 'approved' });
		await api('/admin/posts/close', {
			method: 'POST',
			headers: authed(),
			body: { post_slug: '/posts/closed' },
		});
		const reply = await api('/admin/comments/reply', {
			method: 'POST',
			headers: authed(),
			body: { post_slug: '/posts/closed', content: '管理员回复' },
		});
		expect(reply.status).toBe(200);
	});
});
