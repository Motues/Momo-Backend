import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';

const requestMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
const toastMock = vi.hoisted(() => ({
	success: vi.fn(),
	error: vi.fn(),
	warning: vi.fn(),
	info: vi.fn(),
}));

vi.mock('../src/utils/request.js', () => ({ default: requestMock }));
vi.mock('../src/utils/toast.js', () => ({ default: toastMock }));

import MigratePostModal from '../src/components/MigratePostModal.vue';
import Dashboard from '../src/views/Dashboard.vue';
import { createTestRouter, AdminLayoutStub, makeComment } from './support/harness.js';

const mountModal = (props = {}) =>
	mount(MigratePostModal, {
		props: { visible: true, initialFromSlug: '', loading: false, ...props },
	});

beforeEach(() => {
	localStorage.clear();
	Object.values(requestMock).forEach((fn) => fn.mockClear());
	Object.values(toastMock).forEach((fn) => fn.mockClear());
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('MigratePostModal', () => {
	it('打开时预填旧文章标识，提交时去除两端空白', async () => {
		const wrapper = mountModal({ initialFromSlug: '/posts/old' });
		expect(wrapper.get('[data-test="migrate-from-slug"]').element.value).toBe('/posts/old');

		await wrapper.get('[data-test="migrate-to-slug"]').setValue('  /posts/new  ');
		await wrapper.get('form').trigger('submit');

		expect(wrapper.emitted('submit')).toEqual([
			[{ from_slug: '/posts/old', post_slug: '/posts/new' }],
		]);
	});

	it('空标识与相同标识不提交并显示提示', async () => {
		const wrapper = mountModal({ initialFromSlug: '/posts/old' });
		await wrapper.get('form').trigger('submit');
		expect(wrapper.get('[data-test="migrate-error"]').text()).toBe('请填写旧文章标识和新文章标识');

		await wrapper.get('[data-test="migrate-to-slug"]').setValue('/posts/old');
		await wrapper.get('form').trigger('submit');
		expect(wrapper.get('[data-test="migrate-error"]').text()).toBe('新文章标识不能与旧文章标识相同');
		expect(wrapper.emitted('submit')).toBeUndefined();
	});

	it('迁移进行中禁用关闭与提交', async () => {
		const wrapper = mountModal({ loading: true, initialFromSlug: '/posts/old' });
		expect(wrapper.get('[data-test="migrate-submit"]').attributes('disabled')).toBeDefined();
		expect(wrapper.get('[data-test="migrate-cancel"]').attributes('disabled')).toBeDefined();
		await wrapper.get('[data-test="migrate-close"]').trigger('click');
		expect(wrapper.emitted('close')).toBeUndefined();
	});
});

describe('Dashboard - 迁移文章评论', () => {
	const mountDashboard = async (comments) => {
		requestMock.get.mockImplementation((url) => {
			if (url === '/admin/settings') return Promise.resolve({ code: 200, data: {} });
			return Promise.resolve({
				code: 200,
				data: { comments, pagination: { page: 1, limit: 10, totalPage: 1 } },
			});
		});
		requestMock.put.mockResolvedValue({ code: 200, data: { updated: 2 } });

		const router = await createTestRouter('/comments');
		const wrapper = mount(Dashboard, {
			global: { plugins: [router], stubs: { AdminLayout: AdminLayoutStub } },
		});
		await flushPromises();
		await flushPromises();
		return wrapper;
	};

	it('当前筛选的文章自动预填旧标识，迁移成功后切到新标识并刷新列表', async () => {
		const comments = [
			makeComment({ id: 1, postSlug: '/posts/old' }),
			makeComment({ id: 2, postSlug: '/posts/old' }),
		];
		const wrapper = await mountDashboard(comments);

		await wrapper.get('tbody [data-test="comment-post-slug"]').trigger('click');
		await flushPromises();
		await flushPromises();

		await wrapper.get('[data-test="migrate-post-open"]').trigger('click');
		expect(wrapper.get('[data-test="migrate-from-slug"]').element.value).toBe('/posts/old');
		await wrapper.get('[data-test="migrate-to-slug"]').setValue('/posts/new');
		await wrapper.get('form').trigger('submit');
		await flushPromises();
		await flushPromises();

		expect(requestMock.put).toHaveBeenCalledWith('/admin/comments/post-slug', {
			from_slug: '/posts/old',
			post_slug: '/posts/new',
		});
		expect(toastMock.success).toHaveBeenCalledWith('已迁移 2 条评论');
		expect(wrapper.find('[data-test="migrate-post-dialog"]').exists()).toBe(false);
		expect(requestMock.get).toHaveBeenLastCalledWith('/admin/comments/list', {
			params: { page: 1, postSlug: '/posts/new' },
		});
		expect(wrapper.vm.$router.currentRoute.value.query.slug).toBe('/posts/new');
	});
});
