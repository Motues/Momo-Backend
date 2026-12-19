import { AfterViewInit, Component, ElementRef, Input, OnDestroy, ViewChild } from '@angular/core';

type MomoInstance = { destroy?: () => void };

declare global {
  interface Window {
    momo?: { init: (options: Record<string, unknown>) => MomoInstance };
  }
}

const SCRIPT_ID = 'momo-comment-script';
const SCRIPT_SRC = 'https://cdn.jsdelivr.net/npm/@motues/momo-comment@1.8.6/dist/momo-comment.min.js';

@Component({
  selector: 'momo-comments',
  standalone: true,
  template: `
    <section class="momo-comments-section" [attr.data-post-slug]="slugId">
      <div #container></div>
    </section>
  `,
})
export class MomoCommentsComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) apiUrl!: string;
  @Input({ required: true }) slugId!: string;
  @Input() title = '';
  @Input() lang = 'zh-cn';

  @ViewChild('container', { static: true }) containerRef!: ElementRef<HTMLDivElement>;

  private instance: MomoInstance | null = null;
  private cancelled = false;

  ngAfterViewInit(): void {
    this.loadScript()
      .then(() => {
        if (this.cancelled || !window.momo) return;
        const container = this.containerRef.nativeElement;
        container.innerHTML = '';
        this.instance = window.momo.init({
          el: container,
          apiUrl: this.apiUrl,
          slugId: this.slugId,
          title: this.title,
          lang: this.lang,
        });
      })
      .catch((error) => console.error(error));
  }

  ngOnDestroy(): void {
    this.cancelled = true;
    this.instance?.destroy?.();
    this.instance = null;
    if (this.containerRef?.nativeElement) this.containerRef.nativeElement.innerHTML = '';
  }

  private loadScript(): Promise<void> {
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
}
