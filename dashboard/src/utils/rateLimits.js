/**
 * 可配置限流与登录保护设置项的界面元数据（与后端 rateLimitConfig 默认值/范围一致）。
 */
import { t } from '../i18n'

export const RATE_LIMIT_FIELDS = [
  {
    key: 'comment_cooldown_seconds',
    get label() { return t('settings.rateLimit.cooldown.label') },
    get unit() { return t('settings.rateLimit.unit.seconds') },
    min: 0,
    max: 86400,
    fallback: 60,
    get hint() { return t('settings.rateLimit.cooldown.hint') },
  },
  {
    key: 'comment_list_rate_limit',
    get label() { return t('settings.rateLimit.listLimit.label') },
    get unit() { return t('settings.rateLimit.unit.times') },
    min: 0,
    max: 100000,
    fallback: 120,
    get hint() { return t('settings.rateLimit.unlimitedHint') },
  },
  {
    key: 'comment_list_rate_window_seconds',
    get label() { return t('settings.rateLimit.listWindow.label') },
    get unit() { return t('settings.rateLimit.unit.seconds') },
    min: 1,
    max: 86400,
    fallback: 60,
  },
  {
    key: 'comment_like_rate_limit',
    get label() { return t('settings.rateLimit.likeLimit.label') },
    get unit() { return t('settings.rateLimit.unit.times') },
    min: 0,
    max: 100000,
    fallback: 30,
    get hint() { return t('settings.rateLimit.unlimitedHint') },
  },
  {
    key: 'comment_like_rate_window_seconds',
    get label() { return t('settings.rateLimit.likeWindow.label') },
    get unit() { return t('settings.rateLimit.unit.seconds') },
    min: 1,
    max: 86400,
    fallback: 60,
  },
  {
    key: 'verify_challenge_rate_limit',
    get label() { return t('settings.rateLimit.verifyChallengeLimit.label') },
    get unit() { return t('settings.rateLimit.unit.times') },
    min: 0,
    max: 100000,
    fallback: 60,
    get hint() { return t('settings.rateLimit.unlimitedHint') },
  },
  {
    key: 'verify_challenge_rate_window_seconds',
    get label() { return t('settings.rateLimit.verifyChallengeWindow.label') },
    get unit() { return t('settings.rateLimit.unit.seconds') },
    min: 1,
    max: 86400,
    fallback: 60,
  },
  {
    key: 'verify_solution_rate_limit',
    get label() { return t('settings.rateLimit.verifySolutionLimit.label') },
    get unit() { return t('settings.rateLimit.unit.times') },
    min: 0,
    max: 100000,
    fallback: 30,
    get hint() { return t('settings.rateLimit.unlimitedHint') },
  },
  {
    key: 'verify_solution_rate_window_seconds',
    get label() { return t('settings.rateLimit.verifySolutionWindow.label') },
    get unit() { return t('settings.rateLimit.unit.seconds') },
    min: 1,
    max: 86400,
    fallback: 60,
  },
  {
    key: 'login_attempt_limit',
    get label() { return t('settings.rateLimit.loginAttemptLimit.label') },
    get unit() { return t('settings.rateLimit.unit.times') },
    min: 1,
    max: 100,
    fallback: 5,
  },
  {
    key: 'login_lockout_minutes',
    get label() { return t('settings.rateLimit.loginLockoutMinutes.label') },
    get unit() { return t('settings.rateLimit.unit.minutes') },
    min: 1,
    max: 1440,
    fallback: 30,
  },
  {
    key: 'login_attempt_window_minutes',
    get label() { return t('settings.rateLimit.loginAttemptWindowMinutes.label') },
    get unit() { return t('settings.rateLimit.unit.minutes') },
    min: 1,
    max: 1440,
    fallback: 10,
  },
]

export const RATE_LIMIT_DEFAULTS = Object.fromEntries(
  RATE_LIMIT_FIELDS.map((field) => [field.key, field.fallback]),
)

/** 读取路径：脏值回落默认值、越界夹取（与后端一致） */
export const resolveRateLimitValue = (raw, field) => {
  const text = String(raw ?? '').trim()
  if (!/^\d+$/.test(text)) return field.fallback
  const value = Number(text)
  if (!Number.isFinite(value)) return field.fallback
  return Math.min(field.max, Math.max(field.min, value))
}

/** 保存前校验：返回错误文案或 null */
export const validateRateLimitValues = (values) => {
  for (const field of RATE_LIMIT_FIELDS) {
    const raw = values[field.key]
    const text = String(raw ?? '').trim()
    if (!/^\d+$/.test(text)) return t('settings.rateLimit.validation', { label: field.label, min: field.min, max: field.max })
    const value = Number(text)
    if (!Number.isFinite(value) || value < field.min || value > field.max) {
      return t('settings.rateLimit.validation', { label: field.label, min: field.min, max: field.max })
    }
  }
  return null
}
