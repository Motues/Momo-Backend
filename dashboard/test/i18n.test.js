import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  t,
  locale,
  setLocale,
  initLocale,
  resetLocaleForTests,
  normalizeLocale,
  LOCALE_STORAGE_KEY,
  LOCALE_CHANGE_EVENT,
  DEFAULT_LOCALE,
  AVAILABLE_LOCALES,
  dictionaryFor,
  localeLabel,
  nextLocale,
  getLocale,
} from '../src/i18n/index.js';
import {
  SETTINGS_CATALOG,
  SETTINGS_PAGES,
  searchSettings,
  settingsPageTitle,
} from '../src/utils/settingsCatalog.js';
import { ADMIN_EMAIL_INVALID } from '../src/utils/emails.js';
import { EMOJI_SOURCE_INVALID } from '../src/utils/emoji.js';
import { API_URL_REQUIREMENT } from '../src/utils/apiUrl.js';
import { LINK_UNKNOWN_TITLE } from '../src/utils/userLink.js';

beforeEach(() => {
  localStorage.clear();
  resetLocaleForTests();
});

afterEach(() => {
  localStorage.clear();
  resetLocaleForTests();
});

describe('dashboard i18n 基础设施', () => {
  it('默认 locale 为 zh-CN，AVAILABLE_LOCALES 提供中文与 English', () => {
    expect(DEFAULT_LOCALE).toBe('zh-CN');
    expect(locale.value).toBe('zh-CN');
    expect(AVAILABLE_LOCALES).toEqual([
      { value: 'zh-CN', label: '简体中文' },
      { value: 'en-US', label: 'English' },
    ]);
    expect(localeLabel('en')).toBe('English');
    expect(localeLabel('zh_CN')).toBe('简体中文');
    expect(nextLocale('zh-CN')).toBe('en-US');
    expect(nextLocale('en-US')).toBe('zh-CN');
  });

  it('normalizeLocale 归一化中英文写法，未知值回退 zh-CN', () => {
    expect(normalizeLocale('zh_CN')).toBe('zh-CN');
    expect(normalizeLocale('zh')).toBe('zh-CN');
    expect(normalizeLocale('zh-Hans')).toBe('zh-CN');
    expect(normalizeLocale('en-US')).toBe('en-US');
    expect(normalizeLocale('en')).toBe('en-US');
    expect(normalizeLocale('en_US')).toBe('en-US');
    expect(normalizeLocale('EN-gb')).toBe('en-US');
    expect(normalizeLocale('fr-FR')).toBe('zh-CN');
    expect(normalizeLocale('')).toBe('zh-CN');
    expect(normalizeLocale(null)).toBe('zh-CN');
  });

  it('字典存在且支持 {param} 插值', () => {
    expect(t('common.appName')).toBe('Momo');
    expect(t('common.greeting', { name: '世界' })).toBe('你好，世界');
    expect(t('nonexistent.key')).toBe('nonexistent.key');

    setLocale('en-US');
    expect(t('common.greeting', { name: 'World' })).toBe('Hello, World');
    expect(t('common.password.tooShort', { min: 8 })).toBe('Password must be at least 8 characters');
    expect(t('settings.basic.emails.description', { max: 10 })).toContain('up to 10');
  });

  it('en-US 缺失键回退 zh-CN，彻底缺失回退 key', () => {
    setLocale('en-US');
    const en = dictionaryFor('en-US');
    const original = en['common.greeting'];
    try {
      delete en['common.greeting'];
      expect(t('common.greeting', { name: '世界' })).toBe('你好，世界');
    } finally {
      en['common.greeting'] = original;
    }
    expect(t('common.greeting', { name: 'World' })).toBe('Hello, World');
    expect(t('nonexistent.key')).toBe('nonexistent.key');
  });

  it('en-US 覆盖 zh-CN 的全部键并保留 {param} 占位符', () => {
    const zh = dictionaryFor('zh-CN');
    const en = dictionaryFor('en-US');
    const zhKeys = Object.keys(zh).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(zhKeys);
    const placeholders = (value) => [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const key of zhKeys) {
      expect(typeof en[key], key).toBe('string');
      expect(en[key].trim(), key).not.toBe('');
      expect(placeholders(en[key]), key).toEqual(placeholders(zh[key]));
    }
  });

  it('setLocale 持久化、更新 html lang 并广播事件', () => {
    const events = [];
    const listener = (event) => events.push(event.detail);
    window.addEventListener(LOCALE_CHANGE_EVENT, listener);
    try {
      expect(setLocale('en_US')).toBe('en-US');
      expect(locale.value).toBe('en-US');
      expect(getLocale()).toBe('en-US');
      expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en-US');
      expect(document.documentElement.lang).toBe('en-US');
      expect(events.at(-1)).toEqual({ locale: 'en-US' });
    } finally {
      window.removeEventListener(LOCALE_CHANGE_EVENT, listener);
    }
  });

  it('initLocale 从 localStorage 恢复，非法值回退默认语言', () => {
    setLocale('en-US');
    resetLocaleForTests();
    expect(locale.value).toBe('zh-CN');
    expect(initLocale()).toBe('en-US');
    expect(locale.value).toBe('en-US');
    expect(document.documentElement.lang).toBe('en-US');

    localStorage.setItem(LOCALE_STORAGE_KEY, 'xx-YY');
    expect(initLocale()).toBe('zh-CN');
    expect(locale.value).toBe('zh-CN');
  });

  it('en-US 下设置搜索目录标题与关键词可解析且搜索可用', () => {
    setLocale('en-US');
    expect(settingsPageTitle('/settings/basic')).toBe('Basic settings');
    expect(settingsPageTitle('/settings/unknown')).toBe('System settings');
    for (const page of SETTINGS_PAGES) {
      expect(page.title, page.route).toBeTruthy();
      expect(page.title, page.route).not.toMatch(/[\u4e00-\u9fff]/);
    }
    for (const entry of SETTINGS_CATALOG) {
      expect(entry.title, entry.id).toBeTruthy();
      expect(entry.title, entry.id).not.toMatch(/[\u4e00-\u9fff]/);
      expect(entry.keywords.length, entry.id).toBeGreaterThan(0);
      for (const keyword of entry.keywords) {
        expect(keyword, `${entry.id} keyword`).toBeTruthy();
        expect(keyword, `${entry.id} keyword`).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
    expect(searchSettings('SMTP').map((entry) => entry.id)).toContain('setting-smtp');
    expect(searchSettings('blacklist').map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['setting-ip-blacklist', 'setting-email-blacklist']),
    );
    expect(searchSettings('login lifetime').map((entry) => entry.id)).toContain('setting-account-login');
    expect(searchSettings('sorting').map((entry) => entry.id)).toContain('setting-sort');
    expect(searchSettings('comment_sort_options').map((entry) => entry.id)).toContain('setting-sort');
  });
});

describe('dashboard i18n 运行时切换校验文案', () => {
  it('模块级校验文案随 setLocale 切换，不在 import 时固化', () => {
    expect(ADMIN_EMAIL_INVALID()).toBe('请输入合法的邮箱地址');
    expect(EMOJI_SOURCE_INVALID()).toBe('请输入合法的 http/https 地址');
    expect(API_URL_REQUIREMENT()).toContain('同源');
    expect(LINK_UNKNOWN_TITLE()).toContain('升级');

    setLocale('en-US', { persist: false });
    expect(ADMIN_EMAIL_INVALID()).toBe('Please enter a valid email address');
    expect(EMOJI_SOURCE_INVALID()).toBe('Please enter a valid http/https URL');
    expect(API_URL_REQUIREMENT()).toContain('https');
    expect(LINK_UNKNOWN_TITLE()).toContain('upgrade');

    setLocale('zh-CN', { persist: false });
    expect(ADMIN_EMAIL_INVALID()).toBe('请输入合法的邮箱地址');
  });
});
