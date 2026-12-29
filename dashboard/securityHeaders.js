import { createHash } from 'node:crypto'

/** 提取 HTML 中的内联 <script> 内容并计算 CSP SHA-256 hash（base64） */
export function inlineScriptHashes(html) {
	const hashes = []
	const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
	let match
	while ((match = scriptPattern.exec(html)) !== null) {
		if (/\bsrc\s*=/i.test(match[1] ?? '')) continue
		const hash = createHash('sha256').update(match[2] ?? '', 'utf8').digest('base64')
		hashes.push(`'sha256-${hash}'`)
	}
	return hashes
}

/** 生成管理面板 CSP（与 Node / Go 后端运行时计算口径一致） */
export function buildDashboardCsp(html) {
	const hashes = inlineScriptHashes(html)
	const scriptSrc = hashes.length > 0 ? `'self' ${hashes.join(' ')}` : "'self'"
	return [
		"default-src 'self'",
		`script-src ${scriptSrc}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: http: https:",
		"font-src 'self' data:",
		"connect-src 'self' http: https:",
		"object-src 'none'",
		"base-uri 'self'",
		"frame-ancestors 'none'",
		"form-action 'self'",
	].join('; ')
}

/** 生成 Cloudflare Workers Assets 的 `_headers` 文件内容 */
export function buildHeadersFile(html) {
	return [
		'/*',
		'  X-Content-Type-Options: nosniff',
		'  Referrer-Policy: strict-origin-when-cross-origin',
		'  X-Frame-Options: DENY',
		`  Content-Security-Policy: ${buildDashboardCsp(html)}`,
		'',
	].join('\n')
}
