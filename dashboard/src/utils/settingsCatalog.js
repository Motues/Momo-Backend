/**
 * 系统设置的全局搜索目录。
 *
 * 设置页是多个独立路由（/settings/basic、/settings/email ...），搜索必须知道
 * 「某个设置项在哪个页面的哪个区块」，因此这里维护一份静态目录：
 *
 *  - `id`：目标区块在对应视图里的 DOM id（视图里写成 `id="setting-xxx"`）；
 *  - `route`：所属设置页路由；
 *  - `title`：区块标题（结果里的主标题）；
 *  - `keywords`：中文/英文别名、面板标签、常见叫法；
 *  - `keys`：对应的后端设置键（方便按 `comment_sort_options` 这类键名搜索）。
 *
 * 新增设置区块时，除了在视图里加 `id`，也要在这里补一条，并同步
 * `dashboard/test/settingsSearch.test.js` 的完整性断言。
 */

import { t } from '../i18n';

export const SETTINGS_PAGES = [
	{ route: '/settings/basic', get title() { return t('settings.page.basic') }, icon: 'fa-globe', hue: 'blue' },
	{ route: '/settings/account', get title() { return t('settings.page.account') }, icon: 'fa-user-lock', hue: 'amber' },
	{ route: '/settings/email', get title() { return t('settings.page.email') }, icon: 'fa-envelope', hue: 'teal' },
	{ route: '/settings/security', get title() { return t('settings.page.security') }, icon: 'fa-shield-halved', hue: 'red' },
	{ route: '/settings/link', get title() { return t('settings.page.link') }, icon: 'fa-link', hue: 'sky' },
	{ route: '/settings/verify', get title() { return t('settings.page.verify') }, icon: 'fa-robot', hue: 'indigo' },
	{ route: '/settings/emoji', get title() { return t('settings.page.emoji') }, icon: 'fa-face-smile', hue: 'violet' },
	{ route: '/settings/avatar', get title() { return t('settings.page.avatar') }, icon: 'fa-user-circle', hue: 'rose' },
	{ route: '/settings/data', get title() { return t('settings.page.data') }, icon: 'fa-database', hue: 'emerald' },
];

export const SETTINGS_CATALOG = [
	// 基本设置
	{
		id: 'setting-site-info',
		route: '/settings/basic',
		get title() { return t('settings.catalog.siteInfo.title') },
		get keywords() { return t('settings.catalog.siteInfo.keywords').split('|'); },
		keys: ['site_name', 'verify_base_url', 'admin_emails', 'notify_email', 'admin_email'],
	},
	{
		id: 'setting-review',
		route: '/settings/basic',
		get title() { return t('settings.catalog.review.title') },
		get keywords() { return t('settings.catalog.review.keywords').split('|'); },
		keys: ['comment_auto_approve', 'email_verify_enabled', 'comment_spam_keywords', 'comment_spam_max_links', 'comment_spam_min_length', 'comment_spam_duplicate_window'],
	},
	{
		id: 'setting-likes',
		route: '/settings/basic',
		get title() { return t('settings.catalog.likes.title') },
		get keywords() { return t('settings.catalog.likes.keywords').split('|'); },
		keys: ['comment_likes_enabled'],
	},
	{
		id: 'setting-sort',
		route: '/settings/basic',
		get title() { return t('settings.catalog.sort.title') },
		get keywords() { return t('settings.catalog.sort.keywords').split('|'); },
		keys: ['comment_sort_order', 'comment_sort_switchable', 'comment_sort_options'],
	},
	{
		id: 'setting-blogger-badge',
		route: '/settings/basic',
		get title() { return t('settings.catalog.bloggerBadge.title') },
		get keywords() { return t('settings.catalog.bloggerBadge.keywords').split('|'); },
		keys: ['blogger_badge_enabled', 'blogger_badge_text'],
	},
	{
		id: 'setting-lifecycle',
		route: '/settings/basic',
		get title() { return t('settings.catalog.lifecycle.title') },
		get keywords() { return t('settings.catalog.lifecycle.keywords').split('|'); },
		keys: ['comment_pin_enabled', 'comment_featured_enabled', 'blogger_like_enabled', 'comment_close_after_days'],
	},
	{
		id: 'setting-closed-posts',
		route: '/settings/basic',
		get title() { return t('settings.catalog.closedPosts.title') },
		get keywords() { return t('settings.catalog.closedPosts.keywords').split('|'); },
		keys: [],
	},
	{
		id: 'setting-admin-key',
		route: '/settings/basic',
		get title() { return t('settings.catalog.adminKey.title') },
		get keywords() { return t('settings.catalog.adminKey.keywords').split('|'); },
		keys: ['admin_comment_key', 'admin_comment_key_enabled'],
	},
	{
		id: 'setting-placeholders',
		route: '/settings/basic',
		get title() { return t('settings.catalog.placeholders.title') },
		get keywords() { return t('settings.catalog.placeholders.keywords').split('|'); },
		keys: ['placeholder_name', 'placeholder_email', 'placeholder_content', 'placeholder_url'],
	},

	// 账户安全
	{
		id: 'setting-account-credentials',
		route: '/settings/account',
		get title() { return t('settings.catalog.accountCredentials.title') },
		get keywords() { return t('settings.catalog.accountCredentials.keywords').split('|'); },
		keys: ['admin_name', 'admin_password'],
	},
	{
		id: 'setting-account-login',
		route: '/settings/account',
		get title() { return t('settings.catalog.accountLogin.title') },
		get keywords() { return t('settings.catalog.accountLogin.keywords').split('|'); },
		keys: ['admin_token_ttl_minutes'],
	},

	// 通知设置
	{
		id: 'setting-smtp',
		route: '/settings/email',
		get title() { return t('settings.catalog.smtp.title') },
		get keywords() { return t('settings.catalog.smtp.keywords').split('|'); },
		keys: ['smtp_host', 'smtp_port', 'email_user', 'email_password', 'email_secure', 'email_enabled'],
	},
	{
		id: 'setting-mail-log',
		route: '/settings/email',
		get title() { return t('settings.catalog.mailLog.title') },
		get keywords() { return t('settings.catalog.mailLog.keywords').split('|'); },
		keys: ['mail_log_retention_days'],
	},
	{
		id: 'setting-mail-templates',
		route: '/settings/email',
		get title() { return t('settings.catalog.mailTemplates.title') },
		get keywords() { return t('settings.catalog.mailTemplates.keywords').split('|'); },
		keys: ['reply_template', 'notification_template'],
	},
	{
		id: 'setting-notifications',
		route: '/settings/email',
		get title() { return t('settings.catalog.notifications.title') },
		get keywords() { return t('settings.catalog.notifications.keywords').split('|'); },
		keys: ['email_notify_new_comment', 'email_notify_reply'],
	},
	{
		id: 'setting-webhook',
		route: '/settings/email',
		get title() { return t('settings.catalog.webhook.title') },
		get keywords() { return t('settings.catalog.webhook.keywords').split('|'); },
		keys: ['webhook_url', 'webhook_type', 'webhook_events', 'webhook_log_retention_days'],
	},

	// 访问控制
	{
		id: 'setting-cors',
		route: '/settings/security',
		get title() { return t('settings.catalog.cors.title') },
		get keywords() { return t('settings.catalog.cors.keywords').split('|'); },
		keys: ['allow_origin'],
	},
	{
		id: 'setting-client-ip',
		route: '/settings/security',
		get title() { return t('settings.catalog.clientIp.title') },
		get keywords() { return t('settings.catalog.clientIp.keywords').split('|'); },
		keys: ['trust_proxy'],
	},
	{
		id: 'setting-ip-blacklist',
		route: '/settings/security',
		get title() { return t('settings.catalog.ipBlacklist.title') },
		get keywords() { return t('settings.catalog.ipBlacklist.keywords').split('|'); },
		keys: ['ip_blacklist'],
	},
	{
		id: 'setting-email-blacklist',
		route: '/settings/security',
		get title() { return t('settings.catalog.emailBlacklist.title') },
		get keywords() { return t('settings.catalog.emailBlacklist.keywords').split('|'); },
		keys: ['email_blacklist'],
	},
	{
		id: 'setting-rate-limits',
		route: '/settings/security',
		get title() { return t('settings.catalog.rateLimits.title') },
		get keywords() { return t('settings.catalog.rateLimits.keywords').split('|'); },
		keys: [
			'comment_cooldown_seconds',
			'comment_list_rate_limit',
			'comment_list_rate_window_seconds',
			'comment_like_rate_limit',
			'comment_like_rate_window_seconds',
			'verify_challenge_rate_limit',
			'verify_challenge_rate_window_seconds',
			'verify_solution_rate_limit',
			'verify_solution_rate_window_seconds',
			'login_attempt_limit',
			'login_lockout_minutes',
			'login_attempt_window_minutes',
		],
	},

	// 链接安全
	{
		id: 'setting-link-dormant',
		route: '/settings/link',
		get title() { return t('settings.catalog.linkDormant.title') },
		get keywords() { return t('settings.catalog.linkDormant.keywords').split('|'); },
		keys: ['link_security_enabled', 'link_dormant_days'],
	},
	{
		id: 'setting-link-dormant-notice',
		route: '/settings/link',
		get title() { return t('settings.catalog.linkDormantNotice.title') },
		get keywords() { return t('settings.catalog.linkDormantNotice.keywords').split('|'); },
		keys: ['link_dormant_notice_enabled'],
	},
	{
		id: 'setting-link-sync',
		route: '/settings/link',
		get title() { return t('settings.catalog.linkSync.title') },
		get keywords() { return t('settings.catalog.linkSync.keywords').split('|'); },
		keys: ['link_sync_enabled'],
	},

	// 人机验证
	{
		id: 'setting-verify-core',
		route: '/settings/verify',
		get title() { return t('settings.catalog.verifyCore.title') },
		get keywords() { return t('settings.catalog.verifyCore.keywords').split('|'); },
		keys: [
			'comment_verify_enabled',
			'comment_verify_difficulty',
			'comment_verify_provider',
			'comment_verify_turnstile_site_key',
			'comment_verify_turnstile_secret_key',
			'comment_verify_hcaptcha_site_key',
			'comment_verify_hcaptcha_secret_key',
			'comment_verify_cap_instance_url',
			'comment_verify_cap_site_key',
			'comment_verify_cap_secret_key',
			'comment_verify_cap_widget_url',
		],
	},
	{
		id: 'setting-verify-instr',
		route: '/settings/verify',
		get title() { return t('settings.catalog.verifyInstr.title') },
		get keywords() { return t('settings.catalog.verifyInstr.keywords').split('|'); },
		keys: ['comment_verify_instr_enabled', 'comment_verify_block_automated'],
	},
	{
		id: 'setting-verify-domain',
		route: '/settings/verify',
		get title() { return t('settings.catalog.verifyDomain.title') },
		get keywords() { return t('settings.catalog.verifyDomain.keywords').split('|'); },
		keys: ['comment_verify_domain_enabled'],
	},
	{
		id: 'setting-verify-records',
		route: '/settings/verify',
		get title() { return t('settings.catalog.verifyRecords.title') },
		get keywords() { return t('settings.catalog.verifyRecords.keywords').split('|'); },
		keys: ['comment_verify_retention_days', 'comment_verify_log_challenge'],
	},

	// 表情设置
	{
		id: 'setting-emoji-enabled',
		route: '/settings/emoji',
		get title() { return t('settings.catalog.emojiEnabled.title') },
		get keywords() { return t('settings.catalog.emojiEnabled.keywords').split('|'); },
		keys: ['emoji_enabled'],
	},
	{
		id: 'setting-emoji-sources',
		route: '/settings/emoji',
		get title() { return t('settings.catalog.emojiSources.title') },
		get keywords() { return t('settings.catalog.emojiSources.keywords').split('|'); },
		keys: ['emoji_cdn_urls', 'emoji_cdn_url'],
	},

	// 头像设置
	{
		id: 'setting-avatar-enabled',
		route: '/settings/avatar',
		get title() { return t('settings.catalog.avatarEnabled.title') },
		get keywords() { return t('settings.catalog.avatarEnabled.keywords').split('|'); },
		keys: ['avatar_enabled'],
	},
	{
		id: 'setting-avatar-source',
		route: '/settings/avatar',
		get title() { return t('settings.catalog.avatarSource.title') },
		get keywords() { return t('settings.catalog.avatarSource.keywords').split('|'); },
		keys: ['avatar_source'],
	},
	{
		id: 'setting-avatar-custom',
		route: '/settings/avatar',
		get title() { return t('settings.catalog.avatarCustom.title') },
		get keywords() { return t('settings.catalog.avatarCustom.keywords').split('|'); },
		keys: ['avatar_custom_url'],
	},

	// 数据管理
	{
		id: 'setting-data-export',
		route: '/settings/data',
		get title() { return t('settings.catalog.dataExport.title') },
		get keywords() { return t('settings.catalog.dataExport.keywords').split('|'); },
		keys: [],
	},
	{
		id: 'setting-data-import',
		route: '/settings/data',
		get title() { return t('settings.catalog.dataImport.title') },
		get keywords() { return t('settings.catalog.dataImport.keywords').split('|'); },
		keys: [],
	},
	{
		id: 'setting-data-import-external',
		route: '/settings/data',
		get title() { return t('settings.catalog.dataImportExternal.title') },
		get keywords() { return t('settings.catalog.dataImportExternal.keywords').split('|'); },
		keys: [],
	},
];

/** 目录项对应的页面标题（搜索结果里显示「基本设置 / 评论排序」） */
export const settingsPageTitle = (route) =>
	SETTINGS_PAGES.find((page) => page.route === route)?.title || t('settings.page.unknown');

/**
 * 按关键词搜索目录：标题、页面名、关键词、设置键都参与匹配（大小写不敏感）。
 * 空查询返回空数组（由页面决定显示入口卡片）。
 */
export const searchSettings = (query) => {
	const keyword = String(query || '').trim().toLowerCase();
	if (keyword === '') return [];
	const terms = keyword.split(/\s+/).filter(Boolean);
	return SETTINGS_CATALOG.filter((entry) => {
		const haystack = [
			entry.title,
			settingsPageTitle(entry.route),
			...(entry.keywords || []),
			...(entry.keys || []),
		]
			.join(' ')
			.toLowerCase();
		// 多个词之间是 AND：搜「排序 热门」也能命中「评论排序」
		return terms.every((term) => haystack.includes(term));
	});
};

export default {
	SETTINGS_PAGES,
	SETTINGS_CATALOG,
	settingsPageTitle,
	searchSettings,
};
