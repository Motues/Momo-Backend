import { describe, it, expect, beforeEach } from 'vitest';
import { api, adminToken } from '../helpers/http';
import { createSchema, rawSetting, seedSettings, testEnv } from '../helpers/db';

let ipSeq = 0;
function uniqueIp(prefix = '203.0.113'): string {
	ipSeq += 1;
	return `${prefix}.${100 + ipSeq}`;
}

async function verifyRecordCount(): Promise<number> {
	const row = await testEnv.MOMO_DB.prepare('SELECT COUNT(*) AS n FROM VerifyRecord').first<{ n: number }>();
	return Number(row?.n ?? 0);
}

beforeEach(async () => {
	await createSchema();
	await seedSettings({
		comment_verify_enabled: 'true',
		comment_verify_secret: 'feedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedface',
	});
});

describe('验证接口限流与设置', () => {
	it('验证挑战限流：超过上限返回 429，且不再写 VerifyRecord', async () => {
		await seedSettings({ verify_challenge_rate_limit: '2', verify_challenge_rate_window_seconds: '60' });
		const ip = uniqueIp();
		const req = { method: 'POST', ip, body: { post_slug: '/posts/rate' } };
		expect((await api('/api/verify/challenge', req)).status).toBe(200);
		expect((await api('/api/verify/challenge', req)).status).toBe(200);
		const before = await verifyRecordCount();
		const third = await api('/api/verify/challenge', req);
		expect(third.status).toBe(429);
		expect(third.body).toEqual({ code: 429, message: 'Too many requests. Please slow down.' });
		expect(await verifyRecordCount()).toBe(before);
	});

	it('验证答案限流：超过上限返回 429', async () => {
		await seedSettings({ verify_solution_rate_limit: '1', verify_solution_rate_window_seconds: '60' });
		const ip = uniqueIp();
		const first = await api('/api/verify/solution', { method: 'POST', ip, body: {} });
		expect(first.status).not.toBe(429);
		const second = await api('/api/verify/solution', { method: 'POST', ip, body: {} });
		expect(second.status).toBe(429);
		expect(second.body).toEqual({ code: 429, message: 'Too many requests. Please slow down.' });
	});

	it('限流设为 0 时关闭', async () => {
		await seedSettings({ verify_challenge_rate_limit: '0' });
		const ip = uniqueIp();
		for (let i = 0; i < 4; i++) {
			const res = await api('/api/verify/challenge', { method: 'POST', ip, body: { post_slug: '/p' } });
			expect(res.status).toBe(200);
		}
	});

	it('设置写入校验与归一化（0–100000 / 1–86400）', async () => {
		const token = await adminToken();
		const headers = { authorization: `Bearer ${token}` };
		const invalid = await api('/admin/settings', {
			method: 'PUT',
			headers,
			body: { verify_challenge_rate_limit: 'abc' },
		});
		expect(invalid.status).toBe(400);
		expect(invalid.body).toEqual({
			code: 400,
			message: 'verify_challenge_rate_limit 必须是 0-100000 之间的整数',
		});

		const windowInvalid = await api('/admin/settings', {
			method: 'PUT',
			headers,
			body: { verify_solution_rate_window_seconds: '0' },
		});
		expect(windowInvalid.status).toBe(400);
		expect(windowInvalid.body).toEqual({
			code: 400,
			message: 'verify_solution_rate_window_seconds 必须是 1-86400 之间的整数',
		});

		const ok = await api('/admin/settings', {
			method: 'PUT',
			headers,
			body: { verify_challenge_rate_limit: ' 060 ' },
		});
		expect(ok.status).toBe(200);
		expect(await rawSetting('verify_challenge_rate_limit')).toBe('60');
	});

	it('邮箱验证 / 链接确认 / 休眠提醒共享每 IP 30 次/分钟令牌限流桶', async () => {
		const ip = uniqueIp();
		for (let i = 0; i < 30; i++) {
			const res = await api('/api/verify-email/verify', { ip });
			expect(res.status).toBe(200);
		}
		const limited = await api('/api/verify-email/verify', { ip });
		expect(limited.status).toBe(429);
		expect(limited.body).toEqual({ code: 429, message: 'Too many requests. Please slow down.' });
		const sameBucket = await api('/api/link-sync/confirm', { ip });
		expect(sameBucket.status).toBe(429);
		const otherIp = await api('/api/verify-email/verify', { ip: uniqueIp() });
		expect(otherIp.status).toBe(200);
	});
});
