import { describe, it, expect, afterEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import Settings from '../src/views/Settings.vue';
import {
	SETTINGS_CATALOG,
	SETTINGS_PAGES,
	searchSettings,
	settingsPageTitle,
} from '../src/utils/settingsCatalog';
import { setLocale, resetLocaleForTests } from '../src/i18n/index.js';
import { createTestRouter, AdminLayoutStub } from './support/harness.js';

/** 路由 → 视图文件：用于断言 catalog 里的 id 真的写在对应视图里 */
const ROUTE_FILES = {
	'/settings/basic': 'BasicSettings.vue',
	'/settings/account': 'AccountSettings.vue',
	'/settings/email': 'EmailSettings.vue',
	'/settings/security': 'SecuritySettings.vue',
	'/settings/link': 'LinkSecuritySettings.vue',
	'/settings/verify': 'VerifySettings.vue',
	'/settings/emoji': 'EmojiSettings.vue',
	'/settings/avatar': 'AvatarSettings.vue',
	'/settings/data': 'DataManagement.vue',
};

let wrapper;
let router;
let pushSpy;

const mountSettings = async () => {
	router = await createTestRouter('/settings');
	pushSpy = vi.spyOn(router, 'push');
	wrapper = mount(Settings, {
		global: { plugins: [router], stubs: { AdminLayout: AdminLayoutStub } },
	});
	return wrapper;
};

const search = async (value) => {
	await wrapper.find('[data-test="settings-search"]').setValue(value);
};

afterEach(() => {
	if (wrapper) wrapper.unmount();
	wrapper = undefined;
	pushSpy?.mockRestore();
	resetLocaleForTests();
});

describe('settingsCatalog —— 目录完整性', () => {
	it('区块 id 全局唯一，且都挂在已登记的路由下', () => {
		const ids = SETTINGS_CATALOG.map((entry) => entry.id);
		expect(new Set(ids).size).toBe(ids.length);
		const routes = new Set(SETTINGS_PAGES.map((page) => page.route));
		for (const entry of SETTINGS_CATALOG) {
			expect(routes.has(entry.route), entry.id).toBe(true);
		}
	});

	it('每个区块 id 都真实写在对应该视图的 DOM 里', () => {
		for (const entry of SETTINGS_CATALOG) {
			const file = ROUTE_FILES[entry.route];
			expect(file, entry.route).toBeTruthy();
			const source = readFileSync(resolve(__dirname, '../src/views', file), 'utf8');
			expect(source, `${file} 缺少 id="${entry.id}"`).toContain(`id="${entry.id}"`);
		}
	});

	it('页面标题映射完整', () => {
		for (const page of SETTINGS_PAGES) {
			expect(settingsPageTitle(page.route)).toBe(page.title);
		}
		expect(settingsPageTitle('/settings/unknown')).toBe('系统设置');
	});
});

describe('settingsCatalog —— 搜索匹配', () => {
	it('按区块标题匹配', () => {
		const results = searchSettings('评论排序');
		expect(results.map((entry) => entry.id)).toContain('setting-sort');
	});

	it('合并后的区块关键词指向新的分组', () => {
		expect(searchSettings('置顶').map((entry) => entry.id)).toContain('setting-likes');
		expect(searchSettings('博主赞').map((entry) => entry.id)).toContain('setting-likes');
		expect(searchSettings('自动关闭').map((entry) => entry.id)).toContain('setting-closed-posts');
	});

	it('按常见叫法匹配（SMTP / 黑名单 / 登录有效期）', () => {
		expect(searchSettings('SMTP').map((entry) => entry.id)).toContain('setting-smtp');
		expect(searchSettings('黑名单').map((entry) => entry.id)).toEqual(
			expect.arrayContaining(['setting-ip-blacklist', 'setting-email-blacklist'])
		);
		expect(searchSettings('登录有效期').map((entry) => entry.id)).toContain(
			'setting-account-login'
		);
	});

	it('按后端设置键匹配', () => {
		expect(searchSettings('comment_sort_options').map((entry) => entry.id)).toContain(
			'setting-sort'
		);
		expect(searchSettings('mail_log_retention_days').map((entry) => entry.id)).toContain(
			'setting-mail-log'
		);
		expect(searchSettings('email_notify_new_comment').map((entry) => entry.id)).toContain(
			'setting-notifications'
		);
		expect(searchSettings('webhook_url').map((entry) => entry.id)).toContain('setting-webhook');
	});

	it('多个关键词是 AND 关系，大小写不敏感', () => {
		expect(searchSettings('排序 热门').map((entry) => entry.id)).toContain('setting-sort');
		expect(searchSettings('smtp 端口').map((entry) => entry.id)).toContain('setting-smtp');
	});

	it('空查询返回空数组', () => {
		expect(searchSettings('')).toEqual([]);
		expect(searchSettings('   ')).toEqual([]);
	});
});

describe('Settings —— 搜索交互与跳转', () => {
	it('无搜索词时展示 9 张入口卡片', async () => {
		await mountSettings();
		expect(wrapper.findAll('[data-test="settings-card"]')).toHaveLength(9);
		expect(wrapper.find('[data-test="settings-search-results"]').exists()).toBe(false);
	});

	it('输入关键词后展示匹配结果并隐藏卡片', async () => {
		await mountSettings();
		await search('排序');
		expect(wrapper.find('[data-test="settings-search-results"]').exists()).toBe(true);
		expect(wrapper.findAll('[data-test="settings-card"]')).toHaveLength(0);
		const results = wrapper.findAll('[data-test="settings-search-result"]');
		expect(results.length).toBeGreaterThan(0);
		expect(wrapper.text()).toContain('评论排序');
		expect(wrapper.find('[data-test="settings-search-count"]').text()).toContain('找到');
	});

	it('点结果跳到对应页面并带区块 hash', async () => {
		await mountSettings();
		await search('SMTP');
		const result = wrapper
			.findAll('[data-test="settings-search-result"]')
			.find((item) => item.attributes('data-section') === 'setting-smtp');
		expect(result).toBeTruthy();
		await result.trigger('click');
		expect(pushSpy).toHaveBeenCalledWith({ path: '/settings/email', hash: '#setting-smtp' });
		// 跳转后清空搜索词，回到卡片视图
		expect(wrapper.find('[data-test="settings-search"]').element.value).toBe('');
	});

	it('回车打开第一条结果', async () => {
		await mountSettings();
		await search('登录有效期');
		const first = wrapper.findAll('[data-test="settings-search-result"]')[0];
		await wrapper.find('[data-test="settings-search"]').trigger('keydown.enter');
		expect(pushSpy).toHaveBeenCalledWith({
			path: first.attributes('data-route'),
			hash: `#${first.attributes('data-section')}`,
		});
	});

	it('Esc 与清空按钮都能恢复卡片视图', async () => {
		await mountSettings();
		await search('排序');
		await wrapper.find('[data-test="settings-search"]').trigger('keydown.esc');
		expect(wrapper.findAll('[data-test="settings-card"]')).toHaveLength(9);

		await search('SMTP');
		await wrapper.find('[data-test="settings-search-clear"]').trigger('click');
		expect(wrapper.findAll('[data-test="settings-card"]')).toHaveLength(9);
	});

	it('无匹配时给出空态提示', async () => {
		await mountSettings();
		await search('绝对不存在的设置项 xyz');
		expect(wrapper.find('[data-test="settings-search-empty"]').exists()).toBe(true);
		expect(wrapper.findAll('[data-test="settings-search-result"]')).toHaveLength(0);
	});
});

describe('Settings —— en-US 下搜索', () => {
	it('目录标题与关键词已解析为英文，搜索与页面交互可用', async () => {
		setLocale('en-US');
		expect(SETTINGS_PAGES.map((page) => page.title)).toEqual([
			'Basic settings',
			'Account security',
			'Notification settings',
			'Access control',
			'Link security',
			'Human verification',
			'Emoji settings',
			'Avatar settings',
			'Data management',
		]);
		const smtp = SETTINGS_CATALOG.find((entry) => entry.id === 'setting-smtp');
		expect(smtp.title).toBe('SMTP server');
		expect(smtp.keywords).toContain('port');
		expect(smtp.keywords.every((keyword) => !keyword.startsWith('settings.'))).toBe(true);
		expect(searchSettings('blacklist').map((entry) => entry.id)).toEqual(
			expect.arrayContaining(['setting-ip-blacklist', 'setting-email-blacklist'])
		);
		expect(searchSettings('sorting').map((entry) => entry.id)).toContain('setting-sort');

		await mountSettings();
		await search('sorting');
		expect(wrapper.find('[data-test="settings-search-results"]').exists()).toBe(true);
		expect(wrapper.text()).toContain('Comment sorting');
		expect(wrapper.find('[data-test="settings-search-count"]').text()).toContain('Found');
	});
});
