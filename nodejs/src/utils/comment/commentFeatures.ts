import crypto from "crypto";

/**
 * 评论区功能设置（点赞 / 排序）与管理员登录 token 有效期。
 *
 * 口径的唯一事实来源是 `doc/comment_features.md`：
 * 三端（Node / Go / Worker）的字段名、默认值、归一化与错误文案必须逐字一致。
 *
 * 开关语义刻意不同：
 *  - `comment_likes_enabled` **fail-closed**：只有归一化后等于 `"true"` 才算开启；
 *  - `comment_sort_switchable` **fail-open**：只有明确等于 `"false"` 才算关闭。
 *
 * 本文件不读写数据库，只放纯函数与常量，便于单元测试与三端对齐。
 */

/* ------------------------------ 设置键 ------------------------------ */

/** 管理员登录 token 有效期（分钟） */
export const ADMIN_TOKEN_TTL_MINUTES_KEY = "admin_token_ttl_minutes";
/** 评论点赞总开关 */
export const COMMENT_LIKES_ENABLED_KEY = "comment_likes_enabled";
/** 评论默认排序 */
export const COMMENT_SORT_ORDER_KEY = "comment_sort_order";
/** 访客能否自行切换排序 */
export const COMMENT_SORT_SWITCHABLE_KEY = "comment_sort_switchable";
/** 前台显示哪些排序方式（逗号分隔，按显示顺序） */
export const COMMENT_SORT_OPTIONS_KEY = "comment_sort_options";
/** 评论置顶 / 精选 / 博主赞功能开关（fail-closed） */
export const COMMENT_PIN_ENABLED_KEY = "comment_pin_enabled";
export const COMMENT_FEATURED_ENABLED_KEY = "comment_featured_enabled";
export const BLOGGER_LIKE_ENABLED_KEY = "blogger_like_enabled";

/** 本模块负责的设置键（白名单 / 分组 / 导入共用） */
export const COMMENT_FEATURE_KEYS = [
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  COMMENT_LIKES_ENABLED_KEY,
  COMMENT_SORT_ORDER_KEY,
  COMMENT_SORT_SWITCHABLE_KEY,
  COMMENT_SORT_OPTIONS_KEY,
  COMMENT_PIN_ENABLED_KEY,
  COMMENT_FEATURED_ENABLED_KEY,
  BLOGGER_LIKE_ENABLED_KEY,
] as const;

/* ------------------------------ 默认值 ------------------------------ */

/** 管理员登录有效期默认 60 分钟（历史实现硬编码 20 分钟，现已由设置项决定） */
export const DEFAULT_ADMIN_TOKEN_TTL_MINUTES = 60;
export const MIN_ADMIN_TOKEN_TTL_MINUTES = 1;
export const MAX_ADMIN_TOKEN_TTL_MINUTES = 43200;
/** 登录 token 默认有效期（毫秒）：`generateTempKey` 的缺省参数 */
export const DEFAULT_ADMIN_TOKEN_TTL_MS = DEFAULT_ADMIN_TOKEN_TTL_MINUTES * 60 * 1000;

/** 点赞默认关闭（fail-closed） */
export const DEFAULT_COMMENT_LIKES_ENABLED = "false";
/** 默认排序：最早在前 */
export const DEFAULT_COMMENT_SORT_ORDER: CommentSortOrder = "oldest";
/** 默认允许访客切换排序（fail-open） */
export const DEFAULT_COMMENT_SORT_SWITCHABLE = "true";
/**
 * 前台默认显示哪些排序方式。
 *
 * 顺序即前台按钮的显示顺序：`newest`（最新）在左、`oldest`（最早）在右，与历史 UI 一致；
 * `hottest`（最热门）只在点赞开启时才可能出现。存储与下发都使用这个固定顺序。
 */
export const DEFAULT_COMMENT_SORT_OPTIONS = "newest,oldest";

/** 三种合法排序（三端逐字一致） */
export const COMMENT_SORT_VALUES = ["oldest", "newest", "hottest"] as const;
export type CommentSortOrder = (typeof COMMENT_SORT_VALUES)[number];
/** 生效排序选项的固定显示顺序：最新 | 最早 | 最热门 */
export const COMMENT_SORT_DISPLAY_ORDER: readonly CommentSortOrder[] = [
  "newest",
  "oldest",
  "hottest",
];

const COMMENT_SORT_VALUE_SET: ReadonlySet<string> = new Set(COMMENT_SORT_VALUES);

/* ------------------------------ 点赞限流 ------------------------------ */

/** 点赞接口限流：30 次 / 60 秒 / IP（按 IP 维度，读写共用同一个桶） */
export const COMMENT_LIKE_RATE_LIMIT = 30;
export const COMMENT_LIKE_RATE_WINDOW_MS = 60 * 1000;
/** 限流 key 前缀，最终 key 形如 `comments:like:<ip>` */
export const COMMENT_LIKE_RATE_LIMIT_KEY_PREFIX = "comments:like";

/* ------------------------------ 错误文案 ------------------------------ */

/** 写入校验的错误文案（三端逐字一致） */
export const COMMENT_FEATURE_ERRORS = {
  likesEnabled: `${COMMENT_LIKES_ENABLED_KEY} 只能是 true 或 false`,
  sortOrder: `${COMMENT_SORT_ORDER_KEY} 只能是 newest、oldest 或 hottest`,
  sortOptions: `${COMMENT_SORT_OPTIONS_KEY} 只能是 newest、oldest 或 hottest 的组合`,
  sortSwitchable: `${COMMENT_SORT_SWITCHABLE_KEY} 只能是 true 或 false`,
  adminTokenTtlMinutes: `${ADMIN_TOKEN_TTL_MINUTES_KEY} 必须是 ${MIN_ADMIN_TOKEN_TTL_MINUTES}-${MAX_ADMIN_TOKEN_TTL_MINUTES} 之间的整数`,
  commentPinEnabled: `${COMMENT_PIN_ENABLED_KEY} 只能是 true 或 false`,
  commentFeaturedEnabled: `${COMMENT_FEATURED_ENABLED_KEY} 只能是 true 或 false`,
  bloggerLikeEnabled: `${BLOGGER_LIKE_ENABLED_KEY} 只能是 true 或 false`,
};

/** 设置键 → 自己的错误文案（新增开关时只改这里，避免文案串味） */
const COMMENT_SWITCH_ERRORS: Record<string, string> = {
  [COMMENT_LIKES_ENABLED_KEY]: COMMENT_FEATURE_ERRORS.likesEnabled,
  [COMMENT_SORT_SWITCHABLE_KEY]: COMMENT_FEATURE_ERRORS.sortSwitchable,
  [COMMENT_PIN_ENABLED_KEY]: COMMENT_FEATURE_ERRORS.commentPinEnabled,
  [COMMENT_FEATURED_ENABLED_KEY]: COMMENT_FEATURE_ERRORS.commentFeaturedEnabled,
  [BLOGGER_LIKE_ENABLED_KEY]: COMMENT_FEATURE_ERRORS.bloggerLikeEnabled,
};

/* ------------------------------ 归一化 / 校验 ------------------------------ */

/** 开关归一化：trim + 转小写（写入时存归一化后的值） */
export function normalizeCommentSwitch(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}

/**
 * 校验 false/true 开关：归一化后只允许 `""` / `"true"` / `"false"`。
 * 返回错误文案；合法时返回 null。`null` / `undefined` 视为「未提供」（与三端导入路径一致）。
 */
export function validateCommentSwitch(raw: unknown, key: string): string | null {
  if (raw === null || raw === undefined) return null;
  const value = normalizeCommentSwitch(raw);
  if (value === "" || value === "true" || value === "false") return null;
  return COMMENT_SWITCH_ERRORS[key] ?? COMMENT_FEATURE_ERRORS.likesEnabled;
}

/** 排序归一化：trim + 转小写（写入时存归一化后的值） */
export function normalizeCommentSortOrder(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}

/** 校验排序：归一化后只允许 `""` / `oldest` / `newest` / `hottest`；`null` / `undefined` 视为未提供 */
export function validateCommentSortOrder(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const value = normalizeCommentSortOrder(raw);
  if (value === "" || COMMENT_SORT_VALUE_SET.has(value)) return null;
  return COMMENT_FEATURE_ERRORS.sortOrder;
}

/** 把逗号分隔的选项拆成去空 token（保持原顺序、小写） */
function splitCommentSortOptions(raw: unknown): string[] {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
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
  return COMMENT_SORT_DISPLAY_ORDER.filter((value) => seen.has(value)).join(",");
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

/** 校验登录有效期：1–43200 的十进制整数（空串 / 小数 / 负数 / 单位都不接受） */
export function validateAdminTokenTtlMinutes(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return COMMENT_FEATURE_ERRORS.adminTokenTtlMinutes;
  const value = Number(text);
  if (
    !Number.isInteger(value) ||
    value < MIN_ADMIN_TOKEN_TTL_MINUTES ||
    value > MAX_ADMIN_TOKEN_TTL_MINUTES
  ) {
    return COMMENT_FEATURE_ERRORS.adminTokenTtlMinutes;
  }
  return null;
}

/**
 * 校验一批设置项（PUT /admin/settings 与导入接口共用）。
 * 返回首个错误文案；全部合法时返回 null。
 */
export function validateCommentFeatureSettings(body: Record<string, unknown>): string | null {
  for (const key of [
    COMMENT_LIKES_ENABLED_KEY,
    COMMENT_SORT_SWITCHABLE_KEY,
    COMMENT_PIN_ENABLED_KEY,
    COMMENT_FEATURED_ENABLED_KEY,
    BLOGGER_LIKE_ENABLED_KEY,
  ]) {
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

/* ------------------------------ 读取归一化（宽容） ------------------------------ */

/** 读取点赞开关：fail-closed，只有归一化后为 `"true"` 才开启 */
export function resolveCommentLikesEnabled(raw: unknown): "true" | "false" {
  return normalizeCommentSwitch(raw) === "true" ? "true" : "false";
}

/** 读取排序开关：fail-open，只有归一化后为 `"false"` 才关闭 */
export function resolveCommentSortSwitchable(raw: unknown): "true" | "false" {
  return normalizeCommentSwitch(raw) === "false" ? "false" : "true";
}

/** 评论置顶 / 精选 / 博主赞开关：fail-closed，仅归一化后 "true" 开启 */
export function resolveCommentLifecycleSwitch(raw: unknown): "true" | "false" {
  return normalizeCommentSwitch(raw) === "true" ? "true" : "false";
}

/** 读取默认排序：未知取值回落 `oldest`（`hottest` 是否可用由 options 决定） */
export function resolveCommentSortOrder(raw: unknown): CommentSortOrder {
  const value = normalizeCommentSortOrder(raw);
  return value === "newest" || value === "hottest" ? value : DEFAULT_COMMENT_SORT_ORDER;
}

/**
 * 读取前台生效的排序选项列表（按固定显示顺序）。
 *
 * - 未配置 / 清空 → 默认 `newest,oldest`；
 * - 脏值 / 未知 token 静默丢弃；
 * - 点赞关闭时**始终移除** `hottest`（没有计数，热门排序没有意义）；
 * - 过滤后为空 → 回落 `oldest`，保证至少有一个可用的排序方式。
 */
export function resolveCommentSortOptions(
  raw: unknown,
  likesEnabled: boolean
): CommentSortOrder[] {
  const stored = normalizeCommentSortOptions(raw);
  const source = stored === "" ? DEFAULT_COMMENT_SORT_OPTIONS : stored;
  const options: CommentSortOrder[] = [];
  for (const token of source.split(",")) {
    if (COMMENT_SORT_VALUE_SET.has(token)) options.push(token as CommentSortOrder);
  }
  const effective = likesEnabled ? options : options.filter((value) => value !== "hottest");
  if (effective.length > 0) return effective;
  return [DEFAULT_COMMENT_SORT_ORDER];
}

/**
 * 解析本次请求最终生效的默认排序：设置值必须命中前台选项，否则回落第一个选项。
 * 只影响 meta 下发的 `comment_sort_order`（设置值本身不修改）。
 */
export function resolveEffectiveCommentSortOrder(
  raw: unknown,
  options: CommentSortOrder[]
): CommentSortOrder {
  if (options.length === 0) return DEFAULT_COMMENT_SORT_ORDER;
  const configured = resolveCommentSortOrder(raw);
  return options.includes(configured) ? configured : options[0];
}

/**
 * 读取登录有效期（分钟）：脏值回落 60，越界夹取到 1–43200。
 *
 * 与写入校验不同，读取路径必须宽容：库里被手工改成脏值时登录接口不能因此挂掉。
 * 与 Go / Worker 对齐：全是数字但超出安全整数范围的大数按「超上限」夹取，而不是回落默认值。
 */
export function resolveAdminTokenTtlMinutes(raw: unknown): number {
  const text = String(raw ?? "").trim();
  if (!/^-?\d+$/.test(text)) return DEFAULT_ADMIN_TOKEN_TTL_MINUTES;
  const value = Number(text);
  if (Number.isNaN(value)) return DEFAULT_ADMIN_TOKEN_TTL_MINUTES;
  if (value < MIN_ADMIN_TOKEN_TTL_MINUTES) return MIN_ADMIN_TOKEN_TTL_MINUTES;
  if (value > MAX_ADMIN_TOKEN_TTL_MINUTES) return MAX_ADMIN_TOKEN_TTL_MINUTES;
  return value;
}

/**
 * 解析请求里的 `sort` 参数：只接受 `oldest` / `newest` / `hottest`（trim + 小写）。
 * 缺省与非法值返回 null，由调用方回落到设置里的默认排序（**不报错**）。
 *
 * 注意：`comment_sort_options` 只控制前台展示，不限制这里 —— 与
 * `comment_sort_switchable` 只控制 UI 的既有口径一致。
 */
export function parseCommentSortParam(raw: unknown): CommentSortOrder | null {
  const value = normalizeCommentSortOrder(raw);
  return COMMENT_SORT_VALUE_SET.has(value) ? (value as CommentSortOrder) : null;
}

/**
 * 写入归一化：返回落库值；不属于本模块负责的键时返回 null。
 *
 * 开关与排序存 trim+lower 后的值；选项按固定显示顺序重排；TTL 存 `String(Number(...))`。
 */
export function normalizeCommentFeatureSetting(key: string, raw: unknown): string | null {
  switch (key) {
    case COMMENT_LIKES_ENABLED_KEY:
    case COMMENT_SORT_SWITCHABLE_KEY:
    case COMMENT_PIN_ENABLED_KEY:
    case COMMENT_FEATURED_ENABLED_KEY:
    case BLOGGER_LIKE_ENABLED_KEY:
      return normalizeCommentSwitch(raw);
    case COMMENT_SORT_ORDER_KEY:
      return normalizeCommentSortOrder(raw);
    case COMMENT_SORT_OPTIONS_KEY:
      return normalizeCommentSortOptions(raw);
    case ADMIN_TOKEN_TTL_MINUTES_KEY:
      return String(resolveAdminTokenTtlMinutes(raw));
    default:
      return null;
  }
}

/* ------------------------------ 访客身份 ------------------------------ */

/**
 * 评论点赞的访客身份：`sha256_hex(原始客户端 IP 字符串)`。
 *
 * 只存哈希，不额外存明文 IP：点赞表不应该成为又一份可关联的 IP 资产。
 * IP 取值必须沿用各端既有的 `getClientIP`，否则反向代理场景下三端口径会漂移。
 */
export function hashVisitor(ip: unknown): string {
  return crypto.createHash("sha256").update(String(ip ?? ""), "utf8").digest("hex");
}
