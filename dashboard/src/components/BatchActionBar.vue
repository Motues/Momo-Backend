<template>
  <div class="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5"
    data-test="batch-action-bar">
    <span class="text-sm font-medium text-blue-700">
      {{ t('shell.batch.selectedPrefix') }} <strong data-test="batch-count">{{ count }}</strong> {{ t('shell.batch.selectedSuffix') }}
    </span>
    <button type="button" data-test="batch-clear" @click="$emit('clear')"
      class="text-xs text-blue-600 hover:underline">
      {{ t('shell.batch.clear') }}
    </button>

    <div class="ml-auto flex flex-wrap items-center gap-2">
      <span v-if="loading" class="text-xs text-blue-600">{{ t('shell.batch.processing') }}</span>
      <button type="button" data-test="batch-approve" :disabled="loading" @click="$emit('apply', 'approved')"
        class="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-600 hover:bg-emerald-600 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
        <i class="fa-solid fa-check mr-1"></i>{{ t('shell.batch.approve') }}
      </button>
      <button type="button" data-test="batch-pending" :disabled="loading" @click="$emit('apply', 'pending')"
        class="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-600 hover:bg-amber-600 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
        <i class="fa-solid fa-rotate-left mr-1"></i>{{ t('shell.batch.pending') }}
      </button>
      <button type="button" data-test="batch-delete" :disabled="loading" @click="$emit('apply', 'deleted')"
        class="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-600 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
        <i class="fa-solid fa-trash-can mr-1"></i>{{ t('shell.batch.delete') }}
      </button>
      <button type="button" data-test="batch-export-csv" :disabled="loading" @click="$emit('export', 'csv')"
        class="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
        <i class="fa-solid fa-file-csv mr-1"></i>{{ t('shell.batch.exportCsv') }}
      </button>
      <button type="button" data-test="batch-export-json" :disabled="loading" @click="$emit('export', 'json')"
        class="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
        <i class="fa-solid fa-file-code mr-1"></i>{{ t('shell.batch.exportJson') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { t } from '../i18n';

defineProps({
  count: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
});

defineEmits(['clear', 'apply', 'export']);
</script>
