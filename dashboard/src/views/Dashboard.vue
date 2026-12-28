<template>
  <AdminLayout
    :baseUrl="apiUrl"
    @logout="logout"
    @refresh="refreshAll"
  >
    <div v-if="loading" class="flex justify-center py-20">
      <div class="animate-spin rounded-full h-10 w-10 border-4 border-blue-500 border-t-transparent"></div>
    </div>

    <template v-else>
      <!-- Status filter tabs + 文章筛选（从数据统计页「热门文章 / 最新动态」跳转而来） -->
      <div class="flex flex-wrap items-center gap-2 mb-4">
        <button v-for="tab in statusTabs" :key="tab.value"
          @click="switchFilter(tab.value)"
          :class="['px-3 py-1.5 text-xs font-medium rounded-lg transition-all',
            currentStatus === tab.value
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50']">
          {{ tab.label }}
        </button>
        <span v-if="currentSlug"
          class="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-100 text-blue-700 text-xs">
          <i class="fa-solid fa-file-lines"></i>
          <span class="font-mono truncate max-w-[150px] sm:max-w-[240px]" :title="currentSlug">{{ currentSlug }}</span>
          <button @click="clearSlugFilter" class="text-blue-500 hover:text-blue-700" :title="t('pages.dashboard.clearSlugFilter')" :aria-label="t('pages.dashboard.clearSlugFilter')">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </span>
      </div>

      <!-- 关键词 / 时间范围 / 排序筛选（同步到 URL 查询参数，便于分享与刷新保持） -->
      <div class="flex flex-wrap items-center gap-2 mb-4" data-test="comment-filters">
        <input v-model="keywordInput" type="search" :placeholder="t('pages.dashboard.searchPlaceholder')"
          :aria-label="t('pages.dashboard.keywordSearchAria')" data-test="comment-keyword"
          @keydown.enter.prevent="applyFilters"
          class="h-[38px] flex-1 min-w-[180px] sm:max-w-xs px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
        <label class="flex items-center gap-1 text-xs text-gray-500">
          {{ t('pages.dashboard.from') }}
          <DatePicker v-model="fromInput" :aria-label="t('pages.dashboard.startDateAria')" data-test="comment-from"
            :max="toInput || undefined" class="w-36" @change="applyFilters" />
        </label>
        <label class="flex items-center gap-1 text-xs text-gray-500">
          {{ t('pages.dashboard.to') }}
          <DatePicker v-model="toInput" :aria-label="t('pages.dashboard.endDateAria')" data-test="comment-to"
            :min="fromInput || undefined" class="w-36" @change="applyFilters" />
        </label>
        <SelectMenu v-model="sortInput" class="w-32" :options="sortOptions" :title="t('pages.dashboard.sortTitle')"
          @update:model-value="applyFilters" />
        <button @click="applyFilters"
          class="h-[38px] inline-flex items-center justify-center px-3 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors">
          {{ t('pages.dashboard.filterButton') }}
        </button>
        <button v-if="hasFilters" @click="clearFilters"
          class="h-[38px] inline-flex items-center justify-center px-3 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 transition-colors">
          {{ t('pages.dashboard.clearFilters') }}
        </button>
        <button type="button" data-test="migrate-post-open" @click="migrateVisible = true"
          class="h-[38px] inline-flex items-center justify-center gap-1 px-3 text-xs font-medium rounded-lg border border-blue-200 bg-white text-blue-600 hover:bg-blue-50 transition-colors">
          <i class="fa-solid fa-right-left"></i>{{ t('pages.dashboard.migratePost') }}
        </button>
      </div>

      <CommentList
        ref="commentListRef"
        :data="tableData"
        :pagination="pagination"
        :batch-loading="batchLoading"
        :features="features"
        @page-change="handlePageChange"
        @update="updateStatus"
        @edit="editComment"
        @batch-update="handleBatchUpdate"
        @filter-slug="applySlugFilter"
        @view-user="viewUserComments"
        @batch-export="handleBatchExport"
        @reply="postReply"
      />

      <MigratePostModal
        :visible="migrateVisible"
        :initial-from-slug="currentSlug"
        :loading="migrating"
        @close="migrateVisible = false"
        @submit="handleMigratePost"
      />
    </template>
  </AdminLayout>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import request from '../utils/request';
import toast from '../utils/toast';
import { notifyError } from '../utils/apiError';
import { t } from '../i18n';
import AdminLayout from '../components/AdminLayout.vue';
import CommentList from '../components/CommentList.vue';
import MigratePostModal from '../components/MigratePostModal.vue';
import SelectMenu from '../components/SelectMenu.vue';
import DatePicker from '../components/DatePicker.vue';
import { buildCommentExportFile } from '../utils/commentExport';
import { useFeatureSettings } from '../composables/useFeatureSettings';
import {
  BATCH_CASCADE_STATUSES,
  BATCH_STATUS_LABELS,
  updateCommentsStatus,
} from '../utils/batchModeration';

const router = useRouter();
const route = useRoute();
const loading = ref(false);
const tableData = ref([]);
const pagination = ref({ page: 1, limit: 10, totalPage: 1 });
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin);
const currentStatus = ref('');
/** 按文章标识精确筛选（数据统计页跳转带上 `?slug=`），空串表示不筛选 */
const currentSlug = ref('');
const batchLoading = ref(false);
const migrateVisible = ref(false);
const migrating = ref(false);
const commentListRef = ref(null);
const keywordInput = ref('');
const fromInput = ref('');
const toInput = ref('');
const sortInput = ref('newest');
const { features, loadFeatures } = useFeatureSettings();
const sortOptions = [
  { label: t('pages.dashboard.sortNewest'), value: 'newest' },
  { label: t('pages.dashboard.sortOldest'), value: 'oldest' },
];
const hasFilters = computed(() =>
  Boolean(keywordInput.value.trim() || fromInput.value || toInput.value || sortInput.value === 'oldest')
);

const statusTabs = [
  { label: t('pages.dashboard.tabAll'), value: '' },
  { label: t('pages.dashboard.tabApproved'), value: 'approved' },
  { label: t('pages.dashboard.tabPending'), value: 'pending' },
  { label: t('pages.dashboard.tabDeleted'), value: 'deleted' }
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const toStartMs = (value) => {
  if (!DATE_RE.test(value || '')) return undefined;
  const ms = new Date(`${value}T00:00:00`).getTime();
  return Number.isFinite(ms) ? ms : undefined;
};
const toEndMs = (value) => {
  if (!DATE_RE.test(value || '')) return undefined;
  const ms = new Date(`${value}T23:59:59.999`).getTime();
  return Number.isFinite(ms) ? ms : undefined;
};

/** 把当前筛选条件同步到地址栏（刷新/分享可保持） */
const syncQuery = () => {
  const query = {};
  if (currentStatus.value) query.status = currentStatus.value;
  if (currentSlug.value) query.slug = currentSlug.value;
  if (keywordInput.value.trim()) query.keyword = keywordInput.value.trim();
  if (fromInput.value) query.from = fromInput.value;
  if (toInput.value) query.to = toInput.value;
  if (sortInput.value === 'oldest') query.sort = 'oldest';
  router.replace({ path: '/comments', query });
};

const fetchComments = async (page = 1) => {
  loading.value = true;
  try {
    const params = { page };
    if (currentStatus.value) {
      params.status = currentStatus.value;
    }
    if (currentSlug.value) {
      params.postSlug = currentSlug.value;
    }
    if (keywordInput.value.trim()) {
      params.keyword = keywordInput.value.trim();
    }
    const from = toStartMs(fromInput.value);
    const to = toEndMs(toInput.value);
    if (from !== undefined) params.from = from;
    if (to !== undefined) params.to = to;
    if (sortInput.value && sortInput.value !== 'newest') params.sort = sortInput.value;
    const res = await request.get('/admin/comments/list', { params });
    if (res.data) {
      tableData.value = res.data.comments || [];
      pagination.value = res.data.pagination || { page: 1, limit: 10, totalPage: 1 };
    }
  } catch (error) {
    notifyError(error, t('pages.dashboard.loadFailed'));
  } finally {
    loading.value = false;
  }
};

const switchFilter = (status) => {
  currentStatus.value = status;
  pagination.value.page = 1;
  syncQuery();
  fetchComments(1);
};

/**
 * 点表格里的「来源文章」按该文章筛选：
 * 与统计页跳转过来的 `?slug=` 走同一条路径（地址栏保留，可直接分享/刷新）。
 */
const applySlugFilter = (slug) => {
  const value = String(slug || '').trim();
  if (!value) return;
  currentSlug.value = value;
  pagination.value.page = 1;
  const query = { ...(currentStatus.value ? { status: currentStatus.value } : {}), slug: value };
  syncQuery();
  fetchComments(1);
};

/** 清除文章筛选：地址栏与列表一起回到「全部文章」 */
const clearSlugFilter = () => {
  currentSlug.value = '';
  const query = currentStatus.value ? { status: currentStatus.value } : {};
  syncQuery();
  fetchComments(1);
};

const applyFilters = () => {
  pagination.value.page = 1;
  syncQuery();
  fetchComments(1);
};

const clearFilters = () => {
  keywordInput.value = '';
  fromInput.value = '';
  toInput.value = '';
  sortInput.value = 'newest';
  applyFilters();
};

const downloadTextFile = (content, filename, mime) => {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const handleBatchExport = ({ format, comments }) => {
  if (!comments || comments.length === 0) return;
  const file = buildCommentExportFile(format, comments);
  const stamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(file.content, `momo-comments-selected-${stamp}.${file.extension}`, file.mime);
  toast.success(t('pages.dashboard.exportedSelected', { count: comments.length }));
};

const postReply = async ({ parentId, postSlug, content }) => {
  try {
    await request.post('/admin/comments/reply', {
      post_slug: postSlug,
      content,
      parent_id: parentId,
    });
    toast.success(t('pages.dashboard.replyPublished'));
    fetchComments(pagination.value.page);
  } catch (error) {
    notifyError(error, t('pages.dashboard.replyFailed'));
  }
};

const updateStatus = async (id, status) => {
  try {
    await request.put(`/admin/comments/status?id=${id}&status=${status}`);
    toast.success(t('pages.dashboard.operationSuccess'));
    fetchComments(pagination.value.page);
  } catch (error) {
    notifyError(error, t('pages.dashboard.updateFailed'));
  }
};

/**
 * 批量审核：确认后逐条调用既有单条接口（有限并发），再刷新当前页。
 * 失败项保留勾选，方便直接重试；`deleted` / `pending` 会级联到子孙回复，确认框里明确提示。
 */
const handleBatchUpdate = async (ids, status) => {
  if (!ids || ids.length === 0) return;
  const label = BATCH_STATUS_LABELS[status] || status;
  const cascadeTip = BATCH_CASCADE_STATUSES.includes(status)
    ? t('pages.dashboard.batchCascadeTip', { label })
    : '';
  if (!window.confirm(t('pages.dashboard.batchConfirm', { label, count: ids.length, cascade: cascadeTip }))) return;

  batchLoading.value = true;
  try {
    const result = await updateCommentsStatus(ids, status);
    if (result.succeeded > 0) {
      const failedTip = result.failed.length > 0
        ? t('pages.dashboard.batchFailedSuffix', { count: result.failed.length })
        : '';
      toast.success(t('pages.dashboard.batchSuccess', {
        label,
        count: result.succeeded,
        failedTip,
      }));
    } else {
      toast.error(t('pages.dashboard.batchFailed', { label }));
    }
    await fetchComments(pagination.value.page);
    // 刷新时列表被 loading 占位替换过，等新列表挂载后再回填「失败项」
    await nextTick();
    commentListRef.value?.setSelection(result.failedIds);
  } finally {
    batchLoading.value = false;
  }
};

const editComment = async (payload) => {
  try {
    await request.put('/admin/comments/edit', payload);
    toast.success(t('pages.dashboard.editSuccess'));
    fetchComments(pagination.value.page);
  } catch (error) {
    notifyError(error, t('pages.dashboard.editFailed'));
  }
};

/** 按旧文章标识整体迁移评论；若当前正在筛选旧标识，迁移后自动切到新标识继续查看 */
const handleMigratePost = async ({ from_slug, post_slug }) => {
  migrating.value = true;
  try {
    const res = await request.put('/admin/comments/post-slug', { from_slug, post_slug });
    const updated = Number(res?.data?.updated ?? 0);
    toast.success(t('pages.dashboard.migrateSuccess', { count: updated }));
    migrateVisible.value = false;

    let page = pagination.value.page;
    if (currentSlug.value.trim() === from_slug) {
      currentSlug.value = post_slug;
      pagination.value.page = 1;
      page = 1;
      syncQuery();
    }
    await fetchComments(page);
  } catch (error) {
    notifyError(error, t('pages.dashboard.migrateFailed'));
  } finally {
    migrating.value = false;
  }
};

const handlePageChange = (p) => fetchComments(p);

const refreshAll = () => {
  loadFeatures();
  fetchComments(pagination.value.page);
};

/**
 * 点击评论昵称进入该用户的评论页：与用户列表「查看评论」共用 /user-comments，
 * 详情弹窗也走同一条路径。缺少邮箱时不跳转（用户页以邮箱作为身份凭据）。
 */
const viewUserComments = ({ author, email } = {}) => {
  if (!author || !email) return;
  router.push({
    path: '/user-comments',
    query: { author, email }
  });
};

const logout = () => {
  localStorage.removeItem('token');
  router.push('/login');
};

onMounted(() => {
  // 从 URL 查询参数读取初始 status 筛选
  const statusParam = route.query.status;
  if (statusParam && ['approved', 'pending', 'deleted'].includes(statusParam)) {
    currentStatus.value = statusParam;
  }
  // 数据统计页「热门文章 / 最新动态」点击后带过来的文章标识
  const slugParam = route.query.slug;
  if (typeof slugParam === 'string' && slugParam.trim()) {
    currentSlug.value = slugParam.trim();
  }
  const keywordParam = route.query.keyword;
  if (typeof keywordParam === 'string') keywordInput.value = keywordParam.trim();
  const fromParam = route.query.from;
  if (typeof fromParam === 'string' && DATE_RE.test(fromParam)) fromInput.value = fromParam;
  const toParam = route.query.to;
  if (typeof toParam === 'string' && DATE_RE.test(toParam)) toInput.value = toParam;
  const sortParam = route.query.sort;
  if (sortParam === 'oldest') sortInput.value = 'oldest';
  loadFeatures();
  fetchComments(1);
});
</script>
