<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
    <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" @click="cancel"></div>

    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="migrate-post-title"
      data-test="migrate-post-dialog"
      class="relative bg-white rounded-lg shadow-xl w-full max-w-lg border border-slate-200 focus:outline-none"
    >
      <div class="border-b border-slate-100 px-4 sm:px-5 py-3 sm:py-4 flex items-center justify-between">
        <h3 id="migrate-post-title" class="text-sm md:text-base font-semibold text-slate-800 flex items-center tracking-tight">
          <i class="fa-solid fa-right-left mr-2 text-slate-400" aria-hidden="true"></i>
          {{ t('pages.dashboard.migratePostTitle') }}
        </h3>
        <button type="button" :aria-label="t('pages.dashboard.migrateClose')" :title="t('pages.dashboard.migrateClose')"
          :disabled="loading" data-test="migrate-close" @click="cancel"
          class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-400 transition-colors disabled:opacity-50">
          <i class="fa-solid fa-xmark text-base" aria-hidden="true"></i>
        </button>
      </div>

      <form class="p-4 sm:p-5 space-y-4" @submit.prevent="submit">
        <p class="text-xs text-slate-500 leading-relaxed">{{ t('pages.dashboard.migratePostDesc') }}</p>

        <label class="block space-y-1">
          <span class="text-xs font-medium text-slate-600">{{ t('pages.dashboard.fromSlug') }}</span>
          <input v-model="fromSlug" type="text" autocomplete="off" data-test="migrate-from-slug"
            :placeholder="t('pages.dashboard.fromSlugPlaceholder')"
            :aria-label="t('pages.dashboard.fromSlug')"
            :disabled="loading"
            class="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-60" />
        </label>

        <label class="block space-y-1">
          <span class="text-xs font-medium text-slate-600">{{ t('pages.dashboard.toSlug') }}</span>
          <input v-model="toSlug" type="text" autocomplete="off" data-test="migrate-to-slug"
            :placeholder="t('pages.dashboard.toSlugPlaceholder')"
            :aria-label="t('pages.dashboard.toSlug')"
            :disabled="loading"
            class="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-60" />
        </label>

        <p v-if="error" data-test="migrate-error" class="text-xs text-red-600">{{ error }}</p>

        <div class="flex justify-end gap-2 pt-2">
          <button type="button" data-test="migrate-cancel" :disabled="loading" @click="cancel"
            class="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50">
            {{ t('pages.dashboard.migrateCancel') }}
          </button>
          <button type="submit" data-test="migrate-submit" :disabled="loading"
            class="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50">
            {{ loading ? t('pages.dashboard.migrating') : t('pages.dashboard.migrateConfirm') }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { t } from '../i18n';

const props = defineProps({
  visible: { type: Boolean, default: false },
  initialFromSlug: { type: String, default: '' },
  loading: { type: Boolean, default: false },
});
const emit = defineEmits(['close', 'submit']);

const fromSlug = ref('');
const toSlug = ref('');
const error = ref('');

watch(() => props.visible, (visible) => {
  if (visible) {
    fromSlug.value = props.initialFromSlug || '';
    toSlug.value = '';
    error.value = '';
  }
}, { immediate: true });

watch(() => props.initialFromSlug, (value) => {
  if (props.visible && !fromSlug.value) fromSlug.value = value || '';
});

const cancel = () => {
  if (props.loading) return;
  emit('close');
};

const submit = () => {
  const from = fromSlug.value.trim();
  const to = toSlug.value.trim();
  if (!from || !to) {
    error.value = t('pages.dashboard.migrateRequired');
    return;
  }
  if (from === to) {
    error.value = t('pages.dashboard.migrateSame');
    return;
  }
  error.value = '';
  emit('submit', { from_slug: from, post_slug: to });
};
</script>
