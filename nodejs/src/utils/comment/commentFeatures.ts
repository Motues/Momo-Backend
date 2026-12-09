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

/** 本模块负责的四个设置键（白名单 / 分组 / 导入共用） */
export const COMMENT_FEATURE_KEYS = [
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  COMMENT_LIKES_ENABLED_KEY,
  COMMENT_SORT_ORDER_KEY,
  COMMENT_SORT_SWITCHABLE_KEY,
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
export const DEFAULT_COMMENT_SORT_ORDER = "oldest";
/** 默认允许访客切换排序（fail-open） */
export const DEFAULT_COMMENT_SORT_SWITCHABLE = "true";

/** 排序枚举（三端逐字一致） */
export const COMMENT_SORT_ORDERS = ["oldest", "newest"] as const;
export type CommentSortOrder = (typeof COMMENT_SORT_ORDERS)[number];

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
  sortOrder: `${COMMENT_SORT_ORDER_KEY} 只能是 oldest 或 newest`,
  sortSwitchable: `${COMMENT_SORT_SWITCHABLE_KEY} 只能是 true 或 false`,
  adminTokenTtlMinutes: `${ADMIN_TOKEN_TTL_MINUTES_KEY} 必须是 ${MIN_ADMIN_TOKEN_TTL_MINUTES}-${MAX_ADMIN_TOKEN_TTL_MINUTES} 之间的整数`,
};

/** 设置键 → 自己的错误文案（新增开关时只改这里，避免文案串味） */
const COMMENT_SWITCH_ERRORS: Record<string, string> = {
  [COMMENT_LIKES_ENABLED_KEY]: COMMENT_FEATURE_ERRORS.likesEnabled,
  [COMMENT_SORT_SWITCHABLE_KEY]: COMMENT_FEATURE_ERRORS.sortSwitchable,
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

/** 校验排序：归一化后只允许 `""` / `"oldest"` / `"newest"`；`null` / `undefined` 视为未提供 */
export function validateCommentSortOrder(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const value = normalizeCommentSortOrder(raw);
  if (value === "" || value === "oldest" || value === "newest") return null;
  return COMMENT_FEATURE_ERRORS.sortOrder;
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
  for (const key of [COMMENT_LIKES_ENABLED_KEY, COMMENT_SORT_SWITCHABLE_KEY]) {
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

/* ------------------------------ 读取归一化（宽容） ------------------------------ */

/** 读取点赞开关：fail-closed，只有归一化后为 `"true"` 才开启 */
export function resolveCommentLikesEnabled(raw: unknown): "true" | "false" {
  return normalizeCommentSwitch(raw) === "true" ? "true" : "false";
}

/** 读取排序开关：fail-open，只有归一化后为 `"false"` 才关闭 */
export function resolveCommentSortSwitchable(raw: unknown): "true" | "false" {
  return normalizeCommentSwitch(raw) === "false" ? "false" : "true";
}

/** 读取默认排序：未知取值回落 `oldest` */
export function resolveCommentSortOrder(raw: unknown): CommentSortOrder {
  const value = normalizeCommentSortOrder(raw);
  return value === "newest" ? "newest" : DEFAULT_COMMENT_SORT_ORDER;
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
 * 解析请求里的 `sort` 参数：只接受 `oldest` / `newest`（trim + 小写）。
 * 缺省与非法值返回 null，由调用方回落到设置里的默认排序（**不报错**）。
 */
export function parseCommentSortParam(raw: unknown): CommentSortOrder | null {
  const value = normalizeCommentSortOrder(raw);
  return value === "oldest" || value === "newest" ? value : null;
}

/**
 * 写入归一化：返回落库值；不属于本模块负责的键时返回 null。
 *
 * 开关与排序存 trim+lower 后的值；TTL 存 `String(Number(...))`（`"060"` → `"60"`）。
 */
export function normalizeCommentFeatureSetting(key: string, raw: unknown): string | null {
  switch (key) {
    case COMMENT_LIKES_ENABLED_KEY:
    case COMMENT_SORT_SWITCHABLE_KEY:
      return normalizeCommentSwitch(raw);
    case COMMENT_SORT_ORDER_KEY:
      return normalizeCommentSortOrder(raw);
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
