<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4" data-test="mail-preview-modal">
    <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" @click="$emit('close')"></div>

    <div
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mail-preview-title"
      tabindex="-1"
      class="relative bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[95dvh] sm:max-h-[90vh] flex flex-col border border-slate-200 overflow-hidden focus:outline-none"
      @keydown="onDialogKeydown"
    >
      <header class="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-100 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 shrink-0">
        <div class="min-w-0">
          <h3 id="mail-preview-title" class="text-sm md:text-base font-semibold text-slate-800 flex items-center gap-2">
            <i class="fa-solid fa-eye text-teal-500" aria-hidden="true"></i>
            {{ title }}
          </h3>
          <p class="mt-1 text-xs text-slate-500 truncate" :title="preview.subject" data-test="mail-preview-subject">
            {{ t('pages.mailPreview.subject', { subject: preview.subject }) }}
          </p>
        </div>

        <div class="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <div class="flex rounded-md border border-slate-200 overflow-hidden" role="group" :aria-label="t('pages.mailPreview.widthAria')">
            <button v-for="option in widthOptions" :key="option.value" type="button"
              class="px-2.5 py-1 text-xs transition-colors"
              :class="width === option.value
                ? 'bg-teal-50 text-teal-600 font-medium'
                : 'text-slate-500 hover:bg-slate-50'"
              :aria-pressed="width === option.value"
              :data-test="`mail-preview-width-${option.value}`"
              @click="width = option.value">
              <i :class="[option.icon, 'me-1']"></i>{{ option.label }}
            </button>
          </div>
          <button type="button" @click="$emit('close')" :title="t('pages.mailPreview.closeTitle')" :aria-label="t('pages.mailPreview.closeAria')" data-test="mail-preview-close"
            class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <i class="fa-solid fa-xmark text-base" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <div class="flex-1 overflow-auto bg-slate-100 p-3 sm:p-4 flex justify-center">
        <!--
          sandbox=""（不放行任何能力）：模板是管理员自己写的 HTML，预览也不能执行脚本 /
          提交表单 / 读取同源数据；样式与图片照常显示。
        -->
        <iframe :srcdoc="preview.html" :style="{ width: frameWidth }" sandbox="" referrerpolicy="no-referrer"
          class="mail-preview-frame max-w-full h-[60vh] min-h-[320px] bg-white rounded border border-slate-200 shadow-sm"
          :title="t('pages.mailPreview.frameTitle', { title })" data-test="mail-preview-frame"></iframe>
      </div>

      <footer class="px-4 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/60 shrink-0">
        <p class="text-[11px] leading-relaxed text-slate-500" data-test="mail-preview-hint">
          <span v-if="preview.isDefault" class="text-teal-600 font-medium">{{ t('pages.mailPreview.defaultTemplateHint') }}</span>
          <span v-else>{{ t('pages.mailPreview.currentTemplateHint') }}</span>
          {{ t('pages.mailPreview.demoNoteBefore') }}<code class="bg-white px-1 rounded border border-slate-200">:name:</code>{{ t('pages.mailPreview.demoNoteAfter') }}
        </p>
      </footer>
    </div>
  </div>
</template>

<script setup>
/**
 * 邮件模板预览弹窗。
 *
 * 纯前端渲染（见 `utils/mailTemplates.js`）：把当前模板 + 演示数据拼成 HTML，
 * 用 `sandbox=""` 的 iframe 展示，避免模板里的脚本/表单在管理面板里执行。
 */
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue';
import { t } from '../i18n';
import { buildMailPreview } from '../utils/mailTemplates';

const props = defineProps({
  kind: { type: String, required: true },
  title: { type: String, default: () => t('pages.mailPreview.defaultTitle') },
  /** 面板里当前的模板文本；空串时预览默认模板 */
  template: { type: String, default: '' },
  /** 站点名称，只用于邮件主题预览 */
  siteName: { type: String, default: '' },
});

const emit = defineEmits(['close']);

const width = ref('desktop');
const dialogRef = ref(null);
const widthOptions = computed(() => [
  { value: 'desktop', label: t('pages.mailPreview.desktop'), icon: 'fa-solid fa-desktop' },
  { value: 'mobile', label: t('pages.mailPreview.mobile'), icon: 'fa-solid fa-mobile-screen' },
]);

/** 邮件正文都是 600px 左右；桌面按 640、手机按 375，窄屏时自动收窄 */
const frameWidth = computed(() => (width.value === 'mobile' ? '375px' : '640px'));

const preview = computed(() => buildMailPreview({
  kind: props.kind,
  template: props.template,
  siteName: props.siteName,
}));

const onKeydown = (event) => {
  if (event.key === 'Escape') emit('close');
};

const FOCUSABLE_SELECTOR = [
  'input:not([disabled])',
  'button:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const onDialogKeydown = (event) => {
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

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  nextTick(() => dialogRef.value?.focus?.());
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>
