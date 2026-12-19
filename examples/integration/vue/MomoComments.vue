<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({
  apiUrl: { type: String, required: true },
  slugId: { type: String, required: true },
  title: { type: String, default: '' },
  lang: { type: String, default: 'zh-cn' },
});

const SCRIPT_ID = 'momo-comment-script';
const SCRIPT_SRC = 'https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.0/dist/momo-comment.min.js';

const container = ref(null);
let instance = null;
let mounted = false;
let cancelled = false;

const loadScript = () => {
  if (window.momo) return Promise.resolve();
  const existing = document.getElementById(SCRIPT_ID);
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load momo-comment script')), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load momo-comment script'));
    document.head.appendChild(script);
  });
};

const init = () => {
  if (!window.momo || !container.value) return;
  instance?.destroy?.();
  container.value.innerHTML = '';
  instance = window.momo.init({
    el: container.value,
    apiUrl: props.apiUrl,
    slugId: props.slugId,
    title: props.title,
    lang: props.lang,
  });
};

onMounted(async () => {
  mounted = true;
  try {
    await loadScript();
    if (!cancelled && mounted) init();
  } catch (error) {
    console.error(error);
  }
});

watch(
  () => [props.apiUrl, props.slugId, props.title, props.lang],
  () => { if (mounted && window.momo) init(); },
);

onBeforeUnmount(() => {
  mounted = false;
  cancelled = true;
  instance?.destroy?.();
  instance = null;
});
</script>

<template>
  <section class="momo-comments-section" :data-post-slug="slugId">
    <div ref="container"></div>
  </section>
</template>
