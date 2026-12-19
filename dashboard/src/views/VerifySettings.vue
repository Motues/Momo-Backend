<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout" @refresh="loadSettings">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settingsAdvanced.verify.title') }}</h1>
        </div>
        <div class="flex items-center gap-3">
          <span v-if="saved" class="text-sm text-green-600 font-medium">{{ t('settingsAdvanced.common.saveSuccess') }}</span>
          <button @click="saveSettings" :disabled="loading"
            class="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors text-sm font-medium shrink-0">
            {{ loading ? t('settingsAdvanced.common.saving') : t('settingsAdvanced.common.saveSettings') }}
          </button>
        </div>
      </div>

      <!-- 1. 无感验证：总开关 + 验证强度 -->
      <section id="setting-verify-core" data-settings-section data-test="verify-section-core"
        class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
          <i class="fa-solid fa-shield-halved text-indigo-500"></i> {{ t('settingsAdvanced.verify.core.title') }}
        </h2>
        <p class="text-xs text-gray-500 mt-2">
          {{ t('settingsAdvanced.verify.core.desc') }}
        </p>

        <div class="mt-5 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-gray-700">{{ t('settingsAdvanced.verify.core.toggleLabel') }}</p>
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.verify.core.toggleHint') }}</p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="commentVerifyEnabled" class="sr-only peer">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ commentVerifyEnabled ? t('settingsAdvanced.common.enabledAction') : t('settingsAdvanced.common.disabledAction') }}
            </span>
          </label>
        </div>

        <!-- 验证方式：工作量证明或第三方人机验证 -->
        <div class="mt-5 pt-4 border-t border-gray-100 max-w-xl">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.provider.label') }}</label>
          <SelectMenu v-model="commentVerifyProvider" class="w-full" accent="indigo" :title="t('settingsAdvanced.verify.provider.label')"
            :options="verifyProviderOptions" data-test="verify-provider" />
          <p class="text-xs text-gray-400 mt-1">
            {{ t('settingsAdvanced.verify.provider.desc') }}
          </p>
        </div>

        <!-- 验证强度：只有开启后才有意义 -->
        <div v-if="commentVerifyEnabled && isPowProvider" class="mt-5 pt-4 border-t border-gray-100 max-w-md">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.difficulty.label') }}</label>
          <SelectMenu v-model="commentVerifyDifficulty" class="w-full" accent="indigo" :title="t('settingsAdvanced.verify.difficulty.title')"
            :options="[
              { label: t('settingsAdvanced.verify.difficulty.low'), value: '250000' },
              { label: t('settingsAdvanced.verify.difficulty.medium'), value: '1000000' },
              { label: t('settingsAdvanced.verify.difficulty.high'), value: '4000000' }
            ]" />
          <p class="text-xs text-gray-400 mt-1">
            {{ t('settingsAdvanced.verify.difficulty.desc') }}
          </p>
        </div>

        <!-- 第三方验证密钥：选择 Turnstile / hCaptcha 时展示 -->
        <div v-if="commentVerifyProvider === 'turnstile'" class="mt-5 pt-4 border-t border-gray-100 max-w-xl space-y-4"
          data-test="verify-provider-turnstile">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.turnstile.siteKey') }}</label>
            <input v-model="commentVerifyTurnstileSiteKey" type="text" :placeholder="t('settingsAdvanced.verify.turnstile.siteKeyPlaceholder')"
              data-test="verify-turnstile-site-key"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.turnstile.secretKey') }}</label>
            <input v-model="commentVerifyTurnstileSecretKey" type="password" :placeholder="t('settingsAdvanced.verify.secretPlaceholder')"
              data-test="verify-turnstile-secret-key"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.verify.secretHint') }}</p>
          </div>
        </div>
        <div v-if="commentVerifyProvider === 'hcaptcha'" class="mt-5 pt-4 border-t border-gray-100 max-w-xl space-y-4"
          data-test="verify-provider-hcaptcha">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.hcaptcha.siteKey') }}</label>
            <input v-model="commentVerifyHcaptchaSiteKey" type="text" :placeholder="t('settingsAdvanced.verify.hcaptcha.siteKeyPlaceholder')"
              data-test="verify-hcaptcha-site-key"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.hcaptcha.secretKey') }}</label>
            <input v-model="commentVerifyHcaptchaSecretKey" type="password" :placeholder="t('settingsAdvanced.verify.secretPlaceholder')"
              data-test="verify-hcaptcha-secret-key"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.verify.secretHint') }}</p>
          </div>
        </div>
        <div v-if="commentVerifyProvider === 'cap'" class="mt-5 pt-4 border-t border-gray-100 max-w-xl space-y-4"
          data-test="verify-provider-cap">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.cap.instanceUrl') }}</label>
            <input v-model="commentVerifyCapInstanceUrl" type="url" :placeholder="t('settingsAdvanced.verify.cap.instanceUrlPlaceholder')"
              data-test="verify-cap-instance-url"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.verify.cap.instanceUrlHint') }}</p>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.cap.siteKey') }}</label>
            <input v-model="commentVerifyCapSiteKey" type="text" :placeholder="t('settingsAdvanced.verify.cap.siteKeyPlaceholder')"
              data-test="verify-cap-site-key"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.cap.secretKey') }}</label>
            <input v-model="commentVerifyCapSecretKey" type="password" :placeholder="t('settingsAdvanced.verify.secretPlaceholder')"
              data-test="verify-cap-secret-key"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.verify.secretHint') }}</p>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.cap.widgetUrl') }}</label>
            <input v-model="commentVerifyCapWidgetUrl" type="url" :placeholder="t('settingsAdvanced.verify.cap.widgetUrlPlaceholder')"
              data-test="verify-cap-widget-url"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm font-mono" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.verify.cap.widgetUrlHint') }}</p>
          </div>
        </div>
      </section>

      <!-- 2. 环境质询（第二层） -->
      <section v-if="commentVerifyEnabled && isPowProvider" id="setting-verify-instr" data-settings-section data-test="verify-section-instr"
        class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
          <i class="fa-solid fa-microchip text-indigo-500"></i> {{ t('settingsAdvanced.verify.instr.title') }}
        </h2>
        <p class="text-xs text-gray-500 mt-2">
          {{ t('settingsAdvanced.verify.instr.desc') }}
        </p>

        <div class="mt-5 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-gray-700">{{ t('settingsAdvanced.verify.instr.toggleLabel') }}</p>
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.verify.instr.toggleHint') }}</p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="commentVerifyInstrEnabled" class="sr-only peer">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ commentVerifyInstrEnabled ? t('settingsAdvanced.common.enabledAction') : t('settingsAdvanced.common.disabledAction') }}
            </span>
          </label>
        </div>

        <div v-if="commentVerifyInstrEnabled"
          class="mt-5 pt-4 border-t border-gray-100 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-gray-700">{{ t('settingsAdvanced.verify.instr.blockLabel') }}</p>
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settingsAdvanced.verify.instr.blockHint') }}
            </p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="commentVerifyBlockAutomated" class="sr-only peer">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ commentVerifyBlockAutomated ? t('settingsAdvanced.common.enabled') : t('settingsAdvanced.verify.instr.statusLogOnly') }}
            </span>
          </label>
        </div>
      </section>

      <!-- 3. 来源域名绑定：复用「访问控制 → 跨域设置」的白名单，把挑战/票据绑定到签发它的域名 -->
      <section v-if="commentVerifyEnabled" id="setting-verify-domain" data-settings-section data-test="verify-section-domain"
        class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
          <i class="fa-solid fa-globe text-indigo-500"></i> {{ t('settingsAdvanced.verify.domain.title') }}
        </h2>
        <p class="text-xs text-gray-500 mt-2">
          {{ t('settingsAdvanced.verify.domain.desc') }}
        </p>

        <div class="mt-5 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-gray-700">{{ t('settingsAdvanced.verify.domain.toggleLabel') }}</p>
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settingsAdvanced.verify.domain.toggleHint') }}
            </p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="commentVerifyDomainEnabled" class="sr-only peer"
              :aria-label="t('settingsAdvanced.verify.domain.toggleLabel')"
              :aria-describedby="commentVerifyDomainEnabled && !domainWhitelistUsable ? 'domain-whitelist-warning' : undefined">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ commentVerifyDomainEnabled ? t('settingsAdvanced.common.enabledAction') : t('settingsAdvanced.common.disabledAction') }}
            </span>
          </label>
        </div>

        <p v-if="commentVerifyDomainEnabled && !domainWhitelistUsable" id="domain-whitelist-warning" role="alert"
          class="mt-4 text-xs text-red-500 bg-red-50 border border-red-200 rounded p-2">
          {{ t('settingsAdvanced.verify.domain.warningBeforeCode') }}<code>*</code>{{ t('settingsAdvanced.verify.domain.warningAfterCodeBeforeStrong') }}<strong>{{ t('settingsAdvanced.verify.domain.warningStrong') }}</strong>{{ t('settingsAdvanced.verify.domain.warningAfterStrong') }}
        </p>
        <p v-else-if="commentVerifyDomainEnabled" class="mt-4 text-xs text-gray-400">
          {{ t('settingsAdvanced.verify.domain.activeWhitelist', { origins: originList.join('、') }) }}
        </p>
      </section>

      <!-- 4. 认证记录（保留策略）：数据在「认证记录」页展示，见 router 的 /verify-records -->
      <section v-if="commentVerifyEnabled" id="setting-verify-records" data-settings-section data-test="verify-section-records"
        class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <i class="fa-solid fa-clipboard-list text-indigo-500"></i> {{ t('settingsAdvanced.verify.records.title') }}
          </h2>
          <router-link to="/verify-records" class="text-xs text-indigo-600 hover:underline shrink-0">
            {{ t('settingsAdvanced.verify.records.viewLink') }} <i class="fa-solid fa-arrow-right ms-0.5"></i>
          </router-link>
        </div>
        <p class="text-xs text-gray-500 mt-2">
          {{ t('settingsAdvanced.verify.records.desc') }}
        </p>

        <div class="mt-5 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-gray-700">{{ t('settingsAdvanced.verify.records.logChallengeLabel') }}</p>
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settingsAdvanced.verify.records.logChallengeHint') }}
            </p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="commentVerifyLogChallenge" class="sr-only peer">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ commentVerifyLogChallenge ? t('settingsAdvanced.verify.records.statusLogged') : t('settingsAdvanced.verify.records.statusResultOnly') }}
            </span>
          </label>
        </div>

        <div class="mt-5 pt-4 border-t border-gray-100 max-w-md">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.verify.records.retentionLabel') }}</label>
          <input v-model.number="commentVerifyRetentionDays" type="number" min="0" max="3650" step="1"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm" />
          <p class="text-xs text-gray-400 mt-1">
            {{ t('settingsAdvanced.verify.records.retentionBeforeZero') }}<code class="bg-gray-100 px-1 rounded text-gray-600">0</code>{{ t('settingsAdvanced.verify.records.retentionAfterZero') }}
          </p>
        </div>
      </section>
    </div>
  </AdminLayout>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount, computed } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import { t } from '../i18n'
import request from '../utils/request'
import toast from '../utils/toast'
import { notifyError } from '../utils/apiError'
import AdminLayout from '../components/AdminLayout.vue'
import SelectMenu from '../components/SelectMenu.vue'

const router = useRouter()
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin)

const loading = ref(false)
const saved = ref(false)

const commentVerifyEnabled = ref(false)
// 验证方式：默认工作量证明，保证旧配置升级后行为不变
const commentVerifyProvider = ref('pow')
const verifyProviderOptions = [
  { label: t('settingsAdvanced.verify.provider.pow'), value: 'pow' },
  { label: t('settingsAdvanced.verify.provider.turnstile'), value: 'turnstile' },
  { label: t('settingsAdvanced.verify.provider.hcaptcha'), value: 'hcaptcha' },
  { label: t('settingsAdvanced.verify.provider.cap'), value: 'cap' },
]
const isPowProvider = computed(() => commentVerifyProvider.value === 'pow')
const commentVerifyTurnstileSiteKey = ref('')
const commentVerifyTurnstileSecretKey = ref('')
const commentVerifyHcaptchaSiteKey = ref('')
const commentVerifyHcaptchaSecretKey = ref('')
const commentVerifyCapInstanceUrl = ref('')
const commentVerifyCapSiteKey = ref('')
const commentVerifyCapSecretKey = ref('')
const commentVerifyCapWidgetUrl = ref('')
// 总哈希计算次数（协议 v2 语义）。默认值与后端 HASHWX_DEFAULT_DIFFICULTY 保持一致，
// 这样「未设置过」的部署打开本页时选中「中」，保存后不会意外改变验证强度。
const commentVerifyDifficulty = ref('1000000')
// 第二层环境质询：默认关闭，与后端 comment_verify_instr_enabled 默认值一致
const commentVerifyInstrEnabled = ref(false)
// 命中自动化特征时是否拒绝：默认关闭，只记录日志
const commentVerifyBlockAutomated = ref(false)
// 来源域名绑定（复用 allow_origin 白名单）：默认关闭；白名单不可用时 fail-closed
const commentVerifyDomainEnabled = ref(false)
// 认证记录：是否记录「签发挑战」事件（默认记录）与保留天数（0 = 永久保留）
const commentVerifyLogChallenge = ref(true)
const commentVerifyRetentionDays = ref(30)

/** 保留天数归一化：非法输入按默认 30 天处理，负数按 0（永久保留），上限 3650 */
const normalizedRetentionDays = computed(() => {
  const parsed = parseInt(commentVerifyRetentionDays.value, 10)
  if (!Number.isFinite(parsed)) return 30
  if (parsed <= 0) return 0
  return Math.min(parsed, 3650)
})

/**
 * 白名单只读副本：仅用于「来源域名绑定」的 fail-closed 告警展示。
 * 白名单的编辑在「访问控制」（/settings/security）页，本页不保存 allow_origin。
 */
const originList = ref([])

/**
 * 白名单是否可用于域名绑定：必须非空且不含 `*`。
 * 不满足时后端会 fail-closed（挑战与评论全部 403），所以面板要显式告警。
 */
const domainWhitelistUsable = computed(
  () => originList.value.length > 0 && !originList.value.includes('*')
)

const isDirty = ref(false)
let initialSnapshot = ''

const takeSnapshot = () => JSON.stringify({
  verifyEnabled: commentVerifyEnabled.value,
  verifyProvider: commentVerifyProvider.value,
  verifyTurnstileSiteKey: commentVerifyTurnstileSiteKey.value,
  verifyTurnstileSecretKey: commentVerifyTurnstileSecretKey.value,
  verifyHcaptchaSiteKey: commentVerifyHcaptchaSiteKey.value,
  verifyHcaptchaSecretKey: commentVerifyHcaptchaSecretKey.value,
  verifyCapInstanceUrl: commentVerifyCapInstanceUrl.value,
  verifyCapSiteKey: commentVerifyCapSiteKey.value,
  verifyCapSecretKey: commentVerifyCapSecretKey.value,
  verifyCapWidgetUrl: commentVerifyCapWidgetUrl.value,
  verifyDifficulty: commentVerifyDifficulty.value,
  verifyInstrEnabled: commentVerifyInstrEnabled.value,
  verifyBlockAutomated: commentVerifyBlockAutomated.value,
  verifyDomainEnabled: commentVerifyDomainEnabled.value,
  verifyLogChallenge: commentVerifyLogChallenge.value,
  verifyRetentionDays: commentVerifyRetentionDays.value,
})

watch([commentVerifyEnabled, commentVerifyProvider, commentVerifyTurnstileSiteKey, commentVerifyTurnstileSecretKey, commentVerifyHcaptchaSiteKey, commentVerifyHcaptchaSecretKey, commentVerifyCapInstanceUrl, commentVerifyCapSiteKey, commentVerifyCapSecretKey, commentVerifyCapWidgetUrl, commentVerifyDifficulty, commentVerifyInstrEnabled, commentVerifyBlockAutomated, commentVerifyDomainEnabled, commentVerifyLogChallenge, commentVerifyRetentionDays], () => {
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
    // 后端设置分组不变：comment_verify_* 仍属于 security 组，只是面板拆成两页
    const res = await request.get('/admin/settings', { params: { type: 'security' } })
    if (res.code === 200 && res.data) {
      commentVerifyEnabled.value = res.data.comment_verify_enabled === 'true'
      const provider = String(res.data.comment_verify_provider || 'pow').trim().toLowerCase()
      commentVerifyProvider.value = ['pow', 'turnstile', 'hcaptcha', 'cap'].includes(provider) ? provider : 'pow'
      commentVerifyTurnstileSiteKey.value = String(res.data.comment_verify_turnstile_site_key || '')
      commentVerifyTurnstileSecretKey.value = ''
      commentVerifyHcaptchaSiteKey.value = String(res.data.comment_verify_hcaptcha_site_key || '')
      commentVerifyHcaptchaSecretKey.value = ''
      commentVerifyCapInstanceUrl.value = String(res.data.comment_verify_cap_instance_url || '')
      commentVerifyCapSiteKey.value = String(res.data.comment_verify_cap_site_key || '')
      commentVerifyCapSecretKey.value = ''
      commentVerifyCapWidgetUrl.value = String(res.data.comment_verify_cap_widget_url || '')
      // 难度归一化：未设置/空值时回落到后端默认「中」档
      commentVerifyDifficulty.value = res.data.comment_verify_difficulty || '1000000'
      commentVerifyInstrEnabled.value = res.data.comment_verify_instr_enabled === 'true'
      commentVerifyBlockAutomated.value = res.data.comment_verify_block_automated === 'true'
      commentVerifyDomainEnabled.value = res.data.comment_verify_domain_enabled === 'true'
      // 默认记录签发事件（后端默认值也是「非 false 即记录」）
      commentVerifyLogChallenge.value = res.data.comment_verify_log_challenge !== 'false'
      const retention = parseInt(res.data.comment_verify_retention_days ?? '30', 10)
      commentVerifyRetentionDays.value = Number.isFinite(retention) ? retention : 30
      // allow_origin 只读，用于域名绑定的白名单可用性告警
      originList.value = res.data.allow_origin
        ? res.data.allow_origin.split(',').map(s => s.trim()).filter(Boolean)
        : []
    }
  } catch (e) {
    console.error('Failed to load settings:', e)
    notifyError(e, t('settingsAdvanced.verify.loadFailed'))
  }
  initialSnapshot = takeSnapshot()
  isDirty.value = false
}

onMounted(() => {
  loadSettings()
})

const saveSettings = async () => {
  loading.value = true
  saved.value = false
  try {
    // 只提交本页负责的 comment_verify_* 键；
    // admin_comment_key* / allow_origin / 黑名单 / trust_proxy 由其他页面负责
    const payload = {
      comment_verify_enabled: commentVerifyEnabled.value ? 'true' : 'false',
      comment_verify_provider: commentVerifyProvider.value,
      comment_verify_turnstile_site_key: commentVerifyTurnstileSiteKey.value,
      comment_verify_hcaptcha_site_key: commentVerifyHcaptchaSiteKey.value,
      comment_verify_cap_instance_url: commentVerifyCapInstanceUrl.value,
      comment_verify_cap_site_key: commentVerifyCapSiteKey.value,
      comment_verify_cap_widget_url: commentVerifyCapWidgetUrl.value,
      comment_verify_difficulty: commentVerifyDifficulty.value,
      comment_verify_instr_enabled: commentVerifyInstrEnabled.value ? 'true' : 'false',
      comment_verify_block_automated: commentVerifyBlockAutomated.value ? 'true' : 'false',
      comment_verify_domain_enabled: commentVerifyDomainEnabled.value ? 'true' : 'false',
      comment_verify_log_challenge: commentVerifyLogChallenge.value ? 'true' : 'false',
      comment_verify_retention_days: String(normalizedRetentionDays.value),
    }
    // 密钥留空表示不修改，不提交空串覆盖已有密钥
    if (commentVerifyTurnstileSecretKey.value) {
      payload.comment_verify_turnstile_secret_key = commentVerifyTurnstileSecretKey.value
    }
    if (commentVerifyHcaptchaSecretKey.value) {
      payload.comment_verify_hcaptcha_secret_key = commentVerifyHcaptchaSecretKey.value
    }
    if (commentVerifyCapSecretKey.value) {
      payload.comment_verify_cap_secret_key = commentVerifyCapSecretKey.value
    }
    const res = await request.put('/admin/settings', payload)
    if (res.code === 200) {
      commentVerifyTurnstileSecretKey.value = ''
      commentVerifyHcaptchaSecretKey.value = ''
      commentVerifyCapSecretKey.value = ''
      saved.value = true
      toast.success(t('settingsAdvanced.verify.savedToast'))
      initialSnapshot = takeSnapshot()
      isDirty.value = false
      setTimeout(() => { saved.value = false }, 3000)
    }
  } catch (e) {
    console.error('Failed to save settings:', e)
    notifyError(e, t('settingsAdvanced.verify.saveFailed'))
  } finally {
    loading.value = false
  }
}

const logout = () => {
  localStorage.removeItem('token')
  router.push('/login')
}
</script>
