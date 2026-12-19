import { Bindings } from '../../bindings';
import { getSetting } from '../settings/settings';
import { pickBoundOrigin } from '../security/origin';
import {
  CAP_INSTANCE_URL_KEY,
  CAP_SECRET_KEY,
  CAP_SITE_KEY,
  CAP_WIDGET_URL_KEY,
  normalizeVerifyBaseUrl,
  normalizeVerifyProvider,
  normalizeVerifyProviderKey,
  type VerifyProvider,
} from './verifySettings';

/** 第三方人机验证（Turnstile / hCaptcha）服务端站点校验。 */

export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const HCAPTCHA_SITEVERIFY_URL = 'https://api.hcaptcha.com/siteverify';
export const TURNSTILE_ACTION = 'momo_comment';
export const DEFAULT_CAP_WIDGET_URL = 'https://cdn.jsdelivr.net/npm/cap-widget@0.1.69';
const PROVIDER_TIMEOUT_MS = 5000;

export type ProviderFailureReason =
  | 'provider unavailable'
  | 'provider verification failed'
  | 'provider hostname mismatch';

export type ProviderVerifyResult = { ok: true } | { ok: false; reason: ProviderFailureReason };

type ProviderFetch = (input: string, init?: RequestInit) => Promise<Response>;

let providerFetchOverride: ProviderFetch | null = null;

/** 测试注入点：置 null 恢复使用全局 fetch。生产代码不要调用。 */
export function setVerifyProviderFetchForTest(fn: ProviderFetch | null): void {
  providerFetchOverride = fn;
}

export interface ProviderConfig {
  provider: VerifyProvider;
  siteKey: string;
  secretKey: string;
  ready: boolean;
  /** Cap 实例根地址（无尾斜杠），仅 cap 模式使用 */
  instanceUrl: string;
  /** Cap 验证组件脚本地址；空串表示使用 DEFAULT_CAP_WIDGET_URL */
  widgetUrl: string;
}

/** 拼接 Cap 站点 API 端点：<实例>/<site-key>/ */
export function getCapApiEndpoint(instanceUrl: string, siteKey: string): string {
  const base = String(instanceUrl ?? '').replace(/\/+$/, '');
  if (!base) return '';
  return `${base}/${encodeURIComponent(siteKey)}/`;
}

/** 读取当前生效的人机验证 provider 与第三方配置（secret 只在服务端使用，绝不外泄）。 */
export async function getProviderConfig(env: Bindings): Promise<ProviderConfig> {
  const provider = normalizeVerifyProvider(await getSetting(env, 'comment_verify_provider'));
  if (provider === 'turnstile') {
    const siteKey = String((await getSetting(env, 'comment_verify_turnstile_site_key')) ?? '').trim();
    const secretKey = String((await getSetting(env, 'comment_verify_turnstile_secret_key')) ?? '').trim();
    return { provider, siteKey, secretKey, ready: siteKey !== '' && secretKey !== '', instanceUrl: '', widgetUrl: '' };
  }
  if (provider === 'hcaptcha') {
    const siteKey = String((await getSetting(env, 'comment_verify_hcaptcha_site_key')) ?? '').trim();
    const secretKey = String((await getSetting(env, 'comment_verify_hcaptcha_secret_key')) ?? '').trim();
    return { provider, siteKey, secretKey, ready: siteKey !== '' && secretKey !== '', instanceUrl: '', widgetUrl: '' };
  }
  if (provider === 'cap') {
    const instanceUrl = normalizeVerifyBaseUrl(await getSetting(env, CAP_INSTANCE_URL_KEY));
    const siteKey = normalizeVerifyProviderKey(await getSetting(env, CAP_SITE_KEY));
    const secretKey = normalizeVerifyProviderKey(await getSetting(env, CAP_SECRET_KEY));
    const widgetUrl = normalizeVerifyProviderKey(await getSetting(env, CAP_WIDGET_URL_KEY));
    return {
      provider,
      siteKey,
      secretKey,
      ready: instanceUrl !== '' && siteKey !== '' && secretKey !== '',
      instanceUrl,
      widgetUrl,
    };
  }
  return { provider: 'pow', siteKey: '', secretKey: '', ready: true, instanceUrl: '', widgetUrl: '' };
}

/** 按现有 Origin → Referer → post_url 口径取期望来源主机（小写、忽略端口）。 */
export function getExpectedProviderHost(params: {
  origin?: unknown;
  referer?: unknown;
  postUrl?: unknown;
}): string {
  const parsed = pickBoundOrigin({
    origin: params.origin,
    referer: params.referer,
    postUrl: params.postUrl,
  });
  return parsed?.host ?? '';
}

/** 调用 Turnstile / hCaptcha / Cap 的 siteverify；任何网络/协议异常都 fail-closed 为 unavailable。 */
export async function verifyProviderToken(input: {
  provider: 'turnstile' | 'hcaptcha' | 'cap';
  token: string;
  siteKey: string;
  secretKey: string;
  remoteIp: string;
  expectedHost: string;
  capInstanceUrl?: string;
}): Promise<ProviderVerifyResult> {
  const isTurnstile = input.provider === 'turnstile';
  const isCap = input.provider === 'cap';
  const url = isCap
    ? `${String(input.capInstanceUrl ?? '').replace(/\/+$/, '')}/${encodeURIComponent(input.siteKey)}/siteverify`
    : isTurnstile
      ? TURNSTILE_SITEVERIFY_URL
      : HCAPTCHA_SITEVERIFY_URL;
  let body: string;
  let contentType: string;
  if (isCap) {
    body = JSON.stringify({ secret: input.secretKey, response: input.token });
    contentType = 'application/json';
  } else {
    const form = new URLSearchParams();
    form.set('secret', input.secretKey);
    form.set('response', input.token);
    if (input.remoteIp) form.set('remoteip', input.remoteIp);
    if (isTurnstile) {
      form.set('action', TURNSTILE_ACTION);
    } else {
      form.set('sitekey', input.siteKey);
    }
    body = form.toString();
    contentType = 'application/x-www-form-urlencoded';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  const fetcher: ProviderFetch = providerFetchOverride ?? fetch;
  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
      signal: controller.signal,
    });
  } catch {
    return { ok: false, reason: 'provider unavailable' };
  } finally {
    clearTimeout(timer);
  }

  if (!response || !response.ok) {
    return { ok: false, reason: 'provider unavailable' };
  }

  let payload: any;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, reason: 'provider unavailable' };
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, reason: 'provider unavailable' };
  }
  if (payload.success !== true) {
    return { ok: false, reason: 'provider verification failed' };
  }
  if (isTurnstile && typeof payload.action === 'string' && payload.action !== '' && payload.action !== TURNSTILE_ACTION) {
    return { ok: false, reason: 'provider verification failed' };
  }
  if (!isCap && typeof payload.hostname === 'string' && payload.hostname.trim() !== '' && input.expectedHost !== '') {
    if (payload.hostname.trim().toLowerCase() !== input.expectedHost.trim().toLowerCase()) {
      return { ok: false, reason: 'provider hostname mismatch' };
    }
  }
  return { ok: true };
}
