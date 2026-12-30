/**
 * Webhook 可观测性：测试发送、WebhookLog 列表/保留、事件触发与重试耗尽。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { adminToken, api, bearer } from '../helpers/http';
import { createSchema, seedComment, seedSettings, rawSetting, testEnv } from '../helpers/db';

let token: string;
let fetchMock: ReturnType<typeof vi.fn>;
let fetchCalls: { url: string; init: RequestInit; body: any }[] = [];

const jsonOk = (status = 204) => new Response(null, { status });

beforeEach(async () => {
	await createSchema();
	token = await adminToken();
	fetchCalls = [];
	fetchMock = vi.fn(async (url: any, init?: RequestInit) => {
		let parsed: any = null;
		try {
			parsed = init?.body ? JSON.parse(String(init.body)) : null;
		} catch {
			parsed = null;
		}
		fetchCalls.push({ url: String(url), init: init ?? {}, body: parsed });
		return (fetchMock as any).__response ?? jsonOk(204);
	});
	(fetchMock as any).__response = jsonOk(204);
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const authed = () => bearer(token);

async function setSettings(body: Record<string, string>) {
	const res = await api('/admin/settings', { method: 'PUT', headers: authed(), body });
	expect(res.status).toBe(200);
}

describe('Webhook 设置与测试发送', () => {
	it('webhook_events 接受 8 个事件并按固定顺序归一化，非法事件报错', async () => {
		await setSettings({
			webhook_events: 'mail_retry_exhausted,new_comment,comment_approved,comment_rejected,dormant_notice',
		});
		expect(await rawSetting('webhook_events')).toBe(
			'new_comment,comment_approved,comment_rejected,dormant_notice,mail_retry_exhausted'
		);
		const bad = await api('/admin/settings', {
			method: 'PUT',
			headers: authed(),
			body: { webhook_events: 'new_comment,unknown_event' },
		});
		expect(bad.status).toBe(400);
		expect(bad.body.message).toBe(
			'webhook_events 只能包含 new_comment / pending_comment / comment_approved / comment_rejected / verify_failed / mail_failed / dormant_notice / mail_retry_exhausted'
		);
	});

	it('webhook_log_retention_days 校验与归一化', async () => {
		await setSettings({ webhook_log_retention_days: ' 045 ' });
		expect(await rawSetting('webhook_log_retention_days')).toBe('45');
		for (const value of ['', '-1', '1.5', '3651', 'abc']) {
			const bad = await api('/admin/settings', {
				method: 'PUT',
				headers: authed(),
				body: { webhook_log_retention_days: value, site_name: '不应写入' },
			});
			expect(bad.status, value).toBe(400);
			expect(bad.body.message, value).toBe('webhook_log_retention_days 必须是 0-3650 之间的整数');
		}
		const group = await api('/admin/settings?type=email', { headers: authed() });
		expect(group.body.data.webhook_log_retention_days).toBe('45');
	});

	it('未配置 webhook_url 时测试发送返回 400', async () => {
		const res = await api('/admin/settings/test-webhook', { method: 'POST', headers: authed() });
		expect(res.status).toBe(400);
		expect(res.body.message).toBe('Webhook URL is not configured');
	});

	it('测试发送成功写入 WebhookLog，并可通过 /admin/webhook/logs 查看', async () => {
		await setSettings({ webhook_url: 'https://hooks.example.com/hook', webhook_type: 'auto' });
		const res = await api('/admin/settings/test-webhook', { method: 'POST', headers: authed() });
		expect(res.status).toBe(200);
		expect(res.body.message).toBe('Webhook test sent successfully');
		expect(res.body.data).toMatchObject({ status: 'sent', statusCode: 204, error: '' });
		expect(fetchCalls).toHaveLength(1);
		expect(fetchCalls[0].body).toEqual({
			event: 'test',
			message: '[Momo] Webhook 测试\n这是一条来自 Momo 管理面板的 Webhook 测试消息。',
		});

		const logs = await api('/admin/webhook/logs?event=test', { headers: authed() });
		expect(logs.status).toBe(200);
		expect(logs.body.message).toBe('Webhook logs fetched');
		expect(logs.body.data.total).toBe(1);
		expect(logs.body.data.retentionDays).toBe(30);
		expect(logs.body.data.list[0]).toMatchObject({
			event: 'test',
			type: 'generic',
			status: 'sent',
			statusCode: 204,
			error: '',
		});
		expect(JSON.stringify(logs.body.data.list[0])).not.toContain('hooks.example.com');
		const failed = await api('/admin/webhook/logs?status=failed', { headers: authed() });
		expect(failed.body.data.total).toBe(0);
	});

	it('测试发送失败返回 400 且记录 failed 日志', async () => {
		await setSettings({ webhook_url: 'https://hooks.example.com/discord', webhook_type: 'discord' });
		(fetchMock as any).__response = new Response(null, { status: 500 });
		const res = await api('/admin/settings/test-webhook', { method: 'POST', headers: authed() });
		expect(res.status).toBe(400);
		expect(res.body.message).toBe('Webhook test failed');
		expect(res.body.data).toMatchObject({ status: 'failed', statusCode: 500, error: 'HTTP 500' });
		expect(fetchCalls[0].body).toEqual({ content: expect.any(String) });

		const logs = await api('/admin/webhook/logs?status=failed', { headers: authed() });
		expect(logs.body.data.total).toBe(1);
		expect(logs.body.data.list[0]).toMatchObject({
			event: 'test',
			type: 'discord',
			status: 'failed',
			statusCode: 500,
			error: 'HTTP 500',
		});
	});

	it('WebhookLog 保留天数生效：列表只返回窗口内记录', async () => {
		const old = new Date(Date.now() - 10 * 86400000).toISOString();
		const fresh = new Date(Date.now() - 1000).toISOString();
		await testEnv.MOMO_DB.prepare(
			`INSERT INTO WebhookLog (event, type, status, status_code, duration_ms, error, created_at)
       VALUES ('new_comment', 'generic', 'sent', 204, 1, NULL, ?), ('new_comment', 'generic', 'sent', 204, 1, NULL, ?)`
		)
			.bind(old, fresh)
			.run();
		await setSettings({ webhook_log_retention_days: '7' });
		const logs = await api('/admin/webhook/logs', { headers: authed() });
		expect(logs.body.data.retentionDays).toBe(7);
		expect(logs.body.data.total).toBe(1);
		expect(logs.body.data.list[0].createdAt).toBe(fresh);
		await setSettings({ webhook_log_retention_days: '0' });
		const all = await api('/admin/webhook/logs', { headers: authed() });
		expect(all.body.data.total).toBe(2);
	});
});

describe('Webhook 事件触发', () => {
	it('评论状态切换触发 comment_approved / comment_rejected，重复设置不重复发送', async () => {
		await setSettings({
			webhook_url: 'https://hooks.example.com/hook',
			webhook_events: 'comment_approved,comment_rejected',
		});
		const id = await seedComment({ status: 'pending', author: 'Hook', content_text: 'hook body', post_slug: '/posts/hook' });
		const approve = await api(`/admin/comments/status?id=${id}&status=approved`, {
			method: 'PUT',
			headers: authed(),
		});
		expect(approve.status).toBe(200);
		expect(fetchCalls).toHaveLength(1);
		expect(fetchCalls[0].body.event).toBe('comment_approved');
		expect(fetchCalls[0].body.message).toContain('文章：/posts/hook');

		await api(`/admin/comments/status?id=${id}&status=approved`, { method: 'PUT', headers: authed() });
		expect(fetchCalls).toHaveLength(1);

		const reject = await api(`/admin/comments/status?id=${id}&status=rejected`, {
			method: 'PUT',
			headers: authed(),
		});
		expect(reject.status).toBe(200);
		expect(fetchCalls).toHaveLength(2);
		expect(fetchCalls[1].body.event).toBe('comment_rejected');
	});

	it('未订阅的事件不发送也不记录', async () => {
		await setSettings({ webhook_url: 'https://hooks.example.com/hook', webhook_events: 'new_comment' });
		const id = await seedComment({ status: 'pending' });
		await api(`/admin/comments/status?id=${id}&status=approved`, { method: 'PUT', headers: authed() });
		expect(fetchCalls).toHaveLength(0);
		const logs = await api('/admin/webhook/logs', { headers: authed() });
		expect(logs.body.data.total).toBe(0);
	});

	it('未到期重试项保留，已用尽项丢弃并触发 mail_retry_exhausted', async () => {
		const now = Date.now();
		await seedSettings({
			webhook_url: 'https://hooks.example.com/hook',
			webhook_events: 'mail_retry_exhausted',
			smtp_host: '127.0.0.1',
			email_user: 'u@example.com',
			email_password: 'x',
			mail_retry_queue: JSON.stringify([
				{ type: 'test', from: 'a@b.c', to: 'future@example.com', subject: 'future', html: '<p>x</p>', attempts: 1, nextAt: now + 60000 },
				{ type: 'test', from: 'a@b.c', to: 'exhausted@example.com', subject: 'exhausted', html: '<p>x</p>', attempts: 3, nextAt: 0 },
			]),
		});
		const res = await api('/admin/mails', { headers: authed() });
		expect(res.status).toBe(200);
		expect(fetchCalls).toHaveLength(1);
		expect(fetchCalls[0].body.event).toBe('mail_retry_exhausted');
		expect(fetchCalls[0].body.message).toContain('exhausted@example.com');
		const queue = JSON.parse((await rawSetting('mail_retry_queue')) || '[]');
		expect(queue).toHaveLength(1);
		expect(queue[0].to).toBe('future@example.com');
	});
});
