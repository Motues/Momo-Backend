import { describe, it, expect, vi, afterEach } from 'vitest';
import momo, { getCommentCount } from '../src/index.ts';
import { jsonResponse } from './helpers';

const API_URL = 'https://api.example.com';

function stubFetch(handler) {
	const mock = vi.fn(async (url, init) => handler(url, init));
	vi.stubGlobal('fetch', mock);
	return mock;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('getCommentCount —— 评论数查询方法', () => {
	it('window.momo 与 ESM 默认对象都暴露 getCommentCount', () => {
		expect(typeof window.momo.getCommentCount).toBe('function');
		expect(typeof momo.getCommentCount).toBe('function');
		expect(window.momo).toBe(momo);
		expect(momo.getCommentCount).toBe(getCommentCount);
	});

	it('请求 /api/comments/count?post_slug=<encoded> 并返回 data.count', async () => {
		const fetch = stubFetch(async () => jsonResponse({ code: 200, message: 'Comment count fetched', data: { count: 7 } }));
		const count = await getCommentCount({ apiUrl: API_URL, postSlug: '/posts/带中文 slug' });
		expect(count).toBe(7);
		expect(fetch).toHaveBeenCalledWith(
			`${API_URL}/api/comments/count?post_slug=${encodeURIComponent('/posts/带中文 slug')}`
		);
	});

	it('HTTP 非 200 时 reject，并带上状态码', async () => {
		stubFetch(async () => jsonResponse({ code: 500, message: 'err' }, { ok: false, status: 500 }));
		await expect(getCommentCount({ apiUrl: API_URL, postSlug: 'p' })).rejects.toThrow(/HTTP 500/);

		stubFetch(async () => jsonResponse({ code: 200, data: { count: 1 } }, { ok: true, status: 204 }));
		await expect(getCommentCount({ apiUrl: API_URL, postSlug: 'p' })).rejects.toThrow(/HTTP 204/);
	});

	it('data.count 不是数字或响应损坏时 reject', async () => {
		for (const payload of [
			{ code: 200, data: { count: '3' } },
			{ code: 200, data: { count: null } },
			{ code: 200, data: {} },
			{ code: 200 },
		]) {
			stubFetch(async () => jsonResponse(payload));
			await expect(getCommentCount({ apiUrl: API_URL, postSlug: 'p' })).rejects.toThrow(/data\.count is not a number/);
			vi.unstubAllGlobals();
		}
		stubFetch(async () => ({
			ok: true,
			status: 200,
			json: async () => {
				throw new Error('bad json');
			},
		}));
		await expect(getCommentCount({ apiUrl: API_URL, postSlug: 'p' })).rejects.toThrow(/data\.count is not a number/);
	});

	it('apiUrl / postSlug 校验失败时 reject 且不发请求', async () => {
		const fetch = stubFetch(async () => jsonResponse({ code: 200, data: { count: 0 } }));
		for (const options of [
			{},
			{ apiUrl: '', postSlug: 'p' },
			{ apiUrl: '   ', postSlug: 'p' },
			{ apiUrl: API_URL },
			{ apiUrl: API_URL, postSlug: '' },
			{ apiUrl: API_URL, postSlug: '   ' },
			{ apiUrl: 123, postSlug: 'p' },
			{ apiUrl: API_URL, postSlug: null },
		]) {
			await expect(getCommentCount(options)).rejects.toThrow(/getCommentCount:/);
		}
		await expect(getCommentCount()).rejects.toThrow(/apiUrl/);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('网络异常会原样 reject', async () => {
		stubFetch(async () => {
			throw new Error('network down');
		});
		await expect(getCommentCount({ apiUrl: API_URL, postSlug: 'p' })).rejects.toThrow('network down');
	});
});
