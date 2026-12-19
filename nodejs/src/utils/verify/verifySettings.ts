/**
 * API 地址（`verify_base_url`）与邮箱验证开关（`email_verify_enabled`）的写入口径。
 *
 * 口径的唯一事实来源是 `doc/api/admin-settings.md`：API 地址属于站点基本信息，三端（Node / Go / Worker）
 * 必须逐条一致：
 *   - 空串允许（表示未配置）；
 *   - 非空必须是 `http(s)://` 开头的绝对地址，不能带 query / hash / 用户名密码；
 *   - 写入时去首尾空格与末尾 `/`。
 *
 * 依赖关系（改这里时同步改 Go / Worker）：
 *   - `email_verify_enabled = "true"` 需要 API 地址非空；
 *   - `link_sync_enabled = "true"` 需要 API 地址非空；
 *   - `link_dormant_notice_enabled = "true"` 需要 API 地址非空。
 * 后两者**不再依赖** `email_verify_enabled`（见 doc/link_security.md）。
 */

import {
  LINK_DORMANT_NOTICE_ENABLED_KEY,
  LINK_SYNC_ENABLED_KEY,
  normalizeLinkSwitch,
} from "../comment/linkSecurity";

export const VERIFY_BASE_URL_KEY = "verify_base_url";
export const EMAIL_VERIFY_ENABLED_KEY = "email_verify_enabled";
export const MAX_VERIFY_BASE_URL_LENGTH = 500;

// 可选第三方人机验证（Turnstile / hCaptcha）设置键
export const VERIFY_PROVIDER_KEY = "comment_verify_provider";
export const VERIFY_ENABLED_KEY = "comment_verify_enabled";
export const TURNSTILE_SITE_KEY = "comment_verify_turnstile_site_key";
export const TURNSTILE_SECRET_KEY = "comment_verify_turnstile_secret_key";
export const HCAPTCHA_SITE_KEY = "comment_verify_hcaptcha_site_key";
export const HCAPTCHA_SECRET_KEY = "comment_verify_hcaptcha_secret_key";
export const CAP_INSTANCE_URL_KEY = "comment_verify_cap_instance_url";
export const CAP_SITE_KEY = "comment_verify_cap_site_key";
export const CAP_SECRET_KEY = "comment_verify_cap_secret_key";
export const CAP_WIDGET_URL_KEY = "comment_verify_cap_widget_url";
export const VERIFY_PROVIDER_SITE_KEYS = [TURNSTILE_SITE_KEY, HCAPTCHA_SITE_KEY, CAP_SITE_KEY] as const;
export const VERIFY_PROVIDER_SECRET_KEYS = [TURNSTILE_SECRET_KEY, HCAPTCHA_SECRET_KEY, CAP_SECRET_KEY] as const;
export const VERIFY_PROVIDER_SETTING_KEYS = [
  VERIFY_ENABLED_KEY,
  VERIFY_PROVIDER_KEY,
  CAP_INSTANCE_URL_KEY,
  CAP_WIDGET_URL_KEY,
  ...VERIFY_PROVIDER_SITE_KEYS,
  ...VERIFY_PROVIDER_SECRET_KEYS,
] as const;

export type VerifyProvider = "pow" | "turnstile" | "hcaptcha" | "cap";

/** 三端逐字一致的错误文案 */
export const VERIFY_SETTINGS_ERRORS = {
  baseUrl: `${VERIFY_BASE_URL_KEY} 必须是 http(s) 开头的完整地址`,
  baseUrlTooLong: `${VERIFY_BASE_URL_KEY} 不能超过 ${MAX_VERIFY_BASE_URL_LENGTH} 个字符`,
  emailVerifyEnabled: `${EMAIL_VERIFY_ENABLED_KEY} 只能是 true 或 false`,
  emailVerifyNeedsBaseUrl: "邮箱验证开启时必须填写 API 地址",
  linkSyncNeedsBaseUrl: "历史链接同步开启时必须填写 API 地址",
  dormantNoticeNeedsBaseUrl: "休眠提醒邮件开启时必须填写 API 地址",
  verifyProvider: `${VERIFY_PROVIDER_KEY} 只能是 pow、turnstile、hcaptcha 或 cap`,
  turnstileNeedsKeys: "Turnstile 验证开启时必须填写 Site Key 和 Secret Key",
  hcaptchaNeedsKeys: "hCaptcha 验证开启时必须填写 Site Key 和 Secret Key",
  capNeedsConfig: "Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key",
  capInstanceUrl: `${CAP_INSTANCE_URL_KEY} 必须是 http(s) 开头的完整地址`,
  capInstanceUrlTooLong: `${CAP_INSTANCE_URL_KEY} 不能超过 ${MAX_VERIFY_BASE_URL_LENGTH} 个字符`,
  capWidgetUrl: `${CAP_WIDGET_URL_KEY} 必须是 http(s) 开头的完整地址`,
  capWidgetUrlTooLong: `${CAP_WIDGET_URL_KEY} 不能超过 ${MAX_VERIFY_BASE_URL_LENGTH} 个字符`,
};

/** 写入前的归一化：去首尾空格、去末尾 `/`；空串保持空串。 */
export function normalizeVerifyBaseUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  return raw === "" ? "" : raw.replace(/\/+$/, "");
}

/** 写入校验：空串允许；否则必须是合法的 http(s) 绝对地址。 */
export function validateVerifyBaseUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (raw === "") return null;
  if (raw.length > MAX_VERIFY_BASE_URL_LENGTH) return VERIFY_SETTINGS_ERRORS.baseUrlTooLong;
  if (!/^https?:\/\//i.test(raw)) return VERIFY_SETTINGS_ERRORS.baseUrl;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return VERIFY_SETTINGS_ERRORS.baseUrl;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return VERIFY_SETTINGS_ERRORS.baseUrl;
  }
  if (!parsed.hostname) return VERIFY_SETTINGS_ERRORS.baseUrl;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return VERIFY_SETTINGS_ERRORS.baseUrl;
  }
  return null;
}

function validateHttpUrl(
  value: unknown,
  invalidMessage: string,
  tooLongMessage: string,
  allowQuery: boolean
): string | null {
  const raw = String(value ?? "").trim();
  if (raw === "") return null;
  if (raw.length > MAX_VERIFY_BASE_URL_LENGTH) return tooLongMessage;
  if (!/^https?:\/\//i.test(raw)) return invalidMessage;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return invalidMessage;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return invalidMessage;
  if (!parsed.hostname) return invalidMessage;
  if (parsed.username || parsed.password) return invalidMessage;
  if (parsed.hash) return invalidMessage;
  if (!allowQuery && parsed.search) return invalidMessage;
  return null;
}

/** Cap 实例地址（根地址，不带 site key）：允许空串；格式同 API 地址。 */
export function validateCapInstanceUrl(value: unknown): string | null {
  return validateHttpUrl(
    value,
    VERIFY_SETTINGS_ERRORS.capInstanceUrl,
    VERIFY_SETTINGS_ERRORS.capInstanceUrlTooLong,
    false
  );
}

/** Cap 验证组件脚本地址：可选，非空须为 http(s) 绝对地址。 */
export function validateCapWidgetUrl(value: unknown): string | null {
  return validateHttpUrl(
    value,
    VERIFY_SETTINGS_ERRORS.capWidgetUrl,
    VERIFY_SETTINGS_ERRORS.capWidgetUrlTooLong,
    true
  );
}

/** 开关归一化：只保留 true / false，其余（含空串）按空串处理。 */
export function normalizeEmailVerifyEnabled(value: unknown): string {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "true" || normalized === "false") return normalized;
  return "";
}

/** 开关写入校验：只接受 "" / "true" / "false"（忽略大小写与两侧空格）。 */
export function validateEmailVerifyEnabled(value: unknown): string | null {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "" || normalized === "true" || normalized === "false") return null;
  return VERIFY_SETTINGS_ERRORS.emailVerifyEnabled;
}

/**
 * 交叉校验：请求体优先、否则回落到库中现值，判断「开启某个依赖 API 地址的功能时，
 * API 地址是否为空」。
 *
 * 注意：只要请求体里带了 `verify_base_url`（即使是空串），就以请求体为准 —— 这样
 * 「清空 API 地址」会立刻被依赖功能拦住，而不是等下一次保存才发现。
 */
export function validateApiUrlDependents(
  body: Record<string, unknown>,
  stored: Record<string, string>
): string | null {
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
  const pick = (key: string) => (has(key) ? body[key] : stored[key]);

  const baseUrl = normalizeVerifyBaseUrl(pick(VERIFY_BASE_URL_KEY));
  if (baseUrl !== "") return null;

  if (normalizeEmailVerifyEnabled(pick(EMAIL_VERIFY_ENABLED_KEY)) === "true") {
    return VERIFY_SETTINGS_ERRORS.emailVerifyNeedsBaseUrl;
  }
  if (normalizeLinkSwitch(pick(LINK_SYNC_ENABLED_KEY)) === "true") {
    return VERIFY_SETTINGS_ERRORS.linkSyncNeedsBaseUrl;
  }
  if (normalizeLinkSwitch(pick(LINK_DORMANT_NOTICE_ENABLED_KEY)) === "true") {
    return VERIFY_SETTINGS_ERRORS.dormantNoticeNeedsBaseUrl;
  }
  return null;
}

/** 请求体是否涉及 API 地址依赖链（用于避免无意义的全量设置查询/交叉校验）。 */
export function hasApiUrlDependencyKey(body: Record<string, unknown>): boolean {
  return (
    Object.prototype.hasOwnProperty.call(body, VERIFY_BASE_URL_KEY) ||
    Object.prototype.hasOwnProperty.call(body, EMAIL_VERIFY_ENABLED_KEY) ||
    Object.prototype.hasOwnProperty.call(body, LINK_SYNC_ENABLED_KEY) ||
    Object.prototype.hasOwnProperty.call(body, LINK_DORMANT_NOTICE_ENABLED_KEY)
  );
}

/** 第三方验证 provider 归一化：空串或未知值按 pow（读取路径的 fail-safe 默认）。 */
export function normalizeVerifyProvider(value: unknown): VerifyProvider {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "turnstile" || normalized === "hcaptcha" || normalized === "cap") return normalized;
  return "pow";
}

/** provider 写入校验：接受空串（归一为 pow）、pow、turnstile、hcaptcha、cap。 */
export function validateVerifyProvider(value: unknown): string | null {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "" || normalized === "pow" || normalized === "turnstile" || normalized === "hcaptcha" || normalized === "cap") {
    return null;
  }
  return VERIFY_SETTINGS_ERRORS.verifyProvider;
}

/** site key / secret key 写入归一化：仅去两侧空白。 */
export function normalizeVerifyProviderKey(value: unknown): string {
  return String(value ?? "").trim();
}

/** 请求体是否涉及第三方验证设置及其依赖链。 */
export function hasVerifyProviderDependencyKey(body: Record<string, unknown>): boolean {
  return VERIFY_PROVIDER_SETTING_KEYS.some((key) =>
    Object.prototype.hasOwnProperty.call(body, key)
  );
}

/**
 * 交叉校验：生效的 comment_verify_enabled === "true" 且 provider 为 turnstile / hcaptcha 时，
 * 对应站点的 site key 与 secret key 均不得为空。
 *
 * 请求体优先、否则回落到库中现值；secret 在请求体里为空串表示「不修改」，
 * 因此有效 secret 必须回落到库中已有值，不能把空串当成「已配置」。
 */
export function validateVerifyProviderDependents(
  body: Record<string, unknown>,
  stored: Record<string, string>
): string | null {
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
  const pick = (key: string) => (has(key) ? body[key] : stored[key]);
  const pickSecret = (key: string) => {
    if (has(key)) {
      const fromBody = normalizeVerifyProviderKey(body[key]);
      if (fromBody !== "") return fromBody;
    }
    return normalizeVerifyProviderKey(stored[key]);
  };

  const enabled = String(pick(VERIFY_ENABLED_KEY) ?? "").trim().toLowerCase() === "true";
  if (!enabled) return null;

  const provider = normalizeVerifyProvider(pick(VERIFY_PROVIDER_KEY));
  if (provider === "turnstile") {
    if (
      normalizeVerifyProviderKey(pick(TURNSTILE_SITE_KEY)) === "" ||
      pickSecret(TURNSTILE_SECRET_KEY) === ""
    ) {
      return VERIFY_SETTINGS_ERRORS.turnstileNeedsKeys;
    }
  } else if (provider === "hcaptcha") {
    if (
      normalizeVerifyProviderKey(pick(HCAPTCHA_SITE_KEY)) === "" ||
      pickSecret(HCAPTCHA_SECRET_KEY) === ""
    ) {
      return VERIFY_SETTINGS_ERRORS.hcaptchaNeedsKeys;
    }
  } else if (provider === "cap") {
    if (
      normalizeVerifyBaseUrl(pick(CAP_INSTANCE_URL_KEY)) === "" ||
      normalizeVerifyProviderKey(pick(CAP_SITE_KEY)) === "" ||
      pickSecret(CAP_SECRET_KEY) === ""
    ) {
      return VERIFY_SETTINGS_ERRORS.capNeedsConfig;
    }
  }
  return null;
}
