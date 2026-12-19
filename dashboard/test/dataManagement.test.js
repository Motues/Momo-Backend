import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';

const requestMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
const toastMock = vi.hoisted(() => ({
	success: vi.fn(),
	error: vi.fn(),
	warning: vi.fn(),
	info: vi.fn(),
}));

vi.mock('../src/utils/request.js', () => ({ default: requestMock }));
vi.mock('../src/utils/toast.js', () => ({ default: toastMock }));

import DataManagement from '../src/views/DataManagement.vue';
import { createTestRouter, AdminLayoutStub } from './support/harness.js';

let router;
let wrapper;
let confirmSpy;
let originalConfirm;

const mountPage = async () => {
	router = await createTestRouter('/settings/data');
	wrapper = mount(DataManagement, {
		global: { plugins: [router], stubs: { AdminLayout: AdminLayoutStub } },
	});
	await flushPromises();
	return wrapper;
};

const makeFile = (name, content, size) => ({
	name,
	size: size ?? content.length,
	text: async () => content,
});

const selectFile = async (type, file) => {
	const input = wrapper.get(`[data-test="import-file-${type}"]`);
	Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
	await input.trigger('change');
	await flushPromises();
};

beforeEach(() => {
	localStorage.clear();
	Object.values(requestMock).forEach((fn) => fn.mockClear());
	Object.values(toastMock).forEach((fn) => fn.mockClear());
	originalConfirm = window.confirm;
	confirmSpy = vi.fn(() => true);
	window.confirm = confirmSpy;
});

afterEach(() => {
	if (wrapper) wrapper.unmount();
	wrapper = undefined;
	window.confirm = originalConfirm;
});

describe('DataManagement - 导出', () => {
	it('导出失败时展示后端返回的具体原因', async () => {
		requestMock.get.mockRejectedValue(Object.assign(new Error('导出参数错误'), { isApiError: true }));
		await mountPage();
		await wrapper.findAll('button').find((b) => b.text().includes('导出评论数据')).trigger('click');
		await flushPromises();
		expect(toastMock.error).toHaveBeenCalledWith('导出参数错误');
	});
});

describe('DataManagement - 导入预检与确认', () => {
	it('过大的文件直接拒绝并显示提示', async () => {
		await mountPage();
		await selectFile('comments', makeFile('large.json', '[]', 11 * 1024 * 1024));
		expect(wrapper.get('[data-test="file-error"]').text()).toContain('文件过大');
		expect(wrapper.get('[data-test="import-start"]').attributes('disabled')).toBeDefined();
	});

	it('非法 JSON 显示校验失败且禁止导入', async () => {
		await mountPage();
		await selectFile('comments', makeFile('bad.json', '{oops'));
		expect(wrapper.get('[data-test="file-error"]').text()).toContain('文件校验失败');
		expect(wrapper.get('[data-test="import-start"]').attributes('disabled')).toBeDefined();
	});

	it('评论文件展示条目数与大小校验结果并提交 comments 数组', async () => {
		requestMock.post.mockResolvedValue({
			code: 200,
			message: '导入完成，成功 2 条',
			data: { imported: 2 },
		});
		await mountPage();
		const comments = [
			{ author: 'A', email: 'a@example.com', postSlug: 'x', contentText: 'hi' },
			{ author: 'B', email: 'b@example.com', postSlug: 'x', contentText: 'yo' },
		];
		await selectFile('comments', makeFile('comments.json', JSON.stringify({ comments })));
		expect(wrapper.get('[data-test="file-preview"]').text()).toContain('共 2 条评论');
		expect(wrapper.get('[data-test="file-preview"]').text()).toContain('格式校验通过');
		await wrapper.get('[data-test="import-start"]').trigger('click');
		await flushPromises();
		expect(requestMock.post).toHaveBeenCalledWith('/admin/data/import/comments', { comments });
		expect(wrapper.get('[data-test="import-result"]').text()).toContain('导入完成，成功 2 条');
	});

	it('导入系统设置前二次确认并展示影响摘要与空敏感字段', async () => {
		requestMock.post.mockResolvedValue({
			code: 200,
			message: '设置导入完成，已更新 2 项',
			data: { updated: ['site_name', 'smtp_host'] },
		});
		await mountPage();
		const payload = {
			sensitiveOmitted: ['email_password', 'admin_comment_key'],
			settings: { site_name: 'X', smtp_host: 'smtp.example.com', email_password: '', admin_comment_key: '' },
		};
		await selectFile('settings', makeFile('settings.json', JSON.stringify(payload)));
		expect(wrapper.get('[data-test="file-preview"]').text()).toContain('将更新 4 项系统设置');
		expect(wrapper.get('[data-test="file-preview"]').text()).toContain('email_password');
		await wrapper.get('[data-test="import-start"]').trigger('click');
		await flushPromises();
		expect(confirmSpy).toHaveBeenCalled();
		expect(confirmSpy.mock.calls[0][0]).toContain('将更新 4 项');
		expect(confirmSpy.mock.calls[0][0]).toContain('admin_comment_key');
		expect(requestMock.post).toHaveBeenCalledWith('/admin/data/import/settings', payload.settings);
	});

	it('二次确认取消时不发导入请求', async () => {
		confirmSpy.mockReturnValue(false);
		await mountPage();
		await selectFile('settings', makeFile('settings.json', JSON.stringify({ settings: { site_name: 'X' } })));
		await wrapper.get('[data-test="import-start"]').trigger('click');
		await flushPromises();
		expect(confirmSpy).toHaveBeenCalled();
		expect(requestMock.post).not.toHaveBeenCalled();
	});

	it('导入失败时展示后端详细 errors', async () => {
		requestMock.post.mockRejectedValue(
			Object.assign(new Error('导入失败'), { data: { errors: ['第 1 条缺少 author', '第 2 条字段超长'] } })
		);
		await mountPage();
		await selectFile('comments', makeFile('comments.json', JSON.stringify({ comments: [{}, {}] })));
		await wrapper.get('[data-test="import-start"]').trigger('click');
		await flushPromises();
		const result = wrapper.get('[data-test="import-result"]').text();
		expect(result).toContain('导入失败');
		expect(result).toContain('第 1 条缺少 author');
		expect(result).toContain('第 2 条字段超长');
  });
});

describe('DataManagement - 导入其他评论区数据', () => {
  const selectExternalFile = async (file) => {
    const input = wrapper.get('[data-test="import-file-external"]');
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
    await input.trigger('change');
    await flushPromises();
  };

  it('自动识别 Twikoo 文件并预览，导入时读取已有评论映射父评论 ID', async () => {
    requestMock.get.mockResolvedValue({ code: 200, data: { comments: [{ id: 5 }] } });
    requestMock.post.mockResolvedValue({
      code: 200,
      message: '导入完成，成功 2 条',
      data: { imported: 2 },
    });
    await mountPage();
    const source = [
      { _id: 'a', url: '/posts/hello', nick: '张三', mail: 'a@example.com', comment: '第一条', created: 1700000000000 },
      { _id: 'b', url: '/posts/hello', nick: '李四', mail: 'b@example.com', comment: '回复', created: 1700000001000, pid: 'a' },
    ];
    await selectExternalFile(makeFile('twikoo.json', JSON.stringify(source)));
    const preview = wrapper.get('[data-test="external-file-preview"]').text();
    expect(preview).toContain('Twikoo');
    expect(preview).toContain('共 2 条');
    expect(preview).toContain('可导入 2 条');
    expect(wrapper.find('[data-test="external-file-error"]').exists()).toBe(false);

    await wrapper.get('[data-test="external-import-start"]').trigger('click');
    await flushPromises();
    expect(requestMock.get).toHaveBeenCalledWith('/admin/data/export/comments');
    expect(confirmSpy).toHaveBeenCalled();
    const payload = requestMock.post.mock.calls[0][1];
    expect(requestMock.post).toHaveBeenCalledWith('/admin/data/import/comments', payload);
    expect(payload.comments).toHaveLength(2);
    expect(payload.comments[0]).toMatchObject({ author: '张三', postSlug: '/posts/hello', status: 'approved' });
    expect(payload.comments[1].parentId).toBe(6);
    expect(wrapper.get('[data-test="external-import-result"]').text()).toContain('导入完成，成功 2 条');
  });

  it('重复评论默认跳过，仅提交新评论', async () => {
    requestMock.get.mockResolvedValue({
      code: 200,
      data: {
        comments: [{
          id: 5,
          postSlug: '/posts/hello',
          author: '张三',
          email: 'a@example.com',
          contentText: '第一条',
          pubDate: '2023-11-14T22:13:20.000Z',
        }],
      },
    });
    requestMock.post.mockResolvedValue({ code: 200, message: '导入完成，成功 1 条', data: { imported: 1 } });
    await mountPage();
    const source = [
      { _id: 'a', url: '/posts/hello', nick: '张三', mail: 'a@example.com', comment: '第一条', created: 1700000000000 },
      { _id: 'b', url: '/posts/hello', nick: '李四', mail: 'b@example.com', comment: '新评论', created: 1700000001000 },
    ];
    await selectExternalFile(makeFile('twikoo.json', JSON.stringify(source)));
    await wrapper.get('[data-test="external-import-start"]').trigger('click');
    await flushPromises();
    const payload = requestMock.post.mock.calls[0][1];
    expect(payload.comments).toHaveLength(1);
    expect(payload.comments[0].author).toBe('李四');
  });

  it('无法识别的文件展示转换错误并禁止导入', async () => {
    await mountPage();
    await selectExternalFile(makeFile('bad.xml', '<not-comments />'));
    expect(wrapper.get('[data-test="external-file-error"]').text()).toContain('文件转换失败');
    expect(wrapper.get('[data-test="external-import-start"]').attributes('disabled')).toBeDefined();
  });
});
