/**
 * 可配置的限流与登录保护策略设置键（与 Node/Go 逐字一致）。
 */

export const COMMENT_COOLDOWN_SECONDS_KEY = 'comment_cooldown_seconds';
export const COMMENT_LIST_RATE_LIMIT_KEY = 'comment_list_rate_limit';
export const COMMENT_LIST_RATE_WINDOW_SECONDS_KEY = 'comment_list_rate_window_seconds';
export const COMMENT_LIKE_RATE_LIMIT_KEY = 'comment_like_rate_limit';
export const COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY = 'comment_like_rate_window_seconds';
export const VERIFY_CHALLENGE_RATE_LIMIT_KEY = 'verify_challenge_rate_limit';
export const VERIFY_CHALLENGE_RATE_WINDOW_SECONDS_KEY = 'verify_challenge_rate_window_seconds';
export const VERIFY_SOLUTION_RATE_LIMIT_KEY = 'verify_solution_rate_limit';
export const VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY = 'verify_solution_rate_window_seconds';
export const LOGIN_ATTEMPT_LIMIT_KEY = 'login_attempt_limit';
export const LOGIN_LOCKOUT_MINUTES_KEY = 'login_lockout_minutes';
export const LOGIN_ATTEMPT_WINDOW_MINUTES_KEY = 'login_attempt_window_minutes';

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

export function normalizeRateLimitSetting(key: string, value: unknown): string | null {
  if (!(RATE_LIMIT_SETTINGS as readonly string[]).includes(key)) return null;
  return String(Number(String(value ?? '').trim()));
}

export function resolveRateLimitSetting(raw: unknown, key: string): number {
  const fallback = RATE_LIMIT_DEFAULTS[key];
  const text = String(raw ?? '').trim();
  if (!/^\d+$/.test(text)) return fallback;
  const value = Number(text);
  if (!Number.isFinite(value)) return fallback;
  const [min, max] = RATE_LIMIT_RANGES[key];
  return Math.min(max, Math.max(min, value));
}

export const resolveCommentCooldownSeconds = (raw: unknown): number =>
  resolveRateLimitSetting(raw, COMMENT_COOLDOWN_SECONDS_KEY);
export const resolveCommentListRateLimit = (raw: unknown): number =>
  resolveRateLimitSetting(raw, COMMENT_LIST_RATE_LIMIT_KEY);
export const resolveCommentListRateWindowSeconds = (raw: unknown): number =>
  resolveRateLimitSetting(raw, COMMENT_LIST_RATE_WINDOW_SECONDS_KEY);
export const resolveCommentLikeRateLimit = (raw: unknown): number =>
  resolveRateLimitSetting(raw, COMMENT_LIKE_RATE_LIMIT_KEY);
export const resolveCommentLikeRateWindowSeconds = (raw: unknown): number =>
  resolveRateLimitSetting(raw, COMMENT_LIKE_RATE_WINDOW_SECONDS_KEY);
export const resolveVerifyChallengeRateLimit = (raw: unknown): number =>
  resolveRateLimitSetting(raw, VERIFY_CHALLENGE_RATE_LIMIT_KEY);
export const resolveVerifyChallengeRateWindowSeconds = (raw: unknown): number =>
  resolveRateLimitSetting(raw, VERIFY_CHALLENGE_RATE_WINDOW_SECONDS_KEY);
export const resolveVerifySolutionRateLimit = (raw: unknown): number =>
  resolveRateLimitSetting(raw, VERIFY_SOLUTION_RATE_LIMIT_KEY);
export const resolveVerifySolutionRateWindowSeconds = (raw: unknown): number =>
  resolveRateLimitSetting(raw, VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY);

export interface LoginRateLimitPolicy {
  maxAttempts: number;
  blockTtlSeconds: number;
  attemptWindowSeconds: number;
}

export function resolveLoginRateLimitPolicy(
  attemptLimit: unknown,
  lockoutMinutes: unknown,
  attemptWindowMinutes: unknown
): LoginRateLimitPolicy {
  return {
    maxAttempts: resolveRateLimitSetting(attemptLimit, LOGIN_ATTEMPT_LIMIT_KEY),
    blockTtlSeconds: resolveRateLimitSetting(lockoutMinutes, LOGIN_LOCKOUT_MINUTES_KEY) * 60,
    attemptWindowSeconds: resolveRateLimitSetting(attemptWindowMinutes, LOGIN_ATTEMPT_WINDOW_MINUTES_KEY) * 60,
  };
}

export const DEFAULT_LOGIN_RATE_LIMIT_POLICY: LoginRateLimitPolicy = resolveLoginRateLimitPolicy(undefined, undefined, undefined);
