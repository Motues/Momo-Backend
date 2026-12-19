<script lang="ts">
  import { onMount } from 'svelte';

  export let apiUrl: string;
  export let slugId: string;
  export let title = '';
  export let lang = 'zh-cn';

  type MomoInstance = { destroy?: () => void };

  const SCRIPT_ID = 'momo-comment-script';
  const SCRIPT_SRC = 'https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.0/dist/momo-comment.min.js';

  let container: HTMLDivElement;
  let instance: MomoInstance | null = null;
  let cancelled = false;

  function loadScript(): Promise<void> {
    if ((window as any).momo) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Failed to load momo-comment script')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load momo-comment script'));
      document.head.appendChild(script);
    });
  }

  onMount(() => {
    loadScript()
      .then(() => {
        if (cancelled || !container || !(window as any).momo) return;
        container.innerHTML = '';
        instance = (window as any).momo.init({ el: container, apiUrl, slugId, title, lang });
      })
      .catch((error) => console.error(error));

    return () => {
      cancelled = true;
      instance?.destroy?.();
      instance = null;
    };
  });
</script>

<section class="momo-comments-section" data-post-slug={slugId}>
  <div bind:this={container}></div>
</section>
