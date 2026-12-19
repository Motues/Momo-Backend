import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/svelte';
import { jsonResponse, stubMatchMedia, patchHappyDomAnimation } from './helpers';

beforeAll(patchHappyDomAnimation);

const powMock = vi.hoisted(() => {
	class PowCancelledError extends Error {
		constructor() {
			super('verification cancelled');
			this.name = 'PowCancelledError';
		}
	}
	class PowUnsupportedError extends Error {
		constructor() {
			super('当前浏览器不支持 WebAssembly，无法完成验证');
			this.name = 'PowUnsupportedError';
		}
	}
	return { solvePow: vi.fn(), PowCancelledError, PowUnsupportedError };
});

vi.mock('../src/verify/hashwx', () => ({
	solvePow: powMock.solvePow,
	PowCancelledError: powMock.PowCancelledError,
	PowUnsupportedError: powMock.PowUnsupportedError,
}));

import SilentVerify from '../src/verify/SilentVerify.svelte';
import Comments from '../src/comment/Comments.svelte';
import { loadCaptchaScript, resetCaptchaLoader, resolveCaptchaTheme } from '../src/verify/captcha';

const API_URL = 'https://api.example.com';
const SUB_NONCES = ['11', '22', '33', '44'];

function fetchMock(handler) {
	const calls = [];
	const mock = vi.fn(async (url, init) => {
		calls.push({ url, init, method: init?.method ?? 'GET' });
		return handler(url, init);
	});
	mock.calls = calls;
	vi.stubGlobal('fetch', mock);
	return mock;
}

const challengeCaptcha = (provider, overrides = {}) =>
	jsonResponse({
		data: {
			enabled: true,
			version: 2,
			provider,
			site_key: provider + '-site-key',
			post_slug: '/posts/demo',
			challenge_id: 'cid-1',
			...overrides,
		},
	});

const challengePow = () =>
	jsonResponse({
		data: {
			enabled: true,
			version: 2,
			provider: 'pow',
			post_slug: '/posts/demo',
			prefix: 'prefix-pow',
			sig: 'sig-pow',
			pow: { algo: 'hashwx', c: 'a'.repeat(64), d: 250, n: 65536, count: 4 },
		},
	});

const renderVerify = (props = {}) =>
	render(SilentVerify, { props: { apiUrl: API_URL, postSlug: '/posts/demo', ...props } });

const solutionCalls = (fetch) =>
	fetch.calls.filter((c) => c.url.includes('/api/verify/solution'));

const solutionRequestBody = (fetch) =>
	JSON.parse(solutionCalls(fetch).at(-1).init.body);

const challengeCalls = (fetch) =>
	fetch.calls.filter((c) => c.url.includes('/api/verify/challenge'));

/** 等脚手架插入后挂上全局对象并触发 load，返回官方 API 替身 */
async function finishScriptLoad(provider) {
	const script = await waitFor(() => {
		const el = document.querySelector('script[data-momo-captcha="' + provider + '"]');
		if (!el) throw new Error('captcha script not inserted');
		return el;
	});
	const widgetId = provider + '-widget';
	const render = vi.fn(() => widgetId);
	const remove = vi.fn();
	window[provider] = { render, remove };
	script.dispatchEvent(new Event('load'));
	await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
	return { script, render, remove, options: render.mock.calls[0][1], widgetId };
}

function clearCaptchaGlobals() {
	delete window.turnstile;
	delete window.hcaptcha;
}

/**
 * happy-dom 默认会尝试真实加载外部 script（离线测试里立即报错）。
 * 给插入的 script 临时标成 text/plain 让 happy-dom 跳过网络加载，
 * 测试再手动对页面里的 script 派发 load / error 事件模拟脚本结果。
 */
function interceptScriptAppend() {
	const originalAppend = document.head.appendChild.bind(document.head);
	vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
		if (node && node.tagName === 'SCRIPT') {
			node.setAttribute('type', 'text/plain');
		}
		return originalAppend(node);
	});
}

beforeEach(() => {
	resetCaptchaLoader();
	clearCaptchaGlobals();
	interceptScriptAppend();
	document.documentElement.removeAttribute('data-theme');
	document.body.removeAttribute('data-theme');
	powMock.solvePow.mockReset();
	powMock.solvePow.mockResolvedValue([...SUB_NONCES]);
});

afterEach(() => {
	cleanup();
	resetCaptchaLoader();
	clearCaptchaGlobals();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	document.documentElement.removeAttribute('data-theme');
	document.body.removeAttribute('data-theme');
});

describe('第三方验证 —— Turnstile 流程', () => {
	it('provider=turnstile 时加载官方脚本并按契约渲染 widget，token → solution → ticket', async () => {
		const onTicket = vi.fn();
		const fetch = fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
			return jsonResponse({ data: { ticket: 'T-TURNSTILE' } });
		});
		document.documentElement.dataset.theme = 'light';
		const { container } = renderVerify({ onTicket, language: 'zh-cn' });

		const loaded = await finishScriptLoad('turnstile');
		expect(loaded.script.getAttribute('src')).toBe(
			'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
		);
		expect(loaded.options).toMatchObject({
			sitekey: 'turnstile-site-key',
			action: 'momo_comment',
			theme: 'light',
			language: 'zh-cn',
		});
		expect(typeof loaded.options.callback).toBe('function');
		expect(typeof loaded.options['expired-callback']).toBe('function');
		expect(typeof loaded.options['error-callback']).toBe('function');
		const widgetHost = loaded.render.mock.calls[0][0];
		expect(widgetHost).toBeTruthy();
		expect(container.querySelector('[data-test="captcha-verify"]')).toBeTruthy();
		expect(container.textContent).toContain('请完成人机验证');

		loaded.options.callback('TURNSTILE-TOKEN');
		await waitFor(() => expect(onTicket).toHaveBeenCalledWith('T-TURNSTILE'));

		const body = solutionRequestBody(fetch);
		expect(body).toEqual({
			post_slug: '/posts/demo',
			post_url: window.location.href,
			provider_token: 'TURNSTILE-TOKEN',
			challenge_id: 'cid-1',
			elapsed_ms: expect.any(Number),
			hp: '',
		});
		expect(body.elapsed_ms).toBeGreaterThanOrEqual(0);
		expect('prefix' in body).toBe(false);
		expect('nonces' in body).toBe(false);
		expect(loaded.remove).toHaveBeenCalledWith('turnstile-widget');
		expect(container.textContent).toContain('验证成功');
		expect(powMock.solvePow).not.toHaveBeenCalled();
	});

	it('hCaptcha 使用官方脚本、hl 语言与 hl/theme 选项', async () => {
		const onTicket = vi.fn();
		fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('hcaptcha');
			return jsonResponse({ data: { ticket: 'T-HCAPTCHA' } });
		});
		document.documentElement.dataset.theme = 'dark';
		renderVerify({ onTicket, language: 'en' });

		const loaded = await finishScriptLoad('hcaptcha');
		expect(loaded.script.getAttribute('src')).toBe(
			'https://js.hcaptcha.com/1/api.js?render=explicit'
		);
		expect(loaded.options).toMatchObject({
			sitekey: 'hcaptcha-site-key',
			theme: 'dark',
			hl: 'en',
		});
		expect(typeof loaded.options.callback).toBe('function');
		expect(typeof loaded.options['expired-callback']).toBe('function');
		expect(typeof loaded.options['error-callback']).toBe('function');

		loaded.options.callback('HCAPTCHA-TOKEN');
		await waitFor(() => expect(onTicket).toHaveBeenCalledWith('T-HCAPTCHA'));
	});

  it('蜜罐字段被填写时第三方 solution 仍提交 hp 值', async () => {
		const onTicket = vi.fn();
		const fetch = fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
			return jsonResponse({ data: { ticket: 'T-HP' } });
		});
		const { container } = renderVerify({ onTicket, honeypotField: 'hp_field' });
		const loaded = await finishScriptLoad('turnstile');
		await waitFor(() => expect(container.querySelector('input.verify-honeypot')).toBeTruthy());
		await fireEvent.input(container.querySelector('input.verify-honeypot'), {
			target: { value: 'bot-filled' },
		});
		loaded.options.callback('TOKEN-HP');
		await waitFor(() => expect(onTicket).toHaveBeenCalledWith('T-HP'));
    expect(solutionRequestBody(fetch).hp).toBe('bot-filled');
  });

  it('provider=cap 时加载配置的组件脚本、渲染 cap-widget 并在 solve 后换票据', async () => {
    const onTicket = vi.fn();
    const fetch = fetchMock(async (url) => {
      if (url.includes('/api/verify/challenge')) {
        return challengeCaptcha('cap', {
          cap_api_endpoint: 'https://cap.example.com/cap-site-key/',
          cap_widget_url: 'https://cap.example.com/assets/widget.js',
        });
      }
      return jsonResponse({ data: { ticket: 'T-CAP' } });
    });
    const { container } = renderVerify({ onTicket });

    const script = await waitFor(() => {
      const el = document.querySelector('script[data-momo-captcha="cap"]');
      if (!el) throw new Error('cap widget script not inserted');
      return el;
    });
    expect(script.getAttribute('src')).toBe('https://cap.example.com/assets/widget.js');
    script.dispatchEvent(new Event('load'));

    const widget = await waitFor(() => {
      const el = container.querySelector('cap-widget');
      if (!el) throw new Error('cap-widget not rendered');
      return el;
    });
    expect(widget.getAttribute('data-cap-api-endpoint')).toBe('https://cap.example.com/cap-site-key/');
    widget.dispatchEvent(new CustomEvent('solve', { detail: { token: 'CAP-TOKEN' } }));
    await waitFor(() => expect(onTicket).toHaveBeenCalledWith('T-CAP'));
    expect(solutionRequestBody(fetch)).toMatchObject({
      post_slug: '/posts/demo',
      provider_token: 'CAP-TOKEN',
      challenge_id: 'cid-1',
    });
    await waitFor(() => expect(container.querySelector('cap-widget')).toBeNull());
    expect(powMock.solvePow).not.toHaveBeenCalled();
  });

  it('provider=cap 缺少 cap_api_endpoint 时不加载脚本并进入可重试错误态', async () => {
    fetchMock(async (url) => {
      if (url.includes('/api/verify/challenge')) {
        return challengeCaptcha('cap', { cap_api_endpoint: '' });
      }
      return jsonResponse({ data: { ticket: 'NOPE' } });
    });
    const { container } = renderVerify();
    await waitFor(() => expect(container.querySelector('button.verify-box')).toBeTruthy());
    expect(container.querySelector('button.verify-box').getAttribute('title')).toBe(
      '验证失败 · 点击重试'
    );
    expect(document.querySelector('script[data-momo-captcha="cap"]')).toBeNull();
  });
});

describe('第三方验证 —— 过期 / 错误 / 重试', () => {
	it('widget 过期立即清票据并进入可重试的「验证已过期」错误态，重试重新 challenge', async () => {
		const onTicket = vi.fn();
		const fetch = fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
			return jsonResponse({ data: { ticket: 'T-NOPE' } });
		});
		const { container } = renderVerify({ onTicket });
		const loaded = await finishScriptLoad('turnstile');

		loaded.options['expired-callback']();
		await waitFor(() => expect(container.querySelector('button.verify-box')).toBeTruthy());
		expect(onTicket).toHaveBeenLastCalledWith(null);
		expect(loaded.remove).toHaveBeenCalledWith('turnstile-widget');
		const button = container.querySelector('button.verify-box');
		expect(button.getAttribute('title')).toBe('验证已过期 · 点击重试');
		expect(button.textContent).toContain('验证已过期');
		expect(button.disabled).toBe(false);
		expect(solutionCalls(fetch).length).toBe(0);

		await fireEvent.click(button);
		await waitFor(() => expect(challengeCalls(fetch).length).toBe(2));
	});

	it('widget error-callback 进入可重试的「验证失败」错误态并移除旧 widget', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const onTicket = vi.fn();
		fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
			return jsonResponse({ data: { ticket: 'T-NOPE' } });
		});
		const { container } = renderVerify({ onTicket });
		const loaded = await finishScriptLoad('turnstile');

		loaded.options['error-callback'](new Error('widget crashed'));
		await waitFor(() => expect(container.querySelector('button.verify-box')).toBeTruthy());
		expect(onTicket).toHaveBeenLastCalledWith(null);
		expect(loaded.remove).toHaveBeenCalledWith('turnstile-widget');
		const button = container.querySelector('button.verify-box');
		expect(button.getAttribute('title')).toBe('验证失败 · 点击重试');
		expect(button.disabled).toBe(false);
		expect(warn.mock.calls[0][0]).toBe('人机验证失败:');
	});

	it('脚本加载失败显示错误态并删除失败脚本；点击重试会重新加载并成功换取票据', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const onTicket = vi.fn();
		const fetch = fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
			return jsonResponse({ data: { ticket: 'T-RETRY' } });
		});
		const { container } = renderVerify({ onTicket });
		const failedScript = await waitFor(() => {
			const el = document.querySelector('script[data-momo-captcha="turnstile"]');
			if (!el) throw new Error('captcha script not inserted');
			return el;
		});
		failedScript.dispatchEvent(new Event('error'));

		await waitFor(() => expect(container.querySelector('button.verify-box')).toBeTruthy());
		const button = container.querySelector('button.verify-box');
		expect(button.getAttribute('title')).toBe('加载验证组件失败 · 点击重试');
		expect(button.textContent).toContain('加载验证组件失败');
		expect(button.disabled).toBe(false);
		expect(onTicket).toHaveBeenLastCalledWith(null);
		expect(document.querySelector('script[data-momo-captcha="turnstile"]')).toBeNull();

		await fireEvent.click(button);
		await waitFor(() => expect(challengeCalls(fetch).length).toBe(2));
		const loaded = await finishScriptLoad('turnstile');
		expect(loaded.remove).not.toHaveBeenCalled();
		loaded.options.callback('RETRY-TOKEN');
		await waitFor(() => expect(onTicket).toHaveBeenCalledWith('T-RETRY'));
		expect(solutionRequestBody(fetch).provider_token).toBe('RETRY-TOKEN');
		expect(warn).toHaveBeenCalled();
	});

	it('第三方挑战缺少 site_key / challenge_id 时不加载脚本并进入可重试错误态', async () => {
		const fetch = fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) {
				return challengeCaptcha('turnstile', { site_key: '', challenge_id: '' });
			}
			return jsonResponse({ data: { ticket: 'NOPE' } });
		});
		const { container } = renderVerify();
		await waitFor(() => expect(container.querySelector('button.verify-box')).toBeTruthy());
		expect(container.querySelector('button.verify-box').getAttribute('title')).toBe(
			'验证失败 · 点击重试'
		);
		expect(document.querySelector('script[data-momo-captcha]')).toBeNull();
		expect(solutionCalls(fetch).length).toBe(0);
	});

	it('solution 403 错误按既有 failureKind 映射展示（PROTOCOL_OUTDATED / 域名 / 普通失败）', async () => {
		const cases = [
			{ reason: 'PROTOCOL_OUTDATED', title: '验证服务版本过旧，请联系博主升级', disabled: true },
			{ reason: 'DOMAIN_NOT_ALLOWED', title: '当前域名未通过验证，请在本站页面内评论', disabled: true },
			{ reason: 'domain mismatch', title: '当前域名未通过验证，请在本站页面内评论', disabled: true },
			{ reason: 'domain required', title: '验证失败 · 点击重试', disabled: false },
			{ reason: 'bad token', title: '验证失败 · 点击重试', disabled: false },
		];
		for (const entry of cases) {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const onTicket = vi.fn();
			fetchMock(async (url) => {
				if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
				return jsonResponse(
					{ code: 403, message: 'Verification failed', reason: entry.reason },
					{ ok: false, status: 403 }
				);
			});
			const { container } = renderVerify({ onTicket });
			const loaded = await finishScriptLoad('turnstile');
			loaded.options.callback('TOKEN-' + entry.reason);
			await waitFor(() => expect(container.querySelector('button.verify-box')).toBeTruthy());
			const button = container.querySelector('button.verify-box');
			expect(button.getAttribute('title'), entry.reason).toBe(entry.title);
			expect(button.disabled, entry.reason).toBe(entry.disabled);
			expect(onTicket).toHaveBeenLastCalledWith(null);
			warn.mockRestore();
			cleanup();
			resetCaptchaLoader();
			clearCaptchaGlobals();
			vi.unstubAllGlobals();
		}
	});

	it('卸载组件时调用官方 API remove 销毁 widget', async () => {
		fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
			return jsonResponse({ data: { ticket: 'NOPE' } });
		});
		const { unmount } = renderVerify();
		const loaded = await finishScriptLoad('turnstile');
		unmount();
		await waitFor(() => expect(loaded.remove).toHaveBeenCalledWith('turnstile-widget'));
	});
});

describe('第三方验证 —— 脚本加载去重与主题', () => {
	it('并发加载同一 provider 的脚本只插入一个 script 标签，加载后复用全局对象', async () => {
		const p1 = loadCaptchaScript('turnstile');
		const p2 = loadCaptchaScript('turnstile');
		expect(document.querySelectorAll('script[data-momo-captcha="turnstile"]').length).toBe(1);
		const api = { render: vi.fn(() => 'w'), remove: vi.fn() };
		window.turnstile = api;
		document.querySelector('script[data-momo-captcha="turnstile"]').dispatchEvent(new Event('load'));
		const [a, b] = await Promise.all([p1, p2]);
		expect(a).toBe(api);
		expect(b).toBe(api);
		const c = await loadCaptchaScript('turnstile');
		expect(c).toBe(api);
		expect(document.querySelectorAll('script[data-momo-captcha="turnstile"]').length).toBe(1);
	});

	it('resolveCaptchaTheme 优先 data-theme，其次跟随 prefers-color-scheme', () => {
		const restoreLight = stubMatchMedia(false);
		try {
			expect(resolveCaptchaTheme()).toBe('auto');
			document.documentElement.dataset.theme = 'dark';
			expect(resolveCaptchaTheme()).toBe('dark');
			document.documentElement.dataset.theme = 'light';
			expect(resolveCaptchaTheme()).toBe('light');
			document.documentElement.dataset.theme = 'auto';
			expect(resolveCaptchaTheme()).toBe('auto');
		} finally {
			restoreLight();
		}
		document.documentElement.removeAttribute('data-theme');
		const restoreDark = stubMatchMedia(true);
		try {
			expect(resolveCaptchaTheme()).toBe('dark');
		} finally {
			restoreDark();
		}
	});
});

describe('第三方验证 —— provider=pow 回归', () => {
	it('provider:"pow" 仍走原有 PoW 流程且不加载第三方脚本', async () => {
		const onTicket = vi.fn();
		const fetch = fetchMock(async (url) => {
			if (url.includes('/api/verify/challenge')) return challengePow();
			return jsonResponse({ data: { ticket: 'T-POW' } });
		});
		renderVerify({ onTicket });
		await waitFor(() => expect(onTicket).toHaveBeenCalledWith('T-POW'));
		expect(powMock.solvePow).toHaveBeenCalledTimes(1);
		const body = solutionRequestBody(fetch);
		expect(body.nonces).toEqual(SUB_NONCES);
		expect('provider_token' in body).toBe(false);
		expect('challenge_id' in body).toBe(false);
		expect(document.querySelector('script[data-momo-captcha]')).toBeNull();
	});
});

describe('第三方验证 —— 与 Comments 的 verifyReady / ticket / reset 集成', () => {
	it('拿到第三方票据后发送按钮可用，评论提交携带 verify_ticket', async () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);
		const fetch = fetchMock(async (url, init) => {
			if (url.includes('/api/verify/challenge')) return challengeCaptcha('turnstile');
			if (url.includes('/api/verify/solution')) return jsonResponse({ data: { ticket: 'CAPTCHA-TICKET' } });
			if (init?.method === 'POST' && url.endsWith('/api/comments')) {
				return jsonResponse({ code: 200, message: 'ok' });
			}
			return jsonResponse({
				data: { comments: [], pagination: { totalPage: 1 }, verify_enabled: 'true' },
			});
		});
		const { container } = render(Comments, {
			props: { postSlug: '/posts/demo', apiUrl: API_URL, postTitle: '演示文章' },
		});
		await waitFor(() => expect(container.querySelector('[data-test="captcha-verify"]')).toBeTruthy());
		const loaded = await finishScriptLoad('turnstile');

		await fireEvent.input(container.querySelector('#author'), { target: { value: 'Me' } });
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'me@example.com' } });
		await fireEvent.input(container.querySelector('textarea'), { target: { value: '你好' } });
		const send = container.querySelector('button[type=submit]');
		expect(send.disabled).toBe(true);

		loaded.options.callback('TOKEN-INTEGRATION');
		await waitFor(() => expect(container.textContent).toContain('验证成功'));
		expect(send.disabled).toBe(false);

		await fireEvent.submit(container.querySelector('form'));
		await waitFor(() => expect(fetch.calls.some((c) => c.method === 'POST' && c.url.endsWith('/api/comments'))));
		const post = fetch.calls.find((c) => c.method === 'POST' && c.url.endsWith('/api/comments'));
		expect(JSON.parse(post.init.body).verify_ticket).toBe('CAPTCHA-TICKET');
	});

	it('VERIFY_REQUIRED 会重置票据、保留内容、调用 retry 并重新渲染第三方 widget', async () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);
		let commentPosts = 0;
		let challengeCount = 0;
		fetchMock(async (url, init) => {
			if (url.includes('/api/verify/challenge')) {
				challengeCount++;
				return challengeCaptcha('turnstile');
			}
			if (url.includes('/api/verify/solution')) {
				const token = JSON.parse(init.body).provider_token;
				return jsonResponse({ data: { ticket: 'TICKET-' + token } });
			}
			if (init?.method === 'POST' && url.endsWith('/api/comments')) {
				commentPosts++;
				if (commentPosts === 1) {
					return jsonResponse({ reason: 'VERIFY_REQUIRED' }, { ok: false, status: 403 });
				}
				return jsonResponse({ code: 200, message: 'ok' });
			}
			return jsonResponse({
				data: { comments: [], pagination: { totalPage: 1 }, verify_enabled: 'true' },
			});
		});
		const { container } = render(Comments, {
			props: { postSlug: '/posts/demo', apiUrl: API_URL, postTitle: '演示文章' },
		});
		await waitFor(() => expect(container.querySelector('[data-test="captcha-verify"]')).toBeTruthy());
		const loaded = await finishScriptLoad('turnstile');
		loaded.options.callback('ONE');
		await waitFor(() => expect(container.textContent).toContain('验证成功'));

		await fireEvent.input(container.querySelector('#author'), { target: { value: 'Me' } });
		await fireEvent.input(container.querySelector('#email'), { target: { value: 'me@example.com' } });
		await fireEvent.input(container.querySelector('textarea'), { target: { value: '保留内容' } });
		await fireEvent.submit(container.querySelector('form'));
		await waitFor(() => expect(challengeCount).toBe(2));
		expect(container.querySelector('textarea').value).toBe('保留内容');
		expect(alertSpy.mock.calls[0][0]).toBe('验证失败，点击重试');

		// 复用已加载的全局 turnstile API，retry 后直接再次 render，不再插入脚本
		await waitFor(() => expect(loaded.render.mock.calls.length).toBe(2));
		expect(document.querySelectorAll('script[data-momo-captcha="turnstile"]').length).toBe(1);
		loaded.render.mock.calls[1][1].callback('TWO');
		await waitFor(() => expect(container.textContent).toContain('验证成功'));
		const send = container.querySelector('button[type=submit]');
		await waitFor(() => expect(send.disabled).toBe(false));
		await fireEvent.submit(container.querySelector('form'));
		await waitFor(() => expect(commentPosts).toBe(2));
		const posts = fetch.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/api/comments'));
		expect(JSON.parse(posts[1].init.body).verify_ticket).toBe('TICKET-TWO');
	});
});
