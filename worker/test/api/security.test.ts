import { describe, it, expect, beforeEach } from 'vitest';
import { api, rawRequest, adminToken } from '../helpers/http';
import { createSchema } from '../helpers/db';

beforeEach(createSchema);

describe('安全响应头、请求体上限与 404', () => {
	it('API 响应带统一基础安全头，结果页额外带 CSP', async () => {
		const apiRes = await api('/api/unknown');
		expect(apiRes.status).toBe(404);
		expect(apiRes.body).toEqual({ code: 404, message: 'Not found' });
		expect(apiRes.response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(apiRes.response.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
		expect(apiRes.response.headers.get('X-Frame-Options')).toBe('DENY');
		expect(apiRes.response.headers.get('Content-Security-Policy')).toBeNull();

		const htmlRes = await rawRequest('/api/verify-email/verify', { ip: '203.0.113.201' });
		expect(htmlRes.status).toBe(200);
		expect(htmlRes.headers.get('Content-Security-Policy')).toBe(
			"default-src 'none'; style-src 'unsafe-inline'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
		);
		expect(htmlRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
	});

	it('未知 /admin/* 先鉴权：无 token 401，有 token 404', async () => {
		const noToken = await api('/admin/unknown');
		expect(noToken.status).toBe(401);
		expect(noToken.body).toEqual({ code: 401, message: 'Invalid token' });

		const getLogin = await api('/admin/login');
		expect(getLogin.status).toBe(401);
		expect(getLogin.body).toEqual({ code: 401, message: 'Invalid token' });

		const token = await adminToken();
		const withToken = await api('/admin/unknown', { headers: { authorization: `Bearer ${token}` } });
		expect(withToken.status).toBe(404);
		expect(withToken.body).toEqual({ code: 404, message: 'Not found' });
	});

	it('请求体超过 1 MiB 返回 413 JSON，导入接口放宽到 16 MiB', async () => {
		const overOneMiB = 'x'.repeat(1024 * 1024 + 1);
		const tooLarge = await api('/api/comments', { method: 'POST', body: overOneMiB });
		expect(tooLarge.status).toBe(413);
		expect(tooLarge.body).toEqual({ code: 413, message: 'Request body too large' });

		const importAllowed = await api('/admin/data/import/settings', {
			method: 'POST',
			body: overOneMiB,
		});
		expect(importAllowed.status).not.toBe(413);
	});
});
