'use client';

import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    momo?: { init: (options: Record<string, unknown>) => unknown };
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

export default function MomoComments({ apiUrl, slugId, title = '', lang = 'zh-cn' }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const init = () => {
      if (cancelled || !window.momo || !containerRef.current) return;
      containerRef.current.innerHTML = '';
      window.momo.init({ el: containerRef.current, apiUrl, slugId, title, lang });
    };
    const existing = document.getElementById(SCRIPT_ID);
    if (existing && window.momo) {
      init();
    } else if (existing) {
      existing.addEventListener('load', init, { once: true });
    } else {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = init;
      document.head.appendChild(script);
    }
    return () => {
      cancelled = true;
    };
  }, [apiUrl, slugId, title, lang]);

  return (
    <section className="momo-comments-section" data-post-slug={slugId}>
      <div ref={containerRef} />
    </section>
  );
}
