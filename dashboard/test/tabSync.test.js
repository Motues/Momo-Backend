import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
	handleStorageEvent,
	initCrossTabSync,
	resetCrossTabSyncForTests,
} from '../src/utils/tabSync.js';
import {
	locale,
	setLocale,
	resetLocaleForTests,
	LOCALE_STORAGE_KEY,
} from '../src/i18n/index.js';

const makeRouter = ({ path = '/', requiresAuth = true } = {}) => ({
	currentRoute: { value: { path, meta: { requiresAuth } } },
	push: vi.fn(),
});

beforeEach(() => {
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
	resetCrossTabSyncForTests();
	resetLocaleForTests();
});

afterEach(() => {
	resetCrossTabSyncForTests();
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
	resetLocaleForTests();
});

describe('跨标签页状态同步', () => {
	it('其它标签页退出登录清理 token 后，受保护页面跳转登录页', () => {
		const router = makeRouter({ path: '/comments', requiresAuth: true });
		handleStorageEvent({ key: 'token', newValue: null }, router);
		expect(router.push).toHaveBeenCalledWith('/login');
	});

	it('登录页等非受保护页面不跳转', () => {
		const router = makeRouter({ path: '/login', requiresAuth: false });
		handleStorageEvent({ key: 'token', newValue: null }, router);
		expect(router.push).not.toHaveBeenCalled();
	});

	it('token 被写入（其它标签页登录）不跳转', () => {
		const router = makeRouter();
		handleStorageEvent({ key: 'token', newValue: 'new-token' }, router);
		expect(router.push).not.toHaveBeenCalled();
	});

	it('其它标签页修改主题时同步 data-theme 并广播偏好', () => {
		localStorage.setItem('momo_dashboard_theme', 'dark');
		const events = [];
		const listener = (event) => events.push(event.detail);
		window.addEventListener('momo-theme-change', listener);
		try {
			handleStorageEvent({ key: 'momo_dashboard_theme', newValue: 'dark' }, makeRouter());
			expect(document.documentElement.dataset.theme).toBe('dark');
			expect(events.at(-1)).toEqual({ theme: 'dark', preference: 'dark' });
		} finally {
			window.removeEventListener('momo-theme-change', listener);
		}
	});

	it('非法主题值回落跟随系统', () => {
		handleStorageEvent({ key: 'momo_dashboard_theme', newValue: 'rainbow' }, makeRouter());
		expect(document.documentElement.dataset.theme).toBe('light');
	});

	it('localStorage.clear() 时同步清理主题并跳转受保护页面', () => {
		const router = makeRouter();
		handleStorageEvent({ key: null, newValue: null }, router);
		expect(document.documentElement.dataset.theme).toBe('light');
		expect(router.push).toHaveBeenCalledWith('/login');
	});

	it('initCrossTabSync 幂等，只注册一个 storage 监听', () => {
		const addSpy = vi.spyOn(window, 'addEventListener');
		const router = makeRouter();
		initCrossTabSync(router);
		initCrossTabSync(router);
		expect(addSpy.mock.calls.filter(([type]) => type === 'storage')).toHaveLength(1);
		addSpy.mockRestore();
	});

	it('其它标签页切换语言时同步 locale、html lang 并广播事件', () => {
		localStorage.setItem(LOCALE_STORAGE_KEY, 'en-US');
		const events = [];
		const listener = (event) => events.push(event.detail);
		window.addEventListener('momo-locale-change', listener);
		try {
			handleStorageEvent({ key: LOCALE_STORAGE_KEY, newValue: 'en-US' }, makeRouter());
			expect(locale.value).toBe('en-US');
			expect(document.documentElement.lang).toBe('en-US');
			expect(events.at(-1)).toEqual({ locale: 'en-US' });
		} finally {
			window.removeEventListener('momo-locale-change', listener);
		}
	});

	it('其它标签页写入非法语言时回退默认语言', () => {
		setLocale('en-US');
		handleStorageEvent({ key: LOCALE_STORAGE_KEY, newValue: 'fr-FR' }, makeRouter());
		expect(locale.value).toBe('zh-CN');
		expect(document.documentElement.lang).toBe('zh-CN');
	});

	it('localStorage.clear() 时同步重置语言', () => {
		setLocale('en-US');
		resetLocaleForTests();
		// 模拟另一个标签页仍有存储，随后被 clear() 的事件
		localStorage.setItem(LOCALE_STORAGE_KEY, 'en-US');
		handleStorageEvent({ key: null, newValue: null }, makeRouter({ path: '/login', requiresAuth: false }));
		expect(locale.value).toBe('en-US');
		localStorage.clear();
		handleStorageEvent({ key: null, newValue: null }, makeRouter({ path: '/login', requiresAuth: false }));
		expect(locale.value).toBe('zh-CN');
	});
});
