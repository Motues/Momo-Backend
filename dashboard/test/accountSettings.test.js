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
