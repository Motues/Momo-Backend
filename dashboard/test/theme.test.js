import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 管理面板深色模式：
 *  - 偏好读写 / 非法值回落；
 *  - system 跟随 matchMedia；
 *  - data-theme 写入与 initTheme 幂等；
 *  - style.css 的「深色模式：调色板覆盖」区段包含关键规则（源码里的颜色工具类
 *    只能追加覆盖，不能删改，浅色类名由现有测试继续守着）。
 *
 * theme.js 有模块级状态（监听器/初始化标记），因此每个用例都用 resetModules 取新实例。
 */
const STYLE_CSS = readFileSync(resolve(__dirname, '../src/style.css'), 'utf8');
const INDEX_HTML = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

const loadTheme = async () => {
	vi.resetModules();
	return import('../src/utils/theme.js');
};

/** 可控的 matchMedia：返回句柄，方便测试里改 matches 并手动触发 change 监听 */
const stubMatchMedia = (initialMatches = false) => {
	const state = {
		matches: initialMatches,
		listeners: [],
		addEventListenerCalls: 0,
	};
	const mql = {
		get matches() {
			return state.matches;
		},
		media: '(prefers-color-scheme: dark)',
		addEventListener: (type, listener) => {
			if (type !== 'change') return;
			state.addEventListenerCalls += 1;
			state.listeners.push(listener);
		},
		removeEventListener: (type, listener) => {
			state.listeners = state.listeners.filter((item) => item !== listener);
		},
		addListener: (listener) => {
			state.listeners.push(listener);
		},
		removeListener: (listener) => {
			state.listeners = state.listeners.filter((item) => item !== listener);
		},
	};
	const factory = vi.fn(() => mql);
	vi.stubGlobal('matchMedia', factory);
	return { state, mql, factory };
};

const effectiveTheme = () => document.documentElement.dataset.theme;
/** 让系统主题变化并触发 change 监听（模拟用户切系统深色） */
const emitSystemChange = (handle, matches) => {
	handle.state.matches = matches;
	handle.state.listeners.forEach((listener) => listener({ matches, media: '(prefers-color-scheme: dark)' }));
};

beforeEach(() => {
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
});

afterEach(() => {
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
	vi.unstubAllGlobals();
});

describe('theme - 偏好读写', () => {
	it('存储键固定为 momo_dashboard_theme', async () => {
		const theme = await loadTheme();
		expect(theme.THEME_STORAGE_KEY).toBe('momo_dashboard_theme');
	});

	it('没有保存过偏好时默认 system', async () => {
		stubMatchMedia(false);
		const theme = await loadTheme();
		expect(theme.getThemePreference()).toBe('system');
	});

	it('读取已保存的 light / dark / system', async () => {
		stubMatchMedia(false);
		const theme = await loadTheme();
		for (const value of ['light', 'dark', 'system']) {
			localStorage.setItem('momo_dashboard_theme', value);
			expect(theme.getThemePreference()).toBe(value);
		}
	});

	it('非法偏好回落 system', async () => {
		stubMatchMedia(false);
		const theme = await loadTheme();
		localStorage.setItem('momo_dashboard_theme', 'rainbow');
		expect(theme.getThemePreference()).toBe('system');
	});

	it('setThemePreference 写入 localStorage 并返回归一化偏好', async () => {
		stubMatchMedia(false);
		const theme = await loadTheme();
		expect(theme.setThemePreference('dark')).toBe('dark');
		expect(localStorage.getItem('momo_dashboard_theme')).toBe('dark');
		expect(theme.setThemePreference('nosuch')).toBe('system');
		expect(localStorage.getItem('momo_dashboard_theme')).toBe('system');
	});

	it('三态循环：light → dark → system → light', async () => {
		const theme = await loadTheme();
		expect(theme.getNextThemePreference('light')).toBe('dark');
		expect(theme.getNextThemePreference('dark')).toBe('system');
		expect(theme.getNextThemePreference('system')).toBe('light');
		expect(theme.getNextThemePreference('unknown')).toBe('light');
		expect(theme.THEME_LABELS).toEqual({ light: '浅色', dark: '深色', system: '跟随系统' });
	});

	it('applyTheme 广播有效主题与归一化偏好', async () => {
		stubMatchMedia(false);
		const events = [];
		const listener = (event) => events.push(event.detail);
		window.addEventListener('momo-theme-change', listener);
		try {
			const theme = await loadTheme();
			theme.applyTheme('system');
			theme.applyTheme('invalid');
			expect(events).toEqual([
				{ theme: 'light', preference: 'system' },
				{ theme: 'light', preference: 'system' },
			]);
		} finally {
			window.removeEventListener('momo-theme-change', listener);
		}
	});
});

describe('theme - 有效主题与 data-theme', () => {
	it('light / dark 直接返回自身，system 跟随系统', async () => {
		const darkHandle = stubMatchMedia(true);
		let theme = await loadTheme();
		expect(theme.resolveTheme('light')).toBe('light');
		expect(theme.resolveTheme('dark')).toBe('dark');
		expect(theme.resolveTheme('system')).toBe('dark');

		darkHandle.state.matches = false;
		theme = await loadTheme();
		expect(theme.resolveTheme('system')).toBe('light');
	});

	it('applyTheme 把有效主题写到 documentElement.dataset.theme', async () => {
		const handle = stubMatchMedia(true);
		const theme = await loadTheme();
		expect(theme.applyTheme('dark')).toBe('dark');
		expect(effectiveTheme()).toBe('dark');
		expect(theme.applyTheme('light')).toBe('light');
		expect(effectiveTheme()).toBe('light');
		handle.state.matches = true;
		expect(theme.applyTheme('system')).toBe('dark');
		expect(effectiveTheme()).toBe('dark');
	});

	it('setThemePreference 会立即应用主题', async () => {
		stubMatchMedia(false);
		const theme = await loadTheme();
		theme.setThemePreference('dark');
		expect(effectiveTheme()).toBe('dark');
		theme.setThemePreference('light');
		expect(effectiveTheme()).toBe('light');
	});
});

describe('theme - initTheme 与 system 跟随', () => {
	it('initTheme 应用已存偏好并返回偏好值', async () => {
		stubMatchMedia(true);
		localStorage.setItem('momo_dashboard_theme', 'light');
		const theme = await loadTheme();
		expect(theme.initTheme()).toBe('light');
		expect(effectiveTheme()).toBe('light');
	});

	it('initTheme 幂等：只注册一次 change 监听', async () => {
		const handle = stubMatchMedia(false);
		const theme = await loadTheme();
		theme.initTheme();
		theme.initTheme();
		theme.initTheme();
		// 每次 initTheme 都会重新应用一次主题（会读一次 matchMedia），但监听只注册一次
		expect(handle.state.addEventListenerCalls).toBe(1);
		expect(handle.state.listeners).toHaveLength(1);
	});

	it('system 偏好下跟随系统主题变化', async () => {
		const handle = stubMatchMedia(false);
		const theme = await loadTheme();
		localStorage.setItem('momo_dashboard_theme', 'system');
		theme.initTheme();
		expect(effectiveTheme()).toBe('light');

		emitSystemChange(handle, true);
		expect(effectiveTheme()).toBe('dark');
		emitSystemChange(handle, false);
		expect(effectiveTheme()).toBe('light');
	});

	it('显式 light / dark 偏好不受系统切换影响', async () => {
		const handle = stubMatchMedia(false);
		const theme = await loadTheme();
		localStorage.setItem('momo_dashboard_theme', 'dark');
		theme.initTheme();
		expect(effectiveTheme()).toBe('dark');

		emitSystemChange(handle, false);
		expect(effectiveTheme()).toBe('dark');
	});

	it('resetThemeForTests 解绑监听（随后 initTheme 可重新注册）', async () => {
		const handle = stubMatchMedia(false);
		const theme = await loadTheme();
		theme.initTheme();
		expect(handle.state.listeners).toHaveLength(1);
		theme.resetThemeForTests();
		expect(handle.state.listeners).toHaveLength(0);
		theme.initTheme();
		expect(handle.state.listeners).toHaveLength(1);
	});
});

describe('index.html - 首帧前应用主题（避免闪白）', () => {
	it('内联脚本读取 momo_dashboard_theme 并写 data-theme', () => {
		expect(INDEX_HTML).toContain('momo_dashboard_theme');
		expect(INDEX_HTML).toContain('document.documentElement.dataset.theme');
		expect(INDEX_HTML).toContain("matchMedia('(prefers-color-scheme: dark)')");
	});

	it('内联脚本位于样式表之前', () => {
		const scriptAt = INDEX_HTML.indexOf('momo_dashboard_theme');
		const styleAt = INDEX_HTML.indexOf('src/style.css');
		expect(scriptAt).toBeGreaterThan(-1);
		expect(styleAt).toBeGreaterThan(-1);
		expect(scriptAt).toBeLessThan(styleAt);
	});
});

describe('style.css - 深色调色板覆盖', () => {
	it('定义浅色 / 深色两套 color-scheme', () => {
		expect(STYLE_CSS).toContain('html {');
		expect(STYLE_CSS).toMatch(/html\s*\{[^}]*color-scheme:\s*light/s);
		expect(STYLE_CSS).toMatch(/\[data-theme="dark"\]\s*\{[^}]*color-scheme:\s*dark/s);
	});

	it('中性色工具类被覆盖（白底 / 灰底 / 深字 / 边框）', () => {
		[
			'[data-theme="dark"] .bg-white',
			'[data-theme="dark"] .bg-gray-50',
			'[data-theme="dark"] .bg-gray-100',
			'[data-theme="dark"] .bg-gray-200',
			'[data-theme="dark"] .text-gray-800',
			'[data-theme="dark"] .text-gray-500',
			'[data-theme="dark"] .border-gray-200',
			'[data-theme="dark"] .border-gray-300',
		].forEach((selector) => expect(STYLE_CSS).toContain(selector));
	});

	it('强调色浅底与文字色被覆盖', () => {
		[
			'[data-theme="dark"] .bg-blue-50',
			'[data-theme="dark"] .bg-amber-50',
			'[data-theme="dark"] .bg-red-50',
			'[data-theme="dark"] .bg-green-50',
			'[data-theme="dark"] .bg-emerald-50',
			'[data-theme="dark"] .text-blue-600',
			'[data-theme="dark"] .text-red-600',
			'[data-theme="dark"] .text-emerald-600',
		].forEach((selector) => expect(STYLE_CSS).toContain(selector));
	});

	it('变体（hover / focus / peer-checked / group-hover / divide / placeholder / after）被覆盖', () => {
		[
			'[data-theme="dark"] .hover\\:bg-gray-100:hover',
			'[data-theme="dark"] .hover\\:text-blue-600:hover',
			'[data-theme="dark"] .focus\\:ring-blue-500:focus',
			'[data-theme="dark"] .peer-checked\\:bg-blue-600',
			'[data-theme="dark"] .peer-focus\\:ring-blue-300',
			'[data-theme="dark"] .group-hover\\:bg-blue-100',
			'[data-theme="dark"] .divide-gray-100',
			'[data-theme="dark"] .placeholder-gray-400::placeholder',
			'[data-theme="dark"] .after\\:bg-white::after',
		].forEach((selector) => expect(STYLE_CSS).toContain(selector));
	});

	it('定义图表两套变量（--chart-series-1..5 等）', () => {
		[
			'--chart-grid',
			'--chart-axis',
			'--chart-label',
			'--chart-line',
			'--chart-point-border',
			'--chart-hover-line',
			'--chart-empty',
			'--chart-tooltip-bg',
			'--chart-tooltip-text',
			'--chart-series-1',
			'--chart-series-2',
			'--chart-series-3',
			'--chart-series-4',
			'--chart-series-5',
		].forEach((variable) => {
			const matches = STYLE_CSS.split(variable).length - 1;
			expect(matches).toBeGreaterThanOrEqual(2);
		});
	});

	it('定义 body 背景 / 滚动条 / 登录页 / toast / tooltip 变量与样式类', () => {
		[
			'--momo-body-bg',
			'--momo-scrollbar-thumb',
			'--login-page-bg',
			'--login-title',
			'--login-input-bg',
			'--login-input-border',
			'--login-toggle-bg',
			'--login-toggle-border',
			'--login-toggle-text',
			'--login-toggle-hover',
			'--login-submit-bg',
			'.momo-toast-success',
			'.momo-toast-error',
			'.momo-toast-info',
			'.chart-tooltip',
			'.mail-preview-frame',
		].forEach((token) => expect(STYLE_CSS).toContain(token));
		// toast 深浅两套配色类
		expect(STYLE_CSS).toContain('[data-theme="dark"] .momo-toast-success');
	});
});

/* 深色变量块：从 [data-theme="dark"] { 到最近的 } 为止（不含 :root 浅色变量） */
const DARK_VAR_BLOCK = (() => {
	const start = STYLE_CSS.indexOf('[data-theme="dark"] {');
	const end = STYLE_CSS.indexOf('}', start);
	return STYLE_CSS.slice(start, end);
})();
/* 「深色模式」相关文本（变量块 + 调色板覆盖 + toast 深色覆盖），用于断言不再有偏蓝灰阶 */
const DARK_SECTION = STYLE_CSS.slice(STYLE_CSS.indexOf('[data-theme="dark"] {'));

describe('style.css - 深色分隔线使用 Tailwind v4 形态', () => {
	it('divide 覆盖选择器是 v4 的 :not(:last-child)，不是 v3 的 ~ :not([hidden])', () => {
		expect(STYLE_CSS).toContain('[data-theme="dark"] .divide-gray-50 > :not(:last-child)');
		expect(STYLE_CSS).toContain('[data-theme="dark"] .divide-gray-100 > :not(:last-child)');
		expect(STYLE_CSS).toContain('border-color: #262626;');
		expect(STYLE_CSS).toContain('border-color: #2e2e2e;');
		// 旧 v3 形态（对 Tailwind v4 生成的 divide-y 完全无效）必须清除
		expect(STYLE_CSS).not.toContain('~ :not([hidden])');
		expect(STYLE_CSS).not.toContain('> :not([hidden]) ~');
	});
});

describe('style.css - 深色中性黑（去蓝）', () => {
	it('深色变量为中性黑灰阶', () => {
		expect(DARK_VAR_BLOCK).toContain('--momo-body-bg: #0a0a0a;');
		expect(DARK_VAR_BLOCK).toContain('--chart-grid: #2a2a2a;');
		expect(DARK_VAR_BLOCK).toContain('--chart-axis: #333333;');
		expect(DARK_VAR_BLOCK).toContain('--chart-label: #a3a3a3;');
		expect(DARK_VAR_BLOCK).toContain('--chart-point-border: #1c1c1c;');
		expect(DARK_VAR_BLOCK).toContain('--chart-empty: #333333;');
		expect(DARK_VAR_BLOCK).toContain('--chart-tooltip-bg: rgba(10, 10, 10, 0.96);');
		expect(DARK_VAR_BLOCK).toContain('--chart-tooltip-text: #fafafa;');
		expect(DARK_VAR_BLOCK).toContain('--momo-scrollbar-thumb: #333333;');
		expect(DARK_VAR_BLOCK).toContain('--momo-scrollbar-thumb-hover: #4d4d4d;');
		expect(DARK_VAR_BLOCK).toContain('--login-page-bg: #0a0a0a;');
		expect(DARK_VAR_BLOCK).toContain('--login-input-bg: #1c1c1c;');
		expect(DARK_VAR_BLOCK).toContain('--login-input-border: #52525b;');
	});

	it('强调色保持原值（只换灰阶，不去掉蓝/绿/红等强调色）', () => {
		expect(DARK_VAR_BLOCK).toContain('--chart-line: #60a5fa;');
		expect(DARK_VAR_BLOCK).toContain('--chart-hover-line: #93c5fd;');
		expect(DARK_VAR_BLOCK).toContain('--chart-series-1: #60a5fa;');
		expect(DARK_VAR_BLOCK).toContain('--chart-series-2: #34d399;');
		expect(DARK_VAR_BLOCK).toContain('--chart-series-3: #fbbf24;');
		expect(DARK_VAR_BLOCK).toContain('--chart-series-4: #f87171;');
		expect(DARK_VAR_BLOCK).toContain('--chart-series-5: #a78bfa;');
		expect(DARK_VAR_BLOCK).toContain('--login-blob: #1d4ed8;');
		expect(DARK_VAR_BLOCK).toContain('--login-title: #60a5fa;');
		expect(DARK_VAR_BLOCK).toContain('--login-submit-text: #93c5fd;');
	});

	it('深色区段不再出现旧的偏蓝 slate/gray 灰阶', () => {
		[
			'#0b1220',
			'#111827',
			'#1f2937',
			'#374151',
			'#273244',
			'#0f172a',
			'rgba(17, 24, 39,',
			'rgba(15, 23, 42,',
		].forEach((value) => expect(DARK_SECTION).not.toContain(value));
	});

	it('浅色 :root 变量保持原值（深色改造不能污染浅色）', () => {
		const rootBlock = (() => {
			const start = STYLE_CSS.indexOf(':root {');
			const end = STYLE_CSS.indexOf('}', start);
			return STYLE_CSS.slice(start, end);
		})();
		expect(rootBlock).toContain('--momo-body-bg: #f0f2f5;');
		expect(rootBlock).toContain('--chart-grid: #f1f5f9;');
		expect(rootBlock).toContain('--chart-axis: #e2e8f0;');
		expect(rootBlock).toContain('--chart-label: #94a3b8;');
		expect(rootBlock).toContain('--chart-empty: #e5e7eb;');
		expect(rootBlock).toContain('--momo-scrollbar-thumb: #e2e8f0;');
		expect(rootBlock).toContain('--momo-scrollbar-thumb-hover: #cbd5e1;');
	});

	it('深色中性底色覆盖到工具类（白色卡片 / 灰底 / 分隔线）', () => {
		expect(STYLE_CSS).toContain('[data-theme="dark"] .bg-white');
		expect(STYLE_CSS).toMatch(/\[data-theme="dark"\] \.bg-white \{\s*background-color: #1c1c1c;/);
		expect(STYLE_CSS).toMatch(/\[data-theme="dark"\] \.bg-gray-50 \{\s*background-color: #121212;/);
		expect(STYLE_CSS).toMatch(/\[data-theme="dark"\] \.bg-slate-100 \{\s*background-color: #0a0a0a;/);
		expect(STYLE_CSS).toMatch(/\[data-theme="dark"\] \.text-gray-800 \{\s*color: #f5f5f5;/);
		expect(STYLE_CSS).toMatch(/\[data-theme="dark"\] \.border-gray-200 \{\s*border-color: #333333;/);
	});
});
