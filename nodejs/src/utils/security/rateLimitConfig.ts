/**
 * 可配置的限流与登录保护策略（设置键）。
 *
 * 三端（Node / Go / Worker）字段名、默认值与校验文案逐字一致：
 *  - comment_cooldown_seconds：评论提交冷却秒数，0 表示关闭冷却；默认 60，范围 0–86400
 *  - comment_list_rate_limit：公开列表每分钟上限，0 表示不限流；默认 120，范围 0–100000
 *  - comment_list_rate_window_seconds：公开列表限流窗口秒数；默认 60，范围 1–86400
 *  - comment_like_rate_limit：点赞/取消点赞上限，0 表示不限流；默认 30，范围 0–100000
 *  - comment_like_rate_window_seconds：点赞限流窗口秒数；默认 60，范围 1–86400
 *  - verify_challenge_rate_limit：无感验证签发挑战上限，0 表示不限流；默认 60，范围 0–100000
 *  - verify_challenge_rate_window_seconds：签发挑战限流窗口秒数；默认 60，范围 1–86400
 *  - verify_solution_rate_limit：无感验证校验答案上限，0 表示不限流；默认 30，范围 0–100000
 *  - verify_solution_rate_window_seconds：校验答案限流窗口秒数；默认 60，范围 1–86400
 *  - login_attempt_limit：登录失败封禁阈值；默认 5，范围 1–100
 *  - login_lockout_minutes：登录失败封禁时长（分钟）；默认 30，范围 1–1440
 *  - login_attempt_window_minutes：失败计数窗口（分钟，距上次失败超过窗口则重新计数）；默认 10，范围 1–1440
 */

export const COMMENT_COOLDOWN_SECONDS_KEY = "comment_cooldown_seconds";
export const COMMENT_LIST_RATE_LIMIT_KEY = "comment_list_rate_limit";
export const COMMENT_LIST_RATE_WINDOW_SECONDS_KEY = "comment_list_rate_window_seconds";
export const COMMENT_LIKE_RATE_LIMIT_KEY = "comment_like_rate_limit";
export const COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY = "comment_like_rate_window_seconds";
export const VERIFY_CHALLENGE_RATE_LIMIT_KEY = "verify_challenge_rate_limit";
export const VERIFY_CHALLENGE_RATE_WINDOW_SECONDS_KEY = "verify_challenge_rate_window_seconds";
export const VERIFY_SOLUTION_RATE_LIMIT_KEY = "verify_solution_rate_limit";
export const VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY = "verify_solution_rate_window_seconds";
export const LOGIN_ATTEMPT_LIMIT_KEY = "login_attempt_limit";
export const LOGIN_LOCKOUT_MINUTES_KEY = "login_lockout_minutes";
export const LOGIN_ATTEMPT_WINDOW_MINUTES_KEY = "login_attempt_window_minutes";

export const RATE_LIMIT_SETTINGS = [
  COMMENT_COOLDOWN_SECONDS_KEY,
  COMMENT_LIST_RATE_LIMIT_KEY,
  COMMENT_LIST_RATE_WINDOW_SECONDS_KEY,
  COMMENT_LIKE_RATE_LIMIT_KEY,
  COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY,
  VERIFY_CHALLENGE_RATE_LIMIT_KEY,
  VERIFY_CHALLENGE_RATE_WINDOW_SECONDS_KEY,
  VERIFY_SOLUTION_RATE_LIMIT_KEY,
  VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY,
  LOGIN_ATTEMPT_LIMIT_KEY,
  LOGIN_LOCKOUT_MINUTES_KEY,
  LOGIN_ATTEMPT_WINDOW_MINUTES_KEY,
] as const;

export const RATE_LIMIT_DEFAULTS: Record<string, number> = {
  [COMMENT_COOLDOWN_SECONDS_KEY]: 60,
  [COMMENT_LIST_RATE_LIMIT_KEY]: 120,
  [COMMENT_LIST_RATE_WINDOW_SECONDS_KEY]: 60,
  [COMMENT_LIKE_RATE_LIMIT_KEY]: 30,
  [COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY]: 60,
  [VERIFY_CHALLENGE_RATE_LIMIT_KEY]: 60,
  [VERIFY_CHALLENGE_RATE_WINDOW_SECONDS_KEY]: 60,
  [VERIFY_SOLUTION_RATE_LIMIT_KEY]: 30,
  [VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY]: 60,
  [LOGIN_ATTEMPT_LIMIT_KEY]: 5,
  [LOGIN_LOCKOUT_MINUTES_KEY]: 30,
  [LOGIN_ATTEMPT_WINDOW_MINUTES_KEY]: 10,
};

export const RATE_LIMIT_RANGES: Record<string, [number, number]> = {
  [COMMENT_COOLDOWN_SECONDS_KEY]: [0, 86400],
  [COMMENT_LIST_RATE_LIMIT_KEY]: [0, 100000],
  [COMMENT_LIST_RATE_WINDOW_SECONDS_KEY]: [1, 86400],
  [COMMENT_LIKE_RATE_LIMIT_KEY]: [0, 100000],
  [COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY]: [1, 86400],
  [VERIFY_CHALLENGE_RATE_LIMIT_KEY]: [0, 100000],
  [VERIFY_CHALLENGE_RATE_WINDOW_SECONDS_KEY]: [1, 86400],
  [VERIFY_SOLUTION_RATE_LIMIT_KEY]: [0, 100000],
  [VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY]: [1, 86400],
  [LOGIN_ATTEMPT_LIMIT_KEY]: [1, 100],
  [LOGIN_LOCKOUT_MINUTES_KEY]: [1, 1440],
  [LOGIN_ATTEMPT_WINDOW_MINUTES_KEY]: [1, 1440],
};

export function rateLimitErrorMessage(key: string): string {
  const [min, max] = RATE_LIMIT_RANGES[key] ?? [0, 0];
  return `${key} 必须是 ${min}-${max} 之间的整数`;
}

/** 校验写入/导入请求里的限流设置；合法返回 null */
export function validateRateLimitSettings(body: Record<string, unknown>): string | null {
  for (const key of RATE_LIMIT_SETTINGS) {
    if (!(key in body) || body[key] === null || body[key] === undefined) continue;
    const text = String(body[key]).trim();
    if (!/^\d+$/.test(text)) return rateLimitErrorMessage(key);
    const value = Number(text);
    const [min, max] = RATE_LIMIT_RANGES[key];
    if (!Number.isFinite(value) || value < min || value > max) return rateLimitErrorMessage(key);
  }
  return null;
}

/** 归一化可写字符串（"060" → "60"）；不是限流键返回 null */
export function normalizeRateLimitSetting(key: string, value: unknown): string | null {
  if (!(RATE_LIMIT_SETTINGS as readonly string[]).includes(key)) return null;
  return String(Number(String(value ?? "").trim()));
}

/** 读取路径：脏值回落默认值、越界夹取（与既有设置项口径一致） */
export function resolveRateLimitSetting(raw: unknown, key: string): number {
  const fallback = RATE_LIMIT_DEFAULTS[key];
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) return fallback;
  const value = Number(text);
  if (!Number.isFinite(value)) return fallback;
  const [min, max] = RATE_LIMIT_RANGES[key];
  return Math.min(max, Math.max(min, value));
}

export function resolveCommentCooldownSeconds(raw: unknown): number {
  return resolveRateLimitSetting(raw, COMMENT_COOLDOWN_SECONDS_KEY);
}

export function resolveCommentListRateLimit(raw: unknown): number {
  return resolveRateLimitSetting(raw, COMMENT_LIST_RATE_LIMIT_KEY);
}

export function resolveCommentListRateWindowSeconds(raw: unknown): number {
  return resolveRateLimitSetting(raw, COMMENT_LIST_RATE_WINDOW_SECONDS_KEY);
}

export function resolveCommentLikeRateLimit(raw: unknown): number {
  return resolveRateLimitSetting(raw, COMMENT_LIKE_RATE_LIMIT_KEY);
}

export function resolveCommentLikeRateWindowSeconds(raw: unknown): number {
  return resolveRateLimitSetting(raw, COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY);
}

export function resolveVerifyChallengeRateLimit(raw: unknown): number {
  return resolveRateLimitSetting(raw, VERIFY_CHALLENGE_RATE_LIMIT_KEY);
}

export function resolveVerifyChallengeRateWindowSeconds(raw: unknown): number {
  return resolveRateLimitSetting(raw, VERIFY_CHALLENGE_RATE_WINDOW_SECONDS_KEY);
}

export function resolveVerifySolutionRateLimit(raw: unknown): number {
  return resolveRateLimitSetting(raw, VERIFY_SOLUTION_RATE_LIMIT_KEY);
}

export function resolveVerifySolutionRateWindowSeconds(raw: unknown): number {
  return resolveRateLimitSetting(raw, VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY);
}

export interface LoginRateLimitPolicy {
  maxAttempts: number;
  blockDurationMs: number;
  attemptWindowMs: number;
}

export function resolveLoginRateLimitPolicy(
  attemptLimit: unknown,
  lockoutMinutes: unknown,
  attemptWindowMinutes: unknown
): LoginRateLimitPolicy {
  return {
    maxAttempts: resolveRateLimitSetting(attemptLimit, LOGIN_ATTEMPT_LIMIT_KEY),
    blockDurationMs: resolveRateLimitSetting(lockoutMinutes, LOGIN_LOCKOUT_MINUTES_KEY) * 60 * 1000,
    attemptWindowMs: resolveRateLimitSetting(attemptWindowMinutes, LOGIN_ATTEMPT_WINDOW_MINUTES_KEY) * 60 * 1000,
  };
}

export const DEFAULT_LOGIN_RATE_LIMIT_POLICY: LoginRateLimitPolicy = resolveLoginRateLimitPolicy(undefined, undefined, undefined);
