/**
 * 「API 地址」（`verify_base_url`）的纯逻辑：归一化与校验。
 *
 * 口径与后端三端一致（`doc/api/admin-settings.md`）：
 * - 空串允许（表示未配置）；
 * - 非空必须是 `http(s)://` 开头的绝对地址，不能带 query / hash / 用户名密码；
 * - 保存前去首尾空格与末尾 `/`。
 */

import { t } from '../i18n';

export const MAX_BASE_URL_LENGTH = 500;

export const BASE_URL_ERROR = () => t('common.baseUrl.error');
export const BASE_URL_TOO_LONG = () => t('common.baseUrl.tooLong', { max: MAX_BASE_URL_LENGTH });

/** 归一化：去首尾空格、去末尾 `/`；空串保持空串 */
export function normalizeBaseUrl(value) {
	const raw = String(value ?? '').trim();
	return raw === '' ? '' : raw.replace(/\/+$/, '');
}

/** 校验：返回错误文案，合法或空串返回空串 */
export function validateBaseUrl(value) {
	const raw = String(value ?? '').trim();
	if (raw === '') return '';
	if (raw.length > MAX_BASE_URL_LENGTH) return t('common.baseUrl.tooLong', { max: MAX_BASE_URL_LENGTH });
	if (!/^https?:\/\//i.test(raw)) return t('common.baseUrl.error');

	let parsed;
	try {
		parsed = new URL(raw);
	} catch {
		return t('common.baseUrl.error');
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return t('common.baseUrl.error');
	if (!parsed.hostname) return t('common.baseUrl.error');
	if (parsed.username || parsed.password || parsed.search || parsed.hash) return t('common.baseUrl.error');
	return '';
}
