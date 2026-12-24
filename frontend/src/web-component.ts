import { init } from './api';
import type { MomoInstance } from './types';

const OBSERVED_ATTRIBUTES = ['api-url', 'slug-id', 'lang', 'title', 'reveal', 'press', 'notify'];

function parseBoolean(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  return value !== 'false' && value !== '0';
}

/**
 * <momo-comments api-url="..." slug-id="..." lang="zh-cn" title="..." reveal="true" press="true" notify="native">
 *
 * 轻型 Web Component 封装：内部复用同一套 init/实例生命周期，属性变化会更新或重挂载。
 * 需要在浏览器中调用 `defineMomoElement()`（ESM 入口会自动注册一次）。
 */
class MomoCommentsElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return OBSERVED_ATTRIBUTES;
  }

  private _instance: MomoInstance | undefined;
  private _remounting = false;

  connectedCallback(): void {
    this._mount();
  }

  disconnectedCallback(): void {
    this._destroy();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || this._remounting) return;
    if (!this.isConnected) return;
    if ((name === 'slug-id' || name === 'title') && this._instance) {
      const options: { slugId?: string; title?: string } = {};
      if (name === 'slug-id') options.slugId = newValue ?? '';
      if (name === 'title') options.title = newValue ?? '';
      this._instance.update(options);
      return;
    }
    this._remount();
  }

  private _options() {
    const apiUrl = this.getAttribute('api-url') || '';
    const slugId = this.getAttribute('slug-id') || '';
    return {
      el: this,
      apiUrl,
      slugId,
      lang: this.getAttribute('lang') || undefined,
      title: this.getAttribute('title') || undefined,
      reveal: parseBoolean(this.getAttribute('reveal')),
      press: parseBoolean(this.getAttribute('press')),
      notify: (this.getAttribute('notify') as 'native' | 'toast' | null) || 'native',
      onReady: (detail: any) => this._emit('ready', detail),
      onSubmitSuccess: (detail: any) => this._emit('submit-success', detail),
      onError: (detail: any) => this._emit('error', detail),
    };
  }

  private _emit(name: string, detail: any): void {
    this.dispatchEvent(new CustomEvent(`momo-${name}`, { detail }));
  }

  private _mount(): void {
    if (!this.isConnected) return;
    const options = this._options();
    if (!options.apiUrl || !options.slugId) return;
    this._instance = init(options as any);
  }

  private _destroy(): void {
    try {
      this._instance?.destroy();
    } finally {
      this._instance = undefined;
    }
  }

  private _remount(): void {
    this._remounting = true;
    try {
      this._destroy();
      this._mount();
    } finally {
      this._remounting = false;
    }
  }
}

/** 注册 <momo-comments>（默认）或自定义标签名；重复调用安全 */
export function defineMomoElement(tagName: string = 'momo-comments'): void {
  if (typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') return;
  if (customElements.get(tagName)) return;
  customElements.define(tagName, MomoCommentsElement);
}

export { MomoCommentsElement };
