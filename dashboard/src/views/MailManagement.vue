<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout" @refresh="fetchMails(pagination.page)">
    <div v-if="loading" class="flex justify-center py-20">
      <div class="animate-spin rounded-full h-10 w-10 border-4 border-blue-500 border-t-transparent"></div>
    </div>

    <template v-else>
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <!-- 筛选栏 -->
        <div class="px-4 sm:px-5 py-4 border-b border-gray-200 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center gap-3">
          <div class="flex items-center gap-2 flex-1 flex-wrap">
            <SelectMenu v-model="statusFilter" class="shrink-0" accent="blue" :title="t('pages.mailManagement.statusFilterTitle')"
              :options="[
                { label: t('pages.mailManagement.statusAll'), value: 'all' },
                { label: t('pages.mailManagement.statusSent'), value: 'sent' },
                { label: t('pages.mailManagement.statusFailed'), value: 'failed' },
              ]"
              data-test="mail-status-filter" @change="applyFilters" />
            <SelectMenu v-model="typeFilter" class="shrink-0" accent="blue" :title="t('pages.mailManagement.typeFilterTitle')"
              :options="typeOptions"
              data-test="mail-type-filter" @change="applyFilters" />
            <div class="relative flex-1 sm:flex-none min-w-[160px]">
              <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs"></i>
              <input v-model="searchKeyword" type="text" :placeholder="t('pages.mailManagement.searchPlaceholder')"
                class="w-full sm:w-52 pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                data-test="mail-search" @keydown.enter="applyFilters" />
            </div>
            <button @click="applyFilters"
              class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
              {{ t('pages.mailManagement.query') }}
            </button>
            <button v-if="hasFilters" @click="resetFilters"
              class="px-3 py-2 rounded-lg text-sm text-gray-500 hover:bg-gray-100 transition-colors">
              {{ t('pages.mailManagement.reset') }}
            </button>
          </div>
          <span class="text-xs text-gray-400 whitespace-nowrap">
            {{ retentionDays > 0 ? t('pages.mailManagement.retentionDays', { days: retentionDays }) : t('pages.mailManagement.retentionForever') }}
          </span>
        </div>

        <!-- 移动端：卡片布局 -->
        <div class="md:hidden divide-y divide-gray-100">
          <div v-for="mail in mails" :key="`mail-card-${mail.id}`" data-test="mail-card" class="p-4 space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <p class="text-sm text-gray-700 truncate" :title="mail.subject">{{ mail.subject }}</p>
                <p class="text-xs text-gray-500 truncate mt-0.5" :title="mail.recipient">{{ mail.recipient }}</p>
              </div>
              <span :class="['inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap shrink-0',
                mail.status === 'sent'
                  ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                  : 'bg-red-50 text-red-600 border-red-200']">
                <i :class="['mr-1', mail.status === 'sent' ? 'fa-solid fa-check' : 'fa-solid fa-xmark']"></i>
                {{ mail.status === 'sent' ? t('pages.mailManagement.statusSuccess') : t('pages.mailManagement.statusFailure') }}
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-[11px] text-gray-400">
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200 whitespace-nowrap">
                {{ typeLabel(mail.type) }}
              </span>
              <span>{{ formatDateTime(mail.createdAt) }}</span>
            </div>
            <p v-if="mail.error" class="text-xs text-red-500 font-mono break-all">{{ mail.error }}</p>
          </div>
          <div v-if="mails.length === 0" class="px-5 py-8 text-center text-sm text-gray-400">
            {{ hasFilters ? t('pages.mailManagement.noMatchingMails') : t('pages.mailManagement.emptyMails') }}
          </div>
        </div>

        <!-- 记录表（桌面端） -->
        <div class="hidden md:block overflow-x-auto">
          <table class="data-table w-full text-left">
            <thead>
              <tr class="border-b bg-gray-50 border-gray-200">
                <th class="px-4 py-3 text-xs font-semibold uppercase text-gray-500">{{ t('pages.mailManagement.colTime') }}</th>
                <th class="px-4 py-3 text-xs font-semibold uppercase text-gray-500">{{ t('pages.mailManagement.colType') }}</th>
                <th class="px-4 py-3 text-xs font-semibold uppercase text-gray-500">{{ t('pages.mailManagement.colStatus') }}</th>
                <th class="px-4 py-3 text-xs font-semibold uppercase text-gray-500">{{ t('pages.mailManagement.colRecipient') }}</th>
                <th class="px-4 py-3 text-xs font-semibold uppercase text-gray-500">{{ t('pages.mailManagement.colSubject') }}</th>
                <th class="px-4 py-3 text-xs font-semibold uppercase text-gray-500">{{ t('pages.mailManagement.colError') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="mail in mails" :key="mail.id" class="hover:bg-gray-50 transition-colors"
                data-test="mail-row">
                <td class="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">{{ formatDateTime(mail.createdAt) }}</td>
                <td class="px-4 py-3">
                  <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200 whitespace-nowrap">
                    {{ typeLabel(mail.type) }}
                  </span>
                </td>
                <td class="px-4 py-3">
                  <span :class="['inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap',
                    mail.status === 'sent'
                      ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                      : 'bg-red-50 text-red-600 border-red-200']"
                    :data-test="`mail-status-${mail.status}`">
                    <i :class="['mr-1', mail.status === 'sent' ? 'fa-solid fa-check' : 'fa-solid fa-xmark']"></i>
                    {{ mail.status === 'sent' ? t('pages.mailManagement.statusSuccess') : t('pages.mailManagement.statusFailure') }}
                  </span>
                </td>
                <td class="px-4 py-3">
                  <span class="block text-sm text-gray-600 max-w-[220px] truncate" :title="mail.recipient">{{ mail.recipient }}</span>
                </td>
                <td class="px-4 py-3">
                  <span class="block text-sm text-gray-700 max-w-[320px] truncate" :title="mail.subject">{{ mail.subject }}</span>
                </td>
                <td class="px-4 py-3">
                  <span v-if="mail.error" class="block text-xs text-red-500 max-w-[280px] truncate font-mono"
                    :title="mail.error" data-test="mail-error">{{ mail.error }}</span>
                  <span v-else class="text-xs text-gray-300">—</span>
                </td>
              </tr>
              <tr v-if="mails.length === 0">
                <td colspan="6" class="px-5 py-8 text-center text-sm text-gray-400">
                  {{ hasFilters ? t('pages.mailManagement.noMatchingMails') : t('pages.mailManagement.emptyMails') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 分页 -->
        <div class="px-4 sm:px-5 py-4 border-t flex flex-wrap items-center justify-between gap-2 bg-gray-50 border-gray-200">
          <span class="text-xs text-gray-500">{{ t('pages.mailManagement.totalSummary', { total, pages: totalPages }) }}</span>
          <div class="flex items-center space-x-1">
            <button @click="fetchMails(pagination.page - 1)" :disabled="pagination.page <= 1"
              class="px-3 py-1 text-xs font-medium rounded border disabled:opacity-40 transition-colors border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
              {{ t('pages.mailManagement.prevPage') }}
            </button>
            <span class="px-4 text-xs font-bold text-gray-700">{{ pagination.page }}</span>
            <button @click="fetchMails(pagination.page + 1)" :disabled="pagination.page >= totalPages"
              class="px-3 py-1 text-xs font-medium rounded border disabled:opacity-40 transition-colors border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
              {{ t('pages.mailManagement.nextPage') }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </AdminLayout>
</template>

<script setup>
/**
 * 邮件管理（侧边栏入口）
 *
 * 展示**外发邮件日志**：只记真正尝试发送的邮件（SMTP 未配置、邮件通知关闭导致的跳过不记），
 * 成功与失败都留痕，失败带错误信息。保留天数由后端下发 retentionDays
 * （设置项 `mail_log_retention_days`，0 = 永久保留）。
 */
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import request from '../utils/request';
import toast from '../utils/toast';
import { notifyError } from '../utils/apiError';
import { t } from '../i18n';
import AdminLayout from '../components/AdminLayout.vue';
import SelectMenu from '../components/SelectMenu.vue';

const router = useRouter();
const loading = ref(false);
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin);
const mails = ref([]);
const total = ref(0);
const retentionDays = ref(30);
const pagination = ref({ page: 1, pageSize: 20 });
const statusFilter = ref('all');
const typeFilter = ref('all');
const searchKeyword = ref('');

/** 邮件类型（与后端 / doc/link_security.md 的枚举逐字对应） */
const TYPE_OPTIONS = [
  { label: t('pages.mailManagement.typeAll'), value: 'all' },
  { label: t('pages.mailManagement.typeVerify'), value: 'verify' },
  { label: t('pages.mailManagement.typeLinkSync'), value: 'link_sync' },
  { label: t('pages.mailManagement.typeDormantNotice'), value: 'dormant_notice' },
  { label: t('pages.mailManagement.typeCommentNotify'), value: 'comment_notify' },
  { label: t('pages.mailManagement.typeReplyNotify'), value: 'reply_notify' },
  { label: t('pages.mailManagement.typeTest'), value: 'test' },
];

const typeOptions = TYPE_OPTIONS;
const TYPE_LABELS = Object.fromEntries(
  TYPE_OPTIONS.filter((option) => option.value !== 'all').map((option) => [option.value, option.label])
);

const typeLabel = (type) => TYPE_LABELS[type] || type || t('pages.mailManagement.unknownType');

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / (pagination.value.pageSize || 20))));
const hasFilters = computed(
  () => statusFilter.value !== 'all' || typeFilter.value !== 'all' || searchKeyword.value.trim() !== ''
);

const fetchMails = async (page = 1) => {
  loading.value = true;
  try {
    const params = { page, pageSize: pagination.value.pageSize };
    if (statusFilter.value !== 'all') params.status = statusFilter.value;
    if (typeFilter.value !== 'all') params.type = typeFilter.value;
    const keyword = searchKeyword.value.trim();
    if (keyword) params.search = keyword;
    const res = await request.get('/admin/mails', { params });
    if (res.data) {
      mails.value = res.data.list || [];
      total.value = res.data.total || 0;
      pagination.value = {
        page: res.data.page || page,
        pageSize: res.data.pageSize || pagination.value.pageSize,
      };
      // 0 是合法值（永久保留），不能用 falsy 判断，否则会被默认的 30 覆盖
      if (typeof res.data.retentionDays === 'number') retentionDays.value = res.data.retentionDays;
    }
  } catch (error) {
    notifyError(error, t('pages.mailManagement.loadFailed'));
  } finally {
    loading.value = false;
  }
};

const applyFilters = () => fetchMails(1);

const resetFilters = () => {
  statusFilter.value = 'all';
  typeFilter.value = 'all';
  searchKeyword.value = '';
  fetchMails(1);
};

const formatDateTime = (str) => {
  if (!str) return '-';
  return new Date(str).toLocaleString('zh-CN');
};

const logout = () => {
  localStorage.removeItem('token');
  router.push('/login');
};

onMounted(() => fetchMails(1));
</script>
