<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settings.page.account') }}</h1>
        </div>
      </div>

      <section id="setting-account-credentials" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-shield-halved text-amber-500"></i> {{ t('settings.catalog.accountCredentials.title') }}
        </h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.account.credentials.currentUsername') }}</label>
            <input :value="form.admin_name || adminName" type="text" disabled
              class="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 text-gray-500 cursor-not-allowed" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.account.credentials.currentPassword') }} <span class="text-red-500">*</span></label>
            <input v-model="passwordForm.old_password" type="password" :placeholder="t('settings.account.credentials.currentPasswordPlaceholder')"
              :aria-label="t('settings.account.credentials.currentPassword')" :aria-invalid="v.oldPassword === 'invalid' ? 'true' : 'false'"
              aria-describedby="account-old-password-error"
              @input="validateForm"
              :class="['w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm transition-colors',
                v.oldPassword === 'valid' ? 'border-green-400 bg-green-50/30' : v.oldPassword === 'invalid' ? 'border-red-300 bg-red-50/30' : 'border-gray-300']" />
            <p v-if="v.oldPassword === 'invalid'" id="account-old-password-error" role="alert" class="mt-1 text-xs text-red-500 flex items-center gap-1">
              <i class="fa-solid fa-circle-exclamation"></i> {{ t('settings.account.credentials.oldPasswordRequired') }}
            </p>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.account.credentials.newUsername') }}</label>
            <input v-model="passwordForm.new_name" type="text" :placeholder="t('settings.account.credentials.leaveBlank')"
              :aria-label="t('settings.account.credentials.newUsername')"
              @input="validateForm"
              :class="['w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm transition-colors',
                passwordForm.new_name && v.newName === 'valid' ? 'border-green-400 bg-green-50/30' : v.newName === 'valid' ? '' : v.newName === 'invalid' ? 'border-red-300 bg-red-50/30' : 'border-gray-300']" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.account.credentials.newPassword') }}</label>
            <input v-model="passwordForm.new_password" type="password" :placeholder="t('settings.account.credentials.leaveBlank')" :minlength="PASSWORD_MIN_LENGTH"
              :aria-label="t('settings.account.credentials.newPassword')" :aria-invalid="v.newPassword === 'invalid' ? 'true' : 'false'"
              aria-describedby="account-new-password-error"
              @input="validateForm"
              :class="['w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm transition-colors',
                v.newPassword === 'valid' ? 'border-green-400 bg-green-50/30' : v.newPassword === 'invalid' ? 'border-red-300 bg-red-50/30' : 'border-gray-300']" />
            <p v-if="v.newPassword === 'invalid'" id="account-new-password-error" role="alert" class="mt-1 text-xs text-red-500 flex items-center gap-1">
              <i class="fa-solid fa-circle-exclamation"></i> {{ t('settings.account.credentials.passwordTooShort', { min: PASSWORD_MIN_LENGTH }) }}
            </p>
            <p v-if="passwordForm.new_password" class="mt-1 text-xs text-gray-400" data-test="account-password-strength">
              {{ t('settings.account.credentials.passwordStrength') }}<span :class="passwordStrength.level <= 1 ? 'text-red-500' : passwordStrength.level === 2 ? 'text-amber-600' : 'text-green-600'">{{ passwordStrength.label }}</span>
              <span class="ml-1">{{ t('settings.account.credentials.passwordStrengthHint', { min: PASSWORD_MIN_LENGTH }) }}</span>
            </p>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.account.credentials.confirmPassword') }}</label>
            <input v-model="passwordForm.confirm_password" type="password" :placeholder="t('settings.account.credentials.confirmPlaceholder')"
              :aria-label="t('settings.account.credentials.confirmPassword')" :aria-invalid="v.confirmPassword === 'invalid' ? 'true' : 'false'"
              aria-describedby="account-confirm-password-error"
              @input="validateForm"
              :class="['w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm transition-colors',
                v.confirmPassword === 'valid' ? 'border-green-400 bg-green-50/30' : v.confirmPassword === 'invalid' ? 'border-red-300 bg-red-50/30' : 'border-gray-300']" />
            <p v-if="v.confirmPassword === 'invalid'" id="account-confirm-password-error" role="alert" class="mt-1 text-xs text-red-500 flex items-center gap-1">
              <i class="fa-solid fa-circle-exclamation"></i> {{ t('settings.account.credentials.mismatch') }}
            </p>
          </div>
        </div>
        <p class="mt-3 text-xs text-gray-400">
          {{ t('settings.account.credentials.hint', { min: PASSWORD_MIN_LENGTH }) }}
        </p>
        <div class="mt-4 flex items-center gap-3">
          <button @click="changePassword" :disabled="changingPassword"
            class="px-5 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors text-sm font-medium">
            {{ changingPassword ? t('settings.account.credentials.updating') : t('settings.account.credentials.update') }}
          </button>
          <p class="text-xs text-gray-400">{{ t('settings.account.credentials.reloginHint') }}</p>
        </div>
      </section>

      <!-- 登录有效期（属于后端 account 组） -->
      <section id="setting-account-login" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-clock text-amber-500"></i> {{ t('settings.catalog.accountLogin.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4" data-test="token-ttl-hint">
          {{ t('settings.account.login.ttlHint') }}
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 items-start">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.account.login.ttlLabel') }}</label>
            <input v-model.number="tokenTtlMinutes" type="number" min="1" max="43200" step="1"
              data-test="admin-token-ttl"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settings.account.login.ttlRangeHint') }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-3 sm:pt-7">
            <button @click="saveTokenTtl" :disabled="savingTtl" data-test="admin-token-ttl-save"
              class="px-5 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors text-sm font-medium">
              {{ savingTtl ? t('settings.account.login.saving') : t('settings.account.login.save') }}
            </button>
            <span v-if="ttlSaved" class="text-sm text-green-600 font-medium" data-test="admin-token-ttl-saved">{{ t('settings.account.login.saved') }}</span>
          </div>
        </div>
      </section>

      <!-- 当前会话与登录历史 -->
      <section id="setting-account-sessions" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <i class="fa-solid fa-users-viewfinder text-amber-500"></i> {{ t('settings.account.sessions.title') }}
          </h2>
          <button @click="revokeAllSessions" :disabled="revokingAll" data-test="revoke-all-sessions"
            class="px-4 py-2 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors text-sm font-medium">
            {{ revokingAll ? t('settings.account.sessions.revoking') : t('settings.account.sessions.revokeAll') }}
          </button>
        </div>
        <p class="text-xs text-gray-400 mb-4">
          {{ t('settings.account.sessions.hint') }}
        </p>

        <h3 class="text-sm font-medium text-gray-700 mb-2">{{ t('settings.account.sessions.currentTitle', { count: sessions.length }) }}</h3>
        <div v-if="sessions.length === 0" class="text-xs text-gray-400 mb-4" data-test="sessions-empty">{{ t('settings.account.sessions.empty') }}</div>
        <ul v-else class="space-y-2 mb-5" data-test="sessions-list">
          <li v-for="session in sessions" :key="session.id"
            class="rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-600 flex flex-wrap gap-x-4 gap-y-1">
            <span v-if="session.current" class="px-1.5 py-0.5 rounded bg-green-50 text-green-700 font-medium">{{ t('settings.account.sessions.current') }}</span>
            <span>{{ t('settings.account.sessions.ip', { ip: session.ip || '-' }) }}</span>
            <span>{{ t('settings.account.sessions.created', { time: formatTime(session.createdAt) }) }}</span>
            <span>{{ t('settings.account.sessions.expires', { time: formatTime(session.expiresAt) }) }}</span>
            <span v-if="session.user" class="truncate max-w-full">{{ t('settings.account.sessions.user', { user: session.user }) }}</span>
            <span v-if="session.userAgent" class="truncate max-w-full text-gray-400" :title="session.userAgent">{{ session.userAgent }}</span>
          </li>
        </ul>

        <h3 class="text-sm font-medium text-gray-700 mb-2">{{ t('settings.account.history.title') }}</h3>
        <div v-if="loginHistory.length === 0" class="text-xs text-gray-400" data-test="login-history-empty">{{ t('settings.account.history.empty') }}</div>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-xs text-left text-gray-600" data-test="login-history-list">
            <thead class="text-gray-400">
              <tr>
                <th class="py-1 pr-3 font-medium">{{ t('settings.account.history.time') }}</th>
                <th class="py-1 pr-3 font-medium">{{ t('settings.account.history.username') }}</th>
                <th class="py-1 pr-3 font-medium">{{ t('settings.account.history.ip') }}</th>
                <th class="py-1 pr-3 font-medium">{{ t('settings.account.history.result') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(item, index) in loginHistory" :key="index" class="border-t border-gray-100">
                <td class="py-1 pr-3 whitespace-nowrap">{{ formatTime(item.time) }}</td>
                <td class="py-1 pr-3">{{ item.username || '-' }}</td>
                <td class="py-1 pr-3 font-mono">{{ item.ip || '-' }}</td>
                <td class="py-1 pr-3">
                  <span :class="item.success ? 'text-green-600' : 'text-red-500'">
                    {{ item.success ? t('settings.account.history.success') : item.reason === 'ip_blocked' ? t('settings.account.history.blocked') : t('settings.account.history.failed') }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </AdminLayout>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import request from '../utils/request'
import toast from '../utils/toast'
import { notifyError } from '../utils/apiError'
import AdminLayout from '../components/AdminLayout.vue'
import { t } from '../i18n'
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_TOO_SHORT_MESSAGE,
  getPasswordStrength,
} from '../utils/passwordPolicy'

const router = useRouter()
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin)
const adminName = ref(localStorage.getItem('admin_name') || '')

const changingPassword = ref(false)

// 登录有效期（后端 account 组的 admin_token_ttl_minutes）：默认 60 分钟，范围 1–43200
const DEFAULT_TOKEN_TTL_MINUTES = 60
const TOKEN_TTL_MIN = 1
const TOKEN_TTL_MAX = 43200
const tokenTtlMinutes = ref(DEFAULT_TOKEN_TTL_MINUTES)
const savingTtl = ref(false)
const ttlSaved = ref(false)
let ttlSavedTimer = null

const form = reactive({
  admin_name: '',
})

const passwordForm = reactive({
  old_password: '',
  new_name: '',
  new_password: '',
  confirm_password: '',
})

// 实时校验状态
const v = reactive({
  newName: '',
  newPassword: '',
  confirmPassword: '',
  oldPassword: '',
})

const passwordStrength = computed(() => getPasswordStrength(passwordForm.new_password))

const sessions = ref([])
const loginHistory = ref([])
const revokingAll = ref(false)

const formatTime = (value) => {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN')
}

const loadSecuritySessions = async () => {
  try {
    const res = await request.get('/admin/security/sessions')
    if (res.code === 200 && res.data) {
      sessions.value = res.data.sessions || []
      loginHistory.value = res.data.history || []
    }
  } catch (e) {
    notifyError(e, t('settings.account.sessions.loadFailed'))
  }
}

const revokeAllSessions = async () => {
  if (!window.confirm(t('settings.account.sessions.revokeConfirm'))) return
  revokingAll.value = true
  try {
    await request.post('/admin/security/sessions/revoke-all')
    toast.success(t('settings.account.sessions.revoked'))
    localStorage.removeItem('token')
    setTimeout(() => router.push('/login'), 1000)
  } catch (e) {
    notifyError(e, t('settings.account.sessions.revokeFailed'))
  } finally {
    revokingAll.value = false
  }
}

const validateForm = () => {
  // 新用户名：只要不为空即有效
  v.newName = passwordForm.new_name ? 'valid' : ''

  // 新密码：如果填写了，必须 >= 8 位；没填则不校验
  if (passwordForm.new_password) {
    v.newPassword = passwordForm.new_password.length >= PASSWORD_MIN_LENGTH ? 'valid' : 'invalid'
  } else {
    v.newPassword = ''
  }

  // 确认密码：如果新密码或确认密码有内容，才校验
  if (passwordForm.new_password || passwordForm.confirm_password) {
    if (!passwordForm.confirm_password) {
      v.confirmPassword = 'invalid'
    } else {
      v.confirmPassword = passwordForm.new_password === passwordForm.confirm_password ? 'valid' : 'invalid'
    }
  } else {
    v.confirmPassword = ''
  }

  // 当前密码：提交时判断，实时只显示是否为空
  v.oldPassword = passwordForm.old_password ? 'valid' : ''
}

/** 后端脏值/越界值归一化：非法回落 60，越界夹取到 1–43200（与后端读取口径一致） */
const normalizeTokenTtl = (value) => {
  const parsed = parseInt(value, 10)
  if (!Number.isFinite(parsed)) return DEFAULT_TOKEN_TTL_MINUTES
  return Math.min(TOKEN_TTL_MAX, Math.max(TOKEN_TTL_MIN, parsed))
}

onMounted(async () => {
  try {
    const res = await request.get('/admin/settings', { params: { type: 'account' } })
    if (res.code === 200 && res.data) {
      form.admin_name = res.data.admin_name || ''
      tokenTtlMinutes.value = normalizeTokenTtl(res.data.admin_token_ttl_minutes)
    }
  } catch (e) {
    console.error('Failed to load settings:', e)
    notifyError(e, t('settings.account.loadFailed'))
  }
  await loadSecuritySessions()
})

/** 保存登录有效期：只提交这一个键，避免覆盖账户组里的其它设置 */
const saveTokenTtl = async () => {
  const parsed = parseInt(tokenTtlMinutes.value, 10)
  if (!Number.isFinite(parsed) || parsed < TOKEN_TTL_MIN || parsed > TOKEN_TTL_MAX) {
    toast.warning(t('settings.account.login.invalid'))
    return
  }
  tokenTtlMinutes.value = parsed
  savingTtl.value = true
  ttlSaved.value = false
  try {
    const res = await request.put('/admin/settings', { admin_token_ttl_minutes: String(parsed) })
    if (res.code === 200) {
      toast.success(t('settings.account.login.saveSuccess'))
      ttlSaved.value = true
      clearTimeout(ttlSavedTimer)
      ttlSavedTimer = setTimeout(() => { ttlSaved.value = false }, 3000)
    }
  } catch (e) {
    notifyError(e, t('settings.account.login.saveFailed'))
  } finally {
    savingTtl.value = false
  }
}

onBeforeUnmount(() => {
  clearTimeout(ttlSavedTimer)
})

const changePassword = async () => {
  validateForm()
  if (!passwordForm.old_password) {
    v.oldPassword = 'invalid'
    toast.warning(t('settings.account.credentials.oldPasswordRequired'))
    return
  }
  if (!passwordForm.new_name && !passwordForm.new_password) {
    toast.warning(t('settings.account.credentials.newCredentialRequired'))
    return
  }
  const currentName = form.admin_name || adminName.value
  const nextName = passwordForm.new_name || currentName
  if (nextName === currentName && !passwordForm.new_password) {
    toast.warning(t('settings.account.credentials.newCredentialRequired'))
    return
  }
  if (passwordForm.new_password && passwordForm.new_password.length < PASSWORD_MIN_LENGTH) {
    v.newPassword = 'invalid'
    toast.warning(PASSWORD_TOO_SHORT_MESSAGE())
    return
  }
  if (passwordForm.new_password !== passwordForm.confirm_password) {
    v.confirmPassword = 'invalid'
    toast.warning(t('settings.account.credentials.mismatch'))
    return
  }

  changingPassword.value = true
  try {
    const payload = {
      old_name: currentName,
      old_password: passwordForm.old_password,
      new_name: nextName,
      // 只改用户名时留空，后端会保留原密码（历史短密码也不会被 8 位规则误拒）
      new_password: passwordForm.new_password || '',
    }
    const res = await request.put('/admin/password', payload)
    if (res.code === 200) {
      toast.success(t('settings.account.credentials.updateSuccess'))
      localStorage.removeItem('token')
      setTimeout(() => router.push('/login'), 1500)
    }
  } catch (e) {
    notifyError(e, t('settings.account.credentials.updateFailed'))
  } finally {
    changingPassword.value = false
  }
}

const logout = () => {
  localStorage.removeItem('token')
  router.push('/login')
}
</script>
