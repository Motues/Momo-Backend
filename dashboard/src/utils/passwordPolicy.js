/**
 * 管理员密码策略与错误文案。
 *
 * 后端三端（Node / Go / Worker）统一要求新密码至少 8 位
 * （见 doc/api/admin-auth.md 的 C10），管理端校验必须保持一致，
 * 避免前端放行后后端返回 400 却只展示笼统的失败提示。
 */
import { translateErrorMessage } from './apiError'
import { t } from '../i18n'

export const PASSWORD_MIN_LENGTH = 8

export const PASSWORD_TOO_SHORT_MESSAGE = () => t('common.password.tooShort', { min: PASSWORD_MIN_LENGTH })

/** 简单密码强度：弱 / 中 / 强（与登录改密弹窗提示口径一致） */
export const getPasswordStrength = (value) => {
  if (!value) return { label: '', level: 0 }
  if (value.length < PASSWORD_MIN_LENGTH) return { label: t('common.password.weak'), level: 1 }
  let score = 0
  if (/[a-z]/.test(value)) score += 1
  if (/[A-Z]/.test(value)) score += 1
  if (/[0-9]/.test(value)) score += 1
  if (/[^A-Za-z0-9]/.test(value)) score += 1
  if (value.length >= 12) score += 1
  if (score <= 2) return { label: t('common.password.weak'), level: 1 }
  if (score <= 3) return { label: t('common.password.medium'), level: 2 }
  return { label: t('common.password.strong'), level: 3 }
}

/**
 * 从请求错误中提取可读原因：已知后端英文文案翻译为中文，未知文案原样展示，
 * 为空时回落到调用方给定的默认提示。
 */
export const resolvePasswordErrorMessage = (error, fallback = t('common.password.updateFailed')) => {
  const message = error?.message
  if (!message) return fallback
  return translateErrorMessage(message) || fallback
}
