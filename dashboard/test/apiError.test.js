import { describe, it, expect, beforeEach, vi } from 'vitest';

const toastMock = vi.hoisted(() => ({
	success: vi.fn(),
	error: vi.fn(),
	warning: vi.fn(),
	info: vi.fn(),
}));

vi.mock('../src/utils/toast.js', () => ({ default: toastMock }));

import {
	translateErrorMessage,
	getErrorData,
	resolveErrorMessage,
	resolveErrorDetails,
	notifyError,
} from '../src/utils/apiError.js';

beforeEach(() => {
	Object.values(toastMock).forEach((fn) => fn.mockClear());
});

describe('apiError - 文案翻译与解析', () => {
	it('翻译已知后端英文文案', () => {
		expect(translateErrorMessage('Invalid username or password')).toBe('用户名或密码错误');
		expect(translateErrorMessage('Current credentials are incorrect')).toBe('当前用户名或密码不正确');
		expect(translateErrorMessage('New password must be at least 8 characters')).toBe('密码长度不能少于 8 位');
		expect(translateErrorMessage('old_name, old_password, new_name, new_password are required')).toBe('请填写完整的用户名和密码');
	});

	it('未知文案原样返回，空值返回空串', () => {
		expect(translateErrorMessage('参数错误')).toBe('参数错误');
		expect(translateErrorMessage('')).toBe('');
		expect(translateErrorMessage(null)).toBe('');
	});

	it('接口错误展示后端具体原因', () => {
		const error = Object.assign(new Error('参数错误：URL 非法'), { isApiError: true });
		expect(resolveErrorMessage(error, '加载失败')).toBe('参数错误：URL 非法');
	});

	it('未知错误原样展示，空消息回落中文默认提示', () => {
		expect(resolveErrorMessage(new Error('boom'), '加载失败')).toBe('boom');
		expect(resolveErrorMessage(new Error(''), '保存失败')).toBe('保存失败');
	});

	it('已知后端文案即使在普通 Error 中也翻译', () => {
		expect(resolveErrorMessage(new Error('Invalid username or password'), '登录失败')).toBe('用户名或密码错误');
	});

	it('getErrorData 兼容原始 Error 与 Axios 错误', () => {
		expect(getErrorData({ data: { errors: ['x'] } })).toEqual({ errors: ['x'] });
		expect(getErrorData({ response: { data: { code: 400, data: { errors: ['y'] } } } })).toEqual({ errors: ['y'] });
		expect(getErrorData({ response: { data: { errors: ['z'] } } })).toEqual({ errors: ['z'] });
	});

	it('解析后端 errors 数组', () => {
		expect(resolveErrorDetails({ data: { errors: ['a', 'b'] } })).toEqual(['a', 'b']);
		expect(resolveErrorDetails({ response: { data: { data: { errors: ['c'] } } } })).toEqual(['c']);
		expect(resolveErrorDetails(new Error('boom'))).toEqual([]);
	});

	it('notifyError 弹出具体原因', () => {
		const message = notifyError(Object.assign(new Error('参数错误'), { isApiError: true }), '失败');
		expect(message).toBe('参数错误');
		expect(toastMock.error).toHaveBeenCalledWith('参数错误');
	});

	it('notifyError 对已提示过的错误不重复 toast', () => {
		const error = Object.assign(new Error('数据库错误'), { isApiError: true, momoToastShown: true });
		const message = notifyError(error, '失败');
		expect(message).toBe('数据库错误');
		expect(toastMock.error).not.toHaveBeenCalled();
	});
});
