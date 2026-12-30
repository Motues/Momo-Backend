import { Context } from 'hono';
import { Bindings } from '../../bindings';

const MAX_POST_SLUG = 200;

function parseSlug(raw: unknown): { slug: string } | { error: string } {
	if (typeof raw !== 'string') return { error: 'post_slug is required' };
	const slug = raw.trim();
	if (!slug) return { error: 'post_slug is required' };
	if (Array.from(slug).length > MAX_POST_SLUG) return { error: 'Field length limit exceeded' };
	return { slug };
}

/** GET /admin/posts/closed */
export const listClosedPosts = async (c: Context<{ Bindings: Bindings }>) => {
	const { results } = await c.env.MOMO_DB.prepare(
		'SELECT post_slug, created_at FROM ClosedPost ORDER BY created_at DESC, post_slug ASC'
	).all<{ post_slug: string; created_at: string }>();
	const list = (results || []).map((row) => ({ postSlug: row.post_slug, createdAt: row.created_at }));
	return c.json({
		code: 200,
		message: 'Closed posts fetched',
		data: { list, total: list.length },
	});
};

/** POST /admin/posts/close —— 请求体 { post_slug } */
export const closePost = async (c: Context<{ Bindings: Bindings }>) => {
	let body: { post_slug?: unknown };
	try {
		body = await c.req.json();
	} catch {
		return c.json({ code: 400, message: 'Invalid request body' }, 400);
	}
	const parsed = parseSlug(body?.post_slug);
	if ('error' in parsed) return c.json({ code: 400, message: parsed.error }, 400);
	const result = await c.env.MOMO_DB.prepare(
		'INSERT OR IGNORE INTO ClosedPost (post_slug, created_at) VALUES (?, ?)'
	)
		.bind(parsed.slug, new Date().toISOString())
		.run();
	return c.json({
		code: 200,
		message: 'Post closed',
		data: { postSlug: parsed.slug, closed: true, changed: (result.meta?.changes || 0) > 0 },
	});
};

/** DELETE /admin/posts/close?post_slug=... */
export const reopenPost = async (c: Context<{ Bindings: Bindings }>) => {
	const parsed = parseSlug(c.req.query('post_slug'));
	if ('error' in parsed) return c.json({ code: 400, message: parsed.error }, 400);
	const result = await c.env.MOMO_DB.prepare('DELETE FROM ClosedPost WHERE post_slug = ?').bind(parsed.slug).run();
	const changed = (result.meta?.changes || 0) > 0;
	return c.json({
		code: 200,
		message: changed ? 'Post reopened' : 'Post is not closed',
		data: { postSlug: parsed.slug, closed: false, changed },
	});
};
