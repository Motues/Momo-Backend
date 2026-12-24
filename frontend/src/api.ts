import { mount, unmount } from 'svelte';
import Comments from './comment/Comments.svelte';
import type {
  MomoCountOptions,
  MomoErrorDetail,
  MomoInitOptions,
  MomoInstance,
  MomoSubmitSuccessDetail,
  MomoUpdateOptions,
} from './types';

/** 当前容器上已挂载的实例：同一容器重复 init 时先清理旧实例，避免重复挂载 */
const instances = new WeakMap<Element, MomoInstance>();

function resolveTarget(el: unknown): Element | null {
  if (typeof el === 'string') {
    const target = document.querySelector(el);
    if (!target) {
      console.error(`Target element ${el} not found.`);
      return null;
    }
    return target;
  }
  if (el && typeof el === 'object' && (el as Node).nodeType === 1) {
    return el as Element;
  }
  console.error(`Target element ${String(el)} not found.`);
  return null;
}

function dispatchHostEvent(target: Element, name: string, detail: any): void {
  try {
    if (typeof target.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      target.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }
  } catch (e) {
    console.warn('[momo-comment] failed to dispatch event:', name, e);
  }
}

function safeCallback<T>(fn: ((detail: T) => void) | undefined, detail: T): void {
  if (typeof fn !== 'function') return;
  try {
    fn(detail);
  } catch (e) {
    console.warn('[momo-comment] callback failed:', e);
  }
}

/**
 * 查询文章已通过审核的评论数：GET /api/comments/count?post_slug=<slug>
 *
 * - apiUrl / postSlug 缺失或不是非空字符串时 reject；
 * - HTTP 非 200 或响应里 data.count 不是数字时 reject。
 */
export async function getCommentCount(options: MomoCountOptions): Promise<number> {
  const apiUrl = options?.apiUrl;
  const postSlug = options?.postSlug;
  if (typeof apiUrl !== 'string' || apiUrl.trim() === '') {
    throw new Error('getCommentCount: apiUrl is required and must be a non-empty string');
  }
  if (typeof postSlug !== 'string' || postSlug.trim() === '') {
    throw new Error('getCommentCount: postSlug is required and must be a non-empty string');
  }

  const res = await fetch(
    `${apiUrl}/api/comments/count?post_slug=${encodeURIComponent(postSlug)}`
  );
  const status = typeof res?.status === 'number' ? res.status : undefined;
  if (!res || res.ok === false || (status !== undefined && status !== 200)) {
    throw new Error(
      `getCommentCount: request failed${status !== undefined ? ` (HTTP ${status})` : ''}`
    );
  }
  const payload = await res.json().catch(() => null);
  const count = payload?.data?.count;
  if (typeof count !== 'number' || !Number.isFinite(count)) {
    throw new Error('getCommentCount: response data.count is not a number');
  }
  return count;
}

/**
 * 在指定容器挂载评论组件。
 *
 * - `el` 可以是 CSS 选择器，也可以是已存在的 DOM 元素；
 * - 同一容器重复调用会先卸载旧实例，不会重复挂载；
 * - 返回实例：`update({ slugId, title })` / `destroy()`；
 * - 同时支持回调（`onReady` / `onSubmitSuccess` / `onError`）与容器上的
 *   DOM 自定义事件（`momo:ready` / `momo:submit-success` / `momo:error` / `momo:destroy`）。
 */
export function init(options: MomoInitOptions): MomoInstance | undefined {
  if (!options || typeof options !== 'object') {
    console.error('Target element undefined not found.');
    return undefined;
  }

  const target = resolveTarget(options.el);
  if (!target) return undefined;

  // 同一容器已有实例：先清理，避免重复挂载/重复请求
  const previous = instances.get(target);
  if (previous) {
    try {
      previous.destroy();
    } catch (e) {
      console.warn('[momo-comment] failed to destroy previous instance:', e);
    }
  }

  let destroyed = false;
  let instance: MomoInstance | null = null;
  let currentSlug = options.slugId;
  let currentTitle = options.title || document.title;
  const controller: { updateView?: (next: MomoUpdateOptions) => void | Promise<void> } = {};

  const component: any = mount(Comments, {
    target,
    props: {
      apiUrl: options.apiUrl,
      postSlug: currentSlug,
      language: options.lang || 'zh-cn',
      postTitle: currentTitle,
      reveal: options.reveal !== false,
      press: options.press !== false,
      notifyOption: options.notify ?? 'native',
      hooks: options.hooks ?? null,
      controller,
      onReady: (detail: any) => {
        if (destroyed) return;
        const info = { ...detail, instance, el: target };
        safeCallback(options.onReady, info);
        dispatchHostEvent(target, 'momo:ready', info);
      },
      onSubmitSuccess: (detail: MomoSubmitSuccessDetail) => {
        if (destroyed) return;
        const info = { ...detail, instance, el: target, slugId: currentSlug };
        safeCallback(options.onSubmitSuccess, info);
        dispatchHostEvent(target, 'momo:submit-success', info);
      },
      onError: (detail: MomoErrorDetail) => {
        if (destroyed) return;
        const info = { ...detail, instance, el: target, slugId: currentSlug };
        safeCallback(options.onError, info);
        dispatchHostEvent(target, 'momo:error', info);
      },
    },
  });

  const instanceObj: MomoInstance = {
    get el() {
      return target;
    },
    update(next: MomoUpdateOptions = {}) {
      if (destroyed) return instanceObj;
      const payload: MomoUpdateOptions = {};
      if (typeof next?.slugId === 'string') payload.slugId = next.slugId;
      if (typeof next?.title === 'string') payload.title = next.title;
      if (payload.slugId !== undefined) currentSlug = payload.slugId;
      if (payload.title !== undefined) currentTitle = payload.title;
      try {
        if (typeof controller.updateView === 'function') {
          void controller.updateView(payload);
        } else if (typeof component?.updateView === 'function') {
          void component.updateView(payload);
        }
      } catch (e) {
        console.warn('[momo-comment] update failed:', e);
      }
      return instanceObj;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (instances.get(target) === instanceObj) instances.delete(target);
      try {
        unmount(component);
      } catch (e) {
        console.warn('[momo-comment] failed to unmount component:', e);
      }
      dispatchHostEvent(target, 'momo:destroy', { el: target });
    },
  };
  instance = instanceObj;
  instances.set(target, instanceObj);
  return instanceObj;
}

const momo: {
  init: typeof init;
  getCommentCount: typeof getCommentCount;
  defineElement?: (tagName?: string) => void;
} = { init, getCommentCount };

export default momo;
