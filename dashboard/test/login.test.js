import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';

/* ---------- 依赖 mock ---------- */
const requestMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
const toastMock = vi.hoisted(() => ({
	success: vi.fn(),
	error: vi.fn(),
	warning: vi.fn(),
	info: vi.fn(),
}));

vi.mock('../src/utils/request.js', () => ({ default: requestMock }));
vi.mock('../src/utils/toast.js', () => ({ default: toastMock }));

import Login from '../src/views/Login.vue';
import { createTestRouter } from './support/harness.js';
import { API_URL_REQUIREMENT } from '../src/utils/apiUrl.js';
import {
	locale,
	initLocale,
	resetLocaleForTests,
	LOCALE_STORAGE_KEY,
} from '../src/i18n/index.js';

const API_INPUT = 'input[placeholder="后端 API 地址"]';
const NAME_INPUT = 'input[placeholder="用户名"]';
const PASSWORD_INPUT = 'input[placeholder="密码"]';
const SUBMIT = 'button[type="submit"]';

let router;
let pushSpy;
let wrapper;

const mountLogin = async () => {
	router = await createTestRouter('/login');
	pushSpy = vi.spyOn(router, 'push');
	wrapper = mount(Login, { global: { plugins: [router] }, attachTo: document.body });
	await flushPromises();
	return wrapper;
};

const submitLogin = async () => {
	await wrapper.find('form').trigger('submit');
	await flushPromises();
};

const fill = async ({ apiUrl, name, password } = {}) => {
	if (apiUrl !== undefined) await wrapper.find(API_INPUT).setValue(apiUrl);
	if (name !== undefined) await wrapper.find(NAME_INPUT).setValue(name);
	if (password !== undefined) await wrapper.find(PASSWORD_INPUT).setValue(password);
};

beforeEach(async () => {
	localStorage.clear();
	resetLocaleForTests();
	Object.values(requestMock).forEach((fn) => fn.mockClear());
	Object.values(toastMock).forEach((fn) => fn.mockClear());
	requestMock.post.mockResolvedValue({ code: 200, token: 'token-1' });
});

afterEach(() => {
	if (wrapper) wrapper.unmount();
	wrapper = undefined;
	pushSpy?.mockRestore();
	resetLocaleForTests();
});

describe('Login - 初始状态', () => {
	it('localStorage 有 apiUrl 时作为默认值', async () => {
		localStorage.setItem('apiUrl', 'https://saved.example.com');
		await mountLogin();
		expect(wrapper.find(API_INPUT).element.value).toBe('https://saved.example.com');
	});

	it('localStorage 没有 apiUrl 时回落到 window.location.origin', async () => {
		await mountLogin();
		expect(wrapper.find(API_INPUT).element.value).toBe(window.location.origin);
	});

	it('用户名与密码默认为空', async () => {
		await mountLogin();
		expect(wrapper.find(NAME_INPUT).element.value).toBe('');
		expect(wrapper.find(PASSWORD_INPUT).element.value).toBe('');
	});

	it('默认同源 http 地址不产生安全提示', async () => {
		await mountLogin();
		expect(window.location.origin.startsWith('http://')).toBe(true);
		expect(wrapper.text()).not.toContain(API_URL_REQUIREMENT());
	});

	it('非法 API 地址输入框带 aria-invalid / aria-describedby', async () => {
		await mountLogin();
		await fill({ apiUrl: 'http://evil.com' });
		const input = wrapper.find(API_INPUT);
		expect(input.attributes('aria-invalid')).toBe('true');
		expect(input.attributes('aria-describedby')).toBe('api-url-warning');
		expect(wrapper.find('#api-url-warning').attributes('role')).toBe('alert');
	});

	it('初始不显示改密弹窗', async () => {
		await mountLogin();
		expect(wrapper.text()).not.toContain('安全保护');
	});
});

describe('Login - API 地址安全提示', () => {
	it('https 地址不提示', async () => {
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com' });
		expect(wrapper.text()).not.toContain(API_URL_REQUIREMENT());
	});

	it('本机 http 地址不提示', async () => {
		await mountLogin();
		await fill({ apiUrl: 'http://127.0.0.1:3000' });
		expect(wrapper.text()).not.toContain(API_URL_REQUIREMENT());
	});

	it('相对路径不提示', async () => {
		await mountLogin();
		await fill({ apiUrl: '/api' });
		expect(wrapper.text()).not.toContain(API_URL_REQUIREMENT());
	});

	it('空字符串不提示（避免初次进入就报红）', async () => {
		await mountLogin();
		await fill({ apiUrl: '' });
		expect(wrapper.text()).not.toContain(API_URL_REQUIREMENT());
	});

	it.each([
		['跨源明文 http', 'http://evil.com'],
		['缺少 scheme', 'evil.com'],
		['协议相对地址', '//evil.com'],
		['javascript:', 'javascript:alert(1)'],
	])('%s 会显示安全要求提示', async (_label, value) => {
		await mountLogin();
		await fill({ apiUrl: value });
		expect(wrapper.text()).toContain(API_URL_REQUIREMENT());
	});
});

describe('Login - 登录表单校验', () => {
	it('用户名与密码都为空时不发请求并提示', async () => {
		await mountLogin();
		await submitLogin();
		expect(toastMock.warning).toHaveBeenCalledWith('请填写用户名和密码');
		expect(requestMock.post).not.toHaveBeenCalled();
	});

	it('只填用户名时不发请求', async () => {
		await mountLogin();
		await fill({ name: 'admin' });
		await submitLogin();
		expect(toastMock.warning).toHaveBeenCalledWith('请填写用户名和密码');
		expect(requestMock.post).not.toHaveBeenCalled();
	});

	it('只填密码时不发请求', async () => {
		await mountLogin();
		await fill({ password: 'secret' });
		await submitLogin();
		expect(requestMock.post).not.toHaveBeenCalled();
	});
});

describe('Login - API 地址白名单（防 token 外发）', () => {
	it.each([
		['跨源 http', 'http://evil.com'],
		['协议相对地址', '//evil.com'],
		['缺少 scheme', 'evil.com'],
		['javascript 伪协议', 'javascript:alert(1)'],
	])('地址为 %s 时拒绝登录', async (_label, value) => {
		await mountLogin();
		await fill({ apiUrl: value, name: 'admin', password: 'secret' });
		await submitLogin();
		expect(requestMock.post).not.toHaveBeenCalled();
		expect(toastMock.error).toHaveBeenCalledWith(`API 地址无效：${API_URL_REQUIREMENT()}`);
		expect(localStorage.getItem('apiUrl')).toBeNull();
	});

	it('非法地址不会覆盖已有的 apiUrl', async () => {
		localStorage.setItem('apiUrl', 'https://good.example.com');
		await mountLogin();
		await fill({ apiUrl: 'http://evil.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(localStorage.getItem('apiUrl')).toBe('https://good.example.com');
	});

	it('合法地址会被写入 localStorage', async () => {
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(localStorage.getItem('apiUrl')).toBe('https://api.example.com');
	});

	it('结尾斜杠会被归一化后写入', async () => {
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com/', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(localStorage.getItem('apiUrl')).toBe('https://api.example.com');
	});
});

describe('Login - 登录成功路径', () => {
	it('携带用户名密码请求 /admin/login', async () => {
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(requestMock.post).toHaveBeenCalledWith('/admin/login', { name: 'admin', password: 'secret' });
	});

	it('写入 token 与 admin_name', async () => {
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(localStorage.getItem('token')).toBe('token-1');
		expect(localStorage.getItem('admin_name')).toBe('admin');
	});

	it('提示欢迎并跳转首页', async () => {
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(toastMock.success).toHaveBeenCalledWith('欢迎回来');
		expect(pushSpy).toHaveBeenCalledWith('/');
	});

	it('needChangePassword 为 true 时弹出改密弹窗且不跳转', async () => {
		requestMock.post.mockResolvedValue({ code: 200, token: 't', needChangePassword: true });
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(wrapper.text()).toContain('安全保护');
		expect(toastMock.success).toHaveBeenCalledWith('欢迎回来');
		expect(pushSpy).not.toHaveBeenCalled();
		expect(localStorage.getItem('token')).toBe('t');
	});

	it('业务 code 不是 200 时不写入 token、不跳转', async () => {
		requestMock.post.mockResolvedValue({ code: 400, message: '密码错误' });
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'wrong' });
		await submitLogin();
		expect(localStorage.getItem('token')).toBeNull();
		expect(pushSpy).not.toHaveBeenCalled();
	});

	it('请求期间按钮禁用并显示「验证中...」', async () => {
		let resolvePost;
		requestMock.post.mockReturnValue(new Promise((resolve) => { resolvePost = resolve; }));
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await wrapper.find('form').trigger('submit');
		await flushPromises();
		expect(wrapper.find(SUBMIT).text()).toBe('验证中...');
		expect(wrapper.find(SUBMIT).attributes('disabled')).toBeDefined();
		resolvePost({ code: 200, token: 't' });
		await flushPromises();
		expect(wrapper.find(SUBMIT).text()).toBe('登录');
		expect(wrapper.find(SUBMIT).attributes('disabled')).toBeUndefined();
	});

	it('请求失败时提示并恢复按钮状态', async () => {
		requestMock.post.mockRejectedValue(new Error(''));
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(toastMock.error).toHaveBeenCalledWith('登录失败，请检查配置');
		expect(wrapper.find(SUBMIT).text()).toBe('登录');
		expect(localStorage.getItem('token')).toBeNull();
	});

	it('登录失败时展示后端返回的具体原因', async () => {
		requestMock.post.mockRejectedValue(new Error('Invalid username or password'));
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'wrong' });
		await submitLogin();
		expect(toastMock.error).toHaveBeenCalledWith('用户名或密码错误');
	});

	it('非法地址时按钮不会卡在加载态', async () => {
		await mountLogin();
		await fill({ apiUrl: 'http://evil.com', name: 'admin', password: 'secret' });
		await submitLogin();
		expect(wrapper.find(SUBMIT).text()).toBe('登录');
		expect(wrapper.find(SUBMIT).attributes('disabled')).toBeUndefined();
	});
});

describe('Login - 清除按钮', () => {
	it('清空用户名与密码但保留 API 地址', async () => {
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'admin', password: 'secret' });
		await wrapper.findAll('button').find((b) => b.text() === '清除').trigger('click');
		expect(wrapper.find(NAME_INPUT).element.value).toBe('');
		expect(wrapper.find(PASSWORD_INPUT).element.value).toBe('');
		expect(wrapper.find(API_INPUT).element.value).toBe('https://api.example.com');
	});

	it('清除不会发起请求', async () => {
		await mountLogin();
		await fill({ name: 'admin', password: 'secret' });
		await wrapper.findAll('button').find((b) => b.text() === '清除').trigger('click');
		expect(requestMock.post).not.toHaveBeenCalled();
	});
});

describe('Login - 深浅模式切换', () => {
	const toggle = () => wrapper.find('[data-test="login-theme-toggle"]');

	it('右上角渲染主题切换按钮，浅色下显示月亮图标', async () => {
		localStorage.setItem('momo_dashboard_theme', 'light');
		document.documentElement.dataset.theme = 'light';
		await mountLogin();
		expect(toggle().exists()).toBe(true);
		expect(toggle().find('i').classes()).toContain('fa-sun');
		expect(toggle().attributes('title')).toBe('当前主题：浅色，点击切换为深色');
		expect(toggle().attributes('aria-label')).toBe('当前主题：浅色，点击切换为深色');
	});

	it('点击切换为深色：写入偏好、更新 data-theme 与图标', async () => {
		localStorage.setItem('momo_dashboard_theme', 'light');
		document.documentElement.dataset.theme = 'light';
		await mountLogin();
		await toggle().trigger('click');
		expect(localStorage.getItem('momo_dashboard_theme')).toBe('dark');
		expect(document.documentElement.dataset.theme).toBe('dark');
		expect(toggle().find('i').classes()).toContain('fa-moon');
		expect(toggle().attributes('title')).toBe('当前主题：深色，点击切换为跟随系统');
	});

	it('深色 → 跟随系统 → 浅色三态循环', async () => {
		localStorage.setItem('momo_dashboard_theme', 'dark');
		document.documentElement.dataset.theme = 'dark';
		await mountLogin();
		await toggle().trigger('click');
		expect(localStorage.getItem('momo_dashboard_theme')).toBe('system');
		expect(toggle().find('i').classes()).toContain('fa-circle-half-stroke');
		expect(toggle().attributes('data-theme-preference')).toBe('system');

		await toggle().trigger('click');
		expect(localStorage.getItem('momo_dashboard_theme')).toBe('light');
		expect(document.documentElement.dataset.theme).toBe('light');
		expect(toggle().find('i').classes()).toContain('fa-sun');
	});

	it('登录输入框使用可见边框变量（深色下不再是 border-none）', async () => {
		await mountLogin();
		for (const selector of [API_INPUT, NAME_INPUT, PASSWORD_INPUT]) {
			const classes = wrapper.find(selector).classes();
			expect(classes, selector).toContain('border');
			expect(classes.join(' '), selector).toContain('border-[var(--login-input-border)]');
			expect(classes, selector).not.toContain('border-none');
		}
	});
});

describe('Login - 语言切换', () => {
	const toggle = () => wrapper.find('[data-test="login-locale-toggle"]');

	it('右上角渲染语言切换按钮，默认为简体中文且可访问', async () => {
		await mountLogin();
		expect(toggle().exists()).toBe(true);
		expect(toggle().attributes('data-locale')).toBe('zh-CN');
		expect(toggle().find('.fa-language').exists()).toBe(true);
		expect(toggle().text()).toContain('简体中文');
		expect(toggle().attributes('title')).toBe('当前语言：简体中文，点击切换为English');
		expect(toggle().attributes('aria-label')).toBe('当前语言：简体中文，点击切换为English');
	});

	it('点击切换为 English：立即更新界面、持久化并同步 html lang', async () => {
		await mountLogin();
		await toggle().trigger('click');
		expect(locale.value).toBe('en-US');
		expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en-US');
		expect(document.documentElement.lang).toBe('en-US');
		expect(toggle().text()).toContain('English');
		expect(toggle().attributes('title')).toBe('Current language: English. Click to switch to 简体中文');
		expect(wrapper.text()).toContain('Welcome to the admin console');
		expect(wrapper.find('input[placeholder="Username"]').exists()).toBe(true);
		expect(wrapper.find('input[placeholder="Password"]').exists()).toBe(true);
		expect(wrapper.find(SUBMIT).text()).toBe('Sign in');
	});

	it('再次点击切回简体中文', async () => {
		await mountLogin();
		await toggle().trigger('click');
		await toggle().trigger('click');
		expect(locale.value).toBe('zh-CN');
		expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh-CN');
		expect(wrapper.text()).toContain('欢迎登录管理系统');
		expect(toggle().attributes('data-locale')).toBe('zh-CN');
	});

	it('刷新后按 localStorage 保持英文界面', async () => {
		await mountLogin();
		await toggle().trigger('click');
		wrapper.unmount();
		wrapper = undefined;
		resetLocaleForTests();
		initLocale();
		await mountLogin();
		expect(locale.value).toBe('en-US');
		expect(wrapper.text()).toContain('Welcome to the admin console');
		expect(wrapper.find('input[placeholder="Username"]').exists()).toBe(true);
	});
});

describe('Login - 首次登录改密弹窗', () => {
	const openPasswordModal = async () => {
		requestMock.post.mockResolvedValue({ code: 200, token: 't', needChangePassword: true });
		await mountLogin();
		await fill({ apiUrl: 'https://api.example.com', name: 'old-admin', password: 'old-pass' });
		await submitLogin();
	};

	const fillPasswordForm = async ({ newName = 'new-admin', newPassword = 'newpass1', confirm = 'newpass1' } = {}) => {
		await wrapper.find('input[placeholder="新用户名"]').setValue(newName);
		await wrapper.find('input[placeholder="新密码"]').setValue(newPassword);
		await wrapper.find('input[placeholder="确认新密码"]').setValue(confirm);
	};

	it('展示改密表单的输入框', async () => {
		await openPasswordModal();
		expect(wrapper.find('input[placeholder="新用户名"]').exists()).toBe(true);
		expect(wrapper.find('input[placeholder="新密码"]').exists()).toBe(true);
		expect(wrapper.find('input[placeholder="确认新密码"]').exists()).toBe(true);
	});

	it('进入弹窗时预填当前用户名并默认聚焦新密码输入框', async () => {
		await openPasswordModal();
		await wrapper.vm.$nextTick();
		await flushPromises();
		expect(wrapper.find('input[placeholder="新用户名"]').element.value).toBe('old-admin');
		expect(document.activeElement).toBe(wrapper.find('input[placeholder="新密码"]').element);
	});

	it('弹窗具备 dialog 语义、规则说明与密码强度提示', async () => {
		await openPasswordModal();
		const dialog = wrapper.get('[data-test="password-modal"]');
		expect(dialog.attributes('role')).toBe('dialog');
		expect(dialog.attributes('aria-modal')).toBe('true');
		expect(dialog.attributes('aria-labelledby')).toBe('password-modal-title');
		expect(wrapper.text()).toContain('至少 8 位');

		const passwordInput = wrapper.find('input[placeholder="新密码"]');
		await passwordInput.setValue('Abcd1234');
		expect(wrapper.get('[data-test="password-strength"]').text()).toContain('中');
		await passwordInput.setValue('Abcd1234!');
		expect(wrapper.get('[data-test="password-strength"]').text()).toContain('强');
		await passwordInput.setValue('abc');
		expect(wrapper.get('[data-test="password-strength"]').text()).toContain('弱');
		expect(passwordInput.attributes('aria-invalid')).toBe('true');
		expect(passwordInput.attributes('aria-describedby')).toContain('password-error');
	});

	it('支持切换新密码与确认密码的显隐', async () => {
		await openPasswordModal();
		const passwordInput = wrapper.find('input[placeholder="新密码"]');
		expect(passwordInput.attributes('type')).toBe('password');
		await wrapper.get('button[aria-label="显示新密码"]').trigger('click');
		expect(wrapper.find('input[placeholder="新密码"]').attributes('type')).toBe('text');
		await wrapper.get('button[aria-label="隐藏新密码"]').trigger('click');
		expect(wrapper.find('input[placeholder="新密码"]').attributes('type')).toBe('password');

		const confirmInput = wrapper.find('input[placeholder="确认新密码"]');
		expect(confirmInput.attributes('type')).toBe('password');
		await wrapper.get('button[aria-label="显示确认密码"]').trigger('click');
		expect(wrapper.find('input[placeholder="确认新密码"]').attributes('type')).toBe('text');
	});

	it('检测到 CapsLock 开启时显示提示', async () => {
		await openPasswordModal();
		const input = wrapper.find('input[placeholder="新密码"]').element;
		const event = new KeyboardEvent('keydown', { key: 'A' });
		event.getModifierState = () => true;
		input.dispatchEvent(event);
		await wrapper.vm.$nextTick();
		expect(wrapper.find('[data-test="caps-lock-hint"]').exists()).toBe(true);
	});

	it('按 Esc 关闭弹窗并清除登录 token', async () => {
		await openPasswordModal();
		expect(localStorage.getItem('token')).toBe('t');
		await wrapper.get('[data-test="password-modal"]').trigger('keydown', { key: 'Escape' });
		await flushPromises();
		expect(wrapper.text()).not.toContain('安全保护');
		expect(localStorage.getItem('token')).toBeNull();
	});

	it('两次密码不一致时提示且不发请求', async () => {
		await openPasswordModal();
		requestMock.put.mockClear();
		await fillPasswordForm({ newPassword: 'newpass1', confirm: 'other' });
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(toastMock.warning).toHaveBeenCalledWith('两次输入的密码不一致');
		expect(requestMock.put).not.toHaveBeenCalled();
	});

	it('6 位数字密码提示至少 8 位且不发请求', async () => {
		await openPasswordModal();
		requestMock.put.mockClear();
		await fillPasswordForm({ newPassword: '123456', confirm: '123456' });
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(toastMock.warning).toHaveBeenCalledWith('密码长度不能少于 8 位');
		expect(requestMock.put).not.toHaveBeenCalled();
	});

	it('缺少确认密码时提示不一致', async () => {
		await openPasswordModal();
		requestMock.put.mockClear();
		await wrapper.find('input[placeholder="新用户名"]').setValue('new-admin');
		await wrapper.find('input[placeholder="新密码"]').setValue('newpass1');
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(toastMock.warning).toHaveBeenCalledWith('两次输入的密码不一致');
		expect(requestMock.put).not.toHaveBeenCalled();
	});

	it('实时校验：密码过短展示错误样式与提示', async () => {
		await openPasswordModal();
		await wrapper.find('input[placeholder="新密码"]').setValue('ab');
		expect(wrapper.text()).toContain('密码长度不能少于 8 位');
	});

	it('实时校验：两次不一致展示提示', async () => {
		await openPasswordModal();
		await wrapper.find('input[placeholder="新密码"]').setValue('abcd1234');
		await wrapper.find('input[placeholder="确认新密码"]').setValue('abcd1235');
		expect(wrapper.text()).toContain('两次输入的密码不一致');
	});

	it('实时校验：合法输入不再展示错误提示', async () => {
		await openPasswordModal();
		await fillPasswordForm();
		expect(wrapper.text()).not.toContain('密码长度不能少于 8 位');
		expect(wrapper.text()).not.toContain('两次输入的密码不一致');
	});

	it('提交旧凭据与新凭据到 /admin/password', async () => {
		await openPasswordModal();
		requestMock.put.mockResolvedValue({ code: 200 });
		await fillPasswordForm();
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
			expect(requestMock.put).toHaveBeenCalledWith('/admin/password', {
			old_name: 'old-admin',
			old_password: 'old-pass',
			new_name: 'new-admin',
			new_password: 'newpass1',
		});
	});

	it('改密成功后清除 token 并关闭弹窗', async () => {
		await openPasswordModal();
		requestMock.put.mockResolvedValue({ code: 200 });
		await fillPasswordForm();
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(toastMock.success).toHaveBeenCalledWith('管理员凭据已更新，请重新登录');
		expect(localStorage.getItem('token')).toBeNull();
		expect(wrapper.text()).not.toContain('安全保护');
	});

	it('改密成功后清空登录表单的凭据', async () => {
		await openPasswordModal();
		requestMock.put.mockResolvedValue({ code: 200 });
		await fillPasswordForm();
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(wrapper.find(NAME_INPUT).element.value).toBe('');
		expect(wrapper.find(PASSWORD_INPUT).element.value).toBe('');
	});

	it('改密请求失败时展示后端给出的原因', async () => {
		await openPasswordModal();
		requestMock.put.mockRejectedValue(new Error('New password must be at least 8 characters'));
		await fillPasswordForm();
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(toastMock.error).toHaveBeenCalledWith('密码长度不能少于 8 位');
	});

	it('改密请求失败且没有原因时回落到默认提示', async () => {
		await openPasswordModal();
		requestMock.put.mockRejectedValue(new Error(''));
		await fillPasswordForm();
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(toastMock.error).toHaveBeenCalledWith('密码更新失败');
	});

	it('改密请求失败后按钮恢复可用', async () => {
		await openPasswordModal();
		requestMock.put.mockRejectedValue(new Error('boom'));
		await fillPasswordForm();
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		const submitBtn = wrapper.findAll('form')[1].find('button[type="submit"]');
		expect(submitBtn.text()).toBe('确认更新');
		expect(submitBtn.attributes('disabled')).toBeUndefined();
	});

	it('改密成功后 token 被清除，故不会写入新 token', async () => {
		await openPasswordModal();
		requestMock.put.mockResolvedValue({ code: 200 });
		await fillPasswordForm();
		await wrapper.findAll('form')[1].trigger('submit');
		await flushPromises();
		expect(localStorage.getItem('token')).toBeNull();
	});
});
