/**
 * /admin/comments/list、/admin/comments/status、/admin/comments/edit —— 后台评论管理。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { adminToken, api, bearer } from '../helpers/http';
import { allComments, createSchema, getComment, seedComment, seedCommentLike, seedSettings } from '../helpers/db';
import { MAX_AUTHOR, MAX_CONTENT, MAX_POST_SLUG, MAX_URL } from '../../src/utils/security/security';

let token: string;

beforeEach(async () => {
	await createSchema();
	token = await adminToken();
});

const authed = () => bearer(token);

describe('GET /admin/comments/list', () => {
	it('空库返回空列表与 totalPage 0', async () => {
		const res = await api('/admin/comments/list', { headers: authed() });
		expect(res.status).toBe(200);
		expect(res.body.data.comments).toEqual([]);
		expect(res.body.data.pagination).toEqual({ page: 1, limit: 10, totalPage: 0 });
	});

	it('返回完整字段并映射为驼峰命名', async () => {
		await seedComment({
			post_slug: '/posts/demo',
			author: 'Alice',
			email: 'alice@example.com',
			url: 'https://me.example.com',
			ip_address: '1.2.3.4',
			os: 'Windows 10',
			browser: 'Chrome 120',
			content_text: 'hi',
			content_html: '<p>hi</p>',
			status: 'pending',
			pub_date: 1730000000000,
		});
		const res = await api('/admin/comments/list', { headers: authed() });
		expect(res.body.data.comments[0]).toEqual({
			id: 1,
			pubDate: '2024-10-27T03:33:20.000Z',
			postSlug: '/posts/demo',
			author: 'Alice',
			email: 'alice@example.com',
			url: 'https://me.example.com',
			// 后台头像按来源配置生成，不受 avatar_enabled 影响（默认源 = open.motues.top + cravatar/beam）
			avatar: 'https://open.motues.top/avatar?name=c160f8cc69a4f0bf2b0362752353d060&mode=cravatar&variant=beam',
			ipAddress: '1.2.3.4',
			os: 'Windows 10',
			browser: 'Chrome 120',
			contentText: 'hi',
			contentHtml: '<p>hi</p>',
			status: 'pending',
			// 点赞数：无论点赞开关是否开启都下发，无点赞为 0
			likeCount: 0,
			isPinned: false,
			isFeatured: false,
			bloggerLiked: false,
		});
	});

	it('可空字段回落为空串，url 不下发', async () => {
		await seedComment({ url: null, ip_address: null, os: null, browser: null });
		const res = await api('/admin/comments/list', { headers: authed() });
		const row = res.body.data.comments[0];
		expect(row).not.toHaveProperty('url');
		expect(row.ipAddress).toBe('');
		expect(row.os).toBe('');
		expect(row.browser).toBe('');
	});

	it('likeCount：当页评论一次聚合查询，按评论 id 分别计数', async () => {
		const first = await seedComment({ author: 'A', pub_date: 1700000000000 });
		const second = await seedComment({ author: 'B', pub_date: 1750000000000 });
		// A 有 2 个赞，B 没有；另外给不存在的评论 / 别的评论点赞不应串到本页
		await seedCommentLike({ comment_id: first, visitor_hash: 'v1' });
		await seedCommentLike({ comment_id: first, visitor_hash: 'v2' });
		await seedCommentLike({ comment_id: 99999, visitor_hash: 'v3' });

		const res = await api('/admin/comments/list', { headers: authed() });
		const byAuthor = Object.fromEntries(
			res.body.data.comments.map((c: any) => [c.author, c.likeCount])
		);
		expect(byAuthor).toEqual({ B: 0, A: 2 });
	});

	it('likeCount：评论被拒绝 / 删除后点赞行保留，管理端仍显示计数', async () => {
		const id = await seedComment({ author: 'A', status: 'rejected' });
		await seedCommentLike({ comment_id: id, visitor_hash: 'v1' });
		const res = await api('/admin/comments/list?status=rejected', { headers: authed() });
		expect(res.body.data.comments[0].likeCount).toBe(1);
	});

	it('likeCount：博主赞过（blogger_liked=1）额外 +1', async () => {
		const likedByBlogger = await seedComment({ author: 'A', blogger_liked: 1 });
		await seedComment({ author: 'B' });
		const res = await api('/admin/comments/list', { headers: authed() });
		const byAuthor = Object.fromEntries(
			res.body.data.comments.map((c: any) => [c.author, { likeCount: c.likeCount, bloggerLiked: c.bloggerLiked }])
		);
		expect(byAuthor.A).toEqual({ likeCount: 1, bloggerLiked: true });
		expect(byAuthor.B).toEqual({ likeCount: 0, bloggerLiked: false });
		expect(likedByBlogger).toBeGreaterThan(0);
	});

	it('头像按来源配置生成，且不受 avatar_enabled 影响', async () => {
		await seedSettings({ avatar_enabled: 'false', avatar_source: 'gravatar' });
		await seedComment({ author: 'A', email: 'a@example.com' });
		const res = await api('/admin/comments/list', { headers: authed() });
		expect(res.body.data.comments[0].avatar).toBe(
			'https://gravatar.com/avatar/b418773a2c51fb9777a1648346fa7394?s=200&d=identicon'
		);
	});

	it('按 pub_date 倒序', async () => {		await seedComment({ author: 'Old', pub_date: 1700000000000 });
		await seedComment({ author: 'New', pub_date: 1750000000000 });
		const res = await api('/admin/comments/list', { headers: authed() });
		expect(res.body.data.comments.map((c: any) => c.author)).toEqual(['New', 'Old']);
	});

	it('status 过滤生效，totalPage 按过滤后的总数计算', async () => {
		await seedComment({ author: 'A', status: 'pending' });
		await seedComment({ author: 'B', status: 'approved' });
		await seedComment({ author: 'C', status: 'approved' });
		const res = await api('/admin/comments/list?status=approved', { headers: authed() });
		expect(res.body.data.comments.map((c: any) => c.author)).toEqual(['B', 'C']);
		expect(res.body.data.pagination.totalPage).toBe(1);
	});

	it('未知 status 返回空列表但分页信息仍按该状态统计', async () => {
		await seedComment({ status: 'approved' });
		const res = await api('/admin/comments/list?status=nonexistent', { headers: authed() });
		expect(res.body.data.comments).toEqual([]);
		expect(res.body.data.pagination.totalPage).toBe(0);
	});

	it('每页固定 10 条并支持翻页', async () => {
		for (let i = 0; i < 25; i++) {
			await seedComment({ author: `A${i}`, pub_date: 1700000000000 + i * 1000 });
		}
		const first = await api('/admin/comments/list?page=1', { headers: authed() });
		expect(first.body.data.comments).toHaveLength(10);
		expect(first.body.data.pagination.totalPage).toBe(3);
		// 倒序 → 第 1 页是最新的 A24..A15
		expect(first.body.data.comments[0].author).toBe('A24');

		const third = await api('/admin/comments/list?page=3', { headers: authed() });
		expect(third.body.data.comments).toHaveLength(5);
		expect(third.body.data.comments[0].author).toBe('A4');
	});

	it('page 非法 / 负数被钳制为 1', async () => {
		await seedComment();
		for (const page of ['abc', '0', '-2']) {
			const res = await api(`/admin/comments/list?page=${page}`, { headers: authed() });
			expect(res.body.data.pagination.page).toBe(1);
		}
	});

	it('超出末页返回空数组', async () => {
		await seedComment();
		const res = await api('/admin/comments/list?page=99', { headers: authed() });
		expect(res.body.data.comments).toEqual([]);
	});

	it('postSlug 精确匹配（不做前缀匹配）', async () => {
		await seedComment({ author: 'A', post_slug: '/posts/a' });
		await seedComment({ author: 'AB', post_slug: '/posts/ab' });
		await seedComment({ author: 'B', post_slug: '/posts/b' });

		const res = await api(`/admin/comments/list?postSlug=${encodeURIComponent('/posts/a')}`, {
			headers: authed(),
		});
		expect(res.body.data.comments.map((c: any) => c.author)).toEqual(['A']);
		expect(res.body.data.pagination.totalPage).toBe(1);

		const prefix = await api(`/admin/comments/list?postSlug=${encodeURIComponent('/posts/')}`, {
			headers: authed(),
		});
		expect(prefix.body.data.comments).toEqual([]);
	});

	it('postSlug 两端空白被裁剪', async () => {
		await seedComment({ author: 'A', post_slug: '/posts/a' });
		const res = await api('/admin/comments/list?postSlug=%20%2Fposts%2Fa%20', { headers: authed() });
		expect(res.body.data.comments.map((c: any) => c.author)).toEqual(['A']);
	});

	it('postSlug 与 status 是 AND 关系', async () => {
		await seedComment({ author: 'A1', post_slug: '/posts/a', status: 'approved' });
		await seedComment({ author: 'A2', post_slug: '/posts/a', status: 'pending' });
		await seedComment({ author: 'B1', post_slug: '/posts/b', status: 'approved' });

		const res = await api('/admin/comments/list?postSlug=%2Fposts%2Fa&status=approved', {
			headers: authed(),
		});
		expect(res.body.data.comments.map((c: any) => c.author)).toEqual(['A1']);
		expect(res.body.data.pagination.totalPage).toBe(1);
	});

	it('postSlug 为空或纯空白时不做筛选', async () => {
		await seedComment({ author: 'A', post_slug: '/posts/a' });
		await seedComment({ author: 'B', post_slug: '/posts/b' });

		for (const query of ['', '?postSlug=', '?postSlug=%20%20']) {
			const res = await api(`/admin/comments/list${query}`, { headers: authed() });
			expect(res.body.data.comments).toHaveLength(2);
			expect(res.body.data.pagination.totalPage).toBe(1);
		}
	});

	it('postSlug 无匹配时返回空列表与 totalPage 0', async () => {
		await seedComment({ post_slug: '/posts/a' });
		const res = await api('/admin/comments/list?postSlug=%2Fposts%2Fzzz', { headers: authed() });
		expect(res.status).toBe(200);
		expect(res.body.data.comments).toEqual([]);
		expect(res.body.data.pagination).toEqual({ page: 1, limit: 10, totalPage: 0 });
	});

	it('postSlug 过滤后分页仍按过滤后的总数计算且保持倒序', async () => {
		for (let i = 0; i < 12; i++) {
			await seedComment({ author: `T${i}`, post_slug: '/posts/target', pub_date: 1700000000000 + i * 1000 });
		}
		await seedComment({ author: 'Other', post_slug: '/posts/other', pub_date: 1800000000000 });

		const second = await api('/admin/comments/list?postSlug=%2Fposts%2Ftarget&page=2', {
			headers: authed(),
		});
		expect(second.body.data.comments.map((c: any) => c.author)).toEqual(['T1', 'T0']);
		expect(second.body.data.pagination).toEqual({ page: 2, limit: 10, totalPage: 2 });
	});
});

describe('PUT /admin/comments/status', () => {
	it('缺少 id 或 status 返回 400', async () => {
		expect((await api('/admin/comments/status?status=approved', { method: 'PUT', headers: authed() })).status).toBe(400);
		expect((await api('/admin/comments/status?id=1', { method: 'PUT', headers: authed() })).status).toBe(400);
		expect((await api('/admin/comments/status', { method: 'PUT', headers: authed() })).status).toBe(400);
	});

	it('非白名单状态返回 400 且不改库', async () => {
		const id = await seedComment({ status: 'pending' });
		const res = await api(`/admin/comments/status?id=${id}&status=hacked`, { method: 'PUT', headers: authed() });
		expect(res.status).toBe(400);
		expect(res.body.message).toContain('Invalid status');
		expect((await getComment(id))?.status).toBe('pending');
	});

	it.each(['pending', 'approved', 'rejected', 'deleted'])('合法状态 %s 更新成功', async (status) => {
		const id = await seedComment({ status: 'pending' });
		const res = await api(`/admin/comments/status?id=${id}&status=${status}`, { method: 'PUT', headers: authed() });
		expect(res.status).toBe(200);
		expect(res.body.message).toBe('Comment status updated');
		expect((await getComment(id))?.status).toBe(status);
	});

	it('状态值大小写敏感', async () => {
		const id = await seedComment();
		expect((await api(`/admin/comments/status?id=${id}&status=APPROVED`, { method: 'PUT', headers: authed() })).status).toBe(400);
	});

	it('不存在的 id 返回 404（与 Node/Go 一致）', async () => {
		const res = await api('/admin/comments/status?id=99999&status=approved', { method: 'PUT', headers: authed() });
		expect(res.status).toBe(404);
		expect(res.body.code).toBe(404);
		expect(res.body.message).toBe('Comment not found');
	});

	it('deleted 会级联到全部子孙评论', async () => {
		const root = await seedComment({ author: 'Root' });
		const child = await seedComment({ author: 'Child', parent_id: root });
		const grandchild = await seedComment({ author: 'Grand', parent_id: child });
		const unrelated = await seedComment({ author: 'Other' });

		await api(`/admin/comments/status?id=${root}&status=deleted`, { method: 'PUT', headers: authed() });

		expect((await getComment(root))?.status).toBe('deleted');
		expect((await getComment(child))?.status).toBe('deleted');
		expect((await getComment(grandchild))?.status).toBe('deleted');
		expect((await getComment(unrelated))?.status).toBe('approved');
	});

	it('pending 同样级联（打回一条评论时其回复不应继续可见）', async () => {
		const root = await seedComment({ author: 'Root', status: 'approved' });
		const child = await seedComment({ author: 'Child', parent_id: root, status: 'approved' });
		await api(`/admin/comments/status?id=${root}&status=pending`, { method: 'PUT', headers: authed() });
		expect((await getComment(root))?.status).toBe('pending');
		expect((await getComment(child))?.status).toBe('pending');
	});

	it('approved 只改本条，不影响子评论', async () => {
		const root = await seedComment({ author: 'Root', status: 'pending' });
		const child = await seedComment({ author: 'Child', parent_id: root, status: 'deleted' });
		await api(`/admin/comments/status?id=${root}&status=approved`, { method: 'PUT', headers: authed() });
		expect((await getComment(root))?.status).toBe('approved');
		expect((await getComment(child))?.status).toBe('deleted');
	});

	it('rejected 只改本条，不影响子评论', async () => {
		const root = await seedComment({ author: 'Root', status: 'pending' });
		const child = await seedComment({ author: 'Child', parent_id: root, status: 'pending' });
		await api(`/admin/comments/status?id=${root}&status=rejected`, { method: 'PUT', headers: authed() });
		expect((await getComment(root))?.status).toBe('rejected');
		expect((await getComment(child))?.status).toBe('pending');
	});

	it('级联只向下，不影响父评论', async () => {
		const root = await seedComment({ author: 'Root', status: 'approved' });
		const child = await seedComment({ author: 'Child', parent_id: root, status: 'approved' });
		await api(`/admin/comments/status?id=${child}&status=deleted`, { method: 'PUT', headers: authed() });
		expect((await getComment(root))?.status).toBe('approved');
		expect((await getComment(child))?.status).toBe('deleted');
	});
});

describe('PUT /admin/comments/edit', () => {
	async function edit(body: unknown) {
		return await api('/admin/comments/edit', { method: 'PUT', headers: authed(), body });
	}

	it('缺少 id 返回 400', async () => {
		const res = await edit({ author: 'X' });
		expect(res.status).toBe(400);
		expect(res.body.message).toBe('Invalid request parameters');
	});

	it('id 为 0 也视为缺失', async () => {
		expect((await edit({ id: 0, author: 'X' })).status).toBe(400);
	});

	it('没有可更新字段且 id 不存在时返回 400', async () => {
		const res = await edit({ id: 99999 });
		expect(res.status).toBe(400);
		expect(res.body.message).toBe('No fields to update');
	});

	it('id 不存在但给了 content_text 时返回 404（与 Node/Go 一致）', async () => {
		const res = await edit({ id: 99999, content_text: 'x' });
		expect(res.status).toBe(404);
		expect(res.body.code).toBe(404);
		expect(res.body.message).toBe('Comment not found');
	});

	it('字段类型不是字符串返回 400', async () => {
		const id = await seedComment();
		for (const field of ['post_slug', 'author', 'email', 'content_text', 'url']) {
			const res = await edit({ id, [field]: 123 });
			expect(res.status).toBe(400);
			expect(res.body.message).toBe('Invalid field type');
		}
	});

	it('更新 author / email / url', async () => {
		const id = await seedComment();
		const res = await edit({ id, author: 'NewName', email: 'new@example.com', url: 'https://new.example.com' });
		expect(res.status).toBe(200);
		const row = await getComment(id);
		expect(row?.author).toBe('NewName');
		expect(row?.email).toBe('new@example.com');
		expect(row?.url).toBe('https://new.example.com');
	});

	it('更新来源文章并去除两端空白', async () => {
		const id = await seedComment({ post_slug: '/posts/old' });
		const res = await edit({ id, post_slug: '  /posts/new  ' });
		expect(res.status).toBe(200);
		expect((await getComment(id))?.post_slug).toBe('/posts/new');
	});

	it('来源文章为空或超出 200 码点返回 400', async () => {
		const id = await seedComment({ post_slug: '/posts/old' });
		const empty = await edit({ id, post_slug: '   ' });
		expect(empty.status).toBe(400);
		expect(empty.body.message).toBe('post_slug is required');

		const tooLong = await edit({ id, post_slug: '文'.repeat(MAX_POST_SLUG + 1) });
		expect(tooLong.status).toBe(400);
		expect(tooLong.body.message).toBe('Field length limit exceeded');

		expect((await edit({ id, post_slug: '文'.repeat(MAX_POST_SLUG) })).status).toBe(200);
	});

	it('email 两端空白被裁剪', async () => {
		const id = await seedComment();
		await edit({ id, email: '  trim@example.com  ' });
		expect((await getComment(id))?.email).toBe('trim@example.com');
	});

	it('url 走协议白名单', async () => {
		const id = await seedComment();
		await edit({ id, url: 'javascript:alert(1)' });
		expect((await getComment(id))?.url).toBe('');
	});

	it('author 被净化', async () => {
		const id = await seedComment();
		await edit({ id, author: 'A<script>x</script>B' });
		expect((await getComment(id))?.author).toBe('AB');
	});

	it('更新 content_text 时同步重新渲染 content_html', async () => {
		const id = await seedComment({ content_text: 'old', content_html: '<p>old</p>' });
		await edit({ id, content_text: '**bold**' });
		const row = await getComment(id);
		expect(row?.content_text).toBe('**bold**');
		expect(row?.content_html).toBe('<p><strong>bold</strong></p>\n');
	});

	it('content_text 中的脚本被净化，且不会留下 <script>', async () => {
		const id = await seedComment();
		await edit({ id, content_text: 'safe<script>alert(1)</script>' });
		const row = await getComment(id);
		expect(row?.content_text).toBe('safe');
		expect(row?.content_html).not.toContain('<script>');
	});

	it('客户端传入的 content_html 被忽略（永远由正文重新渲染）', async () => {
		const id = await seedComment({ content_text: 'plain' });
		await edit({ id, author: 'X', content_html: '<img src=x onerror=alert(1)>' });
		const row = await getComment(id);
		expect(row?.content_html).toBe('<p>plain</p>\n');
		expect(row?.content_html).not.toContain('onerror');
	});

	it('只改 author 时 content_html 依据库中原正文重新渲染', async () => {
		const id = await seedComment({ content_text: '**from db**', content_html: 'stale' });
		await edit({ id, author: 'X' });
		expect((await getComment(id))?.content_html).toBe('<p><strong>from db</strong></p>\n');
	});

	it('超长字段返回 400', async () => {
		const id = await seedComment();
		expect((await edit({ id, author: 'x'.repeat(MAX_AUTHOR + 1) })).status).toBe(400);
		expect((await edit({ id, content_text: 'x'.repeat(MAX_CONTENT + 1) })).status).toBe(400);
		expect((await edit({ id, url: `https://a.com/${'x'.repeat(MAX_URL)}` })).status).toBe(400);
		expect((await edit({ id, email: `${'a'.repeat(300)}@b.c` })).status).toBe(400);
	});

	it('恰好等于上限的长度通过', async () => {
		const id = await seedComment();
		expect((await edit({ id, author: 'x'.repeat(MAX_AUTHOR) })).status).toBe(200);
		expect((await edit({ id, content_text: 'x'.repeat(MAX_CONTENT) })).status).toBe(200);
	});

	it('长度校验基于净化后的值', async () => {
		const id = await seedComment();
		// 净化会移除 script 块，净化后长度回到上限以内
		const payload = 'x'.repeat(MAX_CONTENT) + '<script>alert(1)</script>';
		expect((await edit({ id, content_text: payload })).status).toBe(200);
	});

	it('不在白名单的字段（如 status）被忽略', async () => {
		const id = await seedComment({ status: 'pending' });
		await edit({ id, status: 'approved', author: 'X' });
		const row = await getComment(id);
		expect(row?.status).toBe('pending');
		expect(row?.author).toBe('X');
	});

	it('编辑不会影响其它评论', async () => {
		const first = await seedComment({ author: 'First' });
		const second = await seedComment({ author: 'Second' });
		await edit({ id: first, author: 'Changed' });
		const rows = await allComments();
		expect(rows.find((r) => r.id === second)?.author).toBe('Second');
	});
});

describe('PUT /admin/comments/post-slug', () => {
	const migrate = (body: unknown) =>
		api('/admin/comments/post-slug', { method: 'PUT', headers: authed(), body });

	it('缺少 token 返回 401', async () => {
		const res = await api('/admin/comments/post-slug', {
			method: 'PUT',
			body: { from_slug: '/posts/old', post_slug: '/posts/new' },
		});
		expect(res.status).toBe(401);
		expect(res.body.code).toBe(401);
	});

	it('参数缺失、类型错误、空标识、超长或相同标识返回 400', async () => {
		const cases: Array<[unknown, string]> = [
			[undefined, 'Invalid request parameters'],
			[{}, 'Invalid request parameters'],
			['{', 'Invalid request parameters'],
			[[], 'Invalid request parameters'],
			[{ from_slug: 1, post_slug: '/posts/new' }, 'Invalid request parameters'],
			[{ from_slug: '/posts/old', post_slug: null }, 'Invalid request parameters'],
			[{ from_slug: '   ', post_slug: '/posts/new' }, 'from_slug is required'],
			[{ from_slug: '/posts/old', post_slug: '  ' }, 'post_slug is required'],
			[{ from_slug: '/posts/old', post_slug: '文'.repeat(MAX_POST_SLUG + 1) }, 'Field length limit exceeded'],
			[{ from_slug: '/posts/same', post_slug: '  /posts/same  ' }, 'from_slug and post_slug must be different'],
		];

		for (const [body, message] of cases) {
			const res = await migrate(body);
			expect(res.status, JSON.stringify(body)).toBe(400);
			expect(res.body.message, JSON.stringify(body)).toBe(message);
		}
	});

	it('迁移旧文章下全部状态评论，保留 ID 与回复关系，并合并到新文章', async () => {
		const root = await seedComment({ post_slug: '/posts/old', status: 'approved', author: 'root' });
		const child = await seedComment({
			post_slug: '/posts/old',
			status: 'pending',
			parent_id: root,
			author: 'child',
		});
		const rejected = await seedComment({ post_slug: '/posts/old', status: 'rejected', author: 'rejected' });
		const deleted = await seedComment({ post_slug: '/posts/old', status: 'deleted', author: 'deleted' });
		const other = await seedComment({ post_slug: '/posts/other', author: 'other' });
		const existingNew = await seedComment({ post_slug: '/posts/new', author: 'existing-new' });

		const res = await migrate({ from_slug: '  /posts/old  ', post_slug: '  /posts/new  ' });
		expect(res.status).toBe(200);
		expect(res.body).toEqual({
			code: 200,
			message: 'Comments migrated successfully',
			data: { updated: 4 },
		});

		for (const id of [root, child, rejected, deleted]) {
			expect((await getComment(id))?.post_slug).toBe('/posts/new');
		}
		const childRow = await getComment(child);
		expect(childRow?.parent_id).toBe(root);
		expect(childRow?.status).toBe('pending');
		expect((await getComment(other))?.post_slug).toBe('/posts/other');
		expect((await getComment(existingNew))?.post_slug).toBe('/posts/new');

		const again = await migrate({ from_slug: '/posts/old', post_slug: '/posts/new' });
		expect(again.status).toBe(200);
		expect(again.body.data).toEqual({ updated: 0 });
	});
});
