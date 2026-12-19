import axios from 'axios'
import toast from './toast'
import router from '../router'
import { isAllowedApiUrl } from './apiUrl'
import { translateErrorMessage } from './apiError'
import { t } from '../i18n'

const service = axios.create({
  timeout: 10000 // 建议超时时间稍微设长一点，以应对不同网络环境
})

/** 登录与改密接口的 401 表示凭据错误，不是会话过期，不能触发全局清 token / 跳登录 */
const AUTH_ACTION_PATHS = ['/admin/login', '/admin/password']

const isAuthActionRequest = (config) => {
  const rawUrl = String(config?.url || '').split('?')[0]
  return AUTH_ACTION_PATHS.some((path) => rawUrl === path || rawUrl.endsWith(path))
}

const markToastShown = (error) => {
  if (error && typeof error === 'object') {
    try {
      error.momoToastShown = true
    } catch {
      // 冻结对象无法标记时忽略，页面仍可拿到错误原因
    }
  }
  return error
}

const handleSessionExpired = (error) => {
  toast.error(t('common.sessionExpired'))
  localStorage.removeItem('token')
  router.push('/login')
  return markToastShown(error)
}

const createError = (message, source, fallback = 'Error') => {
  const err = new Error(translateErrorMessage(message || source?.message) || fallback)
  err.isApiError = true
  try {
    if (source?.data !== undefined) err.data = source.data
    else if (source?.response?.data !== undefined) {
      const body = source.response.data
      err.data = body?.data !== undefined ? body.data : body
    }
  } catch {
    // 忽略无法附加 data 的情况
  }
  return err
}

// 请求拦截器：动态配置 baseURL 和添加 token
service.interceptors.request.use(
  config => {
    // 动态获取 LocalStorage 中的 API 地址
    const apiUrl = localStorage.getItem('apiUrl')
    if (apiUrl) {
      if (isAllowedApiUrl(apiUrl)) {
        config.baseURL = apiUrl
      } else {
        // 已保存的地址不合法（例如被恶意脚本改写）：丢弃并清除，
        // 避免把管理员 token 发送到攻击者控制的地址
        console.warn('Ignoring unsafe apiUrl from localStorage')
        localStorage.removeItem('apiUrl')
      }
    }

    // 处理 Token
    const token = localStorage.getItem('token')
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`
    }
    return config
  },
  error => Promise.reject(error)
)

// 响应拦截器：处理错误码和 Token 过期
service.interceptors.response.use(
  response => {
    const res = response.data
    if (res.code && res.code !== 200) {
      const authAction = isAuthActionRequest(response.config)
      if (res.code === 401 && !authAction) {
        const err = createError(res.message, { data: res.data }, 'Unauthorized')
        markToastShown(err)
        toast.error(t('common.sessionExpired'))
        localStorage.removeItem('token')
        router.push('/login')
        return Promise.reject(err)
      }
      const err = createError(res.message, { data: res.data })
      // 400 与登录/改密接口的 401 由页面展示具体原因；其余错误在这里统一提示
      if (res.code !== 400 && !(res.code === 401 && authAction)) {
        toast.error(err.message || 'Error')
        markToastShown(err)
      }
      return Promise.reject(err)
    }
    return res
  },
  error => {
    const response = error?.response
    const res = response?.data
    const authAction = isAuthActionRequest(error?.config)

    if (response && response.status === 401 && !authAction) {
      return Promise.reject(handleSessionExpired(error))
    }

    if (res) {
      if (res.code === 400 || response.status === 401) {
        // 400 校验错误与登录/改密失败：不弹全局 toast，由页面展示具体原因
        return Promise.reject(createError(res.message, error))
      }
      const err = createError(res.message, error)
      toast.error(err.message || 'Error')
      markToastShown(err)
      return Promise.reject(err)
    }

    const message = translateErrorMessage(error?.message) || t('common.networkError')
    toast.error(message)
    markToastShown(error)
    return Promise.reject(error)
  }
)

export default service
