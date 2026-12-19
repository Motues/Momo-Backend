import { applyTheme, THEME_PREFERENCES } from './theme'
import { LOCALE_STORAGE_KEY, initLocale, setLocale } from '../i18n'

/**
 * 跨标签页状态同步：监听 storage 事件。
 *  - 一个标签页退出登录 / 会话失效清理 token 后，其它受保护标签页回到登录页；
 *  - 一个标签页切换主题偏好后，其它标签页同步 data-theme 与图标/标题（applyTheme 会广播 momo-theme-change）。
 *  - 一个标签页切换语言后，其它标签页同步 locale 与 html lang。
 */
let initialized = false
let boundRouter = null
let boundHandler = null

export const handleStorageEvent = (event, router) => {
  if (!event) return
  if (event.key === LOCALE_STORAGE_KEY) {
    setLocale(event.newValue, { persist: false })
    return
  }
  if (event.key === 'momo_dashboard_theme') {
    const preference = THEME_PREFERENCES.includes(event.newValue) ? event.newValue : 'system'
    applyTheme(preference)
    return
  }
  if (event.key === 'token' || event.key === null) {
    if (event.key === null) {
      // localStorage.clear()：同时同步主题与语言
      applyTheme('system')
      initLocale()
    }
    if (event.newValue) return
    const current = router?.currentRoute?.value
    if (current?.meta?.requiresAuth) {
      router.push('/login')
    }
  }
}

export const initCrossTabSync = (router) => {
  if (initialized) {
    boundRouter = router
    return boundHandler
  }
  initialized = true
  boundRouter = router
  boundHandler = (event) => handleStorageEvent(event, boundRouter)
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', boundHandler)
  }
  return boundHandler
}

/** 仅供测试：解绑监听并复位初始化标记 */
export const resetCrossTabSyncForTests = () => {
  if (typeof window !== 'undefined' && boundHandler) {
    window.removeEventListener('storage', boundHandler)
  }
  initialized = false
  boundRouter = null
  boundHandler = null
}
