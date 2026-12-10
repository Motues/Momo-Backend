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

export const SETTINGS_PAGES = [
	{ route: '/settings/basic', title: '基本设置', icon: 'fa-globe', hue: 'blue' },
	{ route: '/settings/account', title: '账户安全', icon: 'fa-user-lock', hue: 'amber' },
	{ route: '/settings/email', title: '邮件通知', icon: 'fa-envelope', hue: 'teal' },
	{ route: '/settings/security', title: '访问控制', icon: 'fa-shield-halved', hue: 'red' },
	{ route: '/settings/link', title: '链接安全', icon: 'fa-link', hue: 'sky' },
	{ route: '/settings/verify', title: '人机验证', icon: 'fa-robot', hue: 'indigo' },
	{ route: '/settings/emoji', title: '表情设置', icon: 'fa-face-smile', hue: 'violet' },
	{ route: '/settings/avatar', title: '头像设置', icon: 'fa-user-circle', hue: 'rose' },
	{ route: '/settings/data', title: '数据管理', icon: 'fa-database', hue: 'emerald' },
];

export const SETTINGS_CATALOG = [
	// 基本设置
	{
		id: 'setting-site-info',
		route: '/settings/basic',
		title: '站点信息',
		keywords: ['站点名称', '站点名', 'API 地址', '接口地址', '管理员邮箱', '通知邮箱', '通知收件人', '邮箱列表', '站长邮箱'],
		keys: ['site_name', 'verify_base_url', 'admin_emails', 'notify_email', 'admin_email'],
	},
	{
		id: 'setting-review',
		route: '/settings/basic',
		title: '评论审核',
		keywords: ['自动通过', '评论审核', '邮箱验证', '垃圾评论', '垃圾规则', '敏感关键词', '链接数上限', '正文长度', '重复检测', '审核自动化'],
		keys: ['comment_auto_approve', 'email_verify_enabled', 'comment_spam_keywords', 'comment_spam_max_links', 'comment_spam_min_length', 'comment_spam_duplicate_window'],
	},
	{
		id: 'setting-likes',
		route: '/settings/basic',
		title: '评论点赞',
		keywords: ['点赞', '点赞开关', '喜欢', 'like'],
		keys: ['comment_likes_enabled'],
	},
	{
		id: 'setting-sort',
		route: '/settings/basic',
		title: '评论排序',
		keywords: ['排序', '默认排序', '最新在前', '最早在前', '最热门', '热门排序', '访客切换排序', '排序方式'],
		keys: ['comment_sort_order', 'comment_sort_switchable', 'comment_sort_options'],
	},
	{
		id: 'setting-blogger-badge',
		route: '/settings/basic',
		title: '博主标识',
		keywords: ['博主标签', '博主标识', '认证标签', 'badge'],
		keys: ['blogger_badge_enabled', 'blogger_badge_text'],
	},
	{
		id: 'setting-admin-key',
		route: '/settings/basic',
		title: '管理员评论密钥',
		keywords: ['管理员密钥', '评论密钥', '博主密钥', 'admin key'],
		keys: ['admin_comment_key', 'admin_comment_key_enabled'],
	},
	{
		id: 'setting-placeholders',
		route: '/settings/basic',
		title: '自定义占位符',
		keywords: ['占位符', 'placeholder', '输入提示', '昵称提示', '邮箱提示', '内容提示'],
		keys: ['placeholder_name', 'placeholder_email', 'placeholder_content', 'placeholder_url'],
	},

	// 账户安全
	{
		id: 'setting-account-credentials',
		route: '/settings/account',
		title: '修改凭据',
		keywords: ['用户名', '密码', '管理员账号', '修改密码', '凭据', 'admin_name', 'admin_password'],
		keys: ['admin_name', 'admin_password'],
	},
	{
		id: 'setting-account-login',
		route: '/settings/account',
		title: '登录安全',
		keywords: ['登录有效期', 'token 有效期', '登录时长', '会话', '登录安全'],
		keys: ['admin_token_ttl_minutes'],
	},

	// 邮件通知
	{
		id: 'setting-smtp',
		route: '/settings/email',
		title: 'SMTP 服务器',
		keywords: ['SMTP', '发信', '邮件服务器', '邮箱账号', '授权码', 'SSL', '端口'],
		keys: ['smtp_host', 'smtp_port', 'email_user', 'email_password', 'email_secure', 'email_enabled'],
	},
	{
		id: 'setting-mail-log',
		route: '/settings/email',
		title: '邮件记录',
		keywords: ['邮件日志', '外发邮件', '保留天数', '邮件记录'],
		keys: ['mail_log_retention_days'],
	},
	{
		id: 'setting-mail-templates',
		route: '/settings/email',
		title: '邮件模板',
		keywords: ['模板', '回复通知', '新评论通知', '通知模板', 'reply_template', 'notification_template'],
		keys: ['reply_template', 'notification_template'],
	},

	// 访问控制
	{
		id: 'setting-cors',
		route: '/settings/security',
		title: '跨域设置 (CORS)',
		keywords: ['跨域', 'CORS', '来源白名单', '允许来源', 'allow_origin', '来源校验'],
		keys: ['allow_origin'],
	},
	{
		id: 'setting-client-ip',
		route: '/settings/security',
		title: '客户端 IP 识别',
		keywords: ['真实 IP', '客户端 IP', '反向代理', '代理', 'trust proxy', 'X-Forwarded-For'],
		keys: ['trust_proxy'],
	},
	{
		id: 'setting-ip-blacklist',
		route: '/settings/security',
		title: 'IP 黑名单',
		keywords: ['IP 黑名单', '封禁 IP', 'CIDR', '黑名单'],
		keys: ['ip_blacklist'],
	},
	{
		id: 'setting-email-blacklist',
		route: '/settings/security',
		title: '邮箱黑名单',
		keywords: ['邮箱黑名单', '封禁邮箱', '黑名单'],
		keys: ['email_blacklist'],
	},

	// 链接安全
	{
		id: 'setting-link-dormant',
		route: '/settings/link',
		title: '休眠链接',
		keywords: ['休眠链接', '链接安全', '长期未评论', '链接审查'],
		keys: ['link_security_enabled', 'link_dormant_days'],
	},
	{
		id: 'setting-link-dormant-notice',
		route: '/settings/link',
		title: '休眠提醒邮件',
		keywords: ['休眠提醒', '提醒邮件', '链接提醒'],
		keys: ['link_dormant_notice_enabled'],
	},
	{
		id: 'setting-link-sync',
		route: '/settings/link',
		title: '历史链接同步',
		keywords: ['历史链接', '链接同步', '批量更新', '旧链接'],
		keys: ['link_sync_enabled'],
	},

	// 人机验证
	{
		id: 'setting-verify-core',
		route: '/settings/verify',
		title: '无感验证',
		keywords: ['人机验证', '无感验证', '工作量证明', '难度', 'HashWX'],
		keys: ['comment_verify_enabled', 'comment_verify_difficulty'],
	},
	{
		id: 'setting-verify-instr',
		route: '/settings/verify',
		title: '环境质询（第二层）',
		keywords: ['环境质询', '第二层', '自动化特征', '浏览器指纹'],
		keys: ['comment_verify_instr_enabled', 'comment_verify_block_automated'],
	},
	{
		id: 'setting-verify-domain',
		route: '/settings/verify',
		title: '来源域名绑定',
		keywords: ['来源域名', '域名绑定', '来源校验', '防盗用'],
		keys: ['comment_verify_domain_enabled'],
	},
	{
		id: 'setting-verify-records',
		route: '/settings/verify',
		title: '认证记录',
		keywords: ['认证记录', '保留天数', '签发日志', '验证记录'],
		keys: ['comment_verify_retention_days', 'comment_verify_log_challenge'],
	},

	// 表情设置
	{
		id: 'setting-emoji-enabled',
		route: '/settings/emoji',
		title: '启用表情',
		keywords: ['表情开关', '启用表情', 'emoji'],
		keys: ['emoji_enabled'],
	},
	{
		id: 'setting-emoji-sources',
		route: '/settings/emoji',
		title: '表情来源',
		keywords: ['表情来源', 'OwO', 'owo.json', '表情包', '表情地址'],
		keys: ['emoji_cdn_urls', 'emoji_cdn_url'],
	},

	// 头像设置
	{
		id: 'setting-avatar-enabled',
		route: '/settings/avatar',
		title: '启用评论头像',
		keywords: ['头像开关', '启用头像', '评论头像'],
		keys: ['avatar_enabled'],
	},
	{
		id: 'setting-avatar-source',
		route: '/settings/avatar',
		title: '评论头像来源',
		keywords: ['头像来源', 'Gravatar', 'Cravatar', 'QQ 头像', '内置头像'],
		keys: ['avatar_source'],
	},
	{
		id: 'setting-avatar-custom',
		route: '/settings/avatar',
		title: '自定义地址模板',
		keywords: ['头像模板', '自定义头像', 'URL 模板', '占位符'],
		keys: ['avatar_custom_url'],
	},

	// 数据管理
	{
		id: 'setting-data-export',
		route: '/settings/data',
		title: '导出数据',
		keywords: ['导出', '备份', '下载 JSON', '数据导出'],
		keys: [],
	},
	{
		id: 'setting-data-import',
		route: '/settings/data',
		title: '导入数据',
		keywords: ['导入', '恢复', '上传 JSON', '数据导入'],
		keys: [],
	},
];

/** 目录项对应的页面标题（搜索结果里显示「基本设置 / 评论排序」） */
export const settingsPageTitle = (route) =>
	SETTINGS_PAGES.find((page) => page.route === route)?.title || '系统设置';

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
