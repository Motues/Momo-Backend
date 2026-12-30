import type { Context } from "hono";
import { getAllSettings, getSetting, setSetting } from "../../utils/settings/settings";
import {
  AVATAR_CUSTOM_URL_KEY,
  AVATAR_ENABLED_KEY,
  AVATAR_SOURCE_KEY,
  normalizeAvatarCustomUrl,
  normalizeAvatarEnabled,
  normalizeAvatarSource,
  validateAvatarSettings,
} from "../../utils/comment/avatar";
import { sendTestEmail } from "../../utils/mail/email";
import { checkKey, extractToken, isValidIpBlacklistJson } from "../../utils/security/security";
import { validateSpamSettings } from "../../utils/comment/spam";
import {
  normalizeEmojiCdnUrls,
  normalizeEmojiEnabled,
  validateEmojiCdnUrl,
  validateEmojiCdnUrls,
  validateEmojiEnabled,
} from "../../utils/settings/emoji";
import {
  getAdminEmailList,
  normalizeAdminEmails,
  normalizeEmail,
  parseAdminEmails,
  resolveNotifyEmail,
  validateAdminEmails,
  validateNotifyEmail,
} from "../../utils/settings/adminEmails";
import {
  LINK_SWITCH_KEYS,
  normalizeLinkSwitch,
  resolveDormantDays,
  validateDormantDays,
  validateLinkSwitch,
} from "../../utils/comment/linkSecurity";
import { applyTrustProxySetting, hasTrustProxyEnvOverride } from "../../utils/security/ip";
import { validateMailLogRetentionDays, resolveMailLogRetentionDays } from "../../utils/mail/mailLog";
import {
  NOTIFICATION_SETTINGS,
  normalizeNotificationSetting,
  sendWebhookTest,
  validateNotificationSettings,
} from "../../utils/mail/notificationConfig";
import {
  WEBHOOK_LOG_RETENTION_KEY,
  resolveWebhookLogRetentionDays,
  validateWebhookLogRetentionDays,
} from "../../utils/mail/webhookLog";
import {
  RATE_LIMIT_SETTINGS,
  normalizeRateLimitSetting,
  validateRateLimitSettings,
} from "../../utils/security/rateLimitConfig";
import {
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  COMMENT_LIKES_ENABLED_KEY,
  COMMENT_SORT_OPTIONS_KEY,
  COMMENT_SORT_ORDER_KEY,
  COMMENT_SORT_SWITCHABLE_KEY,
  COMMENT_PIN_ENABLED_KEY,
  COMMENT_FEATURED_ENABLED_KEY,
  BLOGGER_LIKE_ENABLED_KEY,
  normalizeCommentFeatureSetting,
  validateCommentFeatureSettings,
} from "../../utils/comment/commentFeatures";
import {
  COMMENT_CLOSE_AFTER_DAYS_KEY,
  resolveCommentCloseAfterDays,
  validateCommentCloseAfterDays,
} from "../../utils/comment/commentClose";
import {
  CAP_INSTANCE_URL_KEY,
  CAP_SECRET_KEY,
  CAP_SITE_KEY,
  CAP_WIDGET_URL_KEY,
  HCAPTCHA_SECRET_KEY,
  HCAPTCHA_SITE_KEY,
  EMAIL_VERIFY_ENABLED_KEY,
  TURNSTILE_SECRET_KEY,
  TURNSTILE_SITE_KEY,
  VERIFY_BASE_URL_KEY,
  VERIFY_PROVIDER_KEY,
  hasApiUrlDependencyKey,
  hasVerifyProviderDependencyKey,
  normalizeEmailVerifyEnabled,
  normalizeVerifyBaseUrl,
  normalizeVerifyProvider,
  normalizeVerifyProviderKey,
  validateApiUrlDependents,
  validateCapInstanceUrl,
  validateCapWidgetUrl,
  validateEmailVerifyEnabled,
  validateVerifyProvider,
  validateVerifyProviderDependents,
  validateVerifyBaseUrl,
} from "../../utils/verify/verifySettings";
import LogService from "../../utils/core/log";

// 敏感字段：读取时始终置空。comment_verify_secret 由系统自动生成，不对外开放读写
const SENSITIVE_KEYS = [
  "admin_password",
  "email_password",
  "admin_comment_key",
  "comment_verify_secret",
  TURNSTILE_SECRET_KEY,
  HCAPTCHA_SECRET_KEY,
  CAP_SECRET_KEY,
];

// 可配置的字段白名单
const ALLOWED_SETTINGS = [
  "site_name", "admin_email", "admin_emails", "notify_email", "admin_name",
  "smtp_host", "smtp_port", "email_user", "email_password", "email_secure",
  "allow_origin", "email_enabled",
  "reply_template", "notification_template",
  "comment_auto_approve",
  // 审核自动化（垃圾规则）：与 comment_auto_approve 合并为一个开关
  "comment_spam_keywords",
  "comment_spam_max_links",
  "comment_spam_min_length",
  "comment_spam_duplicate_window",
  "ip_blacklist",
  "email_blacklist",
  "blogger_badge_enabled",
  "blogger_badge_text",
  "placeholder_name",
  "placeholder_email",
  "placeholder_content",
  "placeholder_url",
  "admin_comment_key",
  "admin_comment_key_enabled",
  "email_verify_enabled",
  "verify_base_url",
  // 外发邮件日志（面板「邮件管理」）的保留天数：0 = 永久保留
  "mail_log_retention_days",
  // Webhook 投递日志（面板「通知设置 → Webhook」）的保留天数：0 = 永久保留
  WEBHOOK_LOG_RETENTION_KEY,
  "comment_verify_enabled",
  "comment_verify_difficulty",
  "comment_verify_instr_enabled",
  "comment_verify_block_automated",
  "comment_verify_provider",
  "comment_verify_turnstile_site_key",
  "comment_verify_turnstile_secret_key",
  "comment_verify_hcaptcha_site_key",
  "comment_verify_hcaptcha_secret_key",
  "comment_verify_cap_instance_url",
  "comment_verify_cap_site_key",
  "comment_verify_cap_secret_key",
  "comment_verify_cap_widget_url",
  // 来源域名绑定：复用 allow_origin 白名单，白名单不可用时 fail-closed
  "comment_verify_domain_enabled",
  // 认证记录（无感验证落库）：保留天数与「是否记录签发事件」
  "comment_verify_retention_days",
  "comment_verify_log_challenge",
  "trust_proxy",
  // 表情：是否启用 + OwO 格式的表情来源（数组，见 doc/emoji.md）
  "emoji_enabled",
  "emoji_cdn_url",
  "emoji_cdn_urls",
  // 评论区头像来源：开关 + 预设 / 自定义 URL 模板（见 doc/avatar.md）
  "avatar_enabled",
  "avatar_source",
  "avatar_custom_url",
  // 链接安全审查：休眠链接 + 历史链接批量更新 + 休眠提醒邮件（见 doc/link_security.md）
  "link_security_enabled",
  "link_dormant_days",
  "link_sync_enabled",
  "link_dormant_notice_enabled",
  // 评论区功能（点赞 / 排序）与管理员登录有效期（口径见 utils/comment/commentFeatures.ts）
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  COMMENT_LIKES_ENABLED_KEY,
  COMMENT_SORT_ORDER_KEY,
  COMMENT_SORT_SWITCHABLE_KEY,
  COMMENT_SORT_OPTIONS_KEY,
  COMMENT_PIN_ENABLED_KEY,
  COMMENT_FEATURED_ENABLED_KEY,
  BLOGGER_LIKE_ENABLED_KEY,
  COMMENT_CLOSE_AFTER_DAYS_KEY,
  // 可配置的限流与登录保护策略
  ...RATE_LIMIT_SETTINGS,
  // 邮件事件通知开关与 Webhook
  ...NOTIFICATION_SETTINGS,
];

// 按模块分组的设置键
const SETTINGS_GROUPS: Record<string, string[]> = {
  basic: ["site_name", "admin_email", "admin_emails", "notify_email", "verify_base_url", "email_verify_enabled", "comment_auto_approve", "comment_spam_keywords", "comment_spam_max_links", "comment_spam_min_length", "comment_spam_duplicate_window", "blogger_badge_enabled", "blogger_badge_text", "placeholder_name", "placeholder_email", "placeholder_content", "placeholder_url", "comment_likes_enabled", "comment_sort_order", "comment_sort_switchable", "comment_sort_options", "comment_pin_enabled", "comment_featured_enabled", "blogger_like_enabled", COMMENT_CLOSE_AFTER_DAYS_KEY],
  email: ["smtp_host", "smtp_port", "email_user", "email_password", "email_secure", "email_enabled", "email_verify_enabled", "verify_base_url", "mail_log_retention_days", "reply_template", "notification_template", ...NOTIFICATION_SETTINGS, WEBHOOK_LOG_RETENTION_KEY],
  security: ["allow_origin", "admin_comment_key", "admin_comment_key_enabled", "ip_blacklist", "email_blacklist", "comment_verify_enabled", "comment_verify_difficulty", "comment_verify_instr_enabled", "comment_verify_block_automated", "comment_verify_provider", "comment_verify_turnstile_site_key", "comment_verify_turnstile_secret_key", "comment_verify_hcaptcha_site_key", "comment_verify_hcaptcha_secret_key", "comment_verify_cap_instance_url", "comment_verify_cap_site_key", "comment_verify_cap_secret_key", "comment_verify_cap_widget_url", "comment_verify_domain_enabled", "comment_verify_retention_days", "comment_verify_log_challenge", "trust_proxy", ...RATE_LIMIT_SETTINGS],
  account: ["admin_name", "admin_token_ttl_minutes"],
  // 表情设置：启用开关 + 表情来源列表（外加兼容用的单地址键）
  emoji: ["emoji_enabled", "emoji_cdn_urls", "emoji_cdn_url"],
  // 头像设置：开关 + 来源 + 自定义 URL 模板
  avatar: ["avatar_enabled", "avatar_source", "avatar_custom_url"],
  // 链接安全审查：休眠链接 + 历史链接批量更新 + 休眠提醒邮件
  link: ["link_security_enabled", "link_dormant_days", "link_sync_enabled", "link_dormant_notice_enabled"],
};

function checkAuth(c: Context): boolean {
  const authHeader = c.req.header("Authorization") || "";
  const key = extractToken(authHeader);
  if (!key || !checkKey(key)) {
    return false;
  }
  return true;
}

export async function getSettings(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  const all = await getAllSettings();
  const type = c.req.query("type");

  // 确定要返回的键列表
  // 必须用 hasOwnProperty 判断：`type in SETTINGS_GROUPS` 会命中 Object.prototype
  // 上的成员（toString / constructor / valueOf ...），使 keys 变成函数而非数组，
  // 下面的 for...of 随即抛 TypeError 并返回 500。
  let keys: string[];
  if (type && Object.prototype.hasOwnProperty.call(SETTINGS_GROUPS, type)) {
    keys = SETTINGS_GROUPS[type];
  } else {
    keys = ALLOWED_SETTINGS;
  }

  // 只返回白名单内的，且屏蔽敏感字段
  const filtered: Record<string, string> = {};
  for (const key of keys) {
    if (key in all) {
      filtered[key] = SENSITIVE_KEYS.includes(key) ? "" : all[key];
    }
  }
  // 始终返回 email_enabled 的默认值
  if (!("email_enabled" in filtered)) {
    filtered.email_enabled = "true";
  }
  // 告知前端该开关是否被环境变量强制指定（页面设置将不生效）
  if (keys.includes("trust_proxy") && hasTrustProxyEnvOverride()) {
    filtered.trust_proxy_override = "env";
  }

  return c.json({ code: 200, message: "Settings fetched", data: filtered });
}

export async function updateSettings(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  const body = await c.req.json() as Record<string, string>;
  if (!body || typeof body !== "object") {
    return c.json({ code: 400, message: "Invalid request body" }, 400);
  }

  for (const key of Object.keys(body)) {
    if (!ALLOWED_SETTINGS.includes(key)) {
      return c.json({ code: 400, message: `Setting "${key}" is not allowed` }, 400);
    }
  }

  // 黑名单格式校验：非法条目会让规则失效甚至误伤全部 IP，必须在入口拦下
  if ("ip_blacklist" in body && !isValidIpBlacklistJson(String(body.ip_blacklist ?? ""))) {
    return c.json(
      { code: 400, message: "ip_blacklist must be a JSON array of valid IP or CIDR strings" },
      400
    );
  }

  // 审核自动化规则同样必须在入口校验：一个非数字阈值或坏掉的关键词数组
  // 会让规则静默失效，甚至把全站评论都判为垃圾
  const spamError = validateSpamSettings(body);
  if (spamError) {
    return c.json({ code: 400, message: spamError }, 400);
  }

  // 表情配置同样必须在入口校验：脏值会在公开接口下发时才暴露，这里拦下把问题定位在「保存」这一步
  // （口径见 doc/emoji.md，三端一致）
  if ("emoji_enabled" in body) {
    const enabledError = validateEmojiEnabled(body.emoji_enabled);
    if (enabledError) {
      return c.json({ code: 400, message: enabledError }, 400);
    }
  }
  if ("emoji_cdn_url" in body) {
    const cdnError = validateEmojiCdnUrl(body.emoji_cdn_url);
    if (cdnError) {
      return c.json({ code: 400, message: cdnError }, 400);
    }
  }
  if ("emoji_cdn_urls" in body) {
    const cdnError = validateEmojiCdnUrls(body.emoji_cdn_urls);
    if (cdnError) {
      return c.json({ code: 400, message: cdnError }, 400);
    }
  }

  // 头像来源：开关取值 + 来源取值 + 模板协议/长度/占位符 + 「custom 必须有模板」跨键约束
  // （口径见 doc/avatar.md 第 6 节，三端错误文案一致）
  if (AVATAR_ENABLED_KEY in body || AVATAR_SOURCE_KEY in body || AVATAR_CUSTOM_URL_KEY in body) {
    const avatarError = validateAvatarSettings(
      {
        enabled: AVATAR_ENABLED_KEY in body ? body[AVATAR_ENABLED_KEY] : undefined,
        source: AVATAR_SOURCE_KEY in body ? body[AVATAR_SOURCE_KEY] : undefined,
        customUrl: AVATAR_CUSTOM_URL_KEY in body ? body[AVATAR_CUSTOM_URL_KEY] : undefined,
      },
      {
        source: await getSetting(AVATAR_SOURCE_KEY),
        customUrl: await getSetting(AVATAR_CUSTOM_URL_KEY),
      }
    );
    if (avatarError) {
      return c.json({ code: 400, message: avatarError }, 400);
    }
  }

  // 多管理员邮箱：列表严格校验；通知邮箱必须命中列表
  // （同一次请求里带了 admin_emails 就用新列表判定，否则用库里的当前列表）
  if ("admin_emails" in body) {
    const adminError = validateAdminEmails(body.admin_emails);
    if (adminError) {
      return c.json({ code: 400, message: adminError }, 400);
    }
  }
  if ("notify_email" in body) {
    const effectiveAdmins =
      "admin_emails" in body
        ? parseAdminEmails(normalizeAdminEmails(body.admin_emails))
        : await getAdminEmailList();
    const notifyError = validateNotifyEmail(body.notify_email, effectiveAdmins);
    if (notifyError) {
      return c.json({ code: 400, message: notifyError }, 400);
    }
  }

  // 链接安全审查：开关 fail-closed（含休眠提醒邮件开关）、天数 1–3650
  for (const key of LINK_SWITCH_KEYS) {
    if (key in body) {
      const linkError = validateLinkSwitch(body[key], key);
      if (linkError) {
        return c.json({ code: 400, message: linkError }, 400);
      }
    }
  }
  if ("link_dormant_days" in body) {
    const daysError = validateDormantDays(body.link_dormant_days);
    if (daysError) {
      return c.json({ code: 400, message: daysError }, 400);
    }
  }

  // 评论区功能设置：点赞 / 排序开关、默认排序、管理员登录有效期
  // （文案与归一化口径见 utils/comment/commentFeatures.ts，三端逐字一致）
  {
    const commentFeatureError = validateCommentFeatureSettings(body as Record<string, unknown>);
    if (commentFeatureError) {
      return c.json({ code: 400, message: commentFeatureError }, 400);
    }
  }
  // 评论自动关闭天数：0–3650 的整数（0 = 关闭）
  if (COMMENT_CLOSE_AFTER_DAYS_KEY in body) {
    const closeError = validateCommentCloseAfterDays(body[COMMENT_CLOSE_AFTER_DAYS_KEY]);
    if (closeError) {
      return c.json({ code: 400, message: closeError }, 400);
    }
  }

  // 可配置限流与登录保护策略（三端同一校验与错误文案）
  {
    const rateLimitError = validateRateLimitSettings(body as Record<string, unknown>);
    if (rateLimitError) {
      return c.json({ code: 400, message: rateLimitError }, 400);
    }
  }
  {
    const notificationError = validateNotificationSettings(body as Record<string, unknown>);
    if (notificationError) {
      return c.json({ code: 400, message: notificationError }, 400);
    }
  }

  // API 地址与邮箱验证开关：空串允许；非空 URL 必须是 http(s) 绝对地址。
  // 依赖功能（邮箱验证 / 历史链接同步 / 休眠提醒）开启时，API 地址不得为空。
  if (VERIFY_BASE_URL_KEY in body) {
    const baseUrlError = validateVerifyBaseUrl(body[VERIFY_BASE_URL_KEY]);
    if (baseUrlError) {
      return c.json({ code: 400, message: baseUrlError }, 400);
    }
  }
  if (EMAIL_VERIFY_ENABLED_KEY in body) {
    const verifyError = validateEmailVerifyEnabled(body[EMAIL_VERIFY_ENABLED_KEY]);
    if (verifyError) {
      return c.json({ code: 400, message: verifyError }, 400);
    }
  }
  if (hasApiUrlDependencyKey(body)) {
    const dependencyError = validateApiUrlDependents(body, await getAllSettings());
    if (dependencyError) {
      return c.json({ code: 400, message: dependencyError }, 400);
    }
  }

  // 第三方人机验证（Turnstile / hCaptcha）：provider 取值 + 开启时所需的 site/secret key
  if (VERIFY_PROVIDER_KEY in body) {
    const providerError = validateVerifyProvider(body[VERIFY_PROVIDER_KEY]);
    if (providerError) {
      return c.json({ code: 400, message: providerError }, 400);
    }
  }
  if (hasVerifyProviderDependencyKey(body)) {
    const providerDependencyError = validateVerifyProviderDependents(
      body,
      await getAllSettings()
    );
    if (providerDependencyError) {
      return c.json({ code: 400, message: providerDependencyError }, 400);
    }
  }
  if (CAP_INSTANCE_URL_KEY in body) {
    const capInstanceError = validateCapInstanceUrl(body[CAP_INSTANCE_URL_KEY]);
    if (capInstanceError) {
      return c.json({ code: 400, message: capInstanceError }, 400);
    }
  }
  if (CAP_WIDGET_URL_KEY in body) {
    const capWidgetError = validateCapWidgetUrl(body[CAP_WIDGET_URL_KEY]);
    if (capWidgetError) {
      return c.json({ code: 400, message: capWidgetError }, 400);
    }
  }

  // 邮件日志保留天数：0–3650 的整数（0 = 永久保留）
  if ("mail_log_retention_days" in body) {
    const retentionError = validateMailLogRetentionDays(body.mail_log_retention_days);
    if (retentionError) {
      return c.json({ code: 400, message: retentionError }, 400);
    }
  }
  // Webhook 日志保留天数：0–3650 的整数（0 = 永久保留）
  if (WEBHOOK_LOG_RETENTION_KEY in body) {
    const retentionError = validateWebhookLogRetentionDays(body[WEBHOOK_LOG_RETENTION_KEY]);
    if (retentionError) {
      return c.json({ code: 400, message: retentionError }, 400);
    }
  }

  const smtpChanged =
    ("smtp_host" in body) || ("smtp_port" in body) ||
    ("email_user" in body) || ("email_password" in body);

  for (const [key, value] of Object.entries(body)) {
    if (value !== undefined && value !== null) {
      // Bug fix: 邮箱密码为空时不覆盖已有密码
      if (key === "email_password" && String(value) === "") continue;
      // 地址两侧的空格会让前端 fetch 拿到一个畸形 URL，这里顺手归一化
      if (key === "emoji_cdn_url") {
        await setSetting(key, String(value).trim());
        continue;
      }
      // 开关统一存归一化后的小写值（口径见 doc/emoji.md 第 3.1 节）
      if (key === "emoji_enabled") {
        await setSetting(key, normalizeEmojiEnabled(value));
        continue;
      }
      // 表情来源列表：存归一化后的 JSON 数组（trim + 去空）
      if (key === "emoji_cdn_urls") {
        await setSetting(key, normalizeEmojiCdnUrls(value));
        continue;
      }
      // 头像来源：存归一化后的来源值（空串 → default）与 trim 后的模板
      if (key === AVATAR_ENABLED_KEY) {
        await setSetting(key, normalizeAvatarEnabled(value));
        continue;
      }
      if (key === AVATAR_SOURCE_KEY) {
        await setSetting(key, normalizeAvatarSource(value));
        continue;
      }
      if (key === AVATAR_CUSTOM_URL_KEY) {
        await setSetting(key, normalizeAvatarCustomUrl(value));
        continue;
      }
      // 管理员邮箱列表：存归一化（trim + 小写 + 去重）后的 JSON 数组
      if (key === "admin_emails") {
        await setSetting(key, normalizeAdminEmails(value));
        continue;
      }
      // 通知邮箱：trim + 小写后落库（是否命中列表已在上面校验）
      if (key === "notify_email") {
        await setSetting(key, normalizeEmail(value));
        continue;
      }
      // 链接安全开关（含休眠提醒邮件开关）：同样是归一化后的小写值
      if (LINK_SWITCH_KEYS.includes(key)) {
        await setSetting(key, normalizeLinkSwitch(value));
        continue;
      }
      // 休眠天数：合法整数（已校验）归一化后落库
      if (key === "link_dormant_days") {
        await setSetting(key, String(resolveDormantDays(value)));
        continue;
      }
      // 邮件日志保留天数：存规范化后的十进制（"030" / " 30 " → "30"，0 = 永久保留）
      if (key === "mail_log_retention_days") {
        await setSetting(key, String(resolveMailLogRetentionDays(value)));
        continue;
      }
      // Webhook 日志保留天数：同样存规范化后的十进制（0 = 永久保留）
      if (key === WEBHOOK_LOG_RETENTION_KEY) {
        await setSetting(key, String(resolveWebhookLogRetentionDays(value)));
        continue;
      }
      // API 地址：去空格与末尾斜杠后落库（格式已在上面校验）
      if (key === VERIFY_BASE_URL_KEY) {
        await setSetting(key, normalizeVerifyBaseUrl(value));
        continue;
      }
      // 邮箱验证开关：只存归一化后的 "true" / "false" / ""
      if (key === EMAIL_VERIFY_ENABLED_KEY) {
        await setSetting(key, normalizeEmailVerifyEnabled(value));
        continue;
      }
      // 第三方人机验证：provider 归一化为 pow/turnstile/hcaptcha/cap；key 去两侧空白；
      // secret 留空表示不修改（与 email_password 一致）
      if (key === VERIFY_PROVIDER_KEY) {
        await setSetting(key, normalizeVerifyProvider(value));
        continue;
      }
      if (key === CAP_INSTANCE_URL_KEY) {
        await setSetting(key, normalizeVerifyBaseUrl(value));
        continue;
      }
      if (key === CAP_WIDGET_URL_KEY) {
        await setSetting(key, normalizeVerifyProviderKey(value));
        continue;
      }
      if (key === TURNSTILE_SITE_KEY || key === HCAPTCHA_SITE_KEY || key === CAP_SITE_KEY) {
        await setSetting(key, normalizeVerifyProviderKey(value));
        continue;
      }
      if (key === TURNSTILE_SECRET_KEY || key === HCAPTCHA_SECRET_KEY || key === CAP_SECRET_KEY) {
        const secret = normalizeVerifyProviderKey(value);
        if (secret === "") continue;
        await setSetting(key, secret);
        continue;
      }
      // 评论区功能设置：开关与排序存 trim+lower；TTL 存 String(Number(...))（"060" → "60"）
      if (key === COMMENT_CLOSE_AFTER_DAYS_KEY) {
        await setSetting(key, String(resolveCommentCloseAfterDays(value)));
        continue;
      }
      {
        const normalized = normalizeRateLimitSetting(key, value);
        if (normalized !== null) {
          await setSetting(key, normalized);
          continue;
        }
      }
      {
        const normalized = normalizeNotificationSetting(key, value);
        if (normalized !== null) {
          await setSetting(key, normalized);
          continue;
        }
      }
      {
        const normalized = normalizeCommentFeatureSetting(key, value);
        if (normalized !== null) {
          await setSetting(key, normalized);
          continue;
        }
      }
      await setSetting(key, String(value));
    }
  }

  // 客户端 IP 识别策略需要立即生效，不能等缓存过期
  if (body.trust_proxy !== undefined) {
    applyTrustProxySetting(String(body.trust_proxy));
  }

  LogService.info("Settings updated", Object.keys(body));

  return c.json({
    code: 200,
    message: "Settings updated. Some changes may require a restart to take full effect.",
    smtpChanged,
  });
}

export async function testEmail(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }

  const all = await getAllSettings();
  // 测试邮件发给**解析后的通知邮箱**（未配置时回落管理员列表第一个，见 doc/admin_emails.md 第 6 节）
  const target = resolveNotifyEmail(
    all["notify_email"],
    all["admin_emails"],
    all["admin_email"]
  );
  if (!target) {
    return c.json({ code: 400, message: "Admin email is not configured. " }, 400);
  }

  try {
    await sendTestEmail(target);
    return c.json({ code: 200, message: "A test email has been sent" });
  } catch (e: any) {
    return c.json({ code: 400, message: "邮件发送失败，请检查 SMTP 配置" }, 400);
  }
}

export async function testWebhook(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  try {
    const result = await sendWebhookTest();
    if (!result) {
      return c.json({ code: 400, message: "Webhook URL is not configured" }, 400);
    }
    if (result.status === "sent") {
      return c.json({
        code: 200,
        message: "Webhook test sent successfully",
        data: result,
      });
    }
    return c.json(
      { code: 400, message: "Webhook test failed", data: result },
      400
    );
  } catch (e: any) {
    LogService.error("Webhook 测试发送异常", e);
    return c.json({ code: 400, message: "Webhook test failed" }, 400);
  }
}
