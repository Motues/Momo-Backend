import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/Login.vue')
  },
  {
    path: '/',
    name: 'Stats',
    component: () => import('../views/Stats.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/comments',
    name: 'Comments',
    component: () => import('../views/Dashboard.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/users',
    name: 'Users',
    component: () => import('../views/Users.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/user-comments',
    name: 'UserComments',
    component: () => import('../views/UserComments.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/verify-records',
    name: 'VerifyRecords',
    component: () => import('../views/VerifyRecords.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 邮件管理：外发邮件日志（邮件验证 / 链接同步 / 休眠提醒 / 通知 / 测试）
    path: '/mails',
    name: 'MailManagement',
    component: () => import('../views/MailManagement.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('../views/Settings.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings/basic',
    name: 'BasicSettings',
    component: () => import('../views/BasicSettings.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings/site',
    redirect: '/settings/basic'
  },
  {
    path: '/settings/email',
    name: 'EmailSettings',
    component: () => import('../views/EmailSettings.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings/security',
    name: 'SecuritySettings',
    component: () => import('../views/SecuritySettings.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings/account',
    name: 'AccountSettings',
    component: () => import('../views/AccountSettings.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings/data',
    name: 'DataManagement',
    component: () => import('../views/DataManagement.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings/emoji',
    name: 'EmojiSettings',
    component: () => import('../views/EmojiSettings.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 头像来源：预设 / 自定义 URL 模板（见 doc/avatar.md）
    path: '/settings/avatar',
    name: 'AvatarSettings',
    component: () => import('../views/AvatarSettings.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings/link',
    name: 'LinkSecuritySettings',
    component: () => import('../views/LinkSecuritySettings.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 人机验证：与「访问控制」共用后端 security 设置组，面板拆成两页
    path: '/settings/verify',
    name: 'VerifySettings',
    component: () => import('../views/VerifySettings.vue'),
    meta: { requiresAuth: true }
  }
]

/**
 * 设置页跳转定位：目标区块可能依赖异步设置（`v-if`）稍后才渲染，
 * 因此滚动前短暂轮询元素；找到后滚动到顶部并加一段高亮，超时则回落到页面顶部。
 */
const HIGHLIGHT_CLASS = 'settings-section-highlight'
const SCROLL_RETRY_MS = 50
const SCROLL_MAX_TRIES = 40

const scrollToHash = (hash) =>
  new Promise((resolve) => {
    let tries = 0
    const attempt = () => {
      let el = null
      try {
        el = document.querySelector(hash)
      } catch {
        // 非法 hash（例如用户手输的奇怪片段）直接回落顶部
        el = null
      }
      if (el) {
        if (typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
        el.classList.add(HIGHLIGHT_CLASS)
        window.setTimeout(() => el.classList.remove(HIGHLIGHT_CLASS), 1800)
        resolve({ el: hash, top: 16, behavior: 'smooth' })
        return
      }
      tries += 1
      if (tries >= SCROLL_MAX_TRIES) {
        resolve({ top: 0 })
        return
      }
      window.setTimeout(attempt, SCROLL_RETRY_MS)
    }
    attempt()
  })

const router = createRouter({
  // 支持子路径部署：构建时由 Vite 的 base（DASHBOARD_BASE）注入 BASE_URL
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return scrollToHash(to.hash)
    return { top: 0 }
  }
})

router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('token')
  if (to.meta.requiresAuth && !token) {
    next('/login')
  } else if (to.path === '/login' && token) {
    next('/')
  } else {
    next()
  }
})

export default router
