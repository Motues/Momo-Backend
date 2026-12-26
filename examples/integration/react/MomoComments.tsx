import { useEffect, useRef } from 'react';

type MomoInstance = { destroy?: () => void };

declare global {
  interface Window {
    momo?: { init: (options: Record<string, unknown>) => MomoInstance };
  }
}

type Props = {
  apiUrl: string;
  slugId: string;
  title?: string;
  lang?: string;
};

const SCRIPT_ID = 'momo-comment-script';
const SCRIPT_SRC = 'https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.9.1/dist/momo-comment.min.js';

function loadScript(): Promise<void> {
  if (window.momo) return Promise.resolve();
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

export default function MomoComments({ apiUrl, slugId, title = '', lang = 'zh-cn' }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let instance: MomoInstance | null = null;

    loadScript()
      .then(() => {
        if (cancelled || !window.momo || !containerRef.current) return;
        containerRef.current.innerHTML = '';
        instance = window.momo.init({ el: containerRef.current, apiUrl, slugId, title, lang });
      })
      .catch((error) => console.error(error));

    return () => {
      cancelled = true;
      instance?.destroy?.();
      instance = null;
      if (containerRef.current) containerRef.current.innerHTML = '';
    };
  }, [apiUrl, slugId, title, lang]);

  return (
    <section className="momo-comments-section" data-post-slug={slugId}>
      <div ref={containerRef} />
    </section>
  );
}
