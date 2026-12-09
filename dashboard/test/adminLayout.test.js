import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';

/**
 * 顶栏主题切换按钮：
 *  - 浅色时显示 fa-moon，点击切到 dark 并写入 localStorage；
 *  - 深色时显示 fa-sun，再点回到 light；
 *  - 按钮带 title / aria-label（读屏可辨识）。
 */
const requestMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('../src/utils/request.js', () => ({ default: requestMock }));

import AdminLayout from '../src/components/AdminLayout.vue';
import { createTestRouter } from './support/harness.js';

const THEME_KEY = 'momo_dashboard_theme';
let wrapper;
let router;

const mountLayout = async () => {
	router = await createTestRouter('/');
	wrapper = mount(AdminLayout, {
		props: { baseUrl: 'https://api.example.com' },
		global: { plugins: [router], stubs: { VersionBadge: true } },
	});
	await wrapper.vm.$nextTick();
	return wrapper;
};

const themeButton = () => wrapper.get('[data-test="theme-toggle"]');

beforeEach(() => {
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
	Object.values(requestMock).forEach((fn) => fn.mockClear());
});

afterEach(() => {
	if (wrapper) wrapper.unmount();
	wrapper = undefined;
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
});

describe('AdminLayout - 主题切换按钮', () => {
	it('默认浅色：图标为月亮，title/aria-label 提示切到深色', async () => {
		await mountLayout();
		expect(themeButton().find('.fa-moon').exists()).toBe(true);
		expect(themeButton().find('.fa-sun').exists()).toBe(false);
		expect(themeButton().attributes('title')).toBe('切换到深色模式');
		expect(themeButton().attributes('aria-label')).toBe('切换到深色模式');
	});

	it('点击切到深色：data-theme=dark、写入偏好、图标换成太阳', async () => {
		await mountLayout();
		await themeButton().trigger('click');

		expect(document.documentElement.dataset.theme).toBe('dark');
		expect(localStorage.getItem(THEME_KEY)).toBe('dark');
		expect(themeButton().find('.fa-sun').exists()).toBe(true);
		expect(themeButton().attributes('aria-label')).toBe('切换到浅色模式');
	});

	it('再点一次切回浅色', async () => {
		await mountLayout();
		await themeButton().trigger('click');
		await themeButton().trigger('click');

		expect(document.documentElement.dataset.theme).toBe('light');
		expect(localStorage.getItem(THEME_KEY)).toBe('light');
		expect(themeButton().find('.fa-moon').exists()).toBe(true);
	});

	it('挂载时按已保存的 dark 偏好展示太阳图标', async () => {
		localStorage.setItem(THEME_KEY, 'dark');
		document.documentElement.dataset.theme = 'dark';
		await mountLayout();
		expect(themeButton().find('.fa-sun').exists()).toBe(true);
	});

	it('收到 momo-theme-change 广播时同步图标（system 跟随系统变化）', async () => {
		await mountLayout();
		expect(themeButton().find('.fa-moon').exists()).toBe(true);

		window.dispatchEvent(new CustomEvent('momo-theme-change', { detail: { theme: 'dark' } }));
		await wrapper.vm.$nextTick();
		expect(themeButton().find('.fa-sun').exists()).toBe(true);

		window.dispatchEvent(new CustomEvent('momo-theme-change', { detail: { theme: 'light' } }));
		await wrapper.vm.$nextTick();
		expect(themeButton().find('.fa-moon').exists()).toBe(true);
	});
});
