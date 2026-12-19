import { describe, it, expect, beforeEach } from 'vitest';
import {
  t,
  locale,
  setLocale,
  initLocale,
  resetLocaleForTests,
  normalizeLocale,
  LOCALE_STORAGE_KEY,
} from '../src/i18n/index.js';

beforeEach(() => {
  localStorage.clear();
  resetLocaleForTests();
});

describe('dashboard i18n 基础设施', () => {
  it('默认 locale 为 zh-CN', () => {
    expect(locale.value).toBe('zh-CN');
    expect(normalizeLocale('zh_CN')).toBe('zh-CN');
    expect(normalizeLocale('zh')).toBe('zh-CN');
    expect(normalizeLocale('en-US')).toBe('zh-CN');
  });

  it('字典存在且支持 {param} 插值', () => {
    expect(t('common.appName')).toBe('Momo');
    expect(t('common.greeting', { name: '世界' })).toBe('你好，世界');
    expect(t('nonexistent.key')).toBe('nonexistent.key');
  });

  it('setLocale 持久化并同步 html lang', () => {
    setLocale('zh-CN');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh-CN');
    expect(document.documentElement.lang).toBe('zh-CN');
    initLocale();
    expect(locale.value).toBe('zh-CN');
  });
});
