<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout" @refresh="loadSettings">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settingsAdvanced.security.title') }}</h1>
        </div>
        <div class="flex items-center gap-3">
          <span v-if="saved" class="text-sm text-green-600 font-medium">{{ t('settingsAdvanced.common.saveSuccess') }}</span>
          <button @click="saveSettings" :disabled="loading"
            class="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors text-sm font-medium shrink-0">
            {{ loading ? t('settingsAdvanced.common.saving') : t('settingsAdvanced.common.saveSettings') }}
          </button>
        </div>
      </div>

      <!-- CORS 跨域设置 -->
      <section id="setting-cors" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-earth-americas text-red-500"></i> {{ t('settingsAdvanced.security.cors.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">{{ t('settingsAdvanced.security.cors.descBeforeServerCheck') }}<b>{{ t('settingsAdvanced.security.cors.descServerCheck') }}</b>{{ t('settingsAdvanced.security.cors.descBeforeFirstStar') }}<code>*</code>{{ t('settingsAdvanced.security.cors.descBeforeSecondStar') }}<code>*</code>{{ t('settingsAdvanced.security.cors.descAfterSecondStar') }}</p>
        <div class="flex flex-wrap gap-2 mb-2 min-h-[28px]">
          <span v-for="(origin, index) in originList" :key="index"
            class="inline-flex items-center gap-1 max-w-full px-3 py-1 bg-red-50 border border-red-200 text-red-700 rounded-full text-sm break-all">
            {{ origin }}
            <button @click="removeOrigin(index)" :aria-label="t('settingsAdvanced.security.cors.removeOriginAria', { origin })" :title="t('settingsAdvanced.common.remove')" class="hover:text-red-500 transition-colors leading-none">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </span>
        </div>
        <div class="flex gap-2">
          <input v-model="newOrigin" type="text" placeholder="https://example.com" @keydown.enter.prevent="addOrigin"
            class="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent text-sm" />
          <button @click="addOrigin" :disabled="!newOrigin.trim()"
            class="px-4 py-2 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors text-sm font-medium whitespace-nowrap shrink-0">
            {{ t('settingsAdvanced.common.add') }}
          </button>
        </div>
        <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.security.cors.addHint') }}</p>
      </section>

      <!-- 客户端 IP 识别 -->
      <section id="setting-client-ip" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-network-wired text-red-500"></i> {{ t('settingsAdvanced.security.clientIp.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settingsAdvanced.security.clientIp.descBeforeStrong') }}<strong>{{ t('settingsAdvanced.security.clientIp.descStrong') }}</strong>{{ t('settingsAdvanced.security.clientIp.descAfterStrong') }}
        </p>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-gray-700">{{ t('settingsAdvanced.security.clientIp.trustProxy') }}</p>
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.security.clientIp.trustProxyHint') }}</p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="trustProxy" class="sr-only peer">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-red-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ trustProxy ? t('settingsAdvanced.common.enabled') : t('settingsAdvanced.common.disabled') }}
            </span>
          </label>
        </div>
        <p v-if="trustProxyOverrideHint"
          class="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          <i class="fa-solid fa-triangle-exclamation mr-1"></i>{{ trustProxyOverrideHint }}
        </p>
      </section>

      <!-- IP 黑名单 -->
      <section id="setting-ip-blacklist" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-ban text-red-500"></i> {{ t('settingsAdvanced.security.ipBlacklist.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settingsAdvanced.security.ipBlacklist.descBeforeFirstExample') }}<code class="bg-gray-100 px-1.5 rounded text-gray-600 text-xs">192.168.1.1</code>{{ t('settingsAdvanced.security.ipBlacklist.descBetweenExamples') }}<code class="bg-gray-100 px-1.5 rounded text-gray-600 text-xs">10.0.0.0/8</code>{{ t('settingsAdvanced.security.ipBlacklist.descAfterExamples') }}
        </p>

        <div class="space-y-2 mb-4">
          <div v-for="(entry, index) in ipBlacklist" :key="index"
            class="flex items-center justify-between gap-2 px-4 py-2.5 bg-gray-50 rounded-lg border border-gray-200">
            <div class="flex items-center gap-2 min-w-0">
              <i class="fa-solid fa-network-wired text-gray-400 text-sm shrink-0"></i>
              <span class="text-sm font-mono text-gray-700 break-all">{{ entry }}</span>
            </div>
            <button @click="removeIpEntry(index)" :aria-label="t('settingsAdvanced.security.ipBlacklist.removeAria', { entry })" :title="t('settingsAdvanced.common.remove')"
              class="text-red-500 hover:text-red-700 transition-colors text-sm shrink-0">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
          <div v-if="ipBlacklist.length === 0" class="text-sm text-gray-400 py-3 text-center">
            {{ t('settingsAdvanced.security.ipBlacklist.empty') }}
          </div>
        </div>

        <div class="flex gap-2">
          <input v-model="newIpEntry" type="text" :placeholder="t('settingsAdvanced.security.ipBlacklist.placeholder')" @keydown.enter.prevent="addIpEntry"
            class="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent text-sm font-mono" />
          <button @click="addIpEntry" :disabled="!newIpEntry.trim()"
            class="px-4 py-2 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors text-sm font-medium whitespace-nowrap">
            {{ t('settingsAdvanced.common.add') }}
          </button>
        </div>
      </section>

      <!-- 邮箱黑名单 -->
      <section id="setting-email-blacklist" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-envelope-circle-check text-red-500"></i> {{ t('settingsAdvanced.security.emailBlacklist.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settingsAdvanced.security.emailBlacklist.desc') }}
        </p>

        <div class="space-y-2 mb-4">
          <div v-for="(entry, index) in emailBlacklist" :key="index"
            class="flex items-center justify-between gap-2 px-4 py-2.5 bg-gray-50 rounded-lg border border-gray-200">
            <div class="flex items-center gap-2 min-w-0">
              <i class="fa-solid fa-at text-gray-400 text-sm shrink-0"></i>
              <span class="text-sm font-mono text-gray-700 break-all">{{ entry }}</span>
            </div>
            <button @click="removeEmailEntry(index)" :aria-label="t('settingsAdvanced.security.emailBlacklist.removeAria', { entry })" :title="t('settingsAdvanced.common.remove')"
              class="text-red-500 hover:text-red-700 transition-colors text-sm shrink-0">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
          <div v-if="emailBlacklist.length === 0" class="text-sm text-gray-400 py-3 text-center">
            {{ t('settingsAdvanced.security.emailBlacklist.empty') }}
          </div>
        </div>

        <div class="flex gap-2">
          <input v-model="newEmailEntry" type="email" placeholder="spam@example.com" @keydown.enter.prevent="addEmailEntry"
            class="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent text-sm" />
          <button @click="addEmailEntry" :disabled="!newEmailEntry.trim()"
            class="px-4 py-2 bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors text-sm font-medium whitespace-nowrap">
            {{ t('settingsAdvanced.common.add') }}
          </button>
        </div>
      </section>

      <!-- 限流与登录保护 -->
      <section id="setting-rate-limits" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-gauge-high text-red-500"></i> {{ t('settingsAdvanced.security.rateLimits.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settingsAdvanced.security.rateLimits.descBeforeZero') }}<code class="bg-gray-100 px-1.5 rounded text-gray-600 text-xs">0</code>{{ t('settingsAdvanced.security.rateLimits.descAfterZero') }}
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div v-for="field in RATE_LIMIT_FIELDS" :key="field.key">
            <label class="block text-sm font-medium text-gray-700 mb-1" :for="`rate-${field.key}`">
              {{ t('settingsAdvanced.security.rateLimits.fieldLabel', { label: field.label, unit: field.unit }) }}
            </label>
            <input :id="`rate-${field.key}`" v-model.number="rateLimits[field.key]" type="number"
              :min="field.min" :max="field.max" step="1" :data-test="`rate-limit-${field.key}`"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent text-sm" />
            <p class="mt-1 text-xs text-gray-400">
              {{ t('settingsAdvanced.security.rateLimits.range', { min: field.min, max: field.max, hint: field.hint ? t('settingsAdvanced.security.rateLimits.rangeHint', { hint: field.hint }) : '' }) }}
            </p>
          </div>
        </div>
      </section>
    </div>
  </AdminLayout>
</template>

<script setup>
import { ref, reactive, watch, onMounted, onBeforeUnmount, computed } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import { t } from '../i18n'
import request from '../utils/request'
import toast from '../utils/toast'
import { notifyError } from '../utils/apiError'
import AdminLayout from '../components/AdminLayout.vue'
import {
  RATE_LIMIT_DEFAULTS,
  RATE_LIMIT_FIELDS,
  resolveRateLimitValue,
  validateRateLimitValues,
} from '../utils/rateLimits'

const router = useRouter()
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin)

const loading = ref(false)
const saved = ref(false)

const ipBlacklist = ref([])
const emailBlacklist = ref([])
const newIpEntry = ref('')
const newEmailEntry = ref('')
// 客户端 IP 识别：是否信任反向代理下发的 IP 头
const trustProxy = ref(false)
const trustProxyOverride = ref('')

const rateLimits = reactive({ ...RATE_LIMIT_DEFAULTS })

const trustProxyOverrideHint = computed(() => {
  switch (trustProxyOverride.value) {
    case 'env':
      return t('settingsAdvanced.security.clientIp.overrideEnv')
    case 'config':
      return t('settingsAdvanced.security.clientIp.overrideConfig')
    case 'worker':
      return t('settingsAdvanced.security.clientIp.overrideWorker')
    default:
      return ''
  }
})

const originList = ref([])
const newOrigin = ref('')

const addOrigin = () => {
  const val = newOrigin.value.trim()
  if (val && !originList.value.includes(val)) {
    originList.value.push(val)
  }
  newOrigin.value = ''
}

const removeOrigin = (index) => {
  originList.value.splice(index, 1)
}

const addIpEntry = () => {
  const val = newIpEntry.value.trim()
  if (val && !ipBlacklist.value.includes(val)) {
    ipBlacklist.value.push(val)
  }
  newIpEntry.value = ''
}

const removeIpEntry = (index) => {
  ipBlacklist.value.splice(index, 1)
}

const addEmailEntry = () => {
  const val = newEmailEntry.value.trim()
  if (val && !emailBlacklist.value.includes(val)) {
    emailBlacklist.value.push(val)
  }
  newEmailEntry.value = ''
}

const removeEmailEntry = (index) => {
  emailBlacklist.value.splice(index, 1)
}

const isDirty = ref(false)
let initialSnapshot = ''

const takeSnapshot = () => JSON.stringify({
  ipList: [...ipBlacklist.value],
  emailList: [...emailBlacklist.value],
  origins: [...originList.value],
  trustProxy: trustProxy.value,
  rateLimits: { ...rateLimits },
})

watch([ipBlacklist, emailBlacklist, originList, trustProxy, rateLimits], () => {
  isDirty.value = takeSnapshot() !== initialSnapshot
}, { deep: true })

onBeforeRouteLeave((to, from, next) => {
  if (isDirty.value) {
    const answer = window.confirm(t('settingsAdvanced.common.unsavedConfirm'))
    if (!answer) { next(false); return }
  }
  next()
})

const handleBeforeUnload = (e) => {
  if (isDirty.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', handleBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', handleBeforeUnload))

const loadSettings = async () => {
  try {
    const res = await request.get('/admin/settings', { params: { type: 'security' } })
    if (res.code === 200 && res.data) {
      trustProxy.value = res.data.trust_proxy === 'true'
      trustProxyOverride.value = res.data.trust_proxy_override || ''
      try {
        ipBlacklist.value = res.data.ip_blacklist ? JSON.parse(res.data.ip_blacklist) : []
        if (!Array.isArray(ipBlacklist.value)) ipBlacklist.value = []
      } catch {
        ipBlacklist.value = []
      }
      try {
        emailBlacklist.value = res.data.email_blacklist ? JSON.parse(res.data.email_blacklist) : []
        if (!Array.isArray(emailBlacklist.value)) emailBlacklist.value = []
      } catch {
        emailBlacklist.value = []
      }
      originList.value = res.data.allow_origin
        ? res.data.allow_origin.split(',').map(s => s.trim()).filter(Boolean)
        : []
      for (const field of RATE_LIMIT_FIELDS) {
        rateLimits[field.key] = resolveRateLimitValue(res.data[field.key], field)
      }
    }
  } catch (e) {
    console.error('Failed to load settings:', e)
    notifyError(e, t('settingsAdvanced.security.loadFailed'))
  }
  initialSnapshot = takeSnapshot()
  isDirty.value = false
}

onMounted(() => {
  loadSettings()
})

const saveSettings = async () => {
  const rateLimitError = validateRateLimitValues(rateLimits)
  if (rateLimitError) {
    toast.warning(rateLimitError)
    return
  }
  loading.value = true
  saved.value = false
  try {
    // 只提交本页负责的四个键；管理员评论密钥在人机验证 / 基本设置页管理，
    // comment_verify_* 已迁到「人机验证」页（/settings/verify）
    const payload = {
      allow_origin: originList.value.join(','),
      ip_blacklist: JSON.stringify(ipBlacklist.value),
      email_blacklist: JSON.stringify(emailBlacklist.value),
      trust_proxy: trustProxy.value ? 'true' : 'false',
      ...Object.fromEntries(RATE_LIMIT_FIELDS.map((field) => [field.key, String(Number(rateLimits[field.key]))])),
    }
    const res = await request.put('/admin/settings', payload)
    if (res.code === 200) {
      saved.value = true
      toast.success(t('settingsAdvanced.security.savedToast'))
      initialSnapshot = takeSnapshot()
      isDirty.value = false
      setTimeout(() => { saved.value = false }, 3000)
    }
  } catch (e) {
    console.error('Failed to save settings:', e)
    // 后端会校验 IP 黑名单格式，失败原因（如非法 IP/CIDR）需要展示给用户
    notifyError(e, t('settingsAdvanced.security.saveFailed'))
  } finally {
    loading.value = false
  }
}

const logout = () => {
  localStorage.removeItem('token')
  router.push('/login')
}
</script>
