import type { Context } from "hono";
import { db, schema, sqlite } from "../../orm/client";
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
import { checkKey, extractToken, checkContent, sanitizeUrl, sanitizeHtml, isValidIpBlacklistJson } from "../../utils/security/security";
import { validateSpamSettings } from "../../utils/comment/spam";
import { normalizeEmojiCdnUrls, normalizeEmojiEnabled, validateEmojiCdnUrl, validateEmojiCdnUrls, validateEmojiEnabled } from "../../utils/settings/emoji";
import {
  getAdminEmailList,
  normalizeAdminEmails,
  normalizeEmail,
  parseAdminEmails,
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
  RATE_LIMIT_SETTINGS,
  normalizeRateLimitSetting,
  validateRateLimitSettings,
} from "../../utils/security/rateLimitConfig";
import { parseMarkdown } from "../../utils/core/markdown";
import { resolveMailLogRetentionDays, validateMailLogRetentionDays } from "../../utils/mail/mailLog";
import { resolveWebhookLogRetentionDays, validateWebhookLogRetentionDays } from "../../utils/mail/webhookLog";
import {
  COMMENT_CLOSE_AFTER_DAYS_KEY,
  resolveCommentCloseAfterDays,
  validateCommentCloseAfterDays,
} from "../../utils/comment/commentClose";
import {
  NOTIFICATION_SETTINGS,
  normalizeNotificationSetting,
  validateNotificationSettings,
} from "../../utils/mail/notificationConfig";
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
import { applyTrustProxySetting } from "../../utils/security/ip";
import LogService from "../../utils/core/log";

// 字段长度上限（与公开提交路径一致）
const MAX_CONTENT = 2000;
const MAX_AUTHOR = 100;
const MAX_EMAIL = 254;
const MAX_URL = 500;
const MAX_POST_SLUG = 200;
const MAX_IMPORT_KEY = 200;

// 导入时不允许用空值覆盖已有值的敏感字段
const SENSITIVE_SETTINGS = [
  "email_password",
  "admin_comment_key",
  TURNSTILE_SECRET_KEY,
  HCAPTCHA_SECRET_KEY,
  CAP_SECRET_KEY,
];

/**
 * 解析导入数据中的 pub_date（C12 契约）：
 * 依次兼容毫秒整数、数字字符串与 ISO 字符串；无法解析时退回当前时间。
 */
function parsePubDate(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

/** 导入文件里的评论/父评论 id：正整数（数字或纯数字字符串），无效返回 null */
function parseImportId(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!/^\d+$/.test(text)) return null;
    const parsed = Number(text);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

/** 取可选的 clientKey/client_key、parentKey/parent_key：undefined/null 视为未提供 */
function pickOptionalField(
  item: Record<string, any>,
  camelKey: string,
  snakeKey: string
): { present: boolean; value: unknown } {
  for (const key of [camelKey, snakeKey]) {
    const value = item[key];
    if (value !== undefined && value !== null) return { present: true, value };
  }
  return { present: false, value: undefined };
}

/** 临时 key：字符串 trim 后 1–200 Unicode 码点，否则返回 null */
function normalizeImportKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const length = Array.from(trimmed).length;
  if (length < 1 || length > MAX_IMPORT_KEY) return null;
  return trimmed;
}

/** 旧字段 parentId/parent_id：保留原有 truthy 判定（0/空串/null 视为未提供） */
function pickLegacyParentRaw(item: Record<string, any>): unknown {
  if (item.parentId) return item.parentId;
  if (item.parent_id) return item.parent_id;
  return null;
}

function checkAuth(c: Context): boolean {
  const authHeader = c.req.header("Authorization") || "";
  const key = extractToken(authHeader);
  if (!key || !checkKey(key)) {
    return false;
  }
  return true;
}

// 导入评论数据
export async function importComments(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }

  const body = (await c.req.json()) as { comments: Record<string, any>[] };
  if (!body?.comments || !Array.isArray(body.comments)) {
    return c.json({ code: 400, message: "请求体须包含 comments 数组" }, 400);
  }

  interface ImportCandidate {
    itemIndex: number;
    data: Record<string, any>;
    clientKey: string | null;
    parentKey: string | null;
    parentRef: number | null;
    sourceId: number | null;
  }

  const errors: { index: number; message: string }[] = [];
  const candidates: ImportCandidate[] = [];
  const claimedClientKeys = new Set<string>();

  // 第一阶段：逐条校验/净化（异步渲染正文），只收集候选行与逐条错误，不写库。
  for (let i = 0; i < body.comments.length; i++) {
    const item = body.comments[i];
    try {
      const postSlug = item.postSlug || item.post_slug;
      const rawText = item.contentText || item.content_text;

      if (!postSlug) {
        errors.push({ index: i, message: `第 ${i + 1} 条缺少 postSlug` });
        continue;
      }
      if (!item.author) {
        errors.push({ index: i, message: `第 ${i + 1} 条缺少 author` });
        continue;
      }
      if (!item.email) {
        errors.push({ index: i, message: `第 ${i + 1} 条缺少 email` });
        continue;
      }
      if (!rawText) {
        errors.push({ index: i, message: `第 ${i + 1} 条缺少 contentText` });
        continue;
      }

      const clientKeyField = pickOptionalField(item, "clientKey", "client_key");
      let clientKey: string | null = null;
      if (clientKeyField.present) {
        clientKey = normalizeImportKey(clientKeyField.value);
        if (clientKey === null) {
          errors.push({ index: i, message: `第 ${i + 1} 条导入失败，请检查数据格式` });
          continue;
        }
      }
      const parentKeyField = pickOptionalField(item, "parentKey", "parent_key");
      let parentKey: string | null = null;
      if (parentKeyField.present) {
        parentKey = normalizeImportKey(parentKeyField.value);
        if (parentKey === null) {
          errors.push({ index: i, message: `第 ${i + 1} 条导入失败，请检查数据格式` });
          continue;
        }
      }
      if (clientKey !== null && parentKey !== null && clientKey === parentKey) {
        errors.push({ index: i, message: `第 ${i + 1} 条导入失败，父评论不能指向自身` });
        continue;
      }

      const sourceId = parseImportId(item.id);
      let parentRef: number | null = null;
      // parentKey 优先：提供 parentKey 时忽略旧 parentId/parent_id
      if (parentKey === null) {
        const rawParentRef = pickLegacyParentRaw(item);
        if (rawParentRef) {
          parentRef = parseImportId(rawParentRef);
          if (parentRef === null) {
            errors.push({ index: i, message: `第 ${i + 1} 条导入失败，请检查数据格式` });
            continue;
          }
        }
      }

      // 导入路径同样必须走净化：这里的数据可能来自不可信文件
      const safeSlug = String(postSlug);
      const safeAuthor = checkContent(String(item.author));
      const safeEmail = String(item.email);
      const safeText = checkContent(String(rawText));

      if (
        safeSlug.length > MAX_POST_SLUG ||
        safeAuthor.length > MAX_AUTHOR ||
        safeEmail.length > MAX_EMAIL ||
        safeText.length > MAX_CONTENT ||
        (item.url && String(item.url).length > MAX_URL)
      ) {
        errors.push({ index: i, message: `第 ${i + 1} 条字段超出长度限制` });
        continue;
      }

      const data: Record<string, any> = {
        post_slug: safeSlug,
        author: safeAuthor,
        email: safeEmail,
        content_text: safeText,
        // 不信任导入文件中的 content_html：统一由正文重新渲染并净化
        content_html: sanitizeHtml(await parseMarkdown(safeText)),
      };

      const safeUrl = sanitizeUrl(item.url);
      if (safeUrl) data.url = safeUrl;
      if (item.ip_address || item.ipAddress) data.ip_address = String(item.ip_address || item.ipAddress);
      if (item.os) data.os = String(item.os);
      if (item.browser) data.browser = String(item.browser);
      if (item.user_agent) data.user_agent = String(item.user_agent);
      // 缺省状态与三端表默认值对齐：pending（最安全）
      data.status = item.status ? String(item.status) : "pending";
      // pub_date 兼容毫秒整数与 ISO 字符串，无法解析时退回当前时间
      if (item.pub_date !== undefined || item.pubDate !== undefined) {
        data.pub_date = parsePubDate(item.pub_date ?? item.pubDate);
      }

      if (clientKey !== null) {
        if (claimedClientKeys.has(clientKey)) {
          errors.push({ index: i, message: `第 ${i + 1} 条导入失败，clientKey 重复` });
          continue;
        }
        claimedClientKeys.add(clientKey);
      }

      candidates.push({ itemIndex: i, data, clientKey, parentKey, parentRef, sourceId });
    } catch (e: any) {
      LogService.error(`Import failed for comment #${i + 1}`, e);
      errors.push({ index: i, message: `第 ${i + 1} 条导入失败，请检查数据格式` });
    }
  }

  // 第二阶段：按 clientKey 解析 parentKey；父评论不存在或级联失败时该条不导入。
  const keyToCandidate = new Map<string, ImportCandidate>();
  for (const cand of candidates) {
    if (cand.clientKey !== null) keyToCandidate.set(cand.clientKey, cand);
  }
  const failedCandidates = new Set<ImportCandidate>();
  const markFailed = (cand: ImportCandidate, message: string) => {
    if (failedCandidates.has(cand)) return;
    failedCandidates.add(cand);
    errors.push({ index: cand.itemIndex, message });
  };
  for (const cand of candidates) {
    if (cand.parentKey !== null && !keyToCandidate.has(cand.parentKey)) {
      markFailed(cand, `第 ${cand.itemIndex + 1} 条导入失败，父评论 clientKey 未找到`);
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const cand of candidates) {
      if (failedCandidates.has(cand) || cand.parentKey === null) continue;
      const parent = keyToCandidate.get(cand.parentKey);
      if (parent && failedCandidates.has(parent)) {
        markFailed(cand, `第 ${cand.itemIndex + 1} 条导入失败，父评论 clientKey 未找到`);
        changed = true;
      }
    }
  }

  errors.sort((a, b) => a.index - b.index);
  const successes = candidates.filter((cand) => !failedCandidates.has(cand));
  const idMap: Record<string, number> = {};

  // 第三阶段：全部有效行在同一个 better-sqlite3 同步事务内写入并回填 parent_id。
  if (successes.length > 0) {
    try {
      const runImport = sqlite.transaction((rows: ImportCandidate[]) => {
        const newIds: number[] = new Array(rows.length);
        for (let idx = 0; idx < rows.length; idx++) {
          const result = db.insert(schema.comments).values(rows[idx].data as any).run();
          newIds[idx] = Number((result as any).lastInsertRowid);
        }
        const sourceIdToNewId = new Map<string, number>();
        const keyToNewId = new Map<string, number>();
        for (let idx = 0; idx < rows.length; idx++) {
          if (rows[idx].clientKey !== null) keyToNewId.set(rows[idx].clientKey as string, newIds[idx]);
          if (rows[idx].sourceId !== null) {
            sourceIdToNewId.set(String(rows[idx].sourceId), newIds[idx]);
          }
        }
        const updateParent = sqlite.prepare(`UPDATE "Comment" SET "parent_id" = ? WHERE "id" = ?`);
        for (let idx = 0; idx < rows.length; idx++) {
          const row = rows[idx];
          let parentTarget: number | null = null;
          if (row.parentKey !== null) {
            const target = keyToNewId.get(row.parentKey);
            if (target === undefined) throw new Error(`missing parent clientKey: ${row.parentKey}`);
            parentTarget = target;
          } else if (row.parentRef !== null) {
            parentTarget = sourceIdToNewId.get(String(row.parentRef)) ?? row.parentRef;
          }
          if (parentTarget !== null) updateParent.run(parentTarget, newIds[idx]);
        }
        return newIds;
      });
      const newIds = runImport(successes);
      for (let idx = 0; idx < successes.length; idx++) {
        const row = successes[idx];
        if (row.clientKey !== null) idMap[row.clientKey] = newIds[idx];
        if (row.sourceId !== null) idMap[String(row.sourceId)] = newIds[idx];
      }
    } catch (e: any) {
      LogService.error("Failed to import comment batch", e);
      return c.json({ code: 500, message: "导入失败" }, 500);
    }
  }

  const imported = successes.length;
  const errorMessages = errors.map((e) => e.message);
  LogService.info(`Data import completed: ${imported} comments imported`);

  return c.json({
    code: 200,
    message: `导入完成，成功 ${imported} 条${errorMessages.length ? `，失败 ${errorMessages.length} 条` : ""}`,
    data: { imported, idMap, errors: errorMessages.length > 0 ? errorMessages : undefined },
  });
}

// 导入系统设置
export async function importSettings(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }

  const body = await c.req.json();
  if (!body || typeof body !== "object") {
    return c.json({ code: 400, message: "请提供有效的设置数据" }, 400);
  }

  const allowedSettings = new Set([
    "site_name",
    "admin_email",
    "admin_name",
    "smtp_host",
    "smtp_port",
    "email_user",
    "email_password",
    "email_secure",
    "allow_origin",
    "email_enabled",
    "reply_template",
    "notification_template",
    "comment_auto_approve",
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
    "mail_log_retention_days",
    "webhook_log_retention_days",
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
    "comment_verify_domain_enabled",
    "comment_verify_retention_days",
    "comment_verify_log_challenge",
    "trust_proxy",
    "emoji_enabled",
    "emoji_cdn_url",
    "emoji_cdn_urls",
    "avatar_enabled",
    "avatar_source",
    "avatar_custom_url",
    "admin_emails",
    "notify_email",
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
    ...RATE_LIMIT_SETTINGS,
    ...NOTIFICATION_SETTINGS,
  ]);

  if ("ip_blacklist" in body && !isValidIpBlacklistJson(String((body as any).ip_blacklist ?? ""))) {
    return c.json(
      { code: 400, message: "ip_blacklist must be a JSON array of valid IP or CIDR strings" },
      400
    );
  }

  // 图纸级校验：导入文件同样可能来自不可信来源
  const spamError = validateSpamSettings(body as Record<string, unknown>);
  if (spamError) {
    return c.json({ code: 400, message: spamError }, 400);
  }

  // 表情配置：导入文件同样不可信，必须逐项校验（口径见 doc/emoji.md）
  if ("emoji_enabled" in (body as Record<string, unknown>)) {
    const enabledError = validateEmojiEnabled((body as Record<string, unknown>).emoji_enabled);
    if (enabledError) {
      return c.json({ code: 400, message: enabledError }, 400);
    }
  }
  if ("emoji_cdn_url" in (body as Record<string, unknown>)) {
    const cdnError = validateEmojiCdnUrl((body as Record<string, unknown>).emoji_cdn_url);
    if (cdnError) {
      return c.json({ code: 400, message: cdnError }, 400);
    }
  }
  if ("emoji_cdn_urls" in (body as Record<string, unknown>)) {
    const cdnError = validateEmojiCdnUrls((body as Record<string, unknown>).emoji_cdn_urls);
    if (cdnError) {
      return c.json({ code: 400, message: cdnError }, 400);
    }
  }

  // 头像来源：与 PUT /admin/settings 同一套校验（口径见 doc/avatar.md 第 6 节）
  {
    const bodyRecord = body as Record<string, unknown>;
    if (
      AVATAR_ENABLED_KEY in bodyRecord ||
      AVATAR_SOURCE_KEY in bodyRecord ||
      AVATAR_CUSTOM_URL_KEY in bodyRecord
    ) {
      const avatarError = validateAvatarSettings(
        {
          enabled: AVATAR_ENABLED_KEY in bodyRecord ? bodyRecord[AVATAR_ENABLED_KEY] : undefined,
          source: AVATAR_SOURCE_KEY in bodyRecord ? bodyRecord[AVATAR_SOURCE_KEY] : undefined,
          customUrl: AVATAR_CUSTOM_URL_KEY in bodyRecord ? bodyRecord[AVATAR_CUSTOM_URL_KEY] : undefined,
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
  }

  // 多管理员邮箱：导入文件同样不可信（口径见 doc/admin_emails.md）
  if ("admin_emails" in (body as Record<string, unknown>)) {
    const adminError = validateAdminEmails((body as Record<string, unknown>).admin_emails);
    if (adminError) {
      return c.json({ code: 400, message: adminError }, 400);
    }
  }

  // 链接安全审查：开关 fail-closed（含休眠提醒邮件开关）、天数 1–3650（口径见 doc/link_security.md）
  for (const switchKey of LINK_SWITCH_KEYS) {
    if (switchKey in (body as Record<string, unknown>)) {
      const linkError = validateLinkSwitch((body as Record<string, unknown>)[switchKey], switchKey);
      if (linkError) {
        return c.json({ code: 400, message: linkError }, 400);
      }
    }
  }
  if ("link_dormant_days" in (body as Record<string, unknown>)) {
    const daysError = validateDormantDays((body as Record<string, unknown>).link_dormant_days);
    if (daysError) {
      return c.json({ code: 400, message: daysError }, 400);
    }
  }

  // 评论区功能设置：与 PUT /admin/settings 同一套校验（导入文件同样不可信）
  {
    const commentFeatureError = validateCommentFeatureSettings(body as Record<string, unknown>);
    if (commentFeatureError) {
      return c.json({ code: 400, message: commentFeatureError }, 400);
    }
  }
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

  // API 地址与邮箱验证开关：与 PUT /admin/settings 同一套校验
  {
    const bodyRecord = body as Record<string, unknown>;
    if (VERIFY_BASE_URL_KEY in bodyRecord) {
      const baseUrlError = validateVerifyBaseUrl(bodyRecord[VERIFY_BASE_URL_KEY]);
      if (baseUrlError) {
        return c.json({ code: 400, message: baseUrlError }, 400);
      }
    }
    if (EMAIL_VERIFY_ENABLED_KEY in bodyRecord) {
      const verifyError = validateEmailVerifyEnabled(bodyRecord[EMAIL_VERIFY_ENABLED_KEY]);
      if (verifyError) {
        return c.json({ code: 400, message: verifyError }, 400);
      }
    }
    if (hasApiUrlDependencyKey(bodyRecord)) {
      const dependencyError = validateApiUrlDependents(bodyRecord, await getAllSettings());
      if (dependencyError) {
        return c.json({ code: 400, message: dependencyError }, 400);
      }
    }
    if (VERIFY_PROVIDER_KEY in bodyRecord) {
      const providerError = validateVerifyProvider(bodyRecord[VERIFY_PROVIDER_KEY]);
      if (providerError) {
        return c.json({ code: 400, message: providerError }, 400);
      }
    }
    if (hasVerifyProviderDependencyKey(bodyRecord)) {
      const providerDependencyError = validateVerifyProviderDependents(
        bodyRecord,
        await getAllSettings()
      );
      if (providerDependencyError) {
        return c.json({ code: 400, message: providerDependencyError }, 400);
      }
    }
    if (CAP_INSTANCE_URL_KEY in bodyRecord) {
      const capInstanceError = validateCapInstanceUrl(bodyRecord[CAP_INSTANCE_URL_KEY]);
      if (capInstanceError) {
        return c.json({ code: 400, message: capInstanceError }, 400);
      }
    }
    if (CAP_WIDGET_URL_KEY in bodyRecord) {
      const capWidgetError = validateCapWidgetUrl(bodyRecord[CAP_WIDGET_URL_KEY]);
      if (capWidgetError) {
        return c.json({ code: 400, message: capWidgetError }, 400);
      }
    }
  }

  // 邮件日志保留天数：与 PUT /admin/settings 同一套校验（0–3650，0 = 永久保留）
  if ("mail_log_retention_days" in (body as Record<string, unknown>)) {
    const retentionError = validateMailLogRetentionDays(
      (body as Record<string, unknown>).mail_log_retention_days
    );
    if (retentionError) {
      return c.json({ code: 400, message: retentionError }, 400);
    }
  }
  if ("webhook_log_retention_days" in (body as Record<string, unknown>)) {
    const retentionError = validateWebhookLogRetentionDays(
      (body as Record<string, unknown>).webhook_log_retention_days
    );
    if (retentionError) {
      return c.json({ code: 400, message: retentionError }, 400);
    }
  }
  if (COMMENT_CLOSE_AFTER_DAYS_KEY in (body as Record<string, unknown>)) {
    const closeError = validateCommentCloseAfterDays(
      (body as Record<string, unknown>)[COMMENT_CLOSE_AFTER_DAYS_KEY]
    );
    if (closeError) {
      return c.json({ code: 400, message: closeError }, 400);
    }
  }

  // 导入后的「管理员列表」用于校验通知邮箱：导入文件里带了 admin_emails 就用它，
  // 否则用库里当前的列表（与 PUT /admin/settings 同一口径）
  if ("notify_email" in (body as Record<string, unknown>)) {
    const bodyRecord = body as Record<string, unknown>;
    const effectiveAdmins =
      "admin_emails" in bodyRecord
        ? parseAdminEmails(normalizeAdminEmails(bodyRecord.admin_emails))
        : await getAdminEmailList();
    const notifyError = validateNotifyEmail(bodyRecord.notify_email, effectiveAdmins);
    if (notifyError) {
      return c.json({ code: 400, message: notifyError }, 400);
    }
  }

  const updated: string[] = [];
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (!allowedSettings.has(key) || value === undefined || value === null) continue;
    // 导出的敏感字段是空串：留空表示「未修改」，不得覆盖已有值
    if (SENSITIVE_SETTINGS.includes(key) && String(value) === "") continue;
    // 与 PUT /admin/settings 一致：地址去空格、开关归一化为小写
    if (key === "emoji_cdn_url") {
      await setSetting(key, String(value).trim());
      updated.push(key);
      continue;
    }
    if (key === "emoji_enabled") {
      await setSetting(key, normalizeEmojiEnabled(value));
      updated.push(key);
      continue;
    }
    // 与 PUT /admin/settings 一致：数组键归一化后落库
    if (key === "emoji_cdn_urls") {
      await setSetting(key, normalizeEmojiCdnUrls(value));
      updated.push(key);
      continue;
    }
    if (key === AVATAR_ENABLED_KEY) {
      await setSetting(key, normalizeAvatarEnabled(value));
      updated.push(key);
      continue;
    }
    if (key === AVATAR_SOURCE_KEY) {
      await setSetting(key, normalizeAvatarSource(String(value)));
      updated.push(key);
      continue;
    }
    if (key === AVATAR_CUSTOM_URL_KEY) {
      await setSetting(key, normalizeAvatarCustomUrl(value));
      updated.push(key);
      continue;
    }
    if (key === "admin_emails") {
      await setSetting(key, normalizeAdminEmails(value));
      updated.push(key);
      continue;
    }
    if (key === "notify_email") {
      await setSetting(key, normalizeEmail(value));
      updated.push(key);
      continue;
    }
    if (LINK_SWITCH_KEYS.includes(key)) {
      await setSetting(key, normalizeLinkSwitch(value));
      updated.push(key);
      continue;
    }
    if (key === "link_dormant_days") {
      await setSetting(key, String(resolveDormantDays(value)));
      updated.push(key);
      continue;
    }
    // 邮件日志保留天数：存规范化后的十进制（0 = 永久保留）
    if (key === "mail_log_retention_days") {
      await setSetting(key, String(resolveMailLogRetentionDays(value)));
      updated.push(key);
      continue;
    }
    if (key === "webhook_log_retention_days") {
      await setSetting(key, String(resolveWebhookLogRetentionDays(value)));
      updated.push(key);
      continue;
    }
    if (key === COMMENT_CLOSE_AFTER_DAYS_KEY) {
      await setSetting(key, String(resolveCommentCloseAfterDays(value)));
      updated.push(key);
      continue;
    }
    // API 地址：去空格与末尾斜杠；邮箱验证开关：存归一化后的 true/false/""
    if (key === VERIFY_BASE_URL_KEY) {
      await setSetting(key, normalizeVerifyBaseUrl(value));
      updated.push(key);
      continue;
    }
    if (key === EMAIL_VERIFY_ENABLED_KEY) {
      await setSetting(key, normalizeEmailVerifyEnabled(value));
      updated.push(key);
      continue;
    }
    // 第三方人机验证：provider 归一化、key 去空白、secret 留空不覆盖（已在上面跳过）
    if (key === VERIFY_PROVIDER_KEY) {
      await setSetting(key, normalizeVerifyProvider(value));
      updated.push(key);
      continue;
    }
    if (key === CAP_INSTANCE_URL_KEY) {
      await setSetting(key, normalizeVerifyBaseUrl(value));
      updated.push(key);
      continue;
    }
    if (key === CAP_WIDGET_URL_KEY) {
      await setSetting(key, normalizeVerifyProviderKey(value));
      updated.push(key);
      continue;
    }
    if (key === TURNSTILE_SITE_KEY || key === HCAPTCHA_SITE_KEY || key === CAP_SITE_KEY) {
      await setSetting(key, normalizeVerifyProviderKey(value));
      updated.push(key);
      continue;
    }
    if (key === TURNSTILE_SECRET_KEY || key === HCAPTCHA_SECRET_KEY || key === CAP_SECRET_KEY) {
      const secret = normalizeVerifyProviderKey(value);
      if (secret === "") continue;
      await setSetting(key, secret);
      updated.push(key);
      continue;
    }
    // 评论区功能设置：开关与排序存 trim+lower；TTL 存规范化十进制
    {
      const normalized = normalizeRateLimitSetting(key, value);
      if (normalized !== null) {
        await setSetting(key, normalized);
        updated.push(key);
        continue;
      }
    }
    {
      const normalized = normalizeNotificationSetting(key, value);
      if (normalized !== null) {
        await setSetting(key, normalized);
        updated.push(key);
        continue;
      }
    }
    {
      const normalized = normalizeCommentFeatureSetting(key, value);
      if (normalized !== null) {
        await setSetting(key, normalized);
        updated.push(key);
        continue;
      }
    }
    await setSetting(key, String(value));
    updated.push(key);
  }

  // 客户端 IP 识别策略需要立即生效
  if ("trust_proxy" in (body as Record<string, unknown>)) {
    applyTrustProxySetting(String((body as Record<string, unknown>).trust_proxy));
  }

  LogService.info("Settings imported", updated);

  return c.json({
    code: 200,
    message: `设置导入完成，已更新 ${updated.length} 项`,
    data: { updated },
  });
}
