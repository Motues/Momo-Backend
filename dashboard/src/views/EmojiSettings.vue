<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout" @refresh="loadSettings">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settingsAdvanced.emoji.title') }}</h1>
        </div>
        <div class="flex items-center gap-3">
          <span v-if="saved" class="text-sm text-green-600 font-medium">{{ t('settingsAdvanced.common.saveSuccess') }}</span>
          <button @click="saveSettings" :disabled="saving || loading"
            class="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors text-sm font-medium shrink-0"
            data-test="save-emoji">
            {{ saving ? t('settingsAdvanced.common.saving') : t('settingsAdvanced.common.saveSettings') }}
          </button>
        </div>
      </div>

      <!-- 启用开关 -->
      <section id="setting-emoji-enabled" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-toggle-on text-violet-500"></i> {{ t('settingsAdvanced.emoji.enabled.title') }}
        </h2>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-gray-700">{{ t('settingsAdvanced.emoji.enabled.label') }}</p>
            <p class="text-xs text-gray-400 mt-1">{{ t('settingsAdvanced.emoji.enabled.hint') }}</p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="emojiEnabled" class="sr-only peer" data-test="emoji-enabled">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-violet-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-violet-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">{{ emojiEnabled ? t('settingsAdvanced.common.enabled') : t('settingsAdvanced.common.disabled') }}</span>
          </label>
        </div>
      </section>

      <!-- 表情来源 -->
      <section id="setting-emoji-sources" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-cloud-arrow-down text-violet-500"></i> {{ t('settingsAdvanced.emoji.sources.title') }}
        </h2>
        <p class="text-xs text-gray-500 mb-4">
          {{ t('settingsAdvanced.emoji.sources.descPrefix') }}<strong>{{ t('settingsAdvanced.emoji.sources.descStrongOwO') }}</strong>{{ t('settingsAdvanced.emoji.sources.descBetweenStrong1') }}<strong>{{ t('settingsAdvanced.emoji.sources.descStrongMax') }}</strong>{{ t('settingsAdvanced.emoji.sources.descBetweenStrong2') }}<strong>{{ t('settingsAdvanced.emoji.sources.descStrongNoProxy') }}</strong>{{ t('settingsAdvanced.emoji.sources.descSuffix') }}
        </p>

        <div class="flex flex-wrap gap-2 mb-2 min-h-[28px]" data-test="emoji-source-list">
          <span v-for="(url, index) in cdnUrls" :key="url"
            class="inline-flex items-center gap-1 max-w-full px-3 py-1 bg-violet-50 border border-violet-200 text-violet-700 rounded-full text-sm break-all">
            {{ url }}
            <button @click="removeCdnUrl(index)" class="hover:text-red-500 transition-colors leading-none" :aria-label="t('settingsAdvanced.emoji.sources.removeAria', { url })" :title="t('settingsAdvanced.common.remove')" data-test="emoji-source-remove">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </span>
          <span v-if="cdnUrls.length === 0" class="text-xs text-gray-400 leading-[28px]">{{ t('settingsAdvanced.emoji.sources.empty') }}</span>
        </div>
<div class="flex gap-2">
          <input v-model="newCdnUrl" type="url" :placeholder="t('settingsAdvanced.emoji.sources.placeholder')"
            @keydown.enter.prevent="addCdnUrl" data-test="emoji-cdn-url"
            :aria-label="t('settingsAdvanced.emoji.sources.inputAria')" :aria-invalid="urlInputError ? 'true' : 'false'"
            :aria-describedby="urlInputError ? 'emoji-url-error' : undefined"
            class="flex-1 min-w-0 md:max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm" />
          <button @click="addCdnUrl" :disabled="!newCdnUrl.trim()" data-test="emoji-url-add"
            class="px-4 py-2 bg-violet-50 text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-100 disabled:opacity-50 transition-colors text-sm font-medium whitespace-nowrap shrink-0">
            {{ t('settingsAdvanced.emoji.sources.addButton') }}
          </button>
        </div>
        <p v-if="urlInputError" id="emoji-url-error" role="alert" class="mt-1 text-xs text-red-500" data-test="emoji-url-error">{{ urlInputError }}</p>

        <div class="mt-4 flex flex-wrap gap-3">
          <button type="button" @click="checkSource" :disabled="checking"
            class="px-4 py-2 border border-violet-200 rounded-lg text-sm text-violet-700 hover:bg-violet-50 disabled:opacity-50 whitespace-nowrap"
            data-test="emoji-check">
            {{ checking ? t('settingsAdvanced.emoji.sources.checking') : t('settingsAdvanced.emoji.sources.check') }}
          </button>
          <button type="button" @click="resetCdnUrl"
            class="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50 whitespace-nowrap"
            data-test="emoji-reset-url">
            {{ t('settingsAdvanced.emoji.sources.reset') }}
          </button>
        </div>

        <p class="mt-2 text-xs text-gray-400">{{ t('settingsAdvanced.emoji.sources.addHint') }}</p>

        <p v-if="cdnUrlError" id="emoji-cdn-error" role="alert" class="mt-2 text-xs text-red-500" data-test="cdn-error">{{ cdnUrlError }}</p>

        <div v-if="checkResult" class="mt-3 rounded-lg border px-3 py-2 text-xs" :class="checkResultClass"
          data-test="emoji-check-result">
          <template v-if="checkResult.status === 'ok'">
            {{ t('settingsAdvanced.emoji.check.ok', { sources: checkResult.sources, tabs: checkResult.tabs, items: checkResult.items }) }}
          </template>
          <template v-else-if="checkResult.status === 'invalid'">
            {{ t('settingsAdvanced.emoji.check.itemError', { index: checkResult.index, message: checkResult.reason }) }}
          </template>
          <template v-else>
            {{ t('settingsAdvanced.emoji.check.unreachable', { index: checkResult.index }) }}<span v-if="checkResult.reason">：{{ checkResult.reason }}</span>
          </template>
        </div>

        <ul class="mt-4 text-xs text-gray-500 space-y-1 list-disc list-inside">
          <li>{{ t('settingsAdvanced.emoji.tips.merge') }}</li>
          <li>{{ t('settingsAdvanced.emoji.tips.groupBeforeCode') }}<code class="px-1 bg-gray-100 rounded">https://open.motues.top/emoji/owo.json?group=Emoji</code>{{ t('settingsAdvanced.emoji.tips.groupAfterCode') }}</li>
          <li>{{ t('settingsAdvanced.emoji.tips.accessibility') }}</li>
          <li>{{ t('settingsAdvanced.emoji.tips.disable') }}</li>
        </ul>
      </section>

      <p v-if="loading" class="text-sm text-gray-400">{{ t('settingsAdvanced.common.loading') }}</p>
    </div>
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { t } from '../i18n';
import AdminLayout from '../components/AdminLayout.vue';
import request from '../utils/request';
import toast from '../utils/toast';
import { notifyError } from '../utils/apiError';
import {
  DEFAULT_EMOJI_CDN_URL,
  addEmojiCdnUrl,
  checkOwoSource,
  normalizeEmojiEnabled,
  resolveEmojiCdnUrls,
  validateCdnUrls,
} from '../utils/emoji';

const router = useRouter();
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin);

const emojiEnabled = ref(true);
/** 表情来源列表（最多 5 个，顺序即合并顺序） */
const cdnUrls = ref([DEFAULT_EMOJI_CDN_URL]);
/** 「添加地址」输入框与它的即时错误提示 */
const newCdnUrl = ref('');
const urlInputError = ref('');
const loading = ref(false);
const saving = ref(false);
const saved = ref(false);
const checking = ref(false);
/** 最近一次在线校验结果：null / { status: 'ok' | 'invalid' | 'unreachable', ... } */
const checkResult = ref(null);

/** 列表整体校验（几乎只在「从后端读到的脏数据」时才会命中） */
const cdnUrlError = computed(() => validateCdnUrls(cdnUrls.value));
const checkResultClass = computed(() => {
  if (checkResult.value?.status === 'ok') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (checkResult.value?.status === 'invalid') return 'border-red-200 bg-red-50 text-red-600';
  return 'border-amber-200 bg-amber-50 text-amber-700';
});

// 地址或开关一改，上一次的校验结果就失效
watch([cdnUrls, emojiEnabled], () => {
  checkResult.value = null;
}, { deep: true });

// 重新输入时清掉上一次的「添加」错误提示
watch(newCdnUrl, () => {
  urlInputError.value = '';
});

async function loadSettings() {
  loading.value = true;
  try {
    const res = await request.get('/admin/settings', { params: { type: 'emoji' } });
    if (res.code === 200 && res.data) {
      // 未配置 emoji_cdn_urls 时回落旧键 emoji_cdn_url，两者都为空再回落默认源；
      // 开关 fail-open 为启用（与 doc/emoji.md 3.2 一致）
      cdnUrls.value = resolveEmojiCdnUrls(res.data.emoji_cdn_urls, res.data.emoji_cdn_url);
      emojiEnabled.value = (normalizeEmojiEnabled(res.data.emoji_enabled) || 'true') === 'true';
    }
  } catch (e) {
    console.error('Failed to load emoji settings:', e);
    notifyError(e, t('settingsAdvanced.emoji.loadFailed'));
  } finally {
    loading.value = false;
    checkResult.value = null;
    newCdnUrl.value = '';
    urlInputError.value = '';
  }
}

/** 加入一个来源：非法 / 重复 / 超过 5 个都在输入框下就地提示，只有成功才清空输入框 */
function addCdnUrl() {
  const { list, error } = addEmojiCdnUrl(cdnUrls.value, newCdnUrl.value);
  urlInputError.value = error;
  if (error) return;
  if (list === cdnUrls.value) return; // 空输入：什么都没发生
  cdnUrls.value = list;
  newCdnUrl.value = '';
}

/** 删除一个来源（允许删空；空列表保存会被拦下） */
function removeCdnUrl(index) {
  cdnUrls.value.splice(index, 1);
  urlInputError.value = '';
}

/** 恢复默认：只剩一个默认来源 */
function resetCdnUrl() {
  cdnUrls.value = [DEFAULT_EMOJI_CDN_URL];
  urlInputError.value = '';
}

/** 只校验、不保存：逐条拉取地址并检查它们是不是 owo.json 形状 */
async function checkSource() {
  const urls = cdnUrls.value;
  if (urls.length === 0) {
    toast.error(t('settingsAdvanced.emoji.needUrl'));
    return;
  }

  const formatError = validateCdnUrls(urls);
  if (formatError) {
    toast.error(formatError);
    return;
  }

  checking.value = true;
  try {
    checkResult.value = await checkOwoSource(urls);
  } finally {
    checking.value = false;
  }
}

async function saveSettings() {
  const urls = cdnUrls.value;

  if (urls.length === 0) {
    toast.error(t('settingsAdvanced.emoji.emptySources'));
    return;
  }

  const formatError = validateCdnUrls(urls);
  if (formatError) {
    toast.error(formatError);
    return;
  }

  if (checkResult.value?.status === 'invalid') {
    toast.error(checkResult.value.reason || t('settingsAdvanced.emoji.notOwo'));
    return;
  }

  saving.value = true;
  saved.value = false;
  try {
    const res = await request.put('/admin/settings', {
      emoji_enabled: normalizeEmojiEnabled(emojiEnabled.value) || 'true',
      // v3：数组为准；同时写旧键（= 第一个地址）以便旧版本后端/旧快照读到的行为不变
      emoji_cdn_urls: JSON.stringify(urls),
      emoji_cdn_url: urls[0],
    });
    if (res.code === 200) {
      saved.value = true;
      toast.success(t('settingsAdvanced.common.savedToast'));
      setTimeout(() => {
        saved.value = false;
      }, 3000);
    }
  } catch (e) {
    console.error('Failed to save emoji settings:', e);
    notifyError(e, t('settingsAdvanced.emoji.saveFailed'));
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
