<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout" @refresh="loadSettings">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settingsAdvanced.linkSecurity.title') }}</h1>
        </div>
        <div class="flex items-center gap-3">
          <span v-if="saved" class="text-sm text-green-600 font-medium">{{ t('settingsAdvanced.common.saveSuccess') }}</span>
          <button @click="saveSettings" :disabled="saving || loading"
            class="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors text-sm font-medium shrink-0"
            data-test="save-link">
            {{ saving ? t('settingsAdvanced.common.saving') : t('settingsAdvanced.common.saveSettings') }}
          </button>
        </div>
      </div>

      <!-- API 地址缺失：链接同步 / 休眠提醒都无法开启 -->
      <div v-if="apiBaseUrlMissing"
        class="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        data-test="link-api-base-url-missing">
        <i class="fa-solid fa-triangle-exclamation mr-1"></i>
        {{ t('settingsAdvanced.linkSecurity.apiBaseMissing.beforeStrong') }}<strong>{{ t('settingsAdvanced.linkSecurity.apiAddress') }}</strong>{{ t('settingsAdvanced.linkSecurity.apiBaseMissing.afterStrong') }}
        <router-link to="/settings/basic" class="text-amber-800 underline font-medium">
          {{ t('settingsAdvanced.linkSecurity.goToBasic') }}
        </router-link>
      </div>

      <!-- 休眠链接 -->
      <section id="setting-link-dormant" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
          <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <i class="fa-solid fa-link-slash text-sky-500"></i> {{ t('settingsAdvanced.linkSecurity.dormant.title') }}
          </h2>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="securityEnabled" class="sr-only peer" true-value="true" false-value="false"
              data-test="link-security-enabled">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-sky-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ securityEnabled === 'true' ? t('settingsAdvanced.common.enabled') : t('settingsAdvanced.common.disabled') }}
            </span>
          </label>
        </div>
        <p class="text-xs text-gray-500">
          {{ t('settingsAdvanced.linkSecurity.dormant.desc1') }}<strong>{{ t('settingsAdvanced.linkSecurity.dormant.descStrongDormant') }}</strong>{{ t('settingsAdvanced.linkSecurity.dormant.desc2') }}<strong>{{ t('settingsAdvanced.linkSecurity.dormant.descStrongNoRedirect') }}</strong>{{ t('settingsAdvanced.linkSecurity.dormant.desc3') }}<strong>{{ t('settingsAdvanced.linkSecurity.dormant.descStrongAutoLift') }}</strong>{{ t('settingsAdvanced.linkSecurity.dormant.desc4') }}<strong>{{ t('settingsAdvanced.linkSecurity.dormant.descStrongUserList') }}</strong>{{ t('settingsAdvanced.linkSecurity.dormant.desc5') }}
        </p>

        <div class="mt-5 max-w-xs">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settingsAdvanced.linkSecurity.dormant.daysLabel') }}</label>
          <input v-model="dormantDays" type="number" :min="MIN_LINK_DORMANT_DAYS" :max="MAX_LINK_DORMANT_DAYS" step="1"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-sky-500 focus:border-transparent text-sm"
            data-test="link-dormant-days" />
          <p class="text-xs text-gray-400 mt-1">
            {{ t('settingsAdvanced.linkSecurity.dormant.daysHint', { min: MIN_LINK_DORMANT_DAYS, max: MAX_LINK_DORMANT_DAYS, defaultDays: DEFAULT_LINK_DORMANT_DAYS }) }}
          </p>
        </div>
      </section>

      <!-- 休眠提醒邮件 -->
      <section id="setting-link-dormant-notice" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
          <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <i class="fa-solid fa-envelope-open-text text-sky-500"></i> {{ t('settingsAdvanced.linkSecurity.notice.title') }}
          </h2>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="noticeEnabled" class="sr-only peer" true-value="true" false-value="false"
              :disabled="noticeBlocked"
              data-test="link-dormant-notice-enabled">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-sky-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"
              :class="noticeBlocked ? 'opacity-50 cursor-not-allowed' : ''"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ noticeEnabled === 'true' ? t('settingsAdvanced.common.enabled') : t('settingsAdvanced.common.disabled') }}
            </span>
          </label>
        </div>
        <p class="text-xs text-gray-500">
          {{ t('settingsAdvanced.linkSecurity.notice.descBeforeStrong') }}<strong>{{ t('settingsAdvanced.linkSecurity.notice.descStrong') }}</strong>{{ t('settingsAdvanced.linkSecurity.notice.descAfterStrong', { days: resolveLinkDormantDays(dormantDays) }) }}
        </p>

        <div v-if="noticeOnWithoutBaseUrl"
          class="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700"
          data-test="link-dormant-notice-warning">
          <i class="fa-solid fa-triangle-exclamation mr-1"></i>
          {{ t('settingsAdvanced.linkSecurity.notice.warningBeforeStrong') }}<strong>{{ t('settingsAdvanced.linkSecurity.apiAddress') }}</strong>{{ t('settingsAdvanced.linkSecurity.notice.warningAfterStrong') }}<code class="px-1 bg-amber-100 rounded">verify_base_url</code>{{ t('settingsAdvanced.linkSecurity.notice.warningAfterCode') }}
          <router-link to="/settings/basic" class="text-amber-800 underline font-medium">{{ t('settingsAdvanced.linkSecurity.goToBasic') }}</router-link>
        </div>
      </section>

      <!-- 历史链接同步 -->
      <section id="setting-link-sync" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
          <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <i class="fa-solid fa-arrows-rotate text-sky-500"></i> {{ t('settingsAdvanced.linkSecurity.sync.title') }}
          </h2>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="syncEnabled" class="sr-only peer" true-value="true" false-value="false"
              :disabled="syncBlocked"
              data-test="link-sync-enabled">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-sky-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"
              :class="syncBlocked ? 'opacity-50 cursor-not-allowed' : ''"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ syncEnabled === 'true' ? t('settingsAdvanced.common.enabled') : t('settingsAdvanced.common.disabled') }}
            </span>
          </label>
        </div>
        <p class="text-xs text-gray-500">
          {{ t('settingsAdvanced.linkSecurity.sync.descBeforeStrong') }}<strong>{{ t('settingsAdvanced.linkSecurity.sync.descStrong') }}</strong>{{ t('settingsAdvanced.linkSecurity.sync.descAfterStrong') }}
        </p>
        <p class="text-xs text-gray-400 mt-2">
          {{ t('settingsAdvanced.linkSecurity.sync.verifyBeforeStrong') }}<strong>{{ t('settingsAdvanced.linkSecurity.sync.verifyStrong') }}</strong>{{ t('settingsAdvanced.linkSecurity.sync.verifyAfterStrong') }}
        </p>

        <div v-if="syncOnWithoutBaseUrl"
          class="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700"
          data-test="link-sync-warning">
          <i class="fa-solid fa-triangle-exclamation mr-1"></i>
          {{ t('settingsAdvanced.linkSecurity.sync.warningBeforeStrong') }}<strong>{{ t('settingsAdvanced.linkSecurity.apiAddress') }}</strong>{{ t('settingsAdvanced.linkSecurity.sync.warningAfterStrong') }}<code class="px-1 bg-amber-100 rounded">verify_base_url</code>{{ t('settingsAdvanced.linkSecurity.sync.warningAfterCode') }}
          <router-link to="/settings/basic" class="text-amber-800 underline font-medium">{{ t('settingsAdvanced.linkSecurity.goToBasic') }}</router-link>
        </div>
      </section>

      <p v-if="loading" class="text-sm text-gray-400">{{ t('settingsAdvanced.common.loading') }}</p>
    </div>
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { t } from '../i18n';
import AdminLayout from '../components/AdminLayout.vue';
import request from '../utils/request';
import toast from '../utils/toast';
import { notifyError } from '../utils/apiError';
import {
  DEFAULT_LINK_DORMANT_DAYS,
  MAX_LINK_DORMANT_DAYS,
  MIN_LINK_DORMANT_DAYS,
  normalizeLinkSwitch,
  resolveLinkDormantDays,
  validateLinkDormantDays,
} from '../utils/linkSecurity';

const router = useRouter();
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin);

const securityEnabled = ref('false');
const syncEnabled = ref('false');
/** 链接进入休眠时是否给评论者发提醒邮件（依赖 API 地址，不再依赖邮箱验证） */
const noticeEnabled = ref('false');
const dormantDays = ref(String(DEFAULT_LINK_DORMANT_DAYS));
/** API 地址（基本设置 → 站点信息）：历史链接同步与休眠提醒邮件的硬前提 */
const apiBaseUrl = ref('');

const loading = ref(false);
const saving = ref(false);
const saved = ref(false);

/** API 地址是否为空（trim 后） */
const apiBaseUrlMissing = computed(() => String(apiBaseUrl.value ?? '').trim() === '');

/** 同步开着但 API 地址没填：给出明确警告（后端也不会发确认邮件） */
const syncOnWithoutBaseUrl = computed(
  () => syncEnabled.value === 'true' && apiBaseUrlMissing.value,
);

/** 休眠提醒开着但 API 地址没填：同样给出警告（后端也不会发提醒邮件） */
const noticeOnWithoutBaseUrl = computed(
  () => noticeEnabled.value === 'true' && apiBaseUrlMissing.value,
);

/** API 地址为空时不允许「开启」；已经开启的旧配置仍然可以关闭 */
const syncBlocked = computed(() => syncEnabled.value !== 'true' && apiBaseUrlMissing.value);
const noticeBlocked = computed(() => noticeEnabled.value !== 'true' && apiBaseUrlMissing.value);

async function loadSettings() {
  loading.value = true;
  try {
    const [linkRes, basicRes] = await Promise.all([
      request.get('/admin/settings', { params: { type: 'link' } }).catch((e) => {
        console.error('Failed to load link security settings:', e);
        notifyError(e, t('settingsAdvanced.linkSecurity.loadLinkFailed'));
        return null;
      }),
      request.get('/admin/settings', { params: { type: 'basic' } }).catch((e) => {
        console.error('Failed to load basic settings:', e);
        notifyError(e, t('settingsAdvanced.linkSecurity.loadBasicFailed'));
        return null;
      }),
    ]);

    if (linkRes?.code === 200 && linkRes.data) {
      // 开关 fail-closed：只有归一化后等于 "true" 才算开启（doc/link_security.md 第 1 节）
      securityEnabled.value = normalizeLinkSwitch(linkRes.data.link_security_enabled);
      syncEnabled.value = normalizeLinkSwitch(linkRes.data.link_sync_enabled);
      noticeEnabled.value = normalizeLinkSwitch(linkRes.data.link_dormant_notice_enabled);
      dormantDays.value = String(resolveLinkDormantDays(linkRes.data.link_dormant_days));
    }
    if (basicRes?.code === 200 && basicRes.data) {
      apiBaseUrl.value = String(basicRes.data.verify_base_url ?? '').trim();
    }
  } finally {
    loading.value = false;
  }
}

async function saveSettings() {
  // 休眠天数按写入路径口径校验（脏值直接拦下，不静默改数）
  const daysError = validateLinkDormantDays(dormantDays.value);
  if (daysError) {
    toast.error(daysError);
    return;
  }
  const days = String(resolveLinkDormantDays(dormantDays.value));

  saving.value = true;
  saved.value = false;
  try {
    const res = await request.put('/admin/settings', {
      link_security_enabled: normalizeLinkSwitch(securityEnabled.value),
      link_dormant_days: days,
      link_sync_enabled: normalizeLinkSwitch(syncEnabled.value),
      link_dormant_notice_enabled: normalizeLinkSwitch(noticeEnabled.value),
    });
    if (res.code === 200) {
      dormantDays.value = days;
      saved.value = true;
      toast.success(t('settingsAdvanced.common.savedToast'));
      setTimeout(() => {
        saved.value = false;
      }, 3000);
    }
  } catch (e) {
    console.error('Failed to save link security settings:', e);
    notifyError(e, t('settingsAdvanced.linkSecurity.saveFailed'));
  } finally {
    saving.value = false;
  }
}

const logout = () => {
  localStorage.removeItem('token');
  router.push('/login');
};

onMounted(() => {
  loadSettings();
});
</script>
