import { ref } from 'vue';

import common from './locales/zh-CN/common.js';
import shell from './locales/zh-CN/shell.js';
import pages from './locales/zh-CN/pages.js';
import settings from './locales/zh-CN/settings.js';
import settingsAdvanced from './locales/zh-CN/settingsAdvanced.js';
import guides from './locales/zh-CN/guides.js';

export const DEFAULT_LOCALE = 'zh-CN';
export const LOCALE_STORAGE_KEY = 'momo_dashboard_locale';
export const LOCALE_CHANGE_EVENT = 'momo-locale-change';

export const AVAILABLE_LOCALES = [
  { value: 'zh-CN', label: '简体中文' },
];

const dictionaries = {
  'zh-CN': {
    ...common,
    ...shell,
    ...pages,
    ...settings,
    ...settingsAdvanced,
    ...guides,
  },
};

export const locale = ref(DEFAULT_LOCALE);

/** 把 zh / zh-cn / zh_CN / ZH-CN 等写法归一化为受支持的 locale，非法值回退 zh-CN */
export const normalizeLocale = (value) => {
  const raw = String(value ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (raw === 'zh' || raw === 'zh-cn' || raw.startsWith('zh-')) return 'zh-CN';
  return DEFAULT_LOCALE;
};

const lookup = (dict, key) => {
  if (!dict || !key) return undefined;
  if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
  // 兼容嵌套字典写法：a.b.c
  return String(key).split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), dict);
};

/**
 * 取文案；支持 {name} 插值。
 * 找不到当前语言时回退到 zh-CN，再找不到时返回 key 本身，便于开发期发现漏键。
 */
export function t(key, params) {
  const current = locale.value || DEFAULT_LOCALE;
  const value = lookup(dictionaries[current], key) ?? lookup(dictionaries[DEFAULT_LOCALE], key);
  if (typeof value !== 'string') return String(key ?? '');
  if (!params || typeof params !== 'object') return value;
  return value.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
}

export const resetLocaleForTests = () => {
  locale.value = DEFAULT_LOCALE;
  if (typeof document !== 'undefined') document.documentElement.lang = DEFAULT_LOCALE;
};

export const setLocale = (value, options = {}) => {
  const next = normalizeLocale(value);
  locale.value = next;
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  if (options.persist !== false && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // 忽略隐私模式下的存储失败
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOCALE_CHANGE_EVENT, { detail: { locale: next } }));
  }
  return next;
};

export const initLocale = () => {
  let stored = '';
  if (typeof localStorage !== 'undefined') {
    try {
      stored = localStorage.getItem(LOCALE_STORAGE_KEY) || '';
    } catch {
      stored = '';
    }
  }
  return setLocale(stored || DEFAULT_LOCALE, { persist: false });
};

export const getLocale = () => locale.value;
export const dictionaryFor = (value) => dictionaries[normalizeLocale(value)] || dictionaries[DEFAULT_LOCALE];
