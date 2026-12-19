/**
 * 评论功能设置（点赞 / 排序 / 管理员登录有效期）的口径、归一化与写入校验。
 *
 * 唯一事实来源是 `doc/comment_features.md`，
 * 五个键与三端逐字一致：
 *
 *  | key                       | 生效默认值       | 语义                                                         |
 *  | ------------------------- | ---------------- | ------------------------------------------------------------ |
 *  | `comment_likes_enabled`   | `"false"`        | 评论点赞总开关，**fail-closed**：仅归一化后 `"true"` 开启    |
 *  | `comment_sort_order`      | `"oldest"`       | 评论默认排序：`oldest` / `newest` / `hottest`（未知值回落）   |
 *  | `comment_sort_switchable` | `"true"`         | 访客能否自行切换排序，**fail-open**：仅明确 `"false"` 关闭    |
 *  | `comment_sort_options`    | `"newest,oldest"`| 前台显示哪些排序方式（逗号分隔、按显示顺序）                 |
 *  | `admin_token_ttl_minutes` | `"60"`           | 管理员登录 token 有效期（分钟），1–43200                      |
 *
 * 写入（PUT /admin/settings 与设置导入）只接受归一化后的合法值；读取一律宽容：
 * 脏值按上面的「生效默认值」回落，越界的 TTL 夹取到 1–43200。
 */

/** 评论点赞总开关（fail-closed） */
export const COMMENT_LIKES_ENABLED_KEY = 'comment_likes_enabled';
/** 评论默认排序（oldest / newest / hottest） */
export const COMMENT_SORT_ORDER_KEY = 'comment_sort_order';
/** 访客能否自行切换排序（fail-open） */
export const COMMENT_SORT_SWITCHABLE_KEY = 'comment_sort_switchable';
/** 前台显示哪些排序方式（逗号分隔、按显示顺序） */
export const COMMENT_SORT_OPTIONS_KEY = 'comment_sort_options';
/** 管理员登录 token 有效期（分钟） */
export const ADMIN_TOKEN_TTL_MINUTES_KEY = 'admin_token_ttl_minutes';
/** 评论置顶 / 精选 / 博主赞功能开关（fail-closed） */
export const COMMENT_PIN_ENABLED_KEY = 'comment_pin_enabled';
export const COMMENT_FEATURED_ENABLED_KEY = 'comment_featured_enabled';
export const BLOGGER_LIKE_ENABLED_KEY = 'blogger_like_enabled';

/** 排序取值（三端逐字一致） */
export const COMMENT_SORT_VALUES = ['oldest', 'newest', 'hottest'] as const;
export type CommentSortOrder = (typeof COMMENT_SORT_VALUES)[number];
/** 生效排序选项的固定显示顺序：最新 | 最早 | 最热门 */
export const COMMENT_SORT_DISPLAY_ORDER: readonly CommentSortOrder[] = [
	'newest',
	'oldest',
	'hottest',
];
const COMMENT_SORT_VALUE_SET: ReadonlySet<string> = new Set(COMMENT_SORT_VALUES);

/** 生效默认值（与 doc/vectors/settings-export-v1.json 的 defaults 一致） */
export const DEFAULT_COMMENT_LIKES_ENABLED = 'false';
export const DEFAULT_COMMENT_SORT_ORDER: CommentSortOrder = 'oldest';
export const DEFAULT_COMMENT_SORT_SWITCHABLE = 'true';
/** 前台默认显示「最新 | 最早」，与历史 UI 顺序一致；最热门需点赞开启后显式加入 */
export const DEFAULT_COMMENT_SORT_OPTIONS = 'newest,oldest';
export const DEFAULT_ADMIN_TOKEN_TTL_MINUTES = 60;
export const MIN_ADMIN_TOKEN_TTL_MINUTES = 1;
export const MAX_ADMIN_TOKEN_TTL_MINUTES = 43200;

/** 错误文案（三端逐字一致） */
export const COMMENT_FEATURE_ERRORS = {
	likesEnabled: `${COMMENT_LIKES_ENABLED_KEY} 只能是 true 或 false`,
	sortOrder: `${COMMENT_SORT_ORDER_KEY} 只能是 newest、oldest 或 hottest`,
	sortOptions: `${COMMENT_SORT_OPTIONS_KEY} 只能是 newest、oldest 或 hottest 的组合`,
	sortSwitchable: `${COMMENT_SORT_SWITCHABLE_KEY} 只能是 true 或 false`,
	adminTokenTtl: `${ADMIN_TOKEN_TTL_MINUTES_KEY} 必须是 ${MIN_ADMIN_TOKEN_TTL_MINUTES}-${MAX_ADMIN_TOKEN_TTL_MINUTES} 之间的整数`,
} as const;

/** 两个布尔开关键（写入校验 / 归一化落库共用） */
export const COMMENT_SWITCH_KEYS = [
	COMMENT_LIKES_ENABLED_KEY,
	COMMENT_SORT_SWITCHABLE_KEY,
	COMMENT_PIN_ENABLED_KEY,
	COMMENT_FEATURED_ENABLED_KEY,
	BLOGGER_LIKE_ENABLED_KEY,
] as const;

/** 归一化布尔开关：trim + 转小写（写入路径另有合法性校验） */
export function normalizeCommentSwitch(raw: unknown): string {
	return String(raw ?? '').trim().toLowerCase();
}

/** 归一化排序：trim + 转小写（写入路径另有合法性校验） */
export function normalizeCommentSortOrder(raw: unknown): string {
	return String(raw ?? '').trim().toLowerCase();
}

/** 归一化 TTL：写入校验通过后存规范化的十进制（`" 060 "` → `"60"`） */
export function normalizeAdminTokenTtl(raw: unknown): string {
	return String(Number(String(raw ?? '').trim()));
}

/** 开关写入校验：归一化后只能是 "" / "true" / "false"；null / undefined 视为未提供 */
export function validateCommentSwitch(raw: unknown, key: string): string | null {
	if (raw === null || raw === undefined) return null;
	const value = normalizeCommentSwitch(raw);
	if (value === '' || value === 'true' || value === 'false') return null;
	if (key === COMMENT_SORT_SWITCHABLE_KEY) return COMMENT_FEATURE_ERRORS.sortSwitchable;
	if (key === COMMENT_LIKES_ENABLED_KEY) return COMMENT_FEATURE_ERRORS.likesEnabled;
	return `${key} 只能是 true 或 false`;
}

/** 排序写入校验：归一化后只能是 "" / "oldest" / "newest" / "hottest"；null / undefined 视为未提供 */
export function validateCommentSortOrder(raw: unknown): string | null {
	if (raw === null || raw === undefined) return null;
	const value = normalizeCommentSortOrder(raw);
	if (value === '' || COMMENT_SORT_VALUE_SET.has(value)) return null;
	return COMMENT_FEATURE_ERRORS.sortOrder;
}

/** 把逗号分隔的选项拆成去空 token（保持原顺序、小写） */
function splitCommentSortOptions(raw: unknown): string[] {
	return String(raw ?? '')
		.trim()
		.toLowerCase()
		.split(',')
		.map((item) => item.trim())
		.filter((item) => item !== '');
}

/**
 * 排序选项归一化：只保留合法值、去重，并按固定显示顺序（newest → oldest → hottest）重排。
 * 空串保持空串（读取路径再回落默认值），未知 token 在写入路径由校验拦截，读取路径静默丢弃。
 */
export function normalizeCommentSortOptions(raw: unknown): string {
	const seen = new Set<string>();
	for (const token of splitCommentSortOptions(raw)) {
		if (COMMENT_SORT_VALUE_SET.has(token)) seen.add(token);
	}
	return COMMENT_SORT_DISPLAY_ORDER.filter((value) => seen.has(value)).join(',');
}

/**
 * 校验排序选项：逗号分隔的组合，token 只能是 `newest` / `oldest` / `hottest`（忽略大小写与空 token）。
 * 空串允许（等价于「清空 / 未设置」）；`null` / `undefined` 视为未提供。
 */
export function validateCommentSortOptions(raw: unknown): string | null {
	if (raw === null || raw === undefined) return null;
	for (const token of splitCommentSortOptions(raw)) {
		if (!COMMENT_SORT_VALUE_SET.has(token)) return COMMENT_FEATURE_ERRORS.sortOptions;
	}
	return null;
}

/** TTL 写入校验：十进制整数 1–43200（`""` / 小数 / 单位 / 负数都不接受）；null / undefined 视为未提供 */
export function validateAdminTokenTtlMinutes(raw: unknown): string | null {
	if (raw === null || raw === undefined) return null;
	const text = String(raw).trim();
	if (!/^\d+$/.test(text)) return COMMENT_FEATURE_ERRORS.adminTokenTtl;
	const value = Number(text);
	if (
		!Number.isInteger(value) ||
		value < MIN_ADMIN_TOKEN_TTL_MINUTES ||
		value > MAX_ADMIN_TOKEN_TTL_MINUTES
	) {
		return COMMENT_FEATURE_ERRORS.adminTokenTtl;
	}
	return null;
}

/**
 * 设置写入路径的联合校验（`PUT /admin/settings` 与设置导入共用）。
 * 返回第一条错误信息；通过校验返回 null。
 */
export function validateCommentFeatureSettings(body: Record<string, unknown>): string | null {
	for (const key of COMMENT_SWITCH_KEYS) {
		if (key in body) {
			const error = validateCommentSwitch(body[key], key);
			if (error) return error;
		}
	}
	if (COMMENT_SORT_ORDER_KEY in body) {
		const error = validateCommentSortOrder(body[COMMENT_SORT_ORDER_KEY]);
		if (error) return error;
	}
	if (COMMENT_SORT_OPTIONS_KEY in body) {
		const error = validateCommentSortOptions(body[COMMENT_SORT_OPTIONS_KEY]);
		if (error) return error;
	}
	if (ADMIN_TOKEN_TTL_MINUTES_KEY in body) {
		const error = validateAdminTokenTtlMinutes(body[ADMIN_TOKEN_TTL_MINUTES_KEY]);
		if (error) return error;
	}
	return null;
}

/* ------------------------------- 读取路径 -------------------------------- */

/** 点赞开关：只有归一化后等于 `"true"` 才开启（fail-closed） */
export function isCommentLikesEnabled(stored: unknown): boolean {
	return normalizeCommentSwitch(stored) === 'true';
}

/** 默认排序：`newest` / `hottest` 之外的一切（含缺省 / 脏值）都回落 `oldest` */
export function resolveCommentSortOrder(stored: unknown): CommentSortOrder {
	const value = normalizeCommentSortOrder(stored);
	return value === 'newest' || value === 'hottest' ? value : 'oldest';
}

/**
 * 解析请求里的 `sort` 参数：只接受 `oldest` / `newest` / `hottest`（trim + 小写）。
 * 缺省与非法值返回 null，由调用方回落到生效默认排序（**不报错**）。
 *
 * 注意：`comment_sort_options` 只控制前台展示，不限制这里 —— 与
 * `comment_sort_switchable` 只控制 UI 的既有口径一致。
 */
export function parseCommentSortParam(raw: unknown): CommentSortOrder | null {
	const value = normalizeCommentSortOrder(raw);
	return COMMENT_SORT_VALUE_SET.has(value) ? (value as CommentSortOrder) : null;
}

/** 访客切换排序：只有明确 `"false"` 才关闭（fail-open） */
export function isCommentSortSwitchable(stored: unknown): boolean {
	return normalizeCommentSwitch(stored) !== 'false';
}

/**
 * 读取前台生效的排序选项列表（按固定显示顺序）。
 *
 * - 未配置 / 清空 → 默认 `newest,oldest`；
 * - 脏值 / 未知 token 静默丢弃；
 * - 点赞关闭时**始终移除** `hottest`；
 * - 过滤后为空 → 回落 `oldest`，保证至少有一个可用的排序方式。
 */
export function resolveCommentSortOptions(
	stored: unknown,
	likesEnabled: boolean
): CommentSortOrder[] {
	const normalized = normalizeCommentSortOptions(stored);
	const source = normalized === '' ? DEFAULT_COMMENT_SORT_OPTIONS : normalized;
	const options = source
		.split(',')
		.filter((value): value is CommentSortOrder => COMMENT_SORT_VALUE_SET.has(value));
	const effective = likesEnabled ? options : options.filter((value) => value !== 'hottest');
	if (effective.length > 0) return effective;
	return [DEFAULT_COMMENT_SORT_ORDER];
}

/**
 * 解析本次请求最终生效的默认排序：设置值必须命中前台选项，否则回落第一个选项。
 * 只影响 meta 下发的 `comment_sort_order`（设置值本身不修改）。
 */
export function resolveEffectiveCommentSortOrder(
	stored: unknown,
	options: CommentSortOrder[]
): CommentSortOrder {
	if (options.length === 0) return DEFAULT_COMMENT_SORT_ORDER;
	const configured = resolveCommentSortOrder(stored);
	return options.includes(configured) ? configured : options[0];
}

/**
 * 登录 token 有效期（分钟）：脏值回落 60；越界夹取到 1–43200。
 * 读取路径宽容，写入路径由 `validateAdminTokenTtlMinutes` 严格校验。
 */
export function resolveAdminTokenTtlMinutes(stored: unknown): number {
	const text = String(stored ?? '').trim();
	if (!/^-?\d+$/.test(text)) return DEFAULT_ADMIN_TOKEN_TTL_MINUTES;
	const value = Number(text);
	if (!Number.isFinite(value)) return DEFAULT_ADMIN_TOKEN_TTL_MINUTES;
	if (value < MIN_ADMIN_TOKEN_TTL_MINUTES) return MIN_ADMIN_TOKEN_TTL_MINUTES;
	if (value > MAX_ADMIN_TOKEN_TTL_MINUTES) return MAX_ADMIN_TOKEN_TTL_MINUTES;
	return value;
}

/** 登录 token 的 KV `expirationTtl`（秒）：分钟 × 60，最小 60 秒满足 KV 限制 */
export function resolveAdminTokenTtlSeconds(stored: unknown): number {
	return resolveAdminTokenTtlMinutes(stored) * 60;
}

export interface CommentFeatureConfig {
	likesEnabled: boolean;
	/** 生效默认排序（必须命中 sortOptions） */
	sortOrder: CommentSortOrder;
	sortSwitchable: boolean;
	/** 前台显示的排序方式（按显示顺序，点赞关闭时不包含 hottest） */
	sortOptions: CommentSortOrder[];
}

/**
 * 从设置快照（`getAllSettings` 的结果）解析公开评论接口需要的生效值。
 * 排序用**生效默认值**，不是本次请求的 `sort` 参数。
 */
export function resolveCommentFeatureConfig(
	stored: Record<string, string | undefined>
): CommentFeatureConfig {
	const likesEnabled = isCommentLikesEnabled(stored[COMMENT_LIKES_ENABLED_KEY]);
	const sortOptions = resolveCommentSortOptions(
		stored[COMMENT_SORT_OPTIONS_KEY],
		likesEnabled
	);
	return {
		likesEnabled,
		sortOrder: resolveEffectiveCommentSortOrder(stored[COMMENT_SORT_ORDER_KEY], sortOptions),
		sortSwitchable: isCommentSortSwitchable(stored[COMMENT_SORT_SWITCHABLE_KEY]),
		sortOptions,
	};
}
