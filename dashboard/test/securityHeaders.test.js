import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inlineScriptHashes, buildDashboardCsp, buildHeadersFile } from '../securityHeaders.js';

const indexHtml = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

describe('安全响应头与 CSP 生成', () => {
	it('内联首帧主题脚本通过 SHA-256 hash 放行，不使用 unsafe-inline', () => {
		const hashes = inlineScriptHashes(indexHtml);
		expect(hashes).toHaveLength(1);
		const scriptMatch = indexHtml.match(/<script>([\s\S]*?)<\/script>/);
		expect(scriptMatch).not.toBeNull();
		const expected = `'sha256-${crypto.createHash('sha256').update(scriptMatch[1], 'utf8').digest('base64')}'`;
		expect(hashes[0]).toBe(expected);
		const csp = buildDashboardCsp(indexHtml);
		expect(csp).toContain(`script-src 'self' ${expected}`);
		expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
		expect(csp).toContain("frame-ancestors 'none'");
		expect(csp).toContain("object-src 'none'");
	});

	it('生成 Cloudflare _headers 文件包含统一基础头与 CSP', () => {
		const file = buildHeadersFile(indexHtml);
		expect(file).toContain('/*');
		expect(file).toContain('X-Content-Type-Options: nosniff');
		expect(file).toContain('Referrer-Policy: strict-origin-when-cross-origin');
		expect(file).toContain('X-Frame-Options: DENY');
		expect(file).toContain('Content-Security-Policy: ' + buildDashboardCsp(indexHtml));
	});
});
