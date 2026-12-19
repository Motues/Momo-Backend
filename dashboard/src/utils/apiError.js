/**
 * 管理面板统一错误解析与提示。
 *
 * 后端错误响应固定为 { code, message, data }：
 *  - 400 由页面自行处理（拦截器不弹 toast），页面通过 notifyError 展示具体原因；
 *  - 500/403/429 等由 request.js 拦截器统一弹 toast，并标记 momoToastShown，
 *    页面再次调用 notifyError 时只返回文案，不重复弹提示。
 *  - 已知英文文案在这里翻译为简体中文，未知文案原样展示，避免吞掉后端校验原因。
 */
import toast from './toast'
import { t } from '../i18n'

const ERROR_MESSAGE_KEYS = {
  'Invalid username or password': 'common.error.invalidCredentials',
  'Current credentials are incorrect': 'common.error.currentCredentialsIncorrect',
  'New password must be at least 8 characters': 'common.error.newPasswordTooShort',
  'New password must not be the default password or the username': 'common.error.newPasswordDefaultOrUsername',
  'old_name, old_password, new_name, new_password are required': 'common.error.credentialsRequired',
  'name and password must be strings': 'common.error.credentialsFormat',
  'IP is blocked due to multiple failed login attempts': 'common.error.ipBlockedAttempts',
  'IP is blocked due to multiple failed': 'common.error.ipBlocked',
  'Invalid token': 'common.error.invalidToken',
}

/** 把后端英文错误文案翻译为中文；未知文案原样返回 */
export const translateErrorMessage = (message) => {
  if (message === undefined || message === null) return ''
  const text = String(message)
  if (!text) return ''
  const key = ERROR_MESSAGE_KEYS[text]
  return key ? t(key) : text
}

/** 读取错误响应里的 data（兼容拦截器构造的 Error 与 Axios 原生错误） */
export const getErrorData = (error) => {
  if (!error) return undefined
  if (error.data !== undefined) return error.data
  const responseData = error.response?.data
  if (responseData && typeof responseData === 'object' && responseData.data !== undefined) {
    return responseData.data
  }
  return responseData
}

/** 提取可读错误原因：优先后端 message，缺失时回落 fallback */
export const resolveErrorMessage = (error, fallback = t('common.actionFailed')) => {
  const message =
    error?.message ||
    error?.response?.data?.message ||
    error?.data?.message ||
    ''
  return translateErrorMessage(message) || fallback
}

/** 读取后端返回的详细错误列表（如批量导入的 errors） */
export const resolveErrorDetails = (error) => {
  const data = getErrorData(error)
  if (Array.isArray(data?.errors)) return data.errors
  if (Array.isArray(data)) return data
  return []
}

/**
 * 展示错误：拦截器已经弹过的错误不重复弹，否则弹出解析后的具体原因。
 * 返回最终展示的文案，方便调用方继续展示在页面内。
 */
export const notifyError = (error, fallback = t('common.actionFailed')) => {
  const message = resolveErrorMessage(error, fallback)
  if (error?.momoToastShown) return message
  toast.error(message)
  return message
}

export default {
  translateErrorMessage,
  getErrorData,
  resolveErrorMessage,
  resolveErrorDetails,
  notifyError,
}
