/**
 * 管理面板主题（浅色 / 深色 / 跟随系统）。
 *
 * 设计口径：
 *  - 偏好存 localStorage 的 `momo_dashboard_theme`，取值只有 `light` | `dark` | `system`；
 *  - 有效主题写在 `<html data-theme="light|dark">` 上，深色样式由 style.css 的
 *    「深色模式：调色板覆盖」区段统一接管（不修改各视图里的浅色工具类名）；
 *  - `system` 时监听 `prefers-color-scheme`，仅当偏好仍是 system 才跟随；
 *  - index.html 里有一段等价的极简内联脚本，在首帧渲染前先落 data-theme，避免闪白；
 *    本模块负责运行期切换与监听，initTheme() 幂等。
 */

import { t } from '../i18n';

export const THEME_STORAGE_KEY = 'momo_dashboard_theme';

export const THEME_PREFERENCES = ['light', 'dark', 'system'];

/** 三种偏好的中文名称与循环顺序：light → dark → system → light */
export const THEME_LABELS = {
  get light() { return t('shell.theme.light'); },
  get dark() { return t('shell.theme.dark'); },
  get system() { return t('shell.theme.system'); },
};

/** 返回下一个主题偏好（非法值按 system 处理后再循环） */
export const getNextThemePreference = (preference) => {
  const current = THEME_PREFERENCES.includes(preference) ? preference : 'system';
  return THEME_PREFERENCES[(THEME_PREFERENCES.indexOf(current) + 1) % THEME_PREFERENCES.length];
};

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** 读取用户偏好；非法值/不可用时回落 system */
export const getThemePreference = () => {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return THEME_PREFERENCES.includes(stored) ? stored : 'system';
  } catch {
    // 隐私模式等场景 localStorage 可能抛错：按默认 system 处理
    return 'system';
  }
};

/** 当前系统是否偏好深色（没有 matchMedia 的环境按浅色处理） */
export const prefersDarkScheme = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return Boolean(window.matchMedia(DARK_QUERY).matches);
  } catch {
    return false;
  }
};

/** 把偏好换算成实际生效的主题 */
export const resolveTheme = (preference) => {
  if (preference === 'light' || preference === 'dark') return preference;
  return prefersDarkScheme() ? 'dark' : 'light';
};

/** 把有效主题写到 documentElement.dataset.theme，返回实际主题 */
export const applyTheme = (preference) => {
  const resolved = resolveTheme(preference);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = resolved;
  }
  // 广播给需要同步 UI 的组件（如 AdminLayout 的月亮/太阳图标）：
  // system 模式下系统主题变化时 data-theme 会被本模块改写，按钮图标要跟着变。
  const normalizedPreference = THEME_PREFERENCES.includes(preference) ? preference : 'system';
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('momo-theme-change', { detail: { theme: resolved, preference: normalizedPreference } }));
    }
  } catch {
    // 事件派发失败不影响主题本身
  }
  return resolved;
};

/** 写入偏好并立即应用；非法偏好归一化为 system */
export const setThemePreference = (preference) => {
  const normalized = THEME_PREFERENCES.includes(preference) ? preference : 'system';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // 存不了就只在本次会话生效
  }
  applyTheme(normalized);
  return normalized;
};

/** 当前页面实际生效的主题（以 data-theme 为准，未设置时按偏好现算） */
export const getResolvedTheme = () => {
  if (typeof document !== 'undefined' && document.documentElement?.dataset?.theme) {
    return document.documentElement.dataset.theme;
  }
  return resolveTheme(getThemePreference());
};

let mediaQueryList = null;
let mediaListener = null;
let initialized = false;

/**
 * 初始化主题：应用偏好，并在 system 模式下跟随系统变化。
 * 幂等：重复调用不会重复绑定事件监听。
 */
export const initTheme = () => {
  const preference = getThemePreference();
  applyTheme(preference);
  if (initialized) return preference;
  initialized = true;

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      mediaQueryList = window.matchMedia(DARK_QUERY);
      mediaListener = () => {
        // 只有用户选择「跟随系统」时才响应系统切换
        if (getThemePreference() === 'system') applyTheme('system');
      };
      if (typeof mediaQueryList.addEventListener === 'function') {
        mediaQueryList.addEventListener('change', mediaListener);
      } else if (typeof mediaQueryList.addListener === 'function') {
        // 兼容旧版 Safari / 旧 happy-dom
        mediaQueryList.addListener(mediaListener);
      }
    } catch {
      // 没有 matchMedia 的环境忽略监听，静态主题仍然可用
    }
  }
  return preference;
};

/** 仅供测试：解绑监听并复位初始化标记（生产代码不要调用） */
export const resetThemeForTests = () => {
  if (mediaQueryList && mediaListener) {
    if (typeof mediaQueryList.removeEventListener === 'function') {
      mediaQueryList.removeEventListener('change', mediaListener);
    } else if (typeof mediaQueryList.removeListener === 'function') {
      mediaQueryList.removeListener(mediaListener);
    }
  }
  mediaQueryList = null;
  mediaListener = null;
  initialized = false;
};

export default {
  THEME_STORAGE_KEY,
  getThemePreference,
  resolveTheme,
  applyTheme,
  setThemePreference,
  getResolvedTheme,
  initTheme,
  THEME_LABELS,
  getNextThemePreference,
};
