// ESM 入口：与 IIFE 的 src/main.ts 共用同一实现与样式
import './main';
import momo, { init, getCommentCount } from './api';
import { defineMomoElement } from './web-component';

export { init, getCommentCount, defineMomoElement };
export default momo;
export type {
  CommentHooks,
  MomoCountOptions,
  MomoErrorDetail,
  MomoInitOptions,
  MomoInstance,
  MomoSubmitSuccessDetail,
  MomoUpdateOptions,
} from './types';
export type { NotifyHandler, NotifyKind, NotifyOption } from './utils/notify';
export { notify, showToast, clearToasts, confirmNotify } from './utils/notify';
