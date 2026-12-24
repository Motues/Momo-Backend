import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fireEvent, waitFor, cleanup } from '@testing-library/svelte';
import momoDefault from '../src/main.ts';
import * as entry from '../src/index.ts';
import { clearToasts } from '../src/utils/notify';
import { defineMomoElement } from '../src/web-component';
import { jsonResponse, stubAlert, makeComment } from './helpers';

const API_URL = 'https://api.example.com';
const listBody = (comments = [], extra = {}) => ({
	data: { comments, pagination: { totalPage: 1 }, ...extra },
});

function mountTarget(id = 'momo-root') {
	const el = document.createElement('div');
	el.id = id;
	document.body.appendChild(el);
	return el;
}

function stubFetch(handler) {
	const mock = vi.fn(async (url, init) => handler(url, init));
	vi.stubGlobal('fetch', mock);
	return mock;
}

async function fillMainForm(container, over = {}) {
	const author = over.author ?? 'Me';
	const email = over.email ?? 'me@example.com';
	const content = over.content ?? '你好';
	await fireEvent.input(container.querySelector('#author'), { target: { value: author } });
	await fireEvent.input(container.querySelector('#email'), { target: { value: email } });
	await fireEvent.input(container.querySelector('textarea'), { target: { value: content } });
}

beforeEach(() => {
	localStorage.clear();
	document.title = '测试页面';
	stubFetch(async () => jsonResponse(listBody([makeComment()])));
});

afterEach(() => {
	document.body.innerHTML = '';
	cleanup();
	clearToasts();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('momo.init —— 实例生命周期', () => {
	it('el 支持传 DOM 元素，并返回包含 update / destroy 的实例', async () => {
		const target = mountTarget();
		const instance = window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo' });
		expect(instance).toBeTruthy();
		expect(typeof instance.update).toBe('function');
		expect(typeof instance.destroy).toBe('function');
		expect(instance.el).toBe(target);
		await waitFor(() => expect(target.querySelector('#comments')).toBeTruthy());
	});

	it('destroy 卸载组件 DOM，且可以重复调用', async () => {
		const target = mountTarget();
		const instance = window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo' });
		await waitFor(() => expect(target.querySelector('#comments')).toBeTruthy());
		instance.destroy();
		expect(target.querySelector('#comments')).toBeNull();
		expect(() => instance.destroy()).not.toThrow();
	});

	it('同一容器重复初始化不会重复挂载（旧实例先被清理）', async () => {
		const target = mountTarget();
		const first = window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo' });
		await waitFor(() => expect(target.querySelectorAll('.comment-container').length).toBe(1));
		const second = window.momo.init({ el: '#momo-root', apiUrl: API_URL, slugId: '/posts/demo' });
		expect(second).not.toBe(first);
		await waitFor(() => expect(target.querySelector('#comments')).toBeTruthy());
		expect(target.querySelectorAll('.comment-container').length).toBe(1);
		expect(target.querySelectorAll('#comments').length).toBe(1);
	});

	it('update({ slugId, title }) 切换文章：重新请求新 slug，并使用新标题提交', async () => {
		const alertSpy = stubAlert();
		const fetch = stubFetch(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment()]));
		});
		const target = mountTarget();
		const instance = window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/old', title: '旧标题' });
		await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]).includes('post_slug=%2Fposts%2Fold'))).toBe(true));

		instance.update({ slugId: '/posts/new', title: '新标题' });
		await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]).includes('post_slug=%2Fposts%2Fnew'))).toBe(true));

		const container = target;
		await waitFor(() => expect(container.querySelector('#comments')).toBeTruthy());
		await waitFor(() => expect(container.textContent).toContain('1 条评论'));
		await fillMainForm(container);
		await fireEvent.submit(container.querySelector('form'));
		await waitFor(() => expect(fetch.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(true));
		const post = fetch.mock.calls.find((c) => c[1]?.method === 'POST');
		const body = JSON.parse(post[1].body);
		expect(body.post_slug).toBe('/posts/new');
		expect(body.post_title).toBe('新标题');
		await waitFor(() => expect(alertSpy).toHaveBeenCalled());
	});

	it('update 只改 title 时不重新发请求，但提交仍使用新标题', async () => {
		const alertSpy = stubAlert();
		const fetch = stubFetch(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment()]));
		});
		const target = mountTarget();
		const instance = window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo', title: '旧标题' });
		await waitFor(() => expect(target.textContent).toContain('1 条评论'));
		const before = fetch.mock.calls.filter((c) => c[1]?.method !== 'POST').length;
		instance.update({ title: '只改标题' });
		expect(fetch.mock.calls.filter((c) => c[1]?.method !== 'POST').length).toBe(before);

		await fillMainForm(target);
		await fireEvent.submit(target.querySelector('form'));
		await waitFor(() => expect(fetch.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(true));
		expect(JSON.parse(fetch.mock.calls.find((c) => c[1]?.method === 'POST')[1].body).post_title).toBe('只改标题');
		await waitFor(() => expect(alertSpy).toHaveBeenCalled());
	});
});

describe('momo.init —— 宿主回调与事件', () => {
	it('onReady 在首次加载完成后触发一次，并派发 momo:ready 事件', async () => {
		const target = mountTarget();
		const ready = vi.fn();
		const event = vi.fn();
		target.addEventListener('momo:ready', event);
		stubFetch(async () => jsonResponse(listBody([makeComment()])));
		window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo', onReady: ready });
		await waitFor(() => expect(ready).toHaveBeenCalledTimes(1));
		expect(ready.mock.calls[0][0].slugId).toBe('/posts/demo');
		expect(ready.mock.calls[0][0].instance).toBeTruthy();
		expect(event).toHaveBeenCalledTimes(1);
	});

	it('onSubmitSuccess 在提交成功后触发，并派发 momo:submit-success 事件', async () => {
		const alertSpy = stubAlert();
		const target = mountTarget();
		const success = vi.fn();
		const event = vi.fn();
		target.addEventListener('momo:submit-success', event);
		stubFetch(async (url, init) => {
			if (init?.method === 'POST') {
				return jsonResponse({ code: 200, message: '评论已提交', data: { comment: { id: 2, author: 'Me' } } });
			}
			return jsonResponse(listBody([makeComment()]));
		});
		window.momo.init({
			el: target,
			apiUrl: API_URL,
			slugId: '/posts/demo',
			onSubmitSuccess: success,
		});
		await waitFor(() => expect(target.textContent).toContain('1 条评论'));
		await fillMainForm(target);
		await fireEvent.submit(target.querySelector('form'));
		await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
		const detail = success.mock.calls[0][0];
		expect(detail.parentId).toBeNull();
		expect(detail.isReply).toBe(false);
		expect(detail.message).toBe('评论已提交');
		expect(detail.data.code).toBe(200);
		expect(detail.comment).toEqual({ id: 2, author: 'Me' });
		expect(event).toHaveBeenCalledTimes(1);
		expect(alertSpy).toHaveBeenCalledWith('评论已提交');
	});

	it('onError 在加载失败时触发（type=load、带 HTTP 状态）并派发 momo:error', async () => {
		const target = mountTarget();
		const error = vi.fn();
		const event = vi.fn();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		target.addEventListener('momo:error', event);
		stubFetch(async () => jsonResponse({}, { ok: false, status: 500 }));
		window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo', onError: error });
		await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
		expect(error.mock.calls[0][0]).toMatchObject({ type: 'load', status: 500 });
		expect(error.mock.calls[0][0].message).toContain('加载失败');
		expect(event).toHaveBeenCalledTimes(1);
		expect(warn).not.toHaveBeenCalled();
	});

	it('onError 在提交失败时触发（type=submit）', async () => {
		const alertSpy = stubAlert();
		const target = mountTarget();
		const error = vi.fn();
		stubFetch(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 500, message: '服务器错误' }, { ok: false, status: 500 });
			return jsonResponse(listBody([makeComment()]));
		});
		window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo', onError: error });
		await waitFor(() => expect(target.textContent).toContain('1 条评论'));
		await fillMainForm(target);
		await fireEvent.submit(target.querySelector('form'));
		await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
		expect(error.mock.calls[0][0]).toMatchObject({ type: 'submit', status: 500, message: '服务器错误' });
		expect(alertSpy).toHaveBeenCalledWith('服务器错误');
	});

	it('宿主回调抛错不会打断组件流程', async () => {
		const alertSpy = stubAlert();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const target = mountTarget();
		stubFetch(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment()]));
		});
		window.momo.init({
			el: target,
			apiUrl: API_URL,
			slugId: '/posts/demo',
			onSubmitSuccess: () => {
				throw new Error('host boom');
			},
		});
		await waitFor(() => expect(target.textContent).toContain('1 条评论'));
		await fillMainForm(target);
		await fireEvent.submit(target.querySelector('form'));
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('ok'));
		expect(warn).toHaveBeenCalled();
	});
});

describe('momo.init —— notify 选项', () => {
	it('自定义函数接收消息与类型，且不调用 alert', async () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);
		const received = [];
		stubFetch(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment()]));
		});
		const target = mountTarget();
		window.momo.init({
			el: target,
			apiUrl: API_URL,
			slugId: '/posts/demo',
			notify: (message, kind) => received.push([message, kind]),
		});
		await waitFor(() => expect(target.textContent).toContain('1 条评论'));
		await fillMainForm(target);
		await fireEvent.submit(target.querySelector('form'));
		await waitFor(() => expect(received.some(([m]) => m === 'ok')).toBe(true));
		expect(received.find(([m]) => m === 'ok')[1]).toBe('success');
		expect(alertSpy).not.toHaveBeenCalled();
	});

	it("notify: 'toast' 使用 aria-live 容器渲染 toast，不调用 alert", async () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);
		stubFetch(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: '评论已提交' });
			return jsonResponse(listBody([makeComment()]));
		});
		const target = mountTarget();
		window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo', notify: 'toast' });
		await waitFor(() => expect(target.textContent).toContain('1 条评论'));
		await fillMainForm(target);
		await fireEvent.submit(target.querySelector('form'));
		await waitFor(() => expect(document.querySelector('[data-test="momo-toast"]')).toBeTruthy());
		const host = document.querySelector('[data-momo-toast-host]');
		expect(host.getAttribute('aria-live')).toBe('polite');
		expect(host.getAttribute('role')).toBe('region');
		const toast = document.querySelector('[data-test="momo-toast"]');
		expect(toast.textContent).toContain('评论已提交');
		expect(toast.getAttribute('role')).toBe('status');
		expect(alertSpy).not.toHaveBeenCalled();
		// 关闭按钮可键盘操作
		const close = toast.querySelector('.momo-toast-close');
		expect(close).toBeTruthy();
		await fireEvent.click(close);
		expect(document.querySelector('[data-test="momo-toast"]')).toBeNull();
	});

	it('notify 默认仍是 native：保持 alert 行为', async () => {
		const alertSpy = stubAlert();
		stubFetch(async (url, init) => {
			if (init?.method === 'POST') return jsonResponse({ code: 200, message: 'ok' });
			return jsonResponse(listBody([makeComment()]));
		});
		const target = mountTarget();
		window.momo.init({ el: target, apiUrl: API_URL, slugId: '/posts/demo' });
		await waitFor(() => expect(target.textContent).toContain('1 条评论'));
		await fillMainForm(target);
		await fireEvent.submit(target.querySelector('form'));
		await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('ok'));
	});
});

describe('momo.init —— 渲染钩子', () => {
	it('hooks.content / avatar / className 生效', async () => {
		stubFetch(async () =>
			jsonResponse(
				listBody([
					makeComment({
						id: 11,
						avatar: 'https://avatars.example.com/a.png',
						contentHtml: '<p>原始内容</p>',
					}),
				])
			)
		);
		const target = mountTarget();
		window.momo.init({
			el: target,
			apiUrl: API_URL,
			slugId: '/posts/demo',
			hooks: {
				content: (_comment, html) => `${html}<p class="hook-content">附加</p>`,
				avatar: () => 'https://avatars.example.com/custom.png',
				className: (_comment, depth) => `hook-depth-${depth}`,
			},
		});
		await waitFor(() => expect(target.querySelector('.hook-content')).toBeTruthy());
		expect(target.querySelector('.hook-content').textContent).toBe('附加');
		expect(target.querySelector('#comment-11').className).toContain('hook-depth-0');
		expect(target.querySelector('#comment-11 img').getAttribute('src')).toBe(
			'https://avatars.example.com/custom.png'
		);
	});

	it('hooks 抛错时回落到默认渲染并输出告警', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		stubFetch(async () =>
			jsonResponse(listBody([makeComment({ id: 12, contentHtml: '<p>原始内容</p>', avatar: 'https://a/b.png' })]))
		);
		const target = mountTarget();
		window.momo.init({
			el: target,
			apiUrl: API_URL,
			slugId: '/posts/demo',
			hooks: {
				content: () => {
					throw new Error('bad hook');
				},
				avatar: () => {
					throw new Error('bad avatar hook');
				},
				className: () => {
					throw new Error('bad class hook');
				},
			},
		});
		await waitFor(() => expect(target.textContent).toContain('原始内容'));
		expect(target.querySelector('#comment-12 img').getAttribute('src')).toBe('https://a/b.png');
		expect(warn).toHaveBeenCalled();
	});
});

describe('Web Component 封装与 ESM 入口', () => {
	it('defineMomoElement 注册 <momo-comments>，属性变化可更新并卸载', async () => {
		defineMomoElement();
		const fetch = stubFetch(async () => jsonResponse(listBody([makeComment()])));
		const el = document.createElement('momo-comments');
		el.setAttribute('api-url', API_URL);
		el.setAttribute('slug-id', '/posts/one');
		document.body.appendChild(el);
		await waitFor(() => expect(el.querySelector('#comments')).toBeTruthy());
		expect(fetch.mock.calls.some((c) => String(c[0]).includes('post_slug=%2Fposts%2Fone'))).toBe(true);

		el.setAttribute('slug-id', '/posts/two');
		await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]).includes('post_slug=%2Fposts%2Ftwo'))).toBe(true));

		el.setAttribute('press', 'false');
		await waitFor(() => expect(el.querySelector('.comment-container')?.classList.contains('is-press-off')).toBe(true));
		el.setAttribute('press', 'true');
		await waitFor(() => expect(el.querySelector('.comment-container')?.classList.contains('is-press-off')).toBe(false));

		el.remove();
		expect(el.querySelector('#comments')).toBeNull();
	});

	it('ESM 入口导出默认 momo、init、defineMomoElement，与 main 入口一致', () => {
		expect(entry.default).toBe(momoDefault);
		expect(entry.default).toBe(window.momo);
		expect(typeof entry.init).toBe('function');
		expect(typeof entry.defineMomoElement).toBe('function');
	});
});
