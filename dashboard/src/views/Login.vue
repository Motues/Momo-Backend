<template>
  <div class="login-page min-h-screen flex items-center justify-center bg-[var(--login-page-bg)] relative overflow-x-hidden font-sans">
    <!-- 深浅模式与语言切换：登录页独立于 AdminLayout，这里单独放一组按钮 -->
    <div class="absolute top-5 right-5 z-20 flex items-center gap-2">
      <button
        type="button"
        data-test="login-theme-toggle"
        :data-theme-preference="themePreference"
        :title="themeToggleTitle"
        :aria-label="themeToggleTitle"
        @click="toggleTheme"
        class="w-10 h-10 flex items-center justify-center rounded-full border border-[var(--login-toggle-border)] bg-[var(--login-toggle-bg)] text-[var(--login-toggle-text)] hover:bg-[var(--login-toggle-hover)] transition-colors"
      >
        <i :class="['fa-solid', themeIconClass, 'text-base']" aria-hidden="true"></i>
      </button>
      <button
        type="button"
        data-test="login-locale-toggle"
        :data-locale="locale"
        :title="localeToggleTitle"
        :aria-label="localeToggleTitle"
        @click="toggleLocale"
        class="h-10 px-3 flex items-center justify-center gap-1.5 rounded-full border border-[var(--login-toggle-border)] bg-[var(--login-toggle-bg)] text-[var(--login-toggle-text)] hover:bg-[var(--login-toggle-hover)] transition-colors"
      >
        <i class="fa-solid fa-language text-base" aria-hidden="true"></i>
        <span class="text-xs font-medium">{{ localeLabel(locale) }}</span>
      </button>
    </div>

    <div class="login-blob login-blob-primary pointer-events-none absolute top-[-10%] left-[-5%] w-[60%] h-[70%] rounded-full filter blur-[80px] animate-pulse"></div>
    <div class="login-blob login-blob-secondary pointer-events-none absolute bottom-[-20%] right-[-10%] w-[50%] h-[60%] rounded-full filter blur-[100px]"></div>
    
    <div class="z-10 w-full max-w-[420px] px-4 sm:px-6 py-6">
      <div class="bg-white p-6 sm:p-10 rounded-xl shadow-[var(--login-card-shadow)]">
        
        <div class="flex flex-col items-center mb-8">
          <div class="flex items-center gap-2">
            <img src="../assets/logo.svg" class="w-8 h-8" alt="Logo" />
            <h2 class="text-[var(--login-title)] text-xl sm:text-2xl font-bold tracking-tight">{{ t('shell.login.title') }}</h2>
          </div>
        </div>

        <form class="space-y-4" @submit.prevent="handleLogin">
          <div class="space-y-1">
            <input 
              v-model="form.apiUrl" 
              type="text" 
              required 
              :aria-label="t('shell.login.apiUrl')"
              :aria-invalid="apiUrlWarning ? 'true' : 'false'"
              :aria-describedby="apiUrlWarning ? 'api-url-warning' : undefined"
              class="w-full px-4 py-3 bg-[var(--login-input-bg)] border border-[var(--login-input-border)] rounded-lg focus:ring-2 focus:ring-blue-300 transition-all outline-none text-gray-600 placeholder-gray-400"
              :placeholder="t('shell.login.apiUrl')"
            />
            <p v-if="apiUrlWarning" id="api-url-warning" role="alert" class="text-xs text-red-400 px-1">{{ apiUrlWarning }}</p>
          </div>

          <div class="space-y-1">
            <input 
              v-model="form.name" 
              type="text" 
              required 
              :aria-label="t('shell.login.username')"
              autocomplete="username"
              class="w-full px-4 py-3 bg-[var(--login-input-bg)] border border-[var(--login-input-border)] rounded-lg focus:ring-2 focus:ring-blue-300 transition-all outline-none text-gray-700"
              :placeholder="t('shell.login.username')"
            />
          </div>

          <div class="space-y-1">
            <input 
              v-model="form.password" 
              type="password" 
              required 
              :aria-label="t('shell.login.password')"
              autocomplete="current-password"
              class="w-full px-4 py-3 bg-[var(--login-input-bg)] border border-[var(--login-input-border)] rounded-lg focus:ring-2 focus:ring-blue-300 transition-all outline-none text-gray-700"
              :placeholder="t('shell.login.password')"
            />
          </div>

          <!-- 按钮组 -->
          <div class="flex gap-3 pt-2">
            <button 
              type="button"
              @click="resetForm"
              class="flex-1 py-3 bg-[var(--login-clear-bg)] text-[var(--login-clear-text)] rounded-lg font-bold hover:bg-[var(--login-clear-hover)] transition-colors"
            >
              {{ t('shell.login.clear') }}
            </button>
            <button 
              type="submit" 
              :disabled="loading"
              class="flex-1 py-3 bg-[var(--login-submit-bg)] text-[var(--login-submit-text)] rounded-lg font-bold hover:bg-[var(--login-submit-hover)] transition-all disabled:opacity-50"
            >
              {{ loading ? t('shell.login.submitting') : t('shell.login.submit') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- 首次登录强制修改密码弹窗 -->
    <div v-if="showPasswordModal" class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
      <div
        ref="passwordDialogRef"
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-modal-title"
        aria-describedby="password-modal-desc"
        tabindex="-1"
        class="bg-white rounded-xl shadow-[var(--login-card-shadow)] max-w-md w-full mx-4 p-6 sm:p-8 outline-none"
        data-test="password-modal"
        @keydown="onPasswordModalKeydown"
      >
        <h3 id="password-modal-title" class="text-[var(--login-title)] text-xl font-bold mb-1">{{ t('shell.login.passwordModal.title') }}</h3>
        <p id="password-modal-desc" class="text-gray-500 text-sm mb-6">{{ t('shell.login.passwordModal.description') }}</p>
        <form @submit.prevent="handleChangePassword" class="space-y-3" novalidate>
          <div>
            <label for="first-login-username" class="sr-only">{{ t('shell.login.passwordModal.newUsernameLabel') }}</label>
            <input id="first-login-username" v-model="passwordForm.new_name" type="text" :placeholder="t('shell.login.passwordModal.newUsernamePlaceholder')" required
              :aria-label="t('shell.login.passwordModal.newUsernameLabel')" @input="validatePwForm"
              :class="['w-full px-4 py-3 rounded-lg outline-none focus:ring-2 focus:ring-blue-300 transition-all text-sm',
                pv.newName === 'valid' ? 'bg-green-50 border border-green-300' : 'bg-[var(--login-input-bg)] border border-[var(--login-input-border)]']" />
            <p class="mt-1 text-xs text-gray-400 px-1">{{ t('shell.login.passwordModal.usernameHint') }}</p>
          </div>
          <div>
            <label for="first-login-new-password" class="sr-only">{{ t('shell.login.passwordModal.newPasswordLabel') }}</label>
            <div class="relative">
              <input id="first-login-new-password" ref="newPasswordInput" v-model="passwordForm.new_password"
                :type="showNewPassword ? 'text' : 'password'" :placeholder="t('shell.login.passwordModal.newPasswordPlaceholder')" required :minlength="PASSWORD_MIN_LENGTH"
                :aria-label="t('shell.login.passwordModal.newPasswordLabel')" :aria-invalid="pv.newPassword === 'invalid' ? 'true' : 'false'"
                aria-describedby="password-rule password-strength-hint password-error caps-lock-hint"
                autocomplete="new-password" @input="validatePwForm" @keydown="onPasswordKeyEvent" @keyup="onPasswordKeyEvent"
                :class="['w-full px-4 py-3 pr-12 rounded-lg outline-none focus:ring-2 focus:ring-blue-300 transition-all text-sm',
                  pv.newPassword === 'valid' ? 'bg-green-50 border border-green-300' : pv.newPassword === 'invalid' ? 'bg-red-50 border border-red-300' : 'bg-[var(--login-input-bg)] border border-[var(--login-input-border)]']" />
              <button type="button" class="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-300"
                :aria-label="showNewPassword ? t('shell.login.passwordModal.hideNewPassword') : t('shell.login.passwordModal.showNewPassword')" :title="showNewPassword ? t('shell.login.passwordModal.hideNewPassword') : t('shell.login.passwordModal.showNewPassword')"
                @click="showNewPassword = !showNewPassword">
                <i :class="['fa-solid', showNewPassword ? 'fa-eye-slash' : 'fa-eye']" aria-hidden="true"></i>
              </button>
            </div>
            <p id="password-rule" class="mt-1 text-xs text-gray-400 px-1">{{ t('shell.login.passwordModal.rule', { min: PASSWORD_MIN_LENGTH }) }}</p>
            <p v-if="capsLockOn" id="caps-lock-hint" role="status" class="mt-1 text-xs text-amber-600 flex items-center gap-1 px-1" data-test="caps-lock-hint">
              <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> {{ t('shell.login.passwordModal.capsLock') }}
            </p>
            <p v-if="pv.newPassword === 'invalid'" id="password-error" role="alert" class="mt-1 text-xs text-red-500 flex items-center gap-1 px-1">
              <i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> {{ t('common.password.tooShort', { min: PASSWORD_MIN_LENGTH }) }}
            </p>
            <div v-if="passwordForm.new_password" id="password-strength-hint" class="mt-1 flex items-center gap-2 px-1" data-test="password-strength" aria-live="polite">
              <span class="text-xs text-gray-400">{{ t('shell.login.passwordModal.strengthLabel') }}</span>
              <span :class="['text-xs font-medium', passwordStrength.level <= 1 ? 'text-red-500' : passwordStrength.level === 2 ? 'text-amber-600' : 'text-green-600']">
                {{ passwordStrength.label }}
              </span>
              <span class="flex gap-1" aria-hidden="true">
                <span v-for="n in 3" :key="n"
                  :class="['h-1 w-5 rounded', n <= passwordStrength.level ? (passwordStrength.level <= 1 ? 'bg-red-400' : passwordStrength.level === 2 ? 'bg-amber-400' : 'bg-green-500') : 'bg-gray-200']"></span>
              </span>
            </div>
          </div>
          <div>
            <label for="first-login-confirm-password" class="sr-only">{{ t('shell.login.passwordModal.confirmPasswordLabel') }}</label>
            <div class="relative">
              <input id="first-login-confirm-password" ref="confirmPasswordInput" v-model="passwordForm.confirm_password"
                :type="showConfirmPassword ? 'text' : 'password'" :placeholder="t('shell.login.passwordModal.confirmPasswordPlaceholder')" required :minlength="PASSWORD_MIN_LENGTH"
                :aria-label="t('shell.login.passwordModal.confirmPasswordLabel')" :aria-invalid="pv.confirmPassword === 'invalid' ? 'true' : 'false'"
                aria-describedby="password-rule confirm-password-error" autocomplete="new-password"
                @input="validatePwForm" @keydown="onPasswordKeyEvent" @keyup="onPasswordKeyEvent"
                :class="['w-full px-4 py-3 pr-12 rounded-lg outline-none focus:ring-2 focus:ring-blue-300 transition-all text-sm',
                  pv.confirmPassword === 'valid' ? 'bg-green-50 border border-green-300' : pv.confirmPassword === 'invalid' ? 'bg-red-50 border border-red-300' : 'bg-[var(--login-input-bg)] border border-[var(--login-input-border)]']" />
              <button type="button" class="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-300"
                :aria-label="showConfirmPassword ? t('shell.login.passwordModal.hideConfirmPassword') : t('shell.login.passwordModal.showConfirmPassword')" :title="showConfirmPassword ? t('shell.login.passwordModal.hideConfirmPassword') : t('shell.login.passwordModal.showConfirmPassword')"
                @click="showConfirmPassword = !showConfirmPassword">
                <i :class="['fa-solid', showConfirmPassword ? 'fa-eye-slash' : 'fa-eye']" aria-hidden="true"></i>
              </button>
            </div>
            <p v-if="pv.confirmPassword === 'invalid'" id="confirm-password-error" role="alert" class="mt-1 text-xs text-red-500 flex items-center gap-1 px-1">
              <i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> {{ t('common.password.mismatch') }}
            </p>
          </div>
          <button type="submit" :disabled="changingPassword" class="w-full py-3 bg-[var(--login-submit-bg)] text-[var(--login-submit-text)] rounded-lg font-bold hover:bg-[var(--login-submit-hover)] transition-all disabled:opacity-50">
            {{ changingPassword ? t('shell.login.passwordModal.submitting') : t('shell.login.passwordModal.submit') }}
          </button>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
/* 此处代码逻辑完全保持不变，确保您的功能正常运作 */
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import request from '../utils/request'
import toast from '../utils/toast'
import { notifyError } from '../utils/apiError'
import { normalizeApiUrl, isAllowedApiUrl } from '../utils/apiUrl'
import {
  PASSWORD_MIN_LENGTH,
  getPasswordStrength,
} from '../utils/passwordPolicy'
import { t, locale, setLocale, nextLocale, localeLabel } from '../i18n'
import {
  THEME_LABELS,
  getNextThemePreference,
  getResolvedTheme,
  getThemePreference,
  resolveTheme,
  setThemePreference,
} from '../utils/theme'

const router = useRouter()
const loading = ref(false)
const showPasswordModal = ref(false)
const changingPassword = ref(false)
const passwordDialogRef = ref(null)
const newPasswordInput = ref(null)
const confirmPasswordInput = ref(null)
const showNewPassword = ref(false)
const showConfirmPassword = ref(false)
const capsLockOn = ref(false)

/* ---------- 深浅模式切换（登录页也要能切，和顶栏同一套 theme.js） ---------- */
const currentTheme = ref(
  typeof document !== 'undefined' && document.documentElement?.dataset?.theme
    ? document.documentElement.dataset.theme
    : resolveTheme(getThemePreference()),
)
const themePreference = ref(getThemePreference())
const nextThemePreference = computed(() => getNextThemePreference(themePreference.value))
const themeIconClass = computed(() => {
  if (themePreference.value === 'light') return 'fa-sun'
  if (themePreference.value === 'dark') return 'fa-moon'
  return 'fa-circle-half-stroke'
})
const themeToggleTitle = computed(
  () => t('shell.theme.toggleTitle', {
    current: THEME_LABELS[themePreference.value],
    next: THEME_LABELS[nextThemePreference.value],
  }),
)

const toggleTheme = () => {
  const next = getNextThemePreference(themePreference.value)
  themePreference.value = next
  currentTheme.value = setThemePreference(next)
}

/* ---------- 语言切换（和顶栏共用 i18n/locale 与 localStorage 持久化） ---------- */
const localeToggleTitle = computed(() =>
  t('shell.locale.toggleTitle', {
    current: localeLabel(locale.value),
    next: localeLabel(nextLocale(locale.value)),
  }),
)

const toggleLocale = () => setLocale(nextLocale(locale.value))

const onThemeChange = (event) => {
  const theme = event?.detail?.theme
  const preference = event?.detail?.preference
  if (theme === 'light' || theme === 'dark') currentTheme.value = theme
  if (preference && THEME_LABELS[preference]) themePreference.value = preference
}

onMounted(() => {
  themePreference.value = getThemePreference()
  currentTheme.value = document.documentElement?.dataset?.theme || getResolvedTheme()
  window.addEventListener('momo-theme-change', onThemeChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('momo-theme-change', onThemeChange)
})

const form = reactive({
  apiUrl: localStorage.getItem('apiUrl') || window.location.origin,
  name: '',
  password: ''
})

const passwordForm = reactive({
  new_name: '',
  new_password: '',
  confirm_password: ''
})

// 仅在地址不满足安全要求时才提示（浅红色）
const apiUrlWarning = computed(() => {
  const raw = (form.apiUrl || '').trim()
  if (!raw) return ''
  return isAllowedApiUrl(raw) ? '' : t('common.apiUrlRequirement')
})

// 实时校验状态
const pv = reactive({
  newName: '',
  newPassword: '',
  confirmPassword: '',
})

/** 简单密码强度：长度与字符种类（弱 / 中 / 强），仅用于提示不阻止提交 */
const passwordStrength = computed(() => getPasswordStrength(passwordForm.new_password || ''))

/** CapsLock 提示：兼容不实现 getModifierState 的环境 */
const onPasswordKeyEvent = (event) => {
  if (typeof event?.getModifierState === 'function') {
    capsLockOn.value = Boolean(event.getModifierState('CapsLock'))
  }
}

const FOCUSABLE_SELECTOR = [
  'input:not([disabled])',
  'button:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** 弹窗键盘处理：Esc 退出并清除登录态；Tab / Shift+Tab 在弹窗内循环 */
const onPasswordModalKeydown = (event) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    dismissPasswordModal()
    return
  }
  if (event.key !== 'Tab') return
  const dialog = passwordDialogRef.value
  if (!dialog) return
  const items = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR))
  if (items.length === 0) return
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (event.shiftKey) {
    if (active === first || !dialog.contains(active)) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last) {
    event.preventDefault()
    first.focus()
  }
}

const dismissPasswordModal = () => {
  localStorage.removeItem('token')
  showPasswordModal.value = false
  passwordForm.new_password = ''
  passwordForm.confirm_password = ''
  form.password = ''
  capsLockOn.value = false
  showNewPassword.value = false
  showConfirmPassword.value = false
  validatePwForm()
}

watch(showPasswordModal, async (open) => {
  if (!open) return
  passwordForm.new_name = form.name
  passwordForm.new_password = ''
  passwordForm.confirm_password = ''
  validatePwForm()
  await nextTick()
  newPasswordInput.value?.focus()
})

const validatePwForm = () => {
  pv.newName = passwordForm.new_name ? 'valid' : ''
  if (passwordForm.new_password) {
    pv.newPassword = passwordForm.new_password.length >= PASSWORD_MIN_LENGTH ? 'valid' : 'invalid'
  } else {
    pv.newPassword = ''
  }
  if (passwordForm.new_password || passwordForm.confirm_password) {
    if (!passwordForm.confirm_password) {
      pv.confirmPassword = 'invalid'
    } else {
      pv.confirmPassword = passwordForm.new_password === passwordForm.confirm_password ? 'valid' : 'invalid'
    }
  } else {
    pv.confirmPassword = ''
  }
}

const resetForm = () => {
  form.name = ''
  form.password = ''
}

const handleChangePassword = async () => {
  validatePwForm()
  if (passwordForm.new_password !== passwordForm.confirm_password) {
    pv.confirmPassword = 'invalid'
    toast.warning(t('common.password.mismatch'))
    return
  }
  if (passwordForm.new_password.length < PASSWORD_MIN_LENGTH) {
    pv.newPassword = 'invalid'
    toast.warning(t('common.password.tooShort', { min: PASSWORD_MIN_LENGTH }))
    return
  }

  changingPassword.value = true
  try {
    const res = await request.put('/admin/password', {
      old_name: form.name,
      old_password: form.password,
      new_name: passwordForm.new_name,
      new_password: passwordForm.new_password
    })
    if (res.code === 200) {
      toast.success(t('shell.login.credentialsUpdated'))
      localStorage.removeItem('token')
      showPasswordModal.value = false
      resetForm()
    }
  } catch (e) {
    notifyError(e, t('common.password.updateFailed'))
  } finally {
    changingPassword.value = false
  }
}

const handleLogin = async () => {
  if (!form.name || !form.password) {
    toast.warning(t('shell.login.credentialsRequired'))
    return
  }

  loading.value = true
  // 校验 API 地址：token 会附加到发往该地址的每个请求上，必须限制为可信地址
  const formattedApiUrl = normalizeApiUrl(form.apiUrl)
  if (!formattedApiUrl) {
    toast.error(t('shell.login.invalidApiUrl', { requirement: t('common.apiUrlRequirement') }))
    loading.value = false
    return
  }
  localStorage.setItem('apiUrl', formattedApiUrl)
  try {
    const res = await request.post('/admin/login', { name: form.name, password: form.password })
    if (res.code === 200) {
      toast.success(t('shell.login.welcomeBack'))
      localStorage.setItem('token', res.token)
      localStorage.setItem('admin_name', form.name)
      if (res.needChangePassword) {
        passwordForm.new_name = form.name
        showPasswordModal.value = true
      } else {
        router.push('/')
      }
    }
  } catch (error) {
    notifyError(error, t('shell.login.failed'))
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
/* 这里可以根据需要微调背景动画 */
@keyframes pulse {
  0%, 100% { opacity: 0.6; transform: scale(1); }
  50% { opacity: 0.8; transform: scale(1.05); }
}
.animate-pulse {
  animation: pulse 8s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}
</style>
