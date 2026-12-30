import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/svelte';
import Comments from '../src/comment/Comments.svelte';
import { EMOJI_CACHE_PREFIX } from '../src/emoji/owo';
import { makeComment, jsonResponse, stubAlert, findButton, sha256HexOf, patchHappyDomAnimation } from './helpers';

beforeAll(patchHappyDomAnimation);

const POST_SLUG = '/posts/demo';
const API_URL = 'https://api.example.com';

/** 默认 props */
function renderComments(props = {}) {
	return render(Comments, {
		props: { postSlug: POST_SLUG, apiUrl: API_URL, postTitle: '演示文章', ...props },
	});
}

/** 评论列表接口的响应体 */
function listBody(comments = [], extra = {}) {
	return { data: { comments, pagination: { totalPage: 1 }, ...extra } };
}

/** 主输入表单（DOM 中第一个 form，评论列表里的回复表单在其后） */
const mainForm = (container) => container.querySelector('form');
/** 主内容输入框（第一个 textarea） */
const mainTextarea = (container) => container.querySelector('textarea');
/** 底部「发送」按钮 */
const sendButton = (container) => [...container.querySelectorAll('button[type=submit]')][0];

/** 只填好主表单（不提交） */
async function fillMainForm(container, { author = 'Me', email = 'me@example.com', url = '', content = '你好' } = {}) {
	if (author !== null) await fireEvent.input(container.querySelector('#author'), { target: { value: author } });
	if (email !== null) await fireEvent.input(container.querySelector('#email'), { target: { value: email } });
	if (url) await fireEvent.input(container.querySelector('#url'), { target: { value: url } });
	await fireEvent.input(mainTextarea(container), { target: { value: content } });
}

/** 填好主表单并提交 */
async function submitMainForm(container, options = {}) {
	await fillMainForm(container, options);
	await fireEvent.submit(mainForm(container));
}

/** 记录所有 fetch 调用的替身 */
function fetchMock(handler) {
	const calls = [];
	const mock = vi.fn(async (url, init) => {
		calls.push({ url, init, method: init?.method ?? 'GET' });
		return handler(url, init, calls.length);
	});
	mock.calls = calls;
	vi.stubGlobal('fetch', mock);
	return mock;
}

/**
 * 后台预取走 requestIdleCallback；测试里让它同步执行，避免依赖真实空闲时机。
 * 返回还原函数。
 */
function stubIdleCallback() {
	const hadOwn = Object.prototype.hasOwnProperty.call(window, 'requestIdleCallback');
	const original = window.requestIdleCallback;
	Object.defineProperty(window, 'requestIdleCallback', {
		configurable: true,
		writable: true,
		value: (callback) => {
			callback({ didTimeout: false, timeRemaining: () => 50 });
			return 1;
		},
	});
	return () => {
		if (hadOwn) {
			window.requestIdleCallback = original;
		} else {
			delete window.requestIdleCallback;
		}
	};
}

let restoreIdleCallback;

beforeEach(() => {
	localStorage.clear();
	restoreIdleCallback = stubIdleCallback();
});

afterEach(() => {
	restoreIdleCallback?.();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	cleanup();
});

describe('Comments —— 初始加载', () => {
	it('挂载后立即请求第 1 页，URL 参数完整且 post_slug 被编码', async () => {
		const fetch = fetchMock(async () => jsonResponse(listBody([makeComment()])));
		renderComments({ postSlug: '/posts/中文 slug' });
		await waitFor(() => expect(fetch.calls.length).toBe(1));
		expect(fetch.calls[0].url).toBe(
			`${API_URL}/api/comments?post_slug=${encodeURIComponent('/posts/中文 slug')}&nested=true&page=1&limit=20&sort=oldest`
		);
		expect(fetch.calls[0].method).toBe('GET');
	});

	it('请求返回前显示加载中提示', () => {
		fetchMock(() => new Promise(() => {}));
		const { container } = renderComments();
		expect(container.textContent).toContain('正在加载评论...');
	});

	it('加载成功后显示评论总数与内容', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ author: 'Alice' })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		expect(container.textContent).toContain('Alice');
	});

	it('嵌套回复会被计入总数', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody([
					makeComment({
						id: 1,
						replies: [makeComment({ id: 2, replies: [makeComment({ id: 3 })] })],
					}),
				])
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('3 条评论'));
	});

	it('空列表显示 0 条评论', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
	});

	it('data.comments 缺失时按空列表处理', async () => {
		fetchMock(async () => jsonResponse({ data: {} }));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
	});

	it('响应体没有 data 字段时不抛错', async () => {
		fetchMock(async () => jsonResponse({}));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
	});

	it('列表为空时没有"加载更多"按钮', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(container.textContent).not.toContain('加载更多');
	});

	it('totalPage 大于当前页时显示"加载更多"', async () => {
		fetchMock(async () => jsonResponse({ data: { comments: [makeComment()], pagination: { totalPage: 3 } } }));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('加载更多'));
	});

	it('totalPage 为 0/缺失/字符串时不显示加载更多', async () => {
		for (const pagination of [{ totalPage: 0 }, {}, { totalPage: null }]) {
			fetchMock(async () => jsonResponse({ data: { comments: [makeComment()], pagination } }));
			const { container } = renderComments();
			await waitFor(() => expect(container.textContent).toContain('1 条评论'));
			expect(container.textContent, JSON.stringify(pagination)).not.toContain('加载更多');
			cleanup();
		}
	});
});

describe('Comments —— 入场动画（data-reveal 契约）', () => {
	it('容器被脚本打上 is-reveal-on 闸门，评论块与表单都声明了 data-reveal', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ author: 'Alice' })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('Alice'));

		const root = container.querySelector('.comment-container');
		expect(root).toBeTruthy();
		// 闸门由 src/utils/reveal.ts 加：脚本没跑起来时隐藏态不生效，内容照常可见
		expect(root.classList.contains('is-reveal-on')).toBe(true);
		expect(container.querySelector('[data-reveal="rise"]')).toBeTruthy();
		expect(container.querySelector('[data-aos]')).toBeNull();
	});

	it('不再套 in:fly 包装层（外层飞入 + 内层上浮会叠成两段动画）', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ author: 'Alice' })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('Alice'));

		// 根评论直接是 #comment-<id>，中间不应再有额外的 div
		const item = container.querySelector('#comment-1');
		expect(item).toBeTruthy();
		expect(item.parentElement?.className).toBe('space-y-6');
	});
});

describe('Comments —— 加载失败处理', () => {
	it('HTTP 非 2xx 时显示状态码', async () => {
		fetchMock(async () => jsonResponse({}, { ok: false, status: 500 }));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('加载失败'));
		expect(container.textContent).toContain('HTTP 500');
	});

	it('404 同样进入错误态', async () => {
		fetchMock(async () => jsonResponse({}, { ok: false, status: 404 }));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('HTTP 404'));
	});

	it('fetch 抛错时只显示本地化的网络提示，不混入英文原文', async () => {
		fetchMock(async () => {
			throw new Error('network down');
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('请检查网络连接'));
		expect(container.textContent).not.toContain('network down');
	});

	it('错误态下不再渲染评论列表（状态码与文案同属当前语言）', async () => {
		fetchMock(async () => jsonResponse({}, { ok: false, status: 500 }));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('加载失败'));
		expect(container.textContent).toContain('加载失败 (HTTP 500)');
		expect(container.textContent).not.toContain('条评论');
	});

	it('英文界面下错误提示不出现中文', async () => {
		fetchMock(async () => jsonResponse({}, { ok: false, status: 500 }));
		const { container } = renderComments({ language: 'en' });
		await waitFor(() => expect(container.textContent).toContain('Failed to load (HTTP 500)'));
		expect(container.textContent).not.toContain('加载失败');
	});

	it('加载失败后提交评论成功会重新加载并清除错误态', async () => {
		let fail = true;
		stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			if (fail) throw new Error('network down');
			return jsonResponse(listBody([makeComment()]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('请检查网络连接'));

		fail = false;
		await submitMainForm(container);
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		expect(container.textContent).not.toContain('加载失败');
	});

	it('JSON 解析失败（响应体损坏）时按加载失败处理，不显示英文异常原文', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => ({
				ok: true,
				status: 200,
				json: async () => {
					throw new Error('bad json');
				},
			}))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('加载失败'));
		expect(container.textContent).not.toContain('bad json');
	});
});

describe('Comments —— 加载更多', () => {
	it('点击后请求 page=2 并追加到列表尾部', async () => {
		const fetch = fetchMock(async (url) => {
			const page = new URL(url).searchParams.get('page');
			return jsonResponse({
				data: {
					comments: [makeComment({ id: Number(page), author: `第${page}页` })],
					pagination: { totalPage: 2 },
				},
			});
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));

		await fireEvent.click(findButton(container, '加载更多'));
		await waitFor(() => expect(container.textContent).toContain('2 条评论'));
		expect(fetch.calls.map((c) => new URL(c.url).searchParams.get('page'))).toEqual(['1', '2']);
		expect(container.textContent).toContain('第1页');
		expect(container.textContent).toContain('第2页');
	});

	it('到达最后一页后按钮消失', async () => {
		fetchMock(async (url) => {
			const page = Number(new URL(url).searchParams.get('page'));
			return jsonResponse({ data: { comments: [makeComment({ id: page })], pagination: { totalPage: 2 } } });
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('加载更多'));
		await fireEvent.click(findButton(container, '加载更多'));
		await waitFor(() => expect(container.textContent).toContain('2 条评论'));
		expect(container.textContent).not.toContain('加载更多');
	});

	it('"加载更多"失败：页码不推进，错误态会顶掉整个列表（记录现状）', async () => {
		let calls = 0;
		fetchMock(async () => {
			calls++;
			if (calls === 1) throw new Error('boom-1');
			if (calls === 2) return jsonResponse({ data: { comments: [makeComment()], pagination: { totalPage: 2 } } });
			throw new Error('page2-failed');
		});
		const { container } = renderComments();
		// 首次失败 -> 错误态；随后成功一次恢复列表
		await waitFor(() => expect(container.textContent).toContain('请检查网络连接'));

		cleanup();
		calls = 1;
		const second = renderComments();
		await waitFor(() => expect(second.container.textContent).toContain('1 条评论'));
		await fireEvent.click(findButton(second.container, '加载更多'));
		await waitFor(() => expect(second.container.textContent).toContain('请检查网络连接'));
		// 现状：加载更多失败会把已渲染的列表整体替换成错误提示
		expect(second.container.textContent).not.toContain('条评论');
	});
});

describe('Comments —— 多语言文案', () => {
	it('language="en" 时表单与列表文案为英文', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment()], { pagination: { totalPage: 2 } })));
		const { container } = renderComments({ language: 'en' });
		await waitFor(() => expect(container.textContent).toContain('1 Comments'));
		expect(container.textContent).toContain('Name');
		expect(container.textContent).toContain('Email');
		expect(container.textContent).toContain('Send');
		expect(container.textContent).toContain('Load more');
	});

	it('language="en" 时加载中提示为英文', () => {
		fetchMock(() => new Promise(() => {}));
		const { container } = renderComments({ language: 'en' });
		expect(container.textContent).toContain('Loading comments...');
	});

	it('language="en" 时错误提示为英文', async () => {
		fetchMock(async () => jsonResponse({}, { ok: false, status: 500 }));
		const { container } = renderComments({ language: 'en' });
		await waitFor(() => expect(container.textContent).toContain('Failed to load'));
	});

	it('未知语言回退到中文文案', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments({ language: 'fr' });
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
	});

	it('rerender 切换 language 不会改变 i18n 文案（t 在初始化时固定，见最终报告）', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment()])));
		const { container, rerender } = renderComments({ language: 'zh-cn' });
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await rerender({ language: 'en' });
		// 记录现状：静态文案不会跟着 language 走（日期等模板内直接使用 language 的部分会变）
		expect(container.textContent).toContain('1 条评论');
		expect(container.textContent).toContain('发送');
	});
});

describe('Comments —— 后端下发的展示配置', () => {
	it('placeholder_* 会作为输入框占位符', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody([], {
					placeholder_name: '你的昵称',
					placeholder_email: 'you@example.com',
					placeholder_content: '说点什么',
					placeholder_url: 'https://your.site',
				})
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('#author').placeholder).toBe('你的昵称'));
		expect(container.querySelector('#email').placeholder).toBe('you@example.com');
		expect(mainTextarea(container).placeholder).toBe('说点什么');
		expect(container.querySelector('#url').placeholder).toBe('https://your.site');
	});

	it('placeholder 缺失时回退到默认文案', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('#author').placeholder).toBe('必填'));
		expect(mainTextarea(container).placeholder).toBe('欢迎评论');
	});

	it('blogger_badge_enabled="true"（字符串）时启用博主徽章', async () => {
		fetchMock(async () =>
			jsonResponse(listBody([makeComment({ isBlogger: true })], { blogger_badge_enabled: 'true', blogger_badge_text: '博主' }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('.blogger-badge')).toBeTruthy());
		expect(container.querySelector('.blogger-badge').textContent).toBe('博主');
	});

	it('blogger_badge_enabled 为布尔 true 时不启用（只认字符串，记录现状）', async () => {
		fetchMock(async () =>
			jsonResponse(listBody([makeComment({ isBlogger: true })], { blogger_badge_enabled: true, blogger_badge_text: '博主' }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		expect(container.querySelector('.blogger-badge')).toBeNull();
	});

	it('admin_comment_key_configured="true" 且邮箱哈希命中哈希数组时显示管理员密钥输入框', async () => {
		const hash = await sha256HexOf('admin@example.com');
		fetchMock(async () =>
			jsonResponse(
				listBody([], {
					admin_comment_key_configured: 'true',
					admin_email_hashes: ['deadbeef', hash],
					admin_email_hash: 'deadbeef',
				})
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(container.querySelector('#admin-key')).toBeNull();
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'ADMIN@example.com' } });
		await waitFor(() => expect(container.querySelector('#admin-key')).toBeTruthy());
	});

	it('邮箱不在哈希数组里时不显示密钥输入框', async () => {
		const hash = await sha256HexOf('other@example.com');
		fetchMock(async () =>
			jsonResponse(listBody([], { admin_comment_key_configured: 'true', admin_email_hashes: [hash] }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'admin@example.com' } });
		await new Promise((r) => setTimeout(r, 20));
		expect(container.querySelector('#admin-key')).toBeNull();
	});

	it('admin_email_hashes 缺失时回落到旧的单哈希 admin_email_hash（旧后端兼容）', async () => {
		const hash = await sha256HexOf('admin@example.com');
		fetchMock(async () =>
			jsonResponse(listBody([], { admin_comment_key_configured: 'true', admin_email_hash: hash }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'admin@example.com' } });
		await waitFor(() => expect(container.querySelector('#admin-key')).toBeTruthy());
	});

	it('admin_email_hashes 为空数组时同样回落到旧的单哈希', async () => {
		const hash = await sha256HexOf('admin@example.com');
		fetchMock(async () =>
			jsonResponse(
				listBody([], { admin_comment_key_configured: 'true', admin_email_hashes: [], admin_email_hash: hash })
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'admin@example.com' } });
		await waitFor(() => expect(container.querySelector('#admin-key')).toBeTruthy());
	});

	it('admin_comment_key_configured="false" 时不显示管理员密钥输入框', async () => {
		const hash = await sha256HexOf('admin@example.com');
		fetchMock(async () =>
			jsonResponse(listBody([], { admin_comment_key_configured: 'false', admin_email_hashes: [hash] }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'admin@example.com' } });
		await new Promise((r) => setTimeout(r, 20));
		expect(container.querySelector('#admin-key')).toBeNull();
	});

	it('emoji_enabled="false" 时不渲染表情按钮，也不请求任何表情地址', async () => {
		const fetch = fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], { emoji_enabled: 'false', emoji_cdn_urls: ['https://cdn.example.com/owo.json'] })
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));

		expect(container.querySelector('[data-test="emoji-trigger"]')).toBeNull();
		// 只请求了评论列表：既没有第三方 owo.json，也没有本站 /api/emoji
		expect(fetch.calls.map((c) => c.url)).toEqual([
			`${API_URL}/api/comments?post_slug=${encodeURIComponent(POST_SLUG)}&nested=true&page=1&limit=20&sort=oldest`,
		]);

		// 回复框同样不渲染表情按钮
		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-1')).toBeTruthy());
		expect(container.querySelector('[data-test="emoji-trigger"]')).toBeNull();
	});

	it('emoji_cdn_urls 为空数组时不渲染表情按钮（关闭与空地址等价）', async () => {
		fetchMock(async () => jsonResponse(listBody([], { emoji_enabled: 'true', emoji_cdn_urls: [] })));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(container.querySelector('[data-test="emoji-trigger"]')).toBeNull();
	});

	it('emoji_cdn_urls 缺失时回落到旧的单地址 emoji_cdn_url（旧后端兼容）', async () => {
		const fetch = fetchMock(async () =>
			jsonResponse(listBody([], { emoji_enabled: 'true', emoji_cdn_url: 'https://cdn.example.com/owo.json' }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		expect(container.querySelector('[data-test="emoji-trigger"]')).toBeTruthy();
		// 首屏零第三方请求：旧键同样只在首次打开面板时才拉
		expect(fetch.calls.length).toBe(1);
	});

	it('emoji_enabled 缺失（默认启用）且有地址数组时渲染表情按钮，但首屏不拉取该地址', async () => {
		const fetch = fetchMock(async () =>
			jsonResponse(listBody([], { emoji_cdn_urls: ['https://cdn.example.com/owo.json'] }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		expect(container.querySelector('[data-test="emoji-trigger"]')).toBeTruthy();
		// 首屏零第三方请求：owo.json 只在首次打开面板时才拉
		expect(fetch.calls.length).toBe(1);
		expect(fetch.calls[0].url.startsWith(API_URL)).toBe(true);
	});

	it('emoji_enabled 只认字符串 "false"：布尔 false 视为启用（记录现状）', async () => {
		fetchMock(async () =>
			jsonResponse(listBody([], { emoji_enabled: false, emoji_cdn_urls: ['https://cdn.example.com/owo.json'] }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(container.querySelector('[data-test="emoji-trigger"]')).toBeTruthy();
	});

	it('press=false 时容器与主表单 / 回复框的表情按钮都带 is-press-off', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], { emoji_cdn_urls: ['https://cdn.example.com/owo.json'] })
			)
		);
		const { container } = renderComments({ press: false });
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));

		expect(container.querySelector('.comment-container').classList.contains('is-press-off')).toBe(true);
		expect(container.querySelector('[data-test="emoji-trigger"]').classList.contains('is-press-off')).toBe(true);

		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-1')).toBeTruthy());
		const triggers = [...container.querySelectorAll('[data-test="emoji-trigger"]')];
		expect(triggers.length).toBeGreaterThanOrEqual(2);
		expect(triggers.every((btn) => btn.classList.contains('is-press-off'))).toBe(true);
	});

	it('emoji_cdn_urls 多来源原样传给面板：首屏零请求，打开面板时按顺序并发拉取', async () => {
		const cdnA = 'https://a.example.com/owo.json';
		const cdnB = 'https://b.example.com/owo.json';
		const listUrl = `${API_URL}/api/comments?post_slug=${encodeURIComponent(POST_SLUG)}&nested=true&page=1&limit=20&sort=oldest`;
		const fetch = fetchMock(async (url) => {
			if (url === listUrl) return jsonResponse(listBody([], { emoji_cdn_urls: [cdnA, cdnB] }));
			return jsonResponse({ 标签: { type: 'emoticon', container: [{ icon: 'OωO' }] } });
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="emoji-trigger"]')).toBeTruthy());
		// 首屏只有评论列表那一次请求（文章页零第三方请求）
		expect(fetch.calls.map((c) => c.url)).toEqual([listUrl]);

		await fireEvent.click(container.querySelector('[data-test="emoji-trigger"]'));
		await waitFor(() => expect(fetch.calls.length).toBe(3));
		expect(fetch.calls.slice(1).map((c) => c.url)).toEqual([cdnA, cdnB]);
	});

	it('emoji_cdn_urls 的脏项（非字符串/空白）被丢弃并 trim', async () => {
		const cdnA = 'https://a.example.com/owo.json';
		const listUrl = `${API_URL}/api/comments?post_slug=${encodeURIComponent(POST_SLUG)}&nested=true&page=1&limit=20&sort=oldest`;
		const fetch = fetchMock(async (url) => {
			if (url === listUrl) {
				return jsonResponse(
					listBody([], { emoji_cdn_urls: ['', 7, `  ${cdnA}  `], emoji_cdn_url: 'https://legacy.example.com/owo.json' })
				);
			}
			return jsonResponse({ 标签: { type: 'emoticon', container: [{ icon: 'OωO' }] } });
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="emoji-trigger"]')).toBeTruthy());

		await fireEvent.click(container.querySelector('[data-test="emoji-trigger"]'));
		await waitFor(() => expect(fetch.calls.length).toBe(2));
		expect(fetch.calls[1].url).toBe(cdnA);
	});

	it('emoji_cdn_urls 全是空项时同样回落到旧的单地址', async () => {
		const listUrl = `${API_URL}/api/comments?post_slug=${encodeURIComponent(POST_SLUG)}&nested=true&page=1&limit=20&sort=oldest`;
		const fetch = fetchMock(async (url) => {
			if (url === listUrl) {
				return jsonResponse(
					listBody([], { emoji_cdn_urls: ['', '   '], emoji_cdn_url: 'https://legacy.example.com/owo.json' })
				);
			}
			return jsonResponse({ 标签: { type: 'emoticon', container: [{ icon: 'OωO' }] } });
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="emoji-trigger"]')).toBeTruthy());

		await fireEvent.click(container.querySelector('[data-test="emoji-trigger"]'));
		await waitFor(() => expect(fetch.calls.length).toBe(2));
		expect(fetch.calls[1].url).toBe('https://legacy.example.com/owo.json');
	});

	it('本地已有新鲜缓存时首屏同步水合评论正文里的短代码（打开面板之前，零请求）', async () => {
		const cdn = 'https://cdn.example.com/owo.json';
		const png = 'https://cdn.example.com/emoji/doge.png';
		localStorage.setItem(
			`${EMOJI_CACHE_PREFIX}${JSON.stringify([cdn])}`,
			JSON.stringify({
				savedAt: Date.now(),
				packs: { Bilibili: { type: 'image', container: [{ icon: `<img src="${png}">`, text: 'doge' }] } },
			})
		);
		const fetch = fetchMock(async () =>
			jsonResponse(
				listBody([makeComment({ contentHtml: '<p>看这个 :doge: 表情</p>' })], { emoji_cdn_urls: [cdn] })
			)
		);
		const { container } = renderComments({ postSlug: POST_SLUG });

		await waitFor(() => expect(container.querySelector('img.momo-emoji')).toBeTruthy());
		expect(container.querySelector('img.momo-emoji').getAttribute('src')).toBe(png);
		expect(container.textContent).toContain('看这个');
		// 只有评论列表那一次请求：首屏不拉 owo.json、不拉本站表情接口
		expect(fetch.calls.length).toBe(1);
	});

	it('缓存过期时不再等面板：空闲时段自动预取 owo.json 并水合', async () => {
		const cdn = 'https://cdn.example.com/owo.json';
		const png = 'https://cdn.example.com/a.png';
		localStorage.setItem(
			`${EMOJI_CACHE_PREFIX}${JSON.stringify([cdn])}`,
			JSON.stringify({
				savedAt: Date.now() - 8 * 24 * 60 * 60 * 1000,
				packs: { Bilibili: { type: 'image', container: [{ icon: `<img src="${png}">`, text: 'doge' }] } },
			})
		);
		const fetch = fetchMock(async (url) => {
			if (url === cdn) {
				return jsonResponse({
					Bilibili: { type: 'image', container: [{ icon: `<img src="${png}">`, text: 'doge' }] },
				});
			}
			return jsonResponse(
				listBody([makeComment({ contentHtml: '<p>看这个 :doge: 表情</p>' })], { emoji_cdn_urls: [cdn] })
			);
		});
		const { container } = renderComments();

		// 预取完成后自动把短代码升级成表情，全程没有打开过表情面板
		await waitFor(() => expect(container.querySelector('img.momo-emoji')).toBeTruthy());
		expect(container.querySelector('img.momo-emoji').getAttribute('src')).toBe(png);
		expect(fetch.calls.map((call) => call.url)).toEqual([
			`${API_URL}/api/comments?post_slug=${encodeURIComponent(POST_SLUG)}&nested=true&page=1&limit=20&sort=oldest`,
			cdn,
		]);

		// 之后打开面板复用同一份缓存，不会重复请求 owo.json
		await fireEvent.click(container.querySelector('[data-test="emoji-trigger"]'));
		await waitFor(() => expect(document.querySelector('[data-test="emoji-item"]')).toBeTruthy());
		expect(fetch.calls.length).toBe(2);
	});

	it('正文没有 :name: 短代码时不预取 owo.json（纯阅读页仍是零第三方请求）', async () => {
		const cdn = 'https://cdn.example.com/owo.json';
		const fetch = fetchMock(async () =>
			jsonResponse(listBody([makeComment({ contentHtml: '<p>普通评论，没有表情</p>' })], { emoji_cdn_urls: [cdn] }))
		);
		const { container } = renderComments();

		await waitFor(() => expect(container.textContent).toContain('普通评论，没有表情'));
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(fetch.calls.length).toBe(1);
	});

	it('缓存到点（6 小时）且正文有短代码：首屏水合后自动后台校验，换了图也能更新', async () => {
		const cdn = 'https://cdn.example.com/owo.json';
		const oldPng = 'https://cdn.example.com/emoji/old-doge.png';
		const newPng = 'https://cdn.example.com/emoji/new-doge.png';
		const listUrl = `${API_URL}/api/comments?post_slug=${encodeURIComponent(POST_SLUG)}&nested=true&page=1&limit=20&sort=oldest`;
		localStorage.setItem(
			`${EMOJI_CACHE_PREFIX}${JSON.stringify([cdn])}`,
			JSON.stringify({
				savedAt: Date.now() - 60 * 60 * 1000,
				revalidatedAt: Date.now() - 7 * 60 * 60 * 1000,
				packs: { Bilibili: { type: 'image', container: [{ icon: `<img src="${oldPng}">`, text: 'doge' }] } },
			})
		);
		const fetch = fetchMock(async (url) => {
			if (url === cdn) {
				return jsonResponse({
					Bilibili: { type: 'image', container: [{ icon: `<img src="${newPng}">`, text: 'doge' }] },
				});
			}
			return jsonResponse(
				listBody([makeComment({ contentHtml: '<p>看这个 :doge: 表情</p>' })], { emoji_cdn_urls: [cdn] })
			);
		});
		const { container } = renderComments();

		// 先用缓存水合，再被后台校验的结果替换成新图（图片刷新见 emoji/render.ts）
		await waitFor(() => expect(container.querySelector('img.momo-emoji')?.getAttribute('src')).toBe(newPng));
		expect(fetch.calls.map((call) => call.url)).toEqual([listUrl, cdn]);
		expect(fetch.calls[1].init.cache).toBe('no-cache');
	});

	it('缓存刚校验过时不为正文再拉一次（零第三方请求）', async () => {
		const cdn = 'https://cdn.example.com/owo.json';
		const png = 'https://cdn.example.com/emoji/doge.png';
		localStorage.setItem(
			`${EMOJI_CACHE_PREFIX}${JSON.stringify([cdn])}`,
			JSON.stringify({
				savedAt: Date.now() - 60 * 60 * 1000,
				revalidatedAt: Date.now() - 60 * 1000,
				packs: { Bilibili: { type: 'image', container: [{ icon: `<img src="${png}">`, text: 'doge' }] } },
			})
		);
		const fetch = fetchMock(async () =>
			jsonResponse(listBody([makeComment({ contentHtml: '<p>看这个 :doge: 表情</p>' })], { emoji_cdn_urls: [cdn] }))
		);
		const { container } = renderComments();

		await waitFor(() => expect(container.querySelector('img.momo-emoji')).toBeTruthy());
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(fetch.calls.length).toBe(1);
	});
});

describe('Comments —— 提交评论', () => {
	it('POST 请求体字段完整且为 snake_case', async () => {
		stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await submitMainForm(container, { author: 'Me', email: 'me@example.com', url: 'https://me.example.com', content: '你好' });
		await waitFor(() => expect(fetch.calls.some((c) => c.method === 'POST')));

		const post = fetch.calls.find((c) => c.method === 'POST');
		expect(post.url).toBe(`${API_URL}/api/comments`);
		expect(post.init.headers['Content-Type']).toBe('application/json');
		const body = JSON.parse(post.init.body);
		expect(body).toEqual({
			post_slug: POST_SLUG,
			author: 'Me',
			email: 'me@example.com',
			url: 'https://me.example.com',
			content: '你好',
			parent_id: null,
			post_url: window.location.href,
			post_title: '演示文章',
		});
	});

	it('未填 URL 时 url 为 null', async () => {
		stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container, { url: '' });
		await waitFor(() => expect(fetch.calls.some((c) => c.method === 'POST')));
		const body = JSON.parse(fetch.calls.find((c) => c.method === 'POST').init.body);
		expect(body.url).toBeNull();
	});

	it('提交成功后清空输入框并清除草稿、保存用户信息', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container);
		await waitFor(() => expect(alertSpy).toHaveBeenCalled());

		expect(mainTextarea(container).value).toBe('');
		expect(localStorage.getItem('momo_comment_draft')).toBeNull();
		expect(JSON.parse(localStorage.getItem('momo_comment_user_info'))).toEqual({
			author: 'Me',
			email: 'me@example.com',
			url: '',
		});
	});

	it('提交成功后使用后端返回的 message 弹提示', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: '评论已提交' });
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container);
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('评论已提交'));
	});

	it('后端提示需要邮箱认证时拼接提醒文案', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'Verification email sent' });
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container);
		await waitFor(() => expect(alertSpy).toHaveBeenCalled());
		expect(alertSpy.mock.calls[0][0]).toBe('提交成功 邮箱需要认证，请查收验证邮件');
	});

	it('缺少昵称/邮箱/内容时只在内容区下方展示一条内联错误、不发请求、聚焦第一个非法字段', async () => {
		const fetch = fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await fireEvent.submit(mainForm(container));
		// 多个必填项同时为空：只在内容输入区下方保留一条提示，文案取 author（第一个非法字段）
		const alerts = [...mainForm(container).querySelectorAll('[role="alert"]')];
		expect(alerts.map((el) => el.textContent.trim())).toEqual(['请填写昵称']);
		expect(container.querySelector('#comment-form-error')?.getAttribute('role')).toBe('alert');
		// 昵称/邮箱/网址输入框不再各自渲染 <p>，只保留红边框与 aria-invalid
		expect(container.querySelector('#author-error')).toBeNull();
		expect(container.querySelector('#email-error')).toBeNull();
		expect(container.querySelector('#url-error')).toBeNull();
		expect(container.querySelector('#author').getAttribute('aria-invalid')).toBe('true');
		expect(container.querySelector('#author').className).toContain('border-red-500');
		expect(container.querySelector('#author').getAttribute('aria-describedby')).toBe('comment-form-error');
		expect(container.querySelector('#email').getAttribute('aria-describedby')).toBe('comment-form-error');
		expect(container.querySelector('textarea').getAttribute('aria-describedby')).toBe('comment-form-error');
		expect(document.activeElement).toBe(container.querySelector('#author'));
		expect(fetch.calls.some((c) => c.method === 'POST')).toBe(false);
	});

	it('内容超过限制时（绕过按钮禁用直接提交）不发请求并展示内联错误', async () => {
		const fetch = fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await submitMainForm(container, { content: 'x'.repeat(2001) });
		const contentError = container.querySelector('#comment-form-error');
		expect(contentError?.textContent.trim()).toBe('评论内容超出限制：不超过2000字或1000单词');
		expect(contentError?.getAttribute('role')).toBe('alert');
		expect(container.querySelector('textarea').className).toContain('border-red-500');
		expect(container.querySelector('textarea').getAttribute('aria-describedby')).toBe('comment-form-error');
		expect(fetch.calls.some((c) => c.method === 'POST')).toBe(false);
	});

	it('内容超过限制时发送按钮禁用，超限提示实时显示在内容区下方', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(mainTextarea(container), { target: { value: 'x'.repeat(2001) } });
		expect(sendButton(container).disabled).toBe(true);
		// 唯一提示放在内容区下方，输入过程中即可看到（不再有字段级/重复提示）
		const liveError = container.querySelector('#comment-form-error');
		expect(liveError?.textContent.trim()).toBe('评论内容超出限制：不超过2000字或1000单词');
		expect(liveError?.getAttribute('role')).toBe('alert');
		expect(container.querySelector('textarea').className).toContain('border-red-500');
		await fireEvent.blur(mainTextarea(container));
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe(
			'评论内容超出限制：不超过2000字或1000单词'
		);
		// 回到限制内后提示消失
		await fireEvent.input(mainTextarea(container), { target: { value: 'ok' } });
		expect(container.querySelector('#comment-form-error')).toBeNull();
	});

	it('提交失败时保留已输入内容并提示后端消息', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 500, message: '服务器错误' }, { ok: false, status: 500 });
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container, { content: '别丢了我' });
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('服务器错误'));
		expect(mainTextarea(container).value).toBe('别丢了我');
	});

	it('HTTP 200 但 code 非 200 时视为失败', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 1001, message: '参数错误' });
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container, { content: '内容保留' });
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('参数错误'));
		expect(mainTextarea(container).value).toBe('内容保留');
	});

	it('响应体不是 JSON 时按 HTTP 状态判断为成功', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') {
				return {
					ok: true,
					status: 200,
					json: async () => {
						throw new Error('bad json');
					},
				};
			}
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container);
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('提交成功'));
		expect(mainTextarea(container).value).toBe('');
	});

	it('提交期间再次提交不会重复发送（submitting 保护）', async () => {
		stubAlert();
		let resolvePost;
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') {
				return new Promise((resolve) => {
					resolvePost = () => resolve(jsonResponse({ code: 200, message: 'ok' }));
				});
			}
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container);
		expect(sendButton(container).disabled).toBe(true);
		await fireEvent.submit(mainForm(container));
		expect(fetch.calls.filter((c) => c.method === 'POST').length).toBe(1);
		resolvePost();
	});

	it('提交请求抛错（网络异常）时提示提交失败', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') throw new Error('network down');
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container);
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('提交失败，请稍后再试'));
	});

	it('提交成功后重新拉取第 1 页', async () => {
		stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment()]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await submitMainForm(container);
		await waitFor(() => expect(fetch.calls.filter((c) => c.method === 'GET').length).toBe(2));
		expect(new URL(fetch.calls.at(-1).url).searchParams.get('page')).toBe('1');
	});

	it('提交后的刷新是静默的：不切回「正在加载评论...」，只更新列表', async () => {
		stubAlert();
		let resolveRefresh;
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			if (fetch.calls.filter((c) => c.method === 'GET').length > 1) {
				// 挂住刷新请求，好在刷新窗口内检查 DOM
				return new Promise((resolve) => {
					resolveRefresh = () => resolve(jsonResponse(listBody([makeComment()])));
				});
			}
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await submitMainForm(container);
		await waitFor(() => expect(resolveRefresh).toBeTruthy());
		// 静默刷新：期间不能出现整块加载态
		expect(container.textContent).not.toContain('正在加载评论...');

		resolveRefresh();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
	});

	it('提交后的静默刷新失败时保留已渲染的列表，不顶成错误提示', async () => {
		stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			if (fetch.calls.filter((c) => c.method === 'GET').length > 1) {
				return jsonResponse({}, { ok: false, status: 500 });
			}
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await submitMainForm(container);
		await waitFor(() => expect(fetch.calls.filter((c) => c.method === 'GET').length).toBe(2));
		expect(container.textContent).toContain('0 条评论');
		expect(container.textContent).not.toContain('加载失败');
	});
});

describe('Comments —— 人机验证（SilentVerify 集成）', () => {
	const challengeDisabled = async (url) => {
		if (url.includes('/api/verify/challenge')) return jsonResponse({ data: { enabled: false } });
		return jsonResponse(listBody([], { verify_enabled: 'true', verify_honeypot: 'hp_field' }));
	};

	it('verify_enabled="true" 时渲染验证框与蜜罐字段', async () => {
		fetchMock(challengeDisabled);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('.verify-box')).toBeTruthy());
		await waitFor(() => expect(container.querySelector('input.verify-honeypot')).toBeTruthy());
		expect(container.querySelector('input.verify-honeypot').getAttribute('name')).toBe('hp_field');
	});

	it('verify_enabled="false" 时不渲染验证框', async () => {
		fetchMock(async () => jsonResponse(listBody([], { verify_enabled: 'false' })));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(container.querySelector('.verify-box')).toBeNull();
	});

	it('verify_enabled 为布尔 true 时同样启用（Boolean 走 parseBool）', async () => {
		fetchMock(async (url) =>
			url.includes('/api/verify/challenge')
				? jsonResponse({ data: { enabled: false } })
				: jsonResponse(listBody([], { verify_enabled: true }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('.verify-box')).toBeTruthy());
	});

	it('验证挑战返回 enabled:false 时视为放行，填好必填项后发送按钮可用（票据 ""）', async () => {
		fetchMock(challengeDisabled);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('.verify-box')).toBeTruthy());
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		// SilentVerify 通过 onTicket('') 表示「后端已关闭验证，放行」，
		// 因此按钮的禁用条件必须区分 null（未验证）与 ''（放行）
		await fillMainForm(container);
		await waitFor(() => expect(sendButton(container).disabled).toBe(false));
	});

	it('未填昵称 / 邮箱 / 内容时发送按钮禁用', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(sendButton(container).disabled).toBe(true);

		await fireEvent.input(container.querySelector('#author'), { target: { value: 'Me' } });
		expect(sendButton(container).disabled).toBe(true);

		await fireEvent.input(container.querySelector('#email'), { target: { value: 'me@example.com' } });
		expect(sendButton(container).disabled).toBe(true);

		await fireEvent.input(mainTextarea(container), { target: { value: '你好' } });
		expect(sendButton(container).disabled).toBe(false);
	});

	it('verify_enabled="true" 且尚未拿到票据时，填好必填项按钮仍禁用', async () => {
		// 挑战接口一直挂着 → SilentVerify 不会回调 ticket（保持 null），此时不允许提交
		fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return new Promise(() => {});
			return jsonResponse(listBody([], { verify_enabled: 'true' }));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fillMainForm(container);
		await waitFor(() => expect(container.querySelector('.verify-box')).toBeTruthy());
		expect(sendButton(container).disabled).toBe(true);
	});

	it('拿到票据后发送按钮可用，且提交时携带 verify_ticket', async () => {
		const alertSpy = stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (url.includes('/api/verify/challenge')) {
				// 协议 v2：挑战参数在 data.pow 里。d=1 时 target 为 u64 上界，
				// nonce=0 必然满足，因此这里能在不真正挖矿的前提下走通完整解题链路。
				return jsonResponse({
					data: {
						enabled: true,
						version: 2,
						prefix: 'pfx',
						sig: 'sig',
						pow: { algo: 'hashwx', c: '00'.repeat(32), d: 1, n: 65536, count: 1 },
					},
				});
			}
			if (url.includes('/api/verify/solution')) return jsonResponse({ data: { ticket: 'TICKET-1' } });
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([], { verify_enabled: 'true' }));
		});
		const { container } = renderComments();
		await waitFor(() => expect(fetch.calls.some((c) => c.url.includes('/api/verify/solution'))), { timeout: 3000 });
		await waitFor(() => expect(container.textContent).toContain('验证成功'), { timeout: 3000 });

		// 提交体必须是 v2 的 nonces 数组
		const solution = fetch.calls.find((c) => c.url.includes('/api/verify/solution'));
		const solutionBody = JSON.parse(solution.init.body);
		expect(Array.isArray(solutionBody.nonces)).toBe(true);
		expect(solutionBody.nonces).toHaveLength(1);
		expect(solutionBody.nonce).toBeUndefined();

		// 有票据 + 必填项齐全，发送按钮才应可用
		await fillMainForm(container, { content: '内容' });
		expect(sendButton(container).disabled).toBe(false);

		await fireEvent.submit(mainForm(container));
		await waitFor(() => expect(fetch.calls.some((c) => c.method === 'POST' && c.url.endsWith('/api/comments'))));
		const post = fetch.calls.find((c) => c.method === 'POST' && c.url.endsWith('/api/comments'));
		expect(JSON.parse(post.init.body).verify_ticket).toBe('TICKET-1');
		await waitFor(() => expect(alertSpy).toHaveBeenCalled());
	}, 15000);

	it('403 VERIFY_REQUIRED 时提示重试、保留内容且不重新加载列表', async () => {
		const alertSpy = stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') {
				return jsonResponse({ reason: 'VERIFY_REQUIRED' }, { ok: false, status: 403 });
			}
			return jsonResponse(listBody([]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await submitMainForm(container, { content: '保留我' });
		await waitFor(() => expect(alertSpy).toHaveBeenCalled());
		expect(alertSpy.mock.calls[0][0]).toBe('验证失败，点击重试');
		expect(mainTextarea(container).value).toBe('保留我');
		expect(fetch.calls.filter((c) => c.method === 'GET').length).toBe(1);
	});

	it('403 VERIFY_REQUIRED 且验证框存在时会重新发起挑战', async () => {
		stubAlert();
		let challenges = 0;
		fetchMock(async (url, init) => {
			if (url.includes('/api/verify/challenge')) {
				challenges++;
				return jsonResponse({ data: { enabled: false } });
			}
			if (init?.method === 'POST') return jsonResponse({ code: 'VERIFY_REQUIRED' }, { ok: false, status: 403 });
			return jsonResponse(listBody([], { verify_enabled: 'true' }));
		});
		const { container } = renderComments();
		await waitFor(() => expect(challenges).toBe(1));
		await submitMainForm(container);
		await waitFor(() => expect(challenges).toBe(2));
	}, 15000);
});

describe('Comments —— 本地存储', () => {
	it('从 localStorage 恢复用户信息与草稿', async () => {
		localStorage.setItem(
			'momo_comment_user_info',
			JSON.stringify({ author: 'Stored', email: 's@example.com', url: 'https://s.example.com' })
		);
		localStorage.setItem('momo_comment_draft', '未完成的草稿');
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		expect(container.querySelector('#author').value).toBe('Stored');
		expect(container.querySelector('#email').value).toBe('s@example.com');
		expect(container.querySelector('#url').value).toBe('https://s.example.com');
		expect(mainTextarea(container).value).toBe('未完成的草稿');
	});

	it('用户信息 JSON 损坏时忽略并告警，不抛错', async () => {
		localStorage.setItem('momo_comment_user_info', '{不是 JSON');
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(container.querySelector('#author').value).toBe('');
		expect(warn.mock.calls.map((c) => c[0])).toContain('Failed to load user info from localStorage:');
	});

	it('用户信息字段缺失时按空串处理', async () => {
		localStorage.setItem('momo_comment_user_info', JSON.stringify({ author: 'OnlyName' }));
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(container.querySelector('#author').value).toBe('OnlyName');
		expect(container.querySelector('#email').value).toBe('');
	});

	it('localStorage 写入被禁用（隐私模式）时不中断，提交仍能清空输入框', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		stubAlert();
		// 注意：happy-dom 的 localStorage 是代理对象，方法并不来自 Storage.prototype，
		// 因此必须在实例上打桩（打 Storage.prototype 不会生效）
		const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
			throw new Error('storage denied');
		});
		try {
			fetchMock(async (url, init) => {
				if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
				return jsonResponse(listBody([]));
			});
			const { container } = renderComments();
			await waitFor(() => expect(container.textContent).toContain('0 条评论'));
			await submitMainForm(container, { content: '要清空的内容' });
			await waitFor(() => expect(container.querySelector('textarea').value).toBe(''));
			expect(warn.mock.calls.map((c) => c[0])).toContain('Failed to persist comment draft:');
			expect(warn.mock.calls.map((c) => c[0])).toContain('Failed to save user info to localStorage:');
		} finally {
			spy.mockRestore();
		}
	});
});

describe('Comments —— 预览', () => {
	it('空内容时预览按钮禁用', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(findButton(container, '预览').disabled).toBe(true);
	});

	it('点击预览渲染 Markdown 并清理 HTML', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(mainTextarea(container), { target: { value: '# 标题\n\n<script>bad()</script>' } });
		await fireEvent.click(findButton(container, '预览'));
		expect(container.querySelector('.comment-preview h1')?.textContent).toBe('标题');
		expect(container.querySelector('.comment-preview script')).toBeNull();
		expect(findButton(container, '编辑')).toBeTruthy();
	});

	it('预览时显示 Markdown 未闭合告警', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(mainTextarea(container), { target: { value: '```\n未闭合' } });
		await fireEvent.click(findButton(container, '预览'));
		expect(container.textContent).toContain('代码块标记 ``` 未闭合');
	});

	it('切回编辑模式后内容保留', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		await fireEvent.input(mainTextarea(container), { target: { value: '内容' } });
		await fireEvent.click(findButton(container, '预览'));
		await fireEvent.click(findButton(container, '编辑'));
		expect(mainTextarea(container).value).toBe('内容');
	});
});

describe('Comments —— 回复评论', () => {
	it('点击某条评论的回复按钮后出现回复表单，并预填用户信息', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ id: 5 })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));

		await fireEvent.input(container.querySelector('#author'), { target: { value: 'Me' } });
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'me@example.com' } });
		await fireEvent.input(container.querySelector('#url'), { target: { value: 'https://me.example.com' } });

		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-5')).toBeTruthy());
		expect(container.querySelector('#reply-author-5').value).toBe('Me');
		expect(container.querySelector('#reply-email-5').value).toBe('me@example.com');
		expect(container.querySelector('#reply-url-5').value).toBe('https://me.example.com');
	});

	it('提交回复时 parent_id 为目标评论 id', async () => {
		stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment({ id: 5 })]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('form:nth-of-type(2)') ?? container.querySelector('#reply-author-5')).toBeTruthy());

		await fireEvent.input(container.querySelector('#reply-author-5'), { target: { value: 'Replyer' } });
		await fireEvent.input(container.querySelector('#reply-email-5'), { target: { value: 'r@example.com' } });
		const replyTextarea = [...container.querySelectorAll('textarea')].at(-1);
		await fireEvent.input(replyTextarea, { target: { value: '回复内容' } });
		await fireEvent.click([...container.querySelectorAll('button[type=submit]')].at(-1));

		await waitFor(() => expect(fetch.calls.some((c) => c.method === 'POST')).toBe(true));
		const body = JSON.parse(fetch.calls.find((c) => c.method === 'POST').init.body);
		expect(body.parent_id).toBe(5);
		expect(body.content).toBe('回复内容');
		expect(body.author).toBe('Replyer');
	});

	it('回复提交成功后关闭回复表单', async () => {
		stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment({ id: 5 })]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-5')).toBeTruthy());
		await fireEvent.input(container.querySelector('#reply-author-5'), { target: { value: 'R' } });
		await fireEvent.input(container.querySelector('#reply-email-5'), { target: { value: 'r@example.com' } });
		await fireEvent.input([...container.querySelectorAll('textarea')].at(-1), { target: { value: 'hi' } });
		await fireEvent.click([...container.querySelectorAll('button[type=submit]')].at(-1));
		await waitFor(() => expect(container.querySelector('#reply-author-5')).toBeNull());
	});

	it('点击取消关闭回复表单', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ id: 5 })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-5')).toBeTruthy());
		await fireEvent.click(findButton(container, '取消'));
		await waitFor(() => expect(container.querySelector('#reply-author-5')).toBeNull());
	});

	it('回复表单里修改昵称会同步回主表单并写入 localStorage', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ id: 5 })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-5')).toBeTruthy());
		await fireEvent.input(container.querySelector('#reply-author-5'), { target: { value: '同步过来的昵称' } });
		await waitFor(() => expect(container.querySelector('#author').value).toBe('同步过来的昵称'));
		await waitFor(() =>
			expect(JSON.parse(localStorage.getItem('momo_comment_user_info')).author).toBe('同步过来的昵称')
		);
	});

	it('localStorage 删除被禁用时不中断提交（清空草稿的兜底）', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const alertSpy = stubAlert();
		const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
			throw new Error('remove denied');
		});
		try {
			fetchMock(async (url, init) => {
				if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
				return jsonResponse(listBody([]));
			});
			const { container } = renderComments();
			await waitFor(() => expect(container.textContent).toContain('0 条评论'));
			await submitMainForm(container, { content: '要清空的内容' });
			await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('ok'));
			expect(warn.mock.calls.map((c) => c[0])).toContain('Failed to clear draft from localStorage:');
			expect(container.querySelector('textarea').value).toBe('');
		} finally {
			spy.mockRestore();
		}
	});
});

describe('Comments —— 评论项的子事件透传', () => {
	it('评论项内部的回复表单提交同样会带上 parent_id', async () => {
		stubAlert();
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment({ id: 1 })]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-1')).toBeTruthy());
		expect(container.querySelector('#reply-author-1')).toBeTruthy();
		const replyTextarea = [...container.querySelectorAll('textarea')].at(-1);
		await fireEvent.input(container.querySelector('#reply-author-1'), { target: { value: 'A' } });
		await fireEvent.input(container.querySelector('#reply-email-1'), { target: { value: 'a@example.com' } });
		await fireEvent.input(replyTextarea, { target: { value: 'hello' } });
		await fireEvent.click([...container.querySelectorAll('button[type=submit]')].at(-1));
		await waitFor(() => expect(fetch.calls.some((c) => c.method === 'POST')).toBe(true));
		expect(JSON.parse(fetch.calls.find((c) => c.method === 'POST').init.body).parent_id).toBe(1);
	});
});

describe('Comments —— 表单内联校验', () => {
	it('主表单带 novalidate（接管浏览器原生气泡）且保留 email/url 输入类型', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));
		expect(mainForm(container).hasAttribute('novalidate')).toBe(true);
		expect(container.querySelector('#email').getAttribute('type')).toBe('email');
		expect(container.querySelector('#url').getAttribute('type')).toBe('url');
	});

	it('blur 只校验当前字段，input 立刻清掉该字段错误', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		const author = container.querySelector('#author');
		await fireEvent.blur(author);
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe('请填写昵称');
		expect(container.querySelector('#author-error')).toBeNull();
		expect(container.querySelector('#email-error')).toBeNull();
		expect(author.getAttribute('aria-invalid')).toBe('true');
		expect(author.className).toContain('border-red-500');

		await fireEvent.input(author, { target: { value: 'Me' } });
		expect(container.querySelector('#comment-form-error')).toBeNull();
		expect(author.getAttribute('aria-invalid')).toBeNull();
		expect(author.className).not.toContain('border-red-500');
	});

	it('邮箱格式非法：阻断提交、内联报错并聚焦邮箱', async () => {
		const fetch = fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await submitMainForm(container, { email: 'not-an-email' });
		const error = container.querySelector('#comment-form-error');
		expect(error?.textContent.trim()).toBe('邮箱格式不正确');
		expect(error?.getAttribute('role')).toBe('alert');
		expect(container.querySelector('#email-error')).toBeNull();
		expect(container.querySelector('#email').getAttribute('aria-describedby')).toBe('comment-form-error');
		expect(container.querySelector('#email').className).toContain('border-red-500');
		expect(document.activeElement).toBe(container.querySelector('#email'));
		expect(fetch.calls.some((c) => c.method === 'POST')).toBe(false);
	});

	it('昵称 / 邮箱 / 网址过长分别给出对应内联错误（统一渲染在内容区下方）', async () => {
		for (const { field, value, message } of [
			{ field: '#author', value: '名'.repeat(101), message: '昵称过长（最多 100 个字符）' },
			{
				field: '#email',
				value: `${'a'.repeat(250)}@example.com`,
				message: '邮箱过长（最多 254 个字符）',
			},
			{
				field: '#url',
				// 填 valid 的 https 前缀保证只命中「过长」而不是「格式错误」
				value: `https://${'a'.repeat(500)}.com`,
				message: '网址过长（最多 500 个字符）',
			},
		]) {
			const fetch = fetchMock(async () => jsonResponse(listBody([])));
			const { container } = renderComments();
			await waitFor(() => expect(container.textContent).toContain('0 条评论'));
			// 其余字段填合法值，确保只有目标字段报错、聚焦也落在它身上
			await fillMainForm(container);
			await fireEvent.input(container.querySelector(field), { target: { value } });
			await fireEvent.submit(mainForm(container));
			expect(container.querySelector('#comment-form-error')?.textContent.trim(), field).toBe(message);
			// 三个文本输入不再各自渲染错误 <p>，只保留红边框
			expect(container.querySelector(`${field}-error`), field).toBeNull();
			expect(container.querySelector(field).className, field).toContain('border-red-500');
			expect(container.querySelector(field).getAttribute('aria-describedby'), field).toBe(
				'comment-form-error'
			);
			expect(document.activeElement, field).toBe(container.querySelector(field));
			expect(fetch.calls.some((c) => c.method === 'POST'), field).toBe(false);
			cleanup();
		}
	});

	it('多字段同时非法时只展示 author → email → url → content 中第一个错误文案', async () => {
		const fetch = fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		// author 合法、email 与 url 同时非法 → 取 email
		await fillMainForm(container, { email: 'not-an-email', url: 'example.com', content: '你好' });
		await fireEvent.submit(mainForm(container));
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe('邮箱格式不正确');
		expect(container.querySelector('#email').className).toContain('border-red-500');
		expect(container.querySelector('#url').className).toContain('border-red-500');

		// 让 author 也非法 → 取 author（优先级最高）
		await fireEvent.input(container.querySelector('#author'), { target: { value: '名'.repeat(101) } });
		await fireEvent.submit(mainForm(container));
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe(
			'昵称过长（最多 100 个字符）'
		);

		// author / email / url 都合法、content 为空 → 取 content（只提示这一条）
		await fillMainForm(container, { url: 'https://example.com' });
		await fireEvent.input(mainTextarea(container), { target: { value: '   ' } });
		await fireEvent.submit(mainForm(container));
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe(
			'请填写评论内容'
		);
		expect(fetch.calls.some((c) => c.method === 'POST')).toBe(false);
	});

	it('网址格式非法时提示需以 http(s):// 开头（不自动补协议）', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await submitMainForm(container, { url: 'example.com' });
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe(
			'网址格式不正确，需以 http:// 或 https:// 开头且不含空格'
		);
		expect(container.querySelector('#url-error')).toBeNull();
		expect(container.querySelector('#url').className).toContain('border-red-500');
	});

	it('英文界面下内联错误为英文', async () => {
		fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments({ language: 'en' });
		await waitFor(() => expect(container.textContent).toContain('0 Comments'));
		await submitMainForm(container, { author: '', email: 'bad', url: 'bad', content: '' });
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe(
			'Please enter your name'
		);
		await fireEvent.input(container.querySelector('#author'), { target: { value: 'Me' } });
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'bad' } });
		await fireEvent.input(mainTextarea(container), { target: { value: 'hi' } });
		await fireEvent.submit(mainForm(container));
		expect(container.querySelector('#comment-form-error')?.textContent.trim()).toBe('Invalid email address');
	});

	it('提交 payload 与 localStorage 都使用 trim 后的值', async () => {
		const fetch = fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([]));
		});
		stubAlert();
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		await fillMainForm(container, {
			author: '  Me  ',
			email: '  me@example.com  ',
			url: '  https://me.example.com  ',
			content: '  你好  ',
		});
		await fireEvent.submit(mainForm(container));
		await waitFor(() => expect(fetch.calls.some((c) => c.method === 'POST')).toBe(true));

		const body = JSON.parse(fetch.calls.find((c) => c.method === 'POST').init.body);
		expect(body).toMatchObject({
			author: 'Me',
			email: 'me@example.com',
			url: 'https://me.example.com',
			content: '你好',
		});
		await waitFor(() =>
			expect(JSON.parse(localStorage.getItem('momo_comment_user_info'))).toEqual({
				author: 'Me',
				email: 'me@example.com',
				url: 'https://me.example.com',
			})
		);
	});
});

describe('Comments —— 排序', () => {
	it('默认按 oldest 请求；开关未开启时不渲染排序器', async () => {
		const fetch = fetchMock(async () => jsonResponse(listBody([])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('0 条评论'));

		expect(new URL(fetch.calls[0].url).searchParams.get('sort')).toBe('oldest');
		expect(fetch.calls.length).toBe(1);
		expect(container.querySelector('[data-test="comment-sort"]')).toBeNull();
	});

	it('comment_sort_switchable="true" 时在计数行右侧渲染「最新 | 最早」文字切换', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], { comment_sort_order: 'oldest', comment_sort_switchable: 'true' })
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comment-sort"]')).toBeTruthy());

		const group = container.querySelector('[data-test="comment-sort"]');
		expect(group.getAttribute('role')).toBe('group');
		expect(group.getAttribute('aria-label')).toBe('排序');

		const newest = container.querySelector('[data-test="comment-sort-newest"]');
		const oldest = container.querySelector('[data-test="comment-sort-oldest"]');
		// 顺序必须是「最新 | 最早」（最新在左）
		expect([...group.querySelectorAll('button')].map((b) => b.dataset.test)).toEqual([
			'comment-sort-newest',
			'comment-sort-oldest',
		]);
		expect(newest.textContent.trim()).toBe('最新');
		expect(oldest.textContent.trim()).toBe('最早');
		const separator = [...group.children].find((el) => el.tagName === 'SPAN');
		expect(separator.getAttribute('aria-hidden')).toBe('true');
		expect(separator.textContent.trim()).toBe('|');
		expect(separator.className).toContain('text-[var(--button-border-color)]');

		// 默认 oldest：最早按钮选中（link 色 + 加粗），最新按钮灰色
		expect(newest.getAttribute('aria-pressed')).toBe('false');
		expect(oldest.getAttribute('aria-pressed')).toBe('true');
		expect(oldest.className.split(/\s+/)).toContain('text-[var(--link-color)]');
		expect(oldest.className.split(/\s+/)).toContain('font-semibold');
		expect(newest.className.split(/\s+/)).toContain('text-[var(--text-color-70)]');
		expect(newest.className.split(/\s+/)).not.toContain('font-semibold');
	});

	it('comment_sort_switchable="false" 时不渲染排序器', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], { comment_sort_order: 'oldest', comment_sort_switchable: 'false' })
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		expect(container.querySelector('[data-test="comment-sort"]')).toBeNull();
	});

	it('无 localStorage 记忆时采用后端设置默认值 newest（并静默重拉一次第 1 页）', async () => {
		const fetch = fetchMock(async (url) => {
			const sort = new URL(url).searchParams.get('sort');
			const comments = [makeComment({ id: sort === 'newest' ? 2 : 1, author: sort === 'newest' ? '新评论' : '旧评论' })];
			return jsonResponse(
				listBody(comments, { comment_sort_order: 'newest', comment_sort_switchable: 'true' })
			);
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('新评论'));

		expect(fetch.calls.map((c) => new URL(c.url).searchParams.get('sort'))).toEqual(['oldest', 'newest']);
		expect(container.querySelector('[data-test="comment-sort-newest"]').getAttribute('aria-pressed')).toBe('true');
		expect(container.querySelector('[data-test="comment-sort-oldest"]').getAttribute('aria-pressed')).toBe('false');
	});

	it('localStorage 记忆优先于后端设置默认值（只用记忆值请求一次）', async () => {
		localStorage.setItem('momo_comment_sort', 'newest');
		const fetch = fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], { comment_sort_order: 'oldest', comment_sort_switchable: 'true' })
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comment-sort"]')).toBeTruthy());

		expect(fetch.calls.length).toBe(1);
		expect(new URL(fetch.calls[0].url).searchParams.get('sort')).toBe('newest');
		expect(container.querySelector('[data-test="comment-sort-newest"]').getAttribute('aria-pressed')).toBe('true');
		expect(container.querySelector('[data-test="comment-sort-oldest"]').getAttribute('aria-pressed')).toBe('false');
	});

	it('localStorage 里的非法排序值被忽略，回落到 oldest', async () => {
		localStorage.setItem('momo_comment_sort', 'sideways');
		const fetch = fetchMock(async () => jsonResponse(listBody([])));
		renderComments();
		await waitFor(() => expect(fetch.calls.length).toBe(1));
		expect(new URL(fetch.calls[0].url).searchParams.get('sort')).toBe('oldest');
	});

	it('点击「最新」：写 localStorage、切换 aria-pressed/高亮、重置分页并重新拉第 1 页', async () => {
		const fetch = fetchMock(async (url) => {
			const sort = new URL(url).searchParams.get('sort');
			return jsonResponse(
				listBody([makeComment({ id: sort === 'newest' ? 2 : 1 })], {
					pagination: { totalPage: sort === 'newest' ? 1 : 2 },
					comment_sort_order: 'oldest',
					comment_sort_switchable: 'true',
				})
			);
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('加载更多'));

		await fireEvent.click(container.querySelector('[data-test="comment-sort-newest"]'));

		await waitFor(() => expect(localStorage.getItem('momo_comment_sort')).toBe('newest'));
		await waitFor(() => {
			const last = new URL(fetch.calls.at(-1).url).searchParams;
			expect(last.get('sort')).toBe('newest');
			expect(last.get('page')).toBe('1');
		});
		// 新一页已没有更多数据：hasMore 被重置
		await waitFor(() => expect(container.textContent).not.toContain('加载更多'));

		const newest = container.querySelector('[data-test="comment-sort-newest"]');
		const oldest = container.querySelector('[data-test="comment-sort-oldest"]');
		expect(newest.getAttribute('aria-pressed')).toBe('true');
		expect(oldest.getAttribute('aria-pressed')).toBe('false');
		// 选中态切到「最新」，未选中的「最早」回到灰色
		expect(newest.className.split(/\s+/)).toContain('text-[var(--link-color)]');
		expect(oldest.className.split(/\s+/)).toContain('text-[var(--text-color-70)]');
	});

	it('后端 comment_sort_options 决定按钮与顺序：含 hottest 时渲染「最新 | 最早 | 最热门」', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], {
					comment_sort_order: 'oldest',
					comment_sort_switchable: 'true',
					comment_sort_options: ['newest', 'oldest', 'hottest'],
				})
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comment-sort"]')).toBeTruthy());

		const group = container.querySelector('[data-test="comment-sort"]');
		expect([...group.querySelectorAll('button')].map((b) => b.dataset.test)).toEqual([
			'comment-sort-newest',
			'comment-sort-oldest',
			'comment-sort-hottest',
		]);
		expect(container.querySelector('[data-test="comment-sort-hottest"]').textContent.trim()).toBe('最热门');
	});

	it('选项少于 2 个时不渲染排序切换器（即使 switchable=true）', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], {
					comment_sort_order: 'oldest',
					comment_sort_switchable: 'true',
					comment_sort_options: ['oldest'],
				})
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		expect(container.querySelector('[data-test="comment-sort"]')).toBeNull();
	});

	it('localStorage 记忆 hottest 且在选项内时，首屏即按 hottest 请求', async () => {
		localStorage.setItem('momo_comment_sort', 'hottest');
		const fetch = fetchMock(async () =>
			jsonResponse(
				listBody([makeComment()], {
					comment_sort_order: 'oldest',
					comment_sort_switchable: 'true',
					comment_sort_options: ['newest', 'oldest', 'hottest'],
				})
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comment-sort"]')).toBeTruthy());

		expect(fetch.calls.length).toBe(1);
		expect(new URL(fetch.calls[0].url).searchParams.get('sort')).toBe('hottest');
		expect(container.querySelector('[data-test="comment-sort-hottest"]').getAttribute('aria-pressed')).toBe('true');
	});

	it('记忆的 hottest 不在后端选项内时回落到生效默认排序', async () => {
		localStorage.setItem('momo_comment_sort', 'hottest');
		const fetch = fetchMock(async (url) => {
			const sort = new URL(url).searchParams.get('sort');
			return jsonResponse(
				listBody([makeComment({ id: sort === 'newest' ? 2 : 1 })], {
					comment_sort_order: 'newest',
					comment_sort_switchable: 'true',
					comment_sort_options: ['newest', 'oldest'],
				})
			);
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comment-sort-newest"]').getAttribute('aria-pressed')).toBe('true'));
		// 第一次用记忆值 hottest，拿到 meta 后静默改用选项内的默认 newest
		expect(fetch.calls.map((c) => new URL(c.url).searchParams.get('sort'))).toEqual([
			'hottest',
			'newest',
		]);
	});

	it('点击「最热门」：写 localStorage 并按 hottest 重新拉第 1 页', async () => {
		const fetch = fetchMock(async (url) => {
			const sort = new URL(url).searchParams.get('sort');
			return jsonResponse(
				listBody([makeComment({ id: sort === 'hottest' ? 2 : 1 })], {
					comment_sort_order: 'oldest',
					comment_sort_switchable: 'true',
					comment_sort_options: ['newest', 'oldest', 'hottest'],
				})
			);
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comment-sort-hottest"]')).toBeTruthy());

		await fireEvent.click(container.querySelector('[data-test="comment-sort-hottest"]'));
		await waitFor(() => expect(localStorage.getItem('momo_comment_sort')).toBe('hottest'));
		expect(new URL(fetch.calls.at(-1).url).searchParams.get('sort')).toBe('hottest');
	});

	it('点击当前已选中的排序按钮：不重复请求、不改 localStorage', async () => {
		const fetch = fetchMock(async () =>
			jsonResponse(listBody([makeComment()], { comment_sort_order: 'oldest', comment_sort_switchable: 'true' }))
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comment-sort"]')).toBeTruthy());
		const callsBefore = fetch.calls.length;

		await fireEvent.click(container.querySelector('[data-test="comment-sort-oldest"]'));

		expect(fetch.calls.length).toBe(callsBefore);
		expect(localStorage.getItem('momo_comment_sort')).toBeNull();
	});
});

describe('Comments —— 点赞', () => {
	it('comment_likes_enabled="true" 时根评论与回复都渲染点赞按钮', async () => {
		fetchMock(async () =>
			jsonResponse(
				listBody(
					[
						makeComment({
							id: 1,
							likeCount: 2,
							liked: false,
							replies: [makeComment({ id: 2, likeCount: 0, liked: true })],
						}),
					],
					{ comment_likes_enabled: 'true' }
				)
			)
		);
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('2 条评论'));

		const buttons = [...container.querySelectorAll('[data-test="like-button"]')];
		expect(buttons.length).toBe(2);
		// 计数只在 likeCount > 0 时显示
		expect(buttons[0].querySelector('[data-test="like-count"]')?.textContent.trim()).toBe('2');
		expect(buttons[0].getAttribute('aria-label')).toBe('点赞');
		expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
		expect(buttons[1].getAttribute('aria-label')).toBe('已赞');
		expect(buttons[1].querySelector('[data-test="like-count"]')).toBeNull();
	});

	it('comment_likes_enabled 缺失或 "false" 时不渲染点赞按钮', async () => {
		for (const extra of [{}, { comment_likes_enabled: 'false' }]) {
			fetchMock(async () => jsonResponse(listBody([makeComment()], extra)));
			const { container } = renderComments();
			await waitFor(() => expect(container.textContent).toContain('1 条评论'));
			expect(container.querySelector('[data-test="like-button"]'), JSON.stringify(extra)).toBeNull();
			cleanup();
		}
	});

	it('点击点赞发 POST 并采用服务端返回的计数/状态', async () => {
		const fetch = fetchMock(async (url, init) => {
			if (url.includes('/like')) {
				expect(init.method).toBe('POST');
				return jsonResponse({ code: 200, message: 'Comment liked', data: { commentId: 1, likeCount: 3, liked: true } });
			}
			return jsonResponse(listBody([makeComment({ id: 1, likeCount: 0, liked: false })], { comment_likes_enabled: 'true' }));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="like-button"]')).toBeTruthy());

		const button = container.querySelector('[data-test="like-button"]');
		await fireEvent.click(button);
		await waitFor(() => expect(fetch.calls.some((c) => c.url.endsWith('/api/comments/1/like'))).toBe(true));
		// 先等乐观更新落地（0 → 1），再等服务端返回的最终计数 3
		await waitFor(() => expect(button.querySelector('[data-test="like-count"]')?.textContent.trim()).toBe('3'));
		expect(button.getAttribute('aria-pressed')).toBe('true');
	});

	it('点赞失败时回滚并提示 likeFailed', async () => {
		const alertSpy = stubAlert();
		const fetch = fetchMock(async (url) => {
			if (url.includes('/like')) return jsonResponse({}, { ok: false, status: 500 });
			return jsonResponse(listBody([makeComment({ id: 1, likeCount: 2, liked: false })], { comment_likes_enabled: 'true' }));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="like-button"]')).toBeTruthy());

		const button = container.querySelector('[data-test="like-button"]');
		await fireEvent.click(button);
		await waitFor(() => expect(fetch.calls.some((c) => c.url.includes('/like'))).toBe(true));
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('点赞失败，请稍后再试'));
		expect(button.getAttribute('aria-pressed')).toBe('false');
		expect(button.querySelector('[data-test="like-count"]')?.textContent.trim()).toBe('2');
	});
});

describe('Comments —— 锚点定位与无障碍状态', () => {
	it('存在 aria-live 状态区，且主表单/列表具备 aria-label 语义', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment()])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		const status = container.querySelector('[data-test="comments-status"]');
		expect(status?.getAttribute('role')).toBe('status');
		expect(status?.getAttribute('aria-live')).toBe('polite');
		expect(container.querySelector('form')?.getAttribute('aria-label')).toBe('评论表单');
		expect(container.querySelector('#comments-content')?.getAttribute('aria-label')).toBe('评论列表');
		expect(container.querySelector('#author')?.getAttribute('aria-required')).toBe('true');
	});

	it('提交成功/失败会把提示同时写入 aria-live 状态区', async () => {
		const alertSpy = stubAlert();
		fetchMock(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: '评论已提交' });
			return jsonResponse(listBody([makeComment()]));
		});
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await submitMainForm(container);
		await waitFor(() => expect(container.querySelector('[data-test="comments-status"]').textContent.trim()).toBe('评论已提交'));
		expect(alertSpy).toHaveBeenCalledWith('评论已提交');
	});

	it('URL hash 指向折叠的深层回复时自动展开并高亮定位', async () => {
		const previous = window.location.href;
		window.history.replaceState(null, '', '#comment-5');
		try {
			fetchMock(async () =>
				jsonResponse(
					listBody([
						makeComment({
							id: 1,
							replies: [
								makeComment({
									id: 2,
									replies: [makeComment({ id: 3, replies: [makeComment({ id: 4 }), makeComment({ id: 5 })] })],
								}),
							],
						}),
					])
				)
			);
			const { container } = renderComments();
			await waitFor(() => expect(container.querySelector('#comment-5')).toBeTruthy());
			const head = container.querySelector('#comment-5 [data-comment-head]');
			await waitFor(() => expect(head.classList.contains('highlight-flash')).toBe(true));
		} finally {
			window.history.replaceState(null, '', previous);
		}
	});

	it('hash 目标在后续分页时静默加载更多页直到找到并高亮（保留顶层分页逻辑）', async () => {
		const previous = window.location.href;
		window.history.replaceState(null, '', '#comment-9');
		try {
			const fetch = fetchMock(async (url) => {
				const page = Number(new URL(url).searchParams.get('page'));
				if (page === 1) {
					return jsonResponse({
						data: { comments: [makeComment({ id: 1 })], pagination: { totalPage: 2 } },
					});
				}
				return jsonResponse({
					data: { comments: [makeComment({ id: 9, author: '第二页' })], pagination: { totalPage: 2 } },
				});
			});
			const { container } = renderComments();
			await waitFor(() => expect(container.querySelector('#comment-9')).toBeTruthy());
			expect(fetch.calls.map((c) => new URL(c.url).searchParams.get('page'))).toEqual(['1', '2']);
			const head = container.querySelector('#comment-9 [data-comment-head]');
			await waitFor(() => expect(head.classList.contains('highlight-flash')).toBe(true));
		} finally {
			window.history.replaceState(null, '', previous);
		}
	});

	it('hashchange 时重新定位并高亮目标评论', async () => {
		const previous = window.location.href;
		try {
			window.history.replaceState(null, '', window.location.pathname + window.location.search);
			fetchMock(async () => jsonResponse(listBody([makeComment({ id: 8, author: 'Target' })])));
			const { container } = renderComments();
			await waitFor(() => expect(container.querySelector('#comment-8')).toBeTruthy());
			window.history.replaceState(null, '', '#comment-8');
			window.dispatchEvent(new Event('hashchange'));
			await waitFor(() =>
				expect(container.querySelector('#comment-8 [data-comment-head]').classList.contains('highlight-flash')).toBe(true)
			);
		} finally {
			window.history.replaceState(null, '', previous);
		}
	});
});

describe('Comments —— 已移除回复邮件通知勾选', () => {
	it('主表单与回复表单都不再渲染通知复选框', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ id: 5 })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		expect(container.querySelector('#notify-reply')).toBeNull();
		expect(container.textContent).not.toContain('接收回复邮件通知');
		await fireEvent.click(findButton(container, '回复'));
		await waitFor(() => expect(container.querySelector('#reply-author-5')).toBeTruthy());
		expect(container.querySelector('#reply-notify-reply-5')).toBeNull();
	});
});

describe('Comments —— 评论关闭', () => {
	it('meta comments_closed=true 时隐藏主表单并提示评论已关闭', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ id: 5 })], { comments_closed: true })));
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('[data-test="comments-closed"]')).toBeTruthy());
		expect(container.querySelector('[data-test="comments-closed"]').textContent).toContain('评论已关闭');
		expect(container.querySelector('form')).toBeNull();
		expect(container.querySelector('#author')).toBeNull();
	});

	it('meta comments_closed=true 时隐藏回复按钮；英文文案可用', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ id: 5 })], { comments_closed: true })));
		const { container } = renderComments({ language: 'en' });
		await waitFor(() => expect(container.querySelector('[data-test="comments-closed"]')).toBeTruthy());
		expect(container.querySelector('[data-test="comments-closed"]').textContent).toContain('Comments are closed');
		expect(container.querySelector('[data-test="reply-toggle"]')).toBeNull();
		expect([...container.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Reply')).toBe(false);
	});

	it('meta 未提供 comments_closed 时保持评论表单可见', async () => {
		fetchMock(async () => jsonResponse(listBody([makeComment({ id: 5 })])));
		const { container } = renderComments();
		await waitFor(() => expect(container.querySelector('form')).toBeTruthy());
		expect(container.querySelector('[data-test="comments-closed"]')).toBeNull();
	});
});
