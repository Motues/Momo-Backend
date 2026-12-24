import type { NotifyOption } from './utils/notify';

/** 宿主可传入的少量渲染钩子（均为可选，不传时行为与历史版本完全一致） */
export interface CommentHooks {
  /** 在正文 HTML 进入 DOMPurify 之前改写/替换：返回值仍会被 DOMPurify 清洗 */
  content?: (comment: any, contentHtml: string) => string;
  /** 自定义头像地址；返回空值/非字符串时回落到评论自带的 avatar */
  avatar?: (comment: any, defaultAvatar: string) => string;
  /** 追加到单条评论根节点的额外 class（便于宿主做主题/业务标记） */
  className?: (comment: any, depth: number) => string;
}

export interface MomoInitOptions {
  /** CSS 选择器或已存在的 DOM 元素 */
  el: string | Element;
  apiUrl: string;
  slugId: string;
  lang?: string;
  title?: string;
  reveal?: boolean;
  /** 按压反馈样式，默认 true；关闭后只禁用组件内 :active 按压反馈，hover 保留 */
  press?: boolean;
  /** 提示方式，默认 'native'（alert） */
  notify?: NotifyOption;
  /** 少量渲染钩子 */
  hooks?: CommentHooks | null;
  /** 首次加载（成功或失败）后触发一次 */
  onReady?: (detail: { instance: MomoInstance | null; el: Element; slugId: string; title: string }) => void;
  /** 主表单或回复提交成功后触发 */
  onSubmitSuccess?: (detail: MomoSubmitSuccessDetail) => void;
  /** 加载、提交、点赞等失败时触发 */
  onError?: (detail: MomoErrorDetail) => void;
}

export interface MomoSubmitSuccessDetail {
  parentId: number | null;
  isReply: boolean;
  message: string;
  code?: unknown;
  data: any;
  comment: any;
}

export interface MomoErrorDetail {
  type: 'load' | 'submit' | 'like';
  message: string;
  status?: number;
  code?: unknown;
  reason?: string;
  error?: unknown;
}

export interface MomoUpdateOptions {
  slugId?: string;
  title?: string;
}

export interface MomoCountOptions {
  apiUrl: string;
  postSlug: string;
}

export interface MomoInstance {
  /** 当前挂载目标元素 */
  readonly el: Element;
  /** 切换文章 slug / 标题；slug 变化会自动重置分页并重新加载 */
  update(options: MomoUpdateOptions): MomoInstance;
  /** 卸载组件并清理重复挂载（可重复调用） */
  destroy(): void;
}
