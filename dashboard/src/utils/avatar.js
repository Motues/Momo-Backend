/**
 * 评论区头像来源（契约 v1）的面板侧常量与校验。
 *
 * 与后端 `doc/avatar.md` / `doc/vectors/avatar-v1.json` 保持同一口径：
 * 来源取值、预设模板、占位符与八条错误文案都要逐字一致。
 * 这里只做「保存前」的即时提示；最终判定仍以后端为准。
 */

import { t } from '../i18n';

export const AVATAR_ENABLED_KEY = 'avatar_enabled';
export const AVATAR_SOURCE_KEY = 'avatar_source';
export const AVATAR_CUSTOM_URL_KEY = 'avatar_custom_url';

export const DEFAULT_AVATAR_ENABLED = 'true';
export const DEFAULT_AVATAR_SOURCE = 'default';
export const DEFAULT_AVATAR_CUSTOM_URL = '';

/** 关闭头像后统一下发的默认头像（与后端 / 向量逐字一致） */
export const DEFAULT_AVATAR_URL =
	'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCIgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0Ij48cmVjdCB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHJ4PSIzMiIgZmlsbD0iI2U1ZTdlYiIvPjxjaXJjbGUgY3g9IjMyIiBjeT0iMjQiIHI9IjExIiBmaWxsPSIjOWNhM2FmIi8+PHBhdGggZD0iTTEzIDU3YzAtMTAuNSA4LjUtMTkgMTktMTlzMTkgOC41IDE5IDE5IiBmaWxsPSIjOWNhM2FmIi8+PC9zdmc+';

export const AVATAR_URL_MAX_LENGTH = 500;

export const AVATAR_SOURCES = ['default', 'gravatar', 'cravatar', 'qq', 'custom'];

/** 预设模板（custom 由管理员提供） */
export const AVATAR_TEMPLATES = {
	default: 'https://open.motues.top/avatar?name={hash}&mode=cravatar&variant=beam',
	gravatar: 'https://gravatar.com/avatar/{hash}?s=200&d=identicon',
	cravatar: 'https://cravatar.cn/avatar/{hash}?s=200&d=identicon',
	qq: 'https://q1.qlogo.cn/g?b=qq&nk={qq}&s=100',
};

export const AVATAR_PLACEHOLDERS = ['{hash}', '{email}', '{author}', '{qq}'];

export const AVATAR_ERRORS = {
	notString: t('settingsAdvanced.avatar.errors.notString'),
	badSource: t('settingsAdvanced.avatar.errors.badSource'),
	badScheme: t('settingsAdvanced.avatar.errors.badScheme'),
	tooLong: t('settingsAdvanced.avatar.errors.tooLong', { max: AVATAR_URL_MAX_LENGTH }),
	controlChar: t('settingsAdvanced.avatar.errors.controlChar'),
	badPlaceholder: t('settingsAdvanced.avatar.errors.badPlaceholder'),
	emptyCustom: t('settingsAdvanced.avatar.errors.emptyCustom'),
	badEnabled: t('settingsAdvanced.avatar.errors.badEnabled'),
};

/** 来源展示信息（面板卡片文案） */
export const AVATAR_SOURCE_OPTIONS = [
	{
		value: 'default',
		label: t('settingsAdvanced.avatar.sources.default.label'),
		hint: t('settingsAdvanced.avatar.sources.default.hint'),
	},
	{
		value: 'gravatar',
		label: t('settingsAdvanced.avatar.sources.gravatar.label'),
		hint: t('settingsAdvanced.avatar.sources.gravatar.hint'),
	},
	{
		value: 'cravatar',
		label: t('settingsAdvanced.avatar.sources.cravatar.label'),
		hint: t('settingsAdvanced.avatar.sources.cravatar.hint'),
	},
	{
		value: 'qq',
		label: t('settingsAdvanced.avatar.sources.qq.label'),
		hint: t('settingsAdvanced.avatar.sources.qq.hint'),
	},
	{
		value: 'custom',
		label: t('settingsAdvanced.avatar.sources.custom.label'),
		hint: t('settingsAdvanced.avatar.sources.custom.hint'),
	},
];

export function normalizeAvatarSource(value) {
	const normalized = String(value ?? '').trim().toLowerCase();
	return AVATAR_SOURCES.includes(normalized) ? normalized : DEFAULT_AVATAR_SOURCE;
}

/** 开关归一化（写入用）：trim + 小写；空串表示「未配置」 */
export function normalizeAvatarEnabled(value) {
	return String(value ?? '').trim().toLowerCase();
}

/** 读取：只有明确 "false" 才算关闭，其余 fail-open 为开启 */
export function isAvatarEnabled(value) {
	return normalizeAvatarEnabled(value) !== 'false';
}

export function validateAvatarEnabled(value) {
	const normalized = normalizeAvatarEnabled(value);
	if (normalized === '' || normalized === 'true' || normalized === 'false') return '';
	return AVATAR_ERRORS.badEnabled;
}

export function validateAvatarSource(value) {
	const normalized = String(value ?? '').trim().toLowerCase();
	if (normalized === '' || AVATAR_SOURCES.includes(normalized)) return '';
	return AVATAR_ERRORS.badSource;
}

export function normalizeAvatarCustomUrl(value) {
	return typeof value === 'string' ? value.trim() : '';
}

/**
 * 模板校验：空串合法（未配置）。校验顺序与后端一致：
 * trim → 控制字符 → 协议 → 长度 → 占位符。
 */
export function validateAvatarCustomUrl(value) {
	if (value === null || value === undefined) return '';
	if (typeof value !== 'string') return AVATAR_ERRORS.notString;
	const trimmed = value.trim();
	if (trimmed === '') return '';
	if (/[\u0000-\u001f\u007f]/.test(trimmed)) return AVATAR_ERRORS.controlChar;
	if (!/^https?:\/\//i.test(trimmed)) return AVATAR_ERRORS.badScheme;
	if ([...trimmed].length > AVATAR_URL_MAX_LENGTH) return AVATAR_ERRORS.tooLong;
	for (const token of trimmed.match(/\{[^{}]*\}/g) ?? []) {
		if (!AVATAR_PLACEHOLDERS.includes(token)) {
			return `${AVATAR_ERRORS.badPlaceholder}：${token}`;
		}
	}
	return '';
}

/** 跨键约束：来源为 custom 时必须有模板 */
export function validateAvatarSettings({ enabled, source, customUrl }) {
	if (enabled !== undefined) {
		const enabledError = validateAvatarEnabled(enabled);
		if (enabledError) return enabledError;
	}
	const sourceError = validateAvatarSource(source);
	if (sourceError) return sourceError;
	const customError = validateAvatarCustomUrl(customUrl);
	if (customError) return customError;
	if (normalizeAvatarSource(source) === 'custom' && normalizeAvatarCustomUrl(customUrl) === '') {
		return AVATAR_ERRORS.emptyCustom;
	}
	return '';
}

/**
 * 用示例值替换占位符，便于在面板里直观看到最终形态。
 * （真实哈希由后端计算，这里只展示结构。）
 */
export function avatarPreview(template, { hash = '5d60d4e28066df254d5452f92c910092', qq = '12345' } = {}) {
	if (typeof template !== 'string' || template.trim() === '') return '';
	return template
		.trim()
		.replace(/\{hash\}/g, hash)
		.replace(/\{email\}/g, 'test%40example.com')
		.replace(/\{author\}/g, '%E5%BC%A0%E4%B8%89')
		.replace(/\{qq\}/g, qq);
}
