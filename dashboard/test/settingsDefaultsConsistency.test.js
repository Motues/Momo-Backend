import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');
const read = (path) => readFileSync(resolve(ROOT, path), 'utf8');
const fixture = JSON.parse(read('doc/vectors/settings-export-v1.json'));
const defaults = fixture.defaults;

const extractReactiveDefaults = (source) => {
	const block = source.match(/const form = reactive\(\{([\s\S]*?)\n\}\)/);
	if (!block) throw new Error('找不到 form reactive 默认值');
	const result = {};
	for (const match of block[1].matchAll(/(\w+):\s*'([^']*)'/g)) result[match[1]] = match[2];
	return result;
};

const extractRefDefault = (source, name) => {
	const match = source.match(new RegExp(`const ${name} = ref\\(([^)]*)\\)`));
	if (!match) throw new Error(`找不到 ${name} 默认值`);
	return match[1].trim().replace(/^['"]|['"]$/g, '');
};

const extractConstString = (source, name) => {
	const match = source.match(new RegExp(`export const ${name} = ['"]([^'"]*)['"]`));
	if (!match) throw new Error(`找不到常量 ${name}`);
	return match[1];
};

const docJsonBlocks = () => {
	const doc = read('doc/api/admin-settings.md');
	const blocks = [];
	for (const match of doc.matchAll(/```json\n([\s\S]*?)```/g)) {
		try { blocks.push(JSON.parse(match[1])); } catch { /* 示例里的非 JSON 片段忽略 */ }
	}
	return blocks;
};

describe('设置页默认值副本与 fixture / 文档一致性', () => {
	it('BasicSettings 评论区默认值与 fixture 一致', () => {
		const form = extractReactiveDefaults(read('dashboard/src/views/BasicSettings.vue'));
		for (const key of [
			'comment_auto_approve', 'comment_likes_enabled', 'comment_sort_order',
			'comment_sort_switchable', 'comment_sort_options', 'comment_spam_keywords',
			'comment_spam_max_links', 'comment_spam_min_length', 'comment_spam_duplicate_window',
 			'email_verify_enabled', 'blogger_badge_enabled',
		]) {
			expect(form[key], key).toBe(defaults[key]);
		}
		const basicSource = read('dashboard/src/views/BasicSettings.vue');
		expect(basicSource, 'admin_comment_key_enabled').toMatch(/const adminCommentKeyEnabled = ref\(false\)/);
	});

	it('VerifySettings 人机验证默认值与 fixture 一致', () => {
		const source = read('dashboard/src/views/VerifySettings.vue');
		expect(extractRefDefault(source, 'commentVerifyProvider')).toBe(defaults.comment_verify_provider);
		expect(extractRefDefault(source, 'commentVerifyTurnstileSiteKey')).toBe(defaults.comment_verify_turnstile_site_key);
		expect(extractRefDefault(source, 'commentVerifyTurnstileSecretKey')).toBe(defaults.comment_verify_turnstile_secret_key);
		expect(extractRefDefault(source, 'commentVerifyHcaptchaSiteKey')).toBe(defaults.comment_verify_hcaptcha_site_key);
		expect(extractRefDefault(source, 'commentVerifyHcaptchaSecretKey')).toBe(defaults.comment_verify_hcaptcha_secret_key);
		expect(extractRefDefault(source, 'commentVerifyCapInstanceUrl')).toBe(defaults.comment_verify_cap_instance_url);
		expect(extractRefDefault(source, 'commentVerifyCapSiteKey')).toBe(defaults.comment_verify_cap_site_key);
		expect(extractRefDefault(source, 'commentVerifyCapSecretKey')).toBe(defaults.comment_verify_cap_secret_key);
		expect(extractRefDefault(source, 'commentVerifyCapWidgetUrl')).toBe(defaults.comment_verify_cap_widget_url);
		expect(extractRefDefault(source, 'commentVerifyDifficulty')).toBe(defaults.comment_verify_difficulty);
		expect(extractRefDefault(source, 'commentVerifyRetentionDays')).toBe(defaults.comment_verify_retention_days);
		for (const [refName, key] of [
			['commentVerifyEnabled', 'comment_verify_enabled'],
			['commentVerifyInstrEnabled', 'comment_verify_instr_enabled'],
			['commentVerifyBlockAutomated', 'comment_verify_block_automated'],
			['commentVerifyDomainEnabled', 'comment_verify_domain_enabled'],
			['commentVerifyLogChallenge', 'comment_verify_log_challenge'],
		]) {
			expect(extractRefDefault(source, refName), key).toBe(defaults[key]);
		}
	});

	it('AccountSettings / Emoji / Avatar / LinkSecurity 默认值与 fixture 一致', async () => {
		const account = read('dashboard/src/views/AccountSettings.vue');
		const ttlDefault = account.match(/const DEFAULT_TOKEN_TTL_MINUTES = (\d+)/);
		expect(ttlDefault?.[1]).toBe(defaults.admin_token_ttl_minutes);
		expect(extractRefDefault(account, 'tokenTtlMinutes')).toBe('DEFAULT_TOKEN_TTL_MINUTES');
		expect(account).toMatch(/const TOKEN_TTL_MIN = 1/);
		expect(account).toMatch(/const TOKEN_TTL_MAX = 43200/);

		const emoji = read('dashboard/src/utils/emoji.js');
		const emojiDefaults = JSON.parse(defaults.emoji_cdn_urls);
		expect(extractConstString(emoji, 'DEFAULT_EMOJI_CDN_URL')).toBe(emojiDefaults[0]);

		const avatar = read('dashboard/src/utils/avatar.js');
		expect(extractConstString(avatar, 'DEFAULT_AVATAR_ENABLED')).toBe(defaults.avatar_enabled);
		expect(extractConstString(avatar, 'DEFAULT_AVATAR_SOURCE')).toBe(defaults.avatar_source);
		expect(extractConstString(avatar, 'DEFAULT_AVATAR_CUSTOM_URL')).toBe(defaults.avatar_custom_url);

		const link = read('dashboard/src/utils/linkSecurity.js');
		const linkDays = link.match(/export const DEFAULT_LINK_DORMANT_DAYS = (\d+)/);
		expect(linkDays?.[1]).toBe(defaults.link_dormant_days);

		const { RATE_LIMIT_DEFAULTS } = await import('../src/utils/rateLimits.js');
		for (const [key, value] of Object.entries(RATE_LIMIT_DEFAULTS)) {
			expect(String(value), key).toBe(defaults[key]);
		}
	});

	it('doc/api/admin-settings.md 的默认值示例与 fixture 一致', () => {
		const blocks = docJsonBlocks();
		const keys = [
			'comment_auto_approve', 'comment_likes_enabled', 'comment_sort_order',
			'comment_sort_switchable', 'comment_sort_options', 'comment_spam_max_links',
			'comment_spam_min_length', 'comment_spam_duplicate_window',
			'email_verify_enabled', 'blogger_badge_enabled', 'admin_comment_key_enabled',
			'comment_verify_enabled', 'comment_verify_difficulty', 'comment_verify_instr_enabled',
			'comment_verify_provider', 'comment_verify_turnstile_site_key',
			'comment_verify_turnstile_secret_key', 'comment_verify_hcaptcha_site_key',
			'comment_verify_hcaptcha_secret_key',
			'comment_verify_cap_instance_url',
			'comment_verify_cap_site_key',
			'comment_verify_cap_secret_key',
			'comment_verify_cap_widget_url',
			'comment_verify_block_automated', 'comment_verify_domain_enabled',
			'comment_verify_retention_days', 'comment_verify_log_challenge', 'trust_proxy',
			'admin_name', 'admin_token_ttl_minutes', 'emoji_enabled', 'emoji_cdn_urls',
			'avatar_enabled', 'avatar_source', 'avatar_custom_url',
			'link_security_enabled', 'link_dormant_days', 'link_sync_enabled',
			'link_dormant_notice_enabled', 'mail_log_retention_days',
		];
		for (const key of keys) {
			const values = blocks.map((block) => block?.data?.[key]).filter((value) => value !== undefined);
			if (values.length === 0) continue;
			for (const value of values) {
				expect(value, `${key} 在文档示例中应与 fixture 默认值一致`).toBe(defaults[key]);
			}
		}
	});
});
