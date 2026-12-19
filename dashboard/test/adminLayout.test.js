import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';

/**
 * 顶栏主题三态切换按钮：light → dark → system → light 循环；
 * 图标/标题与当前偏好同步，按钮带 title / aria-label（读屏可辨识）。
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
	it('浅色偏好：显示太阳图标，title/aria-label 提示下一态为深色', async () => {
		localStorage.setItem(THEME_KEY, 'light');
		document.documentElement.dataset.theme = 'light';
		await mountLayout();
		expect(themeButton().find('.fa-sun').exists()).toBe(true);
		expect(themeButton().find('.fa-moon').exists()).toBe(false);
		expect(themeButton().attributes('title')).toBe('当前主题：浅色，点击切换为深色');
		expect(themeButton().attributes('aria-label')).toBe('当前主题：浅色，点击切换为深色');
	});

	it('点击从浅色切到深色：data-theme=dark、写入偏好、图标换成月亮', async () => {
		localStorage.setItem(THEME_KEY, 'light');
		document.documentElement.dataset.theme = 'light';
		await mountLayout();
		await themeButton().trigger('click');

		expect(document.documentElement.dataset.theme).toBe('dark');
		expect(localStorage.getItem(THEME_KEY)).toBe('dark');
		expect(themeButton().find('.fa-moon').exists()).toBe(true);
		expect(themeButton().attributes('aria-label')).toBe('当前主题：深色，点击切换为跟随系统');
	});

	it('深色 → 跟随系统 → 浅色三态循环', async () => {
		localStorage.setItem(THEME_KEY, 'dark');
		document.documentElement.dataset.theme = 'dark';
		await mountLayout();
		await themeButton().trigger('click');
		expect(localStorage.getItem(THEME_KEY)).toBe('system');
		expect(themeButton().find('.fa-circle-half-stroke').exists()).toBe(true);
		expect(themeButton().attributes('data-theme-preference')).toBe('system');
		expect(themeButton().attributes('aria-label')).toBe('当前主题：跟随系统，点击切换为浅色');

		await themeButton().trigger('click');
		expect(localStorage.getItem(THEME_KEY)).toBe('light');
		expect(document.documentElement.dataset.theme).toBe('light');
		expect(themeButton().find('.fa-sun').exists()).toBe(true);
	});

	it('挂载时按已保存的 dark 偏好展示月亮图标', async () => {
		localStorage.setItem(THEME_KEY, 'dark');
		document.documentElement.dataset.theme = 'dark';
		await mountLayout();
		expect(themeButton().find('.fa-moon').exists()).toBe(true);
	});

	it('收到 momo-theme-change 广播时同步偏好与图标（system 跟随系统变化）', async () => {
		localStorage.setItem(THEME_KEY, 'system');
		await mountLayout();
		expect(themeButton().find('.fa-circle-half-stroke').exists()).toBe(true);

		window.dispatchEvent(new CustomEvent('momo-theme-change', { detail: { theme: 'dark' } }));
		await wrapper.vm.$nextTick();
		expect(themeButton().find('.fa-circle-half-stroke').exists()).toBe(true);

		window.dispatchEvent(new CustomEvent('momo-theme-change', { detail: { theme: 'dark', preference: 'dark' } }));
		await wrapper.vm.$nextTick();
		expect(themeButton().find('.fa-moon').exists()).toBe(true);
	});
});
