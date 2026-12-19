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

import AccountSettings from '../src/views/AccountSettings.vue';
import { createTestRouter, AdminLayoutStub } from './support/harness.js';

let router;
let wrapper;
let errorSpy;

const mountPage = async (data = {}) => {
	requestMock.get.mockResolvedValue({ code: 200, data });
	router = await createTestRouter('/settings/account');
	wrapper = mount(AccountSettings, {
		global: { plugins: [router], stubs: { AdminLayout: AdminLayoutStub } },
	});
	await flushPromises();
	return wrapper;
};

const ttlInput = () => wrapper.get('[data-test="admin-token-ttl"]');
const saveTtlButton = () => wrapper.get('[data-test="admin-token-ttl-save"]');

beforeEach(() => {
	localStorage.clear();
	Object.values(requestMock).forEach((fn) => fn.mockClear());
	Object.values(toastMock).forEach((fn) => fn.mockClear());
	errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	if (wrapper) wrapper.unmount();
	wrapper = undefined;
	errorSpy.mockRestore();
	vi.useRealTimers();
});

describe('AccountSettings - 登录有效期（加载）', () => {
	it('挂载时以 type=account 拉取设置', async () => {
		await mountPage();
		expect(requestMock.get).toHaveBeenCalledWith('/admin/settings', { params: { type: 'account' } });
	});

	it('未配置时默认 60 分钟，并展示说明文案', async () => {
		await mountPage({});
		expect(wrapper.vm.tokenTtlMinutes).toBe(60);
		expect(ttlInput().element.value).toBe('60');
		expect(wrapper.text()).toContain('默认 60 分钟，范围 1–43200');
	});

	it('回填已保存的有效期', async () => {
		await mountPage({ admin_token_ttl_minutes: '120' });
		expect(wrapper.vm.tokenTtlMinutes).toBe(120);
		expect(ttlInput().element.value).toBe('120');
	});

	it('脏值回落 60，越界夹取到 1–43200', async () => {
		await mountPage({ admin_token_ttl_minutes: 'abc' });
		expect(wrapper.vm.tokenTtlMinutes).toBe(60);

		wrapper.unmount();
		await mountPage({ admin_token_ttl_minutes: '0' });
		expect(wrapper.vm.tokenTtlMinutes).toBe(1);

		wrapper.unmount();
		await mountPage({ admin_token_ttl_minutes: '999999' });
		expect(wrapper.vm.tokenTtlMinutes).toBe(43200);
	});
});

describe('AccountSettings - 登录有效期（保存）', () => {
	it('保存时只提交 admin_token_ttl_minutes（字符串）', async () => {
		requestMock.put.mockResolvedValue({ code: 200 });
		await mountPage();
		await ttlInput().setValue('90');
		await saveTtlButton().trigger('click');
		await flushPromises();

		expect(requestMock.put).toHaveBeenCalledWith('/admin/settings', {
			admin_token_ttl_minutes: '90',
		});
		expect(toastMock.success).toHaveBeenCalledWith('登录有效期已保存');
		expect(wrapper.find('[data-test="admin-token-ttl-saved"]').exists()).toBe(true);
	});

	it('保存成功标记 3 秒后自动隐藏', async () => {
		requestMock.put.mockResolvedValue({ code: 200 });
		await mountPage();
		vi.useFakeTimers();
		await saveTtlButton().trigger('click');
		await vi.advanceTimersByTimeAsync(10);
		expect(wrapper.find('[data-test="admin-token-ttl-saved"]').exists()).toBe(true);
		await vi.advanceTimersByTimeAsync(3000);
		expect(wrapper.find('[data-test="admin-token-ttl-saved"]').exists()).toBe(false);
	});

	it('小于 1 的取值拒绝保存并提示', async () => {
		await mountPage();
		await ttlInput().setValue('0');
		await saveTtlButton().trigger('click');
		await flushPromises();
		expect(toastMock.warning).toHaveBeenCalledWith('登录有效期必须是 1-43200 之间的整数');
		expect(requestMock.put).not.toHaveBeenCalled();
	});

	it('大于 43200 的取值拒绝保存并提示', async () => {
		await mountPage();
		await ttlInput().setValue('43201');
		await saveTtlButton().trigger('click');
		await flushPromises();
		expect(toastMock.warning).toHaveBeenCalledWith('登录有效期必须是 1-43200 之间的整数');
		expect(requestMock.put).not.toHaveBeenCalled();
	});

	it('保存失败时提示错误', async () => {
		requestMock.put.mockRejectedValue(new Error('boom'));
		await mountPage();
		await saveTtlButton().trigger('click');
		await flushPromises();
		expect(toastMock.error).toHaveBeenCalled();
	});
});

describe('AccountSettings - 修改凭据', () => {
	const changeButton = () => wrapper.findAll('button').find((b) => b.text() === '修改凭据');
	const fillPassword = async ({ oldPassword, newPassword, confirm }) => {
		const inputs = wrapper.findAll('input[type="password"]');
		await inputs[0].setValue(oldPassword);
		await inputs[1].setValue(newPassword);
		await inputs[2].setValue(confirm);
	};

	it('6 位数字新密码提示至少 8 位且不发请求', async () => {
		await mountPage({ admin_name: 'admin' });
		await fillPassword({ oldPassword: 'oldpass1', newPassword: '123456', confirm: '123456' });
		await changeButton().trigger('click');
		await flushPromises();
		expect(toastMock.warning).toHaveBeenCalledWith('密码长度不能少于 8 位');
		expect(wrapper.text()).toContain('密码长度不能少于 8 位');
		expect(requestMock.put).not.toHaveBeenCalled();
	});

	it('8 位新密码正常提交，并展示后端失败原因', async () => {
		requestMock.put.mockRejectedValue(new Error('Current credentials are incorrect'));
		await mountPage({ admin_name: 'admin' });
		await fillPassword({ oldPassword: 'wrongpass', newPassword: 'newpass1', confirm: 'newpass1' });
		await changeButton().trigger('click');
		await flushPromises();
		expect(requestMock.put).toHaveBeenCalledWith('/admin/password', {
			old_name: 'admin',
			old_password: 'wrongpass',
			new_name: 'admin',
			new_password: 'newpass1',
		});
		expect(toastMock.error).toHaveBeenCalledWith('当前用户名或密码不正确');
	});

	it('只改用户名时 new_password 留空，不把当前密码当新密码提交', async () => {
		requestMock.put.mockResolvedValue({ code: 200 });
		await mountPage({ admin_name: 'admin' });
		await wrapper.find('input[placeholder="留空则不修改"]').setValue('newadmin');
		await fillPassword({ oldPassword: 'abc', newPassword: '', confirm: '' });
		await changeButton().trigger('click');
		await flushPromises();
		expect(requestMock.put).toHaveBeenCalledWith('/admin/password', {
			old_name: 'admin',
			old_password: 'abc',
			new_name: 'newadmin',
			new_password: '',
		});
	});

	it('新用户名与原用户名相同且未填新密码时提示', async () => {
		await mountPage({ admin_name: 'admin' });
		await wrapper.find('input[placeholder="留空则不修改"]').setValue('admin');
		await fillPassword({ oldPassword: 'abc', newPassword: '', confirm: '' });
		await changeButton().trigger('click');
		await flushPromises();
		expect(toastMock.warning).toHaveBeenCalledWith('请填写新用户名或新密码');
		expect(requestMock.put).not.toHaveBeenCalled();
	});
});

describe('AccountSettings - 会话与登录历史', () => {
	it('展示当前会话与登录历史', async () => {
		await mountPage({
			admin_name: 'admin',
			sessions: [
				{ id: 's1', current: true, ip: '1.2.3.4', createdAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T01:00:00.000Z', userAgent: 'UA' },
			],
			history: [
				{ time: '2026-01-01T00:00:00.000Z', username: 'admin', ip: '1.2.3.4', success: true, reason: '' },
				{ time: '2026-01-01T00:01:00.000Z', username: 'admin', ip: '5.6.7.8', success: false, reason: 'invalid_credentials' },
			],
		});
		expect(wrapper.get('[data-test="sessions-list"]').text()).toContain('当前会话');
		expect(wrapper.get('[data-test="login-history-list"]').text()).toContain('1.2.3.4');
		expect(wrapper.get('[data-test="login-history-list"]').text()).toContain('失败');
	});

	it('吊销全部会话会确认、调用接口并清除 token', async () => {
		requestMock.post.mockResolvedValue({ code: 200 });
		const originalConfirm = window.confirm;
		const confirmSpy = vi.fn(() => true);
		window.confirm = confirmSpy;
		localStorage.setItem('token', 't');
		await mountPage({ admin_name: 'admin', sessions: [], history: [] });
		await wrapper.get('[data-test="revoke-all-sessions"]').trigger('click');
		await flushPromises();
		expect(confirmSpy).toHaveBeenCalled();
		expect(requestMock.post).toHaveBeenCalledWith('/admin/security/sessions/revoke-all');
		expect(localStorage.getItem('token')).toBeNull();
		expect(toastMock.success).toHaveBeenCalledWith('已吊销全部会话，请重新登录');
		window.confirm = originalConfirm;
	});
});
