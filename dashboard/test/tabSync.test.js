import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
	handleStorageEvent,
	initCrossTabSync,
	resetCrossTabSyncForTests,
} from '../src/utils/tabSync.js';

const makeRouter = ({ path = '/', requiresAuth = true } = {}) => ({
	currentRoute: { value: { path, meta: { requiresAuth } } },
	push: vi.fn(),
});

beforeEach(() => {
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
	resetCrossTabSyncForTests();
});

afterEach(() => {
	resetCrossTabSyncForTests();
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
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
});
