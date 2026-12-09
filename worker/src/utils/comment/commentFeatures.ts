/**
 * 评论功能设置（点赞 / 排序 / 管理员登录有效期）的口径、归一化与写入校验。
 *
 * 唯一事实来源是 `doc/comment_features.md`，
 * 四个键与三端逐字一致：
 *
 *  | key                          | 生效默认值 | 语义                                                         |
 *  | ---------------------------- | ---------- | ------------------------------------------------------------ |
 *  | `comment_likes_enabled`      | `"false"`  | 评论点赞总开关，**fail-closed**：仅归一化后 `"true"` 开启    |
 *  | `comment_sort_order`         | `"oldest"` | 评论默认排序：`oldest` / `newest`（未知值回落 `oldest`）      |
 *  | `comment_sort_switchable`    | `"true"`   | 访客能否自行切换排序，**fail-open**：仅明确 `"false"` 关闭    |
 *  | `admin_token_ttl_minutes`    | `"60"`     | 管理员登录 token 有效期（分钟），1–43200                      |
 *
 * 写入（PUT /admin/settings 与设置导入）只接受归一化后的合法值；读取一律宽容：
 * 脏值按上面的「生效默认值」回落，越界的 TTL 夹取到 1–43200。
 */

/** 评论点赞总开关（fail-closed） */
export const COMMENT_LIKES_ENABLED_KEY = 'comment_likes_enabled';
/** 评论默认排序（oldest / newest） */
export const COMMENT_SORT_ORDER_KEY = 'comment_sort_order';
/** 访客能否自行切换排序（fail-open） */
export const COMMENT_SORT_SWITCHABLE_KEY = 'comment_sort_switchable';
/** 管理员登录 token 有效期（分钟） */
export const ADMIN_TOKEN_TTL_MINUTES_KEY = 'admin_token_ttl_minutes';

/** 排序取值（三端逐字一致） */
export type CommentSortOrder = 'oldest' | 'newest';

/** 生效默认值（与 doc/vectors/settings-export-v1.json 的 defaults 一致） */
export const DEFAULT_COMMENT_LIKES_ENABLED = 'false';
export const DEFAULT_COMMENT_SORT_ORDER: CommentSortOrder = 'oldest';
export const DEFAULT_COMMENT_SORT_SWITCHABLE = 'true';
export const DEFAULT_ADMIN_TOKEN_TTL_MINUTES = 60;
export const MIN_ADMIN_TOKEN_TTL_MINUTES = 1;
export const MAX_ADMIN_TOKEN_TTL_MINUTES = 43200;

/** 错误文案（三端逐字一致） */
export const COMMENT_FEATURE_ERRORS = {
	likesEnabled: `${COMMENT_LIKES_ENABLED_KEY} 只能是 true 或 false`,
	sortOrder: `${COMMENT_SORT_ORDER_KEY} 只能是 oldest 或 newest`,
	sortSwitchable: `${COMMENT_SORT_SWITCHABLE_KEY} 只能是 true 或 false`,
	adminTokenTtl: `${ADMIN_TOKEN_TTL_MINUTES_KEY} 必须是 ${MIN_ADMIN_TOKEN_TTL_MINUTES}-${MAX_ADMIN_TOKEN_TTL_MINUTES} 之间的整数`,
} as const;

/** 两个布尔开关键（写入校验 / 归一化落库共用） */
export const COMMENT_SWITCH_KEYS = [
	COMMENT_LIKES_ENABLED_KEY,
	COMMENT_SORT_SWITCHABLE_KEY,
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
	return key === COMMENT_SORT_SWITCHABLE_KEY
		? COMMENT_FEATURE_ERRORS.sortSwitchable
		: COMMENT_FEATURE_ERRORS.likesEnabled;
}

/** 排序写入校验：归一化后只能是 "" / "oldest" / "newest"；null / undefined 视为未提供 */
export function validateCommentSortOrder(raw: unknown): string | null {
	if (raw === null || raw === undefined) return null;
	const value = normalizeCommentSortOrder(raw);
	if (value === '' || value === 'oldest' || value === 'newest') return null;
	return COMMENT_FEATURE_ERRORS.sortOrder;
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

/** 默认排序：`newest` 之外的一切（含缺省 / 脏值）都回落 `oldest` */
export function resolveCommentSortOrder(stored: unknown): CommentSortOrder {
	return normalizeCommentSortOrder(stored) === 'newest' ? 'newest' : 'oldest';
}

/** 访客切换排序：只有明确 `"false"` 才关闭（fail-open） */
export function isCommentSortSwitchable(stored: unknown): boolean {
	return normalizeCommentSwitch(stored) !== 'false';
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
	sortOrder: CommentSortOrder;
	sortSwitchable: boolean;
}

/**
 * 从设置快照（`getAllSettings` 的结果）解析公开评论接口需要的三个生效值。
 * 排序用**设置默认值**，不是本次请求的 `sort` 参数。
 */
export function resolveCommentFeatureConfig(
	stored: Record<string, string | undefined>
): CommentFeatureConfig {
	return {
		likesEnabled: isCommentLikesEnabled(stored[COMMENT_LIKES_ENABLED_KEY]),
		sortOrder: resolveCommentSortOrder(stored[COMMENT_SORT_ORDER_KEY]),
		sortSwitchable: isCommentSortSwitchable(stored[COMMENT_SORT_SWITCHABLE_KEY]),
	};
}
