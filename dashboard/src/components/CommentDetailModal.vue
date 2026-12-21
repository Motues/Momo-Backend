<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
    <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" @click="cancelEdit"></div>

    <div
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comment-detail-title"
      tabindex="-1"
      data-test="comment-detail-dialog"
      class="relative bg-white rounded-lg shadow-xl w-full max-w-2xl mx-auto max-h-[95dvh] sm:max-h-[85vh] overflow-hidden flex flex-col border border-slate-200 focus:outline-none"
      @keydown="onDialogKeydown"
    >

      <div class="sticky top-0 bg-white border-b border-slate-100 px-4 sm:px-5 py-3 sm:py-4 flex items-center justify-between flex-shrink-0">
        <h3 id="comment-detail-title" class="text-sm md:text-base font-semibold text-slate-800 flex items-center tracking-tight">
          <i class="fa-solid fa-message mr-2 text-slate-400" aria-hidden="true"></i>
          {{ editing ? t('pages.commentDetailModal.editTitle') : t('pages.commentDetailModal.detailTitle') }}
        </h3>
        <div class="flex items-center space-x-1">
          <button v-if="!editing" @click="startEdit" :title="t('pages.commentDetailModal.editAction')" :aria-label="t('pages.commentDetailModal.editAria')"
            class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <i class="fa-solid fa-pen-to-square text-sm" aria-hidden="true"></i>
          </button>
          <button @click="cancelEdit" :aria-label="t('pages.commentDetailModal.closeAria')" :title="t('pages.commentDetailModal.closeTitle')"
            class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-400 transition-colors">
            <i class="fa-solid fa-xmark text-base" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-4 sm:p-5 md:p-6 space-y-6 sm:space-y-8 custom-scrollbar">

        <section class="space-y-4">
          <div class="flex items-center space-x-3">
            <img v-if="comment.avatar" :src="comment.avatar" class="w-10 h-10 rounded-md object-cover border border-slate-100" alt="avatar" />
            <div class="min-w-0 flex-1">
              <template v-if="!editing">
                <button v-if="comment.email" type="button" data-test="detail-author-link"
                  :title="t('pages.commentDetailModal.viewUserTitle', { author: comment.author || comment.email })"
                  class="block text-sm font-bold text-slate-900 text-left hover:text-blue-600 hover:underline"
                  @click="$emit('view-user', { author: comment.author || '', email: comment.email })">
                  {{ comment.author }}
                </button>
                <div v-else class="text-sm font-bold text-slate-900">{{ comment.author }}</div>
                <div class="text-xs text-slate-400 truncate">{{ comment.email || t('pages.commentDetailModal.noEmail') }}</div>
              </template>
              <template v-else>
                <input v-model="form.author" :placeholder="t('pages.commentDetailModal.authorPlaceholder')"
                  class="w-full px-2 py-1 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
                <input v-model="form.email" :placeholder="t('pages.commentDetailModal.emailPlaceholder')" type="email"
                  class="w-full px-2 py-1 mt-1 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
              </template>
            </div>
          </div>

          <div class="bg-slate-50 rounded-md p-4 border border-slate-100">
            <template v-if="!editing">
              <p class="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap break-words">
                "{{ comment.contentText }}"
              </p>
            </template>
            <template v-else>
              <textarea v-model="form.content_text" rows="4" :placeholder="t('pages.commentDetailModal.contentPlaceholder')"
                class="w-full px-2 py-1 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"></textarea>
            </template>
          </div>
        </section>

        <section class="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-sm">
          <div class="border-b border-slate-50 pb-2">
            <span class="text-[11px] uppercase tracking-wider text-slate-400 block mb-1">{{ t('pages.commentDetailModal.postLabel') }}</span>
            <span v-if="!editing" class="text-slate-700 font-medium truncate block text-xs">{{ comment.postSlug || t('pages.commentDetailModal.unknown') }}</span>
            <input v-else v-model="form.post_slug" type="text" :aria-label="t('pages.commentDetailModal.postLabel')"
              :placeholder="t('pages.commentDetailModal.postSlugPlaceholder')"
              class="w-full px-2 py-1 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
          </div>

          <div class="border-b border-slate-50 pb-2">
            <span class="text-[11px] uppercase tracking-wider text-slate-400 block mb-1">{{ t('pages.commentDetailModal.ipLabel') }}</span>
            <span class="text-slate-600 font-mono text-xs">{{ comment.ipAddress || '-' }}</span>
          </div>

          <div class="border-b border-slate-50 pb-2">
            <span class="text-[11px] uppercase tracking-wider text-slate-400 block mb-1">{{ t('pages.commentDetailModal.osBrowserLabel') }}</span>
            <span class="text-slate-600 text-xs">{{ comment.os || 'Unknown' }} / {{ comment.browser || 'Unknown' }}</span>
          </div>

          <div class="border-b border-slate-50 pb-2">
            <span class="text-[11px] uppercase tracking-wider text-slate-400 block mb-1">{{ t('pages.commentDetailModal.pubDateLabel') }}</span>
            <span class="text-slate-600 text-xs">{{ formatDate(comment.pubDate) }}</span>
          </div>
        </section>

        <section class="space-y-2">
          <h4 class="text-[11px] font-bold text-slate-400 uppercase tracking-widest">{{ t('pages.commentDetailModal.authorUrlLabel') }}</h4>
          <div class="text-xs">
            <template v-if="!editing">
              <div v-if="safeCommentUrl" class="flex items-center text-blue-500/80 hover:text-blue-600 transition-colors">
                <i class="fa-solid fa-link mr-2 scale-75"></i>
                <a :href="safeCommentUrl" target="_blank" rel="noopener noreferrer" class="truncate underline underline-offset-2">{{ comment.url }}</a>
              </div>
              <span v-else-if="comment.url" class="text-slate-400 break-all">{{ comment.url }}{{ t('pages.commentDetailModal.unsupportedProtocolSuffix') }}</span>
              <span v-else class="text-slate-400">{{ t('pages.commentDetailModal.none') }}</span>
            </template>
            <template v-else>
              <input v-model="form.url" :placeholder="t('pages.commentDetailModal.urlPlaceholder')" type="url"
                class="w-full px-2 py-1 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
            </template>
          </div>
        </section>

        <section v-if="!editing" class="space-y-2" data-test="admin-reply-section">
          <h4 class="text-[11px] font-bold text-slate-400 uppercase tracking-widest">{{ t('pages.commentDetailModal.adminReplyLabel') }}</h4>
          <textarea v-model="replyContent" rows="3" :placeholder="t('pages.commentDetailModal.replyPlaceholder')"
            :aria-label="t('pages.commentDetailModal.replyAria')" data-test="admin-reply-input"
            class="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"></textarea>
          <button type="button" data-test="admin-reply-submit" @click="submitReply"
            class="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm">
            {{ t('pages.commentDetailModal.submitReply') }}
          </button>
        </section>
      </div>

      <div class="sticky bottom-0 bg-slate-50/80 backdrop-blur-md px-4 sm:px-5 py-3 sm:py-4 border-t border-slate-100 flex-shrink-0">
        <div class="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div class="flex items-center">
            <span :class="statusStyle(comment.status)" class="px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-tighter">
              {{ comment.status }}
            </span>
            <span class="ml-3 text-[11px] font-mono text-slate-400">ID: {{ comment.id }}</span>
          </div>

          <div class="flex justify-end space-x-2">
            <template v-if="!editing">
              <button v-if="features.commentPinEnabled" type="button" data-test="admin-pin-toggle" :aria-pressed="!!comment.isPinned"
                :class="['px-2 py-1 text-[11px] font-medium rounded-lg border transition-colors', comment.isPinned ? 'bg-blue-50 border-blue-200 text-blue-600' : 'border-slate-200 text-slate-500 hover:bg-slate-50']"
                :title="comment.isPinned ? t('pages.commentDetailModal.unpinTitle') : t('pages.commentDetailModal.pinTitle')"
                @click="$emit('edit', { id: comment.id, is_pinned: comment.isPinned ? 0 : 1 })">
                <i class="fa-solid fa-thumbtack mr-1"></i>{{ t('pages.commentDetailModal.pinAction') }}
              </button>
              <button v-if="features.commentFeaturedEnabled" type="button" data-test="admin-feature-toggle" :aria-pressed="!!comment.isFeatured"
                :class="['px-2 py-1 text-[11px] font-medium rounded-lg border transition-colors', comment.isFeatured ? 'bg-amber-50 border-amber-200 text-amber-600' : 'border-slate-200 text-slate-500 hover:bg-slate-50']"
                :title="comment.isFeatured ? t('pages.commentDetailModal.unfeatureTitle') : t('pages.commentDetailModal.featureTitle')"
                @click="$emit('edit', { id: comment.id, is_featured: comment.isFeatured ? 0 : 1 })">
                <i class="fa-solid fa-star mr-1"></i>{{ t('pages.commentDetailModal.featureAction') }}
              </button>
              <button v-if="features.bloggerLikeEnabled" type="button" data-test="admin-blogger-like-toggle" :aria-pressed="!!comment.bloggerLiked"
                :class="['px-2 py-1 text-[11px] font-medium rounded-lg border transition-colors', comment.bloggerLiked ? 'bg-rose-50 border-rose-200 text-rose-600' : 'border-slate-200 text-slate-500 hover:bg-slate-50']"
                :title="comment.bloggerLiked ? t('pages.commentDetailModal.unbloggerLikeTitle') : t('pages.commentDetailModal.bloggerLikeTitle')"
                @click="$emit('edit', { id: comment.id, blogger_liked: comment.bloggerLiked ? 0 : 1 })">
                <i class="fa-solid fa-heart mr-1"></i>{{ t('pages.commentDetailModal.bloggerLikeAction') }}
              </button>
              <button v-if="comment.status !== 'approved'" @click="$emit('update', comment.id, 'approved')"
                :aria-label="approveOrRestoreLabel" :title="approveOrRestoreLabel"
                class="w-8 h-8 flex items-center justify-center rounded-lg bg-green-50 text-green-600 hover:bg-green-600 hover:text-white transition-all shadow-sm">
                <i class="fa-solid fa-check text-xs"></i>
              </button>
              <button v-if="comment.status === 'approved'" @click="$emit('update', comment.id, 'pending')" :aria-label="t('pages.commentDetailModal.pendingAria')" :title="t('pages.commentDetailModal.pendingTitle')"
                class="w-8 h-8 flex items-center justify-center rounded-lg bg-amber-50 text-amber-600 hover:bg-amber-600 hover:text-white transition-all shadow-sm">
                <i class="fa-solid fa-ban text-xs"></i>
              </button>
              <button
                @click="$emit('delete', comment.id)"
                :aria-label="t('pages.commentDetailModal.deleteAria')" :title="t('pages.commentDetailModal.deleteTitle')"
                :class="comment.status === 'deleted' ? 'opacity-30 cursor-not-allowed bg-gray-100 text-gray-400' : 'bg-red-50 text-red-600 hover:bg-red-600 hover:text-white shadow-sm'"
                class="w-8 h-8 flex items-center justify-center rounded-lg transition-all"
                :disabled="comment.status === 'deleted'">
                <i class="fa-solid fa-trash-can text-xs"></i>
              </button>
            </template>
            <template v-else>
              <button @click="cancelEdit"
                class="px-3 py-1 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 transition-colors">
                {{ t('pages.commentDetailModal.cancel') }}
              </button>
              <button @click="saveEdit"
                class="px-3 py-1 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm">
                {{ t('pages.commentDetailModal.save') }}
              </button>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, watch, computed, nextTick } from 'vue';
import { t } from '../i18n';
import { DEFAULT_FEATURE_FLAGS } from '../utils/featureSettings';

const props = defineProps({
  visible: Boolean,
  comment: {
    type: Object,
    default: () => ({})
  },
  /** 功能开关：关闭时隐藏对应标记按钮 */
  features: {
    type: Object,
    default: () => ({ ...DEFAULT_FEATURE_FLAGS })
  }
});

const emit = defineEmits(['close', 'update', 'delete', 'edit', 'view-user', 'reply']);

const editing = ref(false);
const replyContent = ref('');
const dialogRef = ref(null);
const form = reactive({
  post_slug: '',
  author: '',
  email: '',
  content_text: '',
  url: ''
});

watch(() => props.visible, (v) => {
  if (v) {
    editing.value = false;
    replyContent.value = '';
    resetForm();
    nextTick(() => dialogRef.value?.focus?.());
  }
});

const FOCUSABLE_SELECTOR = [
  'input:not([disabled])',
  'button:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Esc 关闭 / Tab 在弹窗内循环，避免键盘焦点跑到背景页面 */
const onDialogKeydown = (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    cancelEdit();
    return;
  }
  if (event.key !== 'Tab') return;
  const dialog = dialogRef.value;
  if (!dialog) return;
  const items = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR));
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !dialog.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last) {
    event.preventDefault();
    first.focus();
  }
};

const resetForm = () => {
  form.post_slug = props.comment.postSlug || '';
  form.author = props.comment.author || '';
  form.email = props.comment.email || '';
  form.content_text = props.comment.contentText || '';
  form.url = props.comment.url || '';
};

const startEdit = () => {
  resetForm();
  editing.value = true;
};

const cancelEdit = () => {
  if (editing.value) {
    editing.value = false;
    resetForm();
  } else {
    emit('close');
  }
};

const saveEdit = () => {
  const payload = { id: props.comment.id };
  if (form.author !== (props.comment.author || '')) payload.author = form.author;
  if (form.email !== (props.comment.email || '')) payload.email = form.email;
  if (form.content_text !== (props.comment.contentText || '')) payload.content_text = form.content_text;
  if (form.url !== (props.comment.url || '')) payload.url = form.url;
  if (form.post_slug !== (props.comment.postSlug || '')) payload.post_slug = form.post_slug;

  if (Object.keys(payload).length <= 1) {
    editing.value = false;
    return;
  }

  emit('edit', payload);
  editing.value = false;
};

const submitReply = () => {
  const content = replyContent.value.trim();
  if (!content) return;
  emit('reply', {
    parentId: props.comment.id,
    postSlug: props.comment.postSlug || '',
    content,
  });
  replyContent.value = '';
};

const formatDate = (str) => {
  if (!str) return t('pages.commentDetailModal.unknown');
  return new Date(str).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const approveOrRestoreLabel = computed(() => (
  props.comment.status === 'deleted'
    ? t('pages.commentDetailModal.restoreComment')
    : t('pages.commentDetailModal.approveComment')
));

const statusStyle = (status) => {
  const map = {
    approved: 'bg-green-100 text-green-700',
    pending: 'bg-amber-100 text-amber-700',
    deleted: 'bg-red-100 text-red-700'
  };
  return map[status] || 'bg-gray-100 text-gray-700';
}

/**
 * 渲染前校验作者链接的协议：仅放行 http/https/mailto（含相对路径）。
 * 历史数据里的 javascript: 链接若被点击会在后台源执行脚本并窃取 token。
 */
const safeCommentUrl = computed(() => {
  const value = props.comment?.url;
  if (!value || typeof value !== 'string') return '';
  try {
    const url = new URL(value, window.location.origin);
    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:') {
      return value;
    }
    return '';
  } catch {
    return '';
  }
});
</script>
