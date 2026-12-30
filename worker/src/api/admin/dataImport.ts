import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { getAllSettings, getSetting, setSetting } from '../../utils/settings/settings';
import {
  AVATAR_CUSTOM_URL_KEY,
  AVATAR_ENABLED_KEY,
  AVATAR_SOURCE_KEY,
  normalizeAvatarCustomUrl,
  normalizeAvatarEnabled,
  normalizeAvatarSource,
  validateAvatarSettings,
} from '../../utils/comment/avatar';
import { checkContent, sanitizeUrl, isValidIpBlacklistJson, MAX_CONTENT, MAX_AUTHOR, MAX_EMAIL, MAX_URL, MAX_POST_SLUG } from '../../utils/security/security';
import { parseMarkdown, sanitizeHtml } from '../../utils/core/markdown';
import { validateSpamSettings } from '../../utils/comment/spam';
import {
  validateEmojiCdnUrl,
  validateEmojiCdnUrls,
  validateEmojiEnabled,
  normalizeEmojiEnabled,
} from '../../utils/settings/emoji';
import { getAdminConfig, validateAdminSettingsBody, ADMIN_EMAILS_KEY, NOTIFY_EMAIL_KEY } from '../../utils/settings/adminEmails';
import {
  LINK_SWITCH_KEYS,
  LINK_DORMANT_DAYS_KEY,
  normalizeSwitch,
  parseDormantDays,
  validateLinkSecuritySettings,
} from '../../utils/comment/linkSecurity';
import { toMillis } from '../../utils/core/time';
import {
  MAIL_LOG_RETENTION_KEY,
  resolveMailLogRetentionDays,
  validateMailLogRetentionDays,
} from '../../utils/mail/mailLog';
import {
  WEBHOOK_LOG_RETENTION_KEY,
  resolveWebhookLogRetentionDays,
  validateWebhookLogRetentionDays,
} from '../../utils/mail/webhookLog';
import {
  COMMENT_CLOSE_AFTER_DAYS_KEY,
  resolveCommentCloseAfterDays,
  validateCommentCloseAfterDays,
} from '../../utils/comment/commentClose';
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
} from '../../utils/verify/verifySettings';
import {
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  COMMENT_LIKES_ENABLED_KEY,
  COMMENT_SORT_OPTIONS_KEY,
  COMMENT_SORT_ORDER_KEY,
  COMMENT_SORT_SWITCHABLE_KEY,
  COMMENT_PIN_ENABLED_KEY,
  COMMENT_FEATURED_ENABLED_KEY,
  BLOGGER_LIKE_ENABLED_KEY,
  COMMENT_SWITCH_KEYS,
  normalizeAdminTokenTtl,
  normalizeCommentSortOptions,
  normalizeCommentSortOrder,
  normalizeCommentSwitch,
  validateCommentFeatureSettings,
} from '../../utils/comment/commentFeatures';
import {
  RATE_LIMIT_SETTINGS,
  normalizeRateLimitSetting,
  validateRateLimitSettings,
} from '../../utils/security/rateLimitConfig';
import {
  NOTIFICATION_SETTINGS,
  normalizeNotificationSetting,
  validateNotificationSettings,
} from '../../utils/mail/notificationConfig';

// 导入时不允许用空值覆盖已有值的敏感字段
const SENSITIVE_SETTINGS = new Set([
  "email_password",
  "admin_comment_key",
  TURNSTILE_SECRET_KEY,
  HCAPTCHA_SECRET_KEY,
  CAP_SECRET_KEY,
]);

/** 导入文件里的评论/父评论 id：正整数（数字或纯数字字符串），无效返回 null */
function parseImportId(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (!/^\d+$/.test(text)) return null;
    const parsed = Number(text);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

const MAX_IMPORT_KEY = 200;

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
  if (typeof value !== 'string') return null;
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

/** 构造父子依赖的 INSERT 顺序：父评论先于子评论 */
function orderForInsert(parentIndices: (number | null)[]): number[] {
  const order: number[] = [];
  const state: number[] = new Array(parentIndices.length).fill(0);
  const visit = (idx: number) => {
    if (state[idx] !== 0) return;
    state[idx] = 1;
    const parentIdx = parentIndices[idx];
    if (parentIdx !== null && parentIdx >= 0 && parentIdx < parentIndices.length) {
      visit(parentIdx);
    }
    state[idx] = 2;
    order.push(idx);
  };
  for (let idx = 0; idx < parentIndices.length; idx++) visit(idx);
  return order;
}

export const importComments = async (c: Context<{ Bindings: Bindings }>) => {
  const body = await c.req.json<{ comments: Record<string, any>[] }>();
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

  // 第一阶段：逐条校验/净化，只收集候选行与逐条错误，不写库。
  for (let i = 0; i < body.comments.length; i++) {
    const item = body.comments[i];
    try {
      if (!item.postSlug && !item.post_slug) { errors.push({ index: i, message: `第 ${i + 1} 条缺少 postSlug` }); continue; }
      if (!item.author) { errors.push({ index: i, message: `第 ${i + 1} 条缺少 author` }); continue; }
      if (!item.email) { errors.push({ index: i, message: `第 ${i + 1} 条缺少 email` }); continue; }
      if (!item.contentText && !item.content_text) { errors.push({ index: i, message: `第 ${i + 1} 条缺少 contentText` }); continue; }

      const clientKeyField = pickOptionalField(item, 'clientKey', 'client_key');
      let clientKey: string | null = null;
      if (clientKeyField.present) {
        clientKey = normalizeImportKey(clientKeyField.value);
        if (clientKey === null) {
          errors.push({ index: i, message: `第 ${i + 1} 条导入失败，请检查数据格式` });
          continue;
        }
      }
      const parentKeyField = pickOptionalField(item, 'parentKey', 'parent_key');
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

      // 导入路径同样必须净化：数据可能来自不可信文件
      const postSlug = checkContent(String(item.postSlug || item.post_slug));
      const author = checkContent(String(item.author));
      const email = String(item.email);
      const rawContent = String(item.contentText || item.content_text);
      const contentText = checkContent(rawContent);

      if (
        postSlug.length > MAX_POST_SLUG ||
        author.length > MAX_AUTHOR ||
        email.length > MAX_EMAIL ||
        contentText.length > MAX_CONTENT ||
        (item.url && String(item.url).length > MAX_URL)
      ) {
        errors.push({ index: i, message: `第 ${i + 1} 条字段超出长度限制` });
        continue;
      }

      // 不信任导入文件中的 contentHtml：统一由正文重新渲染并净化
      const contentHtml = sanitizeHtml(parseMarkdown(contentText));
      // pub_date 兼容毫秒整数与 ISO 字符串，无法解析时退回当前时间（三端契约一致）
      const pubDate = toMillis(item.pubDate ?? item.pub_date) ?? Date.now();
      // 缺省状态与三端表默认值对齐：pending（最安全）
      const status = item.status || 'pending';
      const url = sanitizeUrl(item.url) || null;
      const ipAddress = item.ipAddress || item.ip_address || null;
      const os = item.os || null;
      const browser = item.browser || null;

      if (clientKey !== null) {
        if (claimedClientKeys.has(clientKey)) {
          errors.push({ index: i, message: `第 ${i + 1} 条导入失败，clientKey 重复` });
          continue;
        }
        claimedClientKeys.add(clientKey);
      }

      candidates.push({
        itemIndex: i,
        data: { postSlug, author, email, url, ipAddress, os, browser, contentText, contentHtml, status, pubDate },
        clientKey,
        parentKey,
        parentRef,
        sourceId,
      });
    } catch (e: any) {
      console.error(`Import failed for comment #${i + 1}:`, e);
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
  const errorMessages = errors.map((e) => e.message);
  const successes = candidates.filter((cand) => !failedCandidates.has(cand));
  const idMap: Record<string, number> = {};

  if (successes.length > 0) {
    const keyToSuccessIndex = new Map<string, number>();
    const sourceIdToSuccessIndex = new Map<string, number>();
    for (let idx = 0; idx < successes.length; idx++) {
      const cand = successes[idx];
      if (cand.clientKey !== null) keyToSuccessIndex.set(cand.clientKey, idx);
      if (cand.sourceId !== null) sourceIdToSuccessIndex.set(String(cand.sourceId), idx);
    }
    const parentIndices: (number | null)[] = [];
    const externalParents: (number | null)[] = [];
    for (const cand of successes) {
      let parentIndex: number | null = null;
      let externalParent: number | null = null;
      if (cand.parentKey !== null) {
        const target = keyToSuccessIndex.get(cand.parentKey);
        if (target === undefined) {
          console.error(`Import parent key resolution failed for comment #${cand.itemIndex + 1}`);
          return c.json({ code: 500, message: '导入失败' }, 500);
        }
        parentIndex = target;
      } else if (cand.parentRef !== null) {
        const mapped = sourceIdToSuccessIndex.get(String(cand.parentRef));
        if (mapped !== undefined) parentIndex = mapped;
        else externalParent = cand.parentRef;
      }
      parentIndices.push(parentIndex);
      externalParents.push(externalParent);
    }
    const insertOrder = orderForInsert(parentIndices);

    // D1 无交互式事务：读取 MAX(id) 后为有效行分配显式连续 id，单次 batch 原子写入。
    // 并发插入导致 id 冲突时有限重试（重新读 max id 重新构造 batch）。
    const MAX_ATTEMPTS = 5;
    let newIds: number[] | null = null;
    for (let attempt = 0; attempt < MAX_ATTEMPTS && newIds === null; attempt++) {
      const maxRow = await c.env.MOMO_DB.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM Comment').first<{ maxId: number | null }>();
      const baseId = Number(maxRow?.maxId ?? 0);
      const candidateIds = successes.map((_, idx) => baseId + 1 + idx);
      const statements = insertOrder.map((idx) => {
        const cand = successes[idx];
        const d = cand.data;
        const parentId =
          parentIndices[idx] !== null ? candidateIds[parentIndices[idx] as number] : externalParents[idx];
        return c.env.MOMO_DB.prepare(
          `INSERT INTO Comment (id, post_slug, author, email, url, ip_address, os, browser, content_text, content_html, parent_id, status, pub_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          candidateIds[idx],
          d.postSlug,
          d.author,
          d.email,
          d.url,
          d.ipAddress,
          d.os,
          d.browser,
          d.contentText,
          d.contentHtml,
          parentId,
          d.status,
          d.pubDate
        );
      });
      try {
        await c.env.MOMO_DB.batch(statements);
        newIds = candidateIds;
      } catch (e: any) {
        if (attempt === MAX_ATTEMPTS - 1) {
          console.error('Import comments batch failed:', e);
          return c.json({ code: 500, message: '导入失败' }, 500);
        }
      }
    }
    if (newIds === null) {
      return c.json({ code: 500, message: '导入失败' }, 500);
    }
    for (let idx = 0; idx < successes.length; idx++) {
      const cand = successes[idx];
      if (cand.clientKey !== null) idMap[cand.clientKey] = newIds[idx];
      if (cand.sourceId !== null) idMap[String(cand.sourceId)] = newIds[idx];
    }
  }

  const imported = successes.length;
  return c.json({
    code: 200,
    message: `导入完成，成功 ${imported} 条${errorMessages.length ? `，失败 ${errorMessages.length} 条` : ''}`,
    data: { imported, idMap, errors: errorMessages.length > 0 ? errorMessages : undefined },
  });
};

export const importSettings = async (c: Context<{ Bindings: Bindings }>) => {
  const body = await c.req.json<Record<string, string>>();
  if (!body || typeof body !== "object") {
    return c.json({ code: 400, message: "请提供有效的设置数据" }, 400);
  }

  const allowList = new Set([
    "site_name", "admin_email", "admin_name",
    "admin_emails", "notify_email",
    "smtp_host", "smtp_port", "email_user", "email_password", "email_secure",
    "allow_origin", "email_enabled",
    "reply_template", "notification_template",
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
    "comment_verify_domain_enabled",
    "comment_verify_retention_days",
    "comment_verify_log_challenge",
    "trust_proxy",
    "emoji_cdn_url",
    "emoji_cdn_urls",
    "emoji_enabled",
    "avatar_enabled",
    "avatar_source",
    "avatar_custom_url",
    "link_security_enabled",
    "link_dormant_days",
    "link_sync_enabled",
    "link_dormant_notice_enabled",
    // 评论功能：点赞开关 / 默认排序 / 访客切换排序 / 前台显示的排序方式 / 登录 token 有效期
    COMMENT_LIKES_ENABLED_KEY,
    COMMENT_SORT_ORDER_KEY,
    COMMENT_SORT_SWITCHABLE_KEY,
    COMMENT_SORT_OPTIONS_KEY,
    COMMENT_PIN_ENABLED_KEY,
    COMMENT_FEATURED_ENABLED_KEY,
    BLOGGER_LIKE_ENABLED_KEY,
    COMMENT_CLOSE_AFTER_DAYS_KEY,
    ADMIN_TOKEN_TTL_MINUTES_KEY,
    ...RATE_LIMIT_SETTINGS,
    ...NOTIFICATION_SETTINGS,
  ]);

  if ("ip_blacklist" in body && !isValidIpBlacklistJson(String(body.ip_blacklist ?? ""))) {
    return c.json({ code: 400, message: "ip_blacklist must be a JSON array of valid IP or CIDR strings" }, 400);
  }

  // 导入文件可能来自不可信来源：审核自动化规则同样要在入口校验
  const spamError = validateSpamSettings(body);
  if (spamError) {
    return c.json({ code: 400, message: spamError }, 400);
  }

  // 表情设置：导入文件同样不可信，必须与 PUT /admin/settings 同一套校验（口径见 doc/emoji.md）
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
  let emojiCdnUrlsJson: string | undefined;
  if ("emoji_cdn_urls" in body) {
    const result = validateEmojiCdnUrls(body.emoji_cdn_urls);
    if (result.error) {
      return c.json({ code: 400, message: result.error }, 400);
    }
    emojiCdnUrlsJson = JSON.stringify(result.urls);
  }

  // 头像来源：与 PUT /admin/settings 同一套校验（口径见 doc/avatar.md 第 6 节）
  if (AVATAR_ENABLED_KEY in body || AVATAR_SOURCE_KEY in body || AVATAR_CUSTOM_URL_KEY in body) {
    const avatarError = validateAvatarSettings(
      {
        enabled: AVATAR_ENABLED_KEY in body ? body[AVATAR_ENABLED_KEY] : undefined,
        source: AVATAR_SOURCE_KEY in body ? body[AVATAR_SOURCE_KEY] : undefined,
        customUrl: AVATAR_CUSTOM_URL_KEY in body ? body[AVATAR_CUSTOM_URL_KEY] : undefined,
      },
      {
        source: await getSetting(c.env, AVATAR_SOURCE_KEY),
        customUrl: await getSetting(c.env, AVATAR_CUSTOM_URL_KEY),
      }
    );
    if (avatarError) {
      return c.json({ code: 400, message: avatarError }, 400);
    }
  }

  // 链接安全审查：与 PUT /admin/settings 同一套校验（口径见 doc/link_security.md）
  const linkError = validateLinkSecuritySettings(body);
  if (linkError) {
    return c.json({ code: 400, message: linkError }, 400);
  }

  // API 地址与邮箱验证开关：与 PUT /admin/settings 同一套校验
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
    const dependencyError = validateApiUrlDependents(body, await getAllSettings(c.env));
    if (dependencyError) {
      return c.json({ code: 400, message: dependencyError }, 400);
    }
  }

  // 第三方人机验证（Turnstile / hCaptcha）：与 PUT /admin/settings 同一套校验
  if (VERIFY_PROVIDER_KEY in body) {
    const providerError = validateVerifyProvider(body[VERIFY_PROVIDER_KEY]);
    if (providerError) {
      return c.json({ code: 400, message: providerError }, 400);
    }
  }
  if (hasVerifyProviderDependencyKey(body)) {
    const providerDependencyError = validateVerifyProviderDependents(
      body,
      await getAllSettings(c.env)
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

  // 邮件日志保留天数：与 PUT /admin/settings 同一套校验（0–3650，0 = 永久保留）
  if ("mail_log_retention_days" in body) {
    const retentionError = validateMailLogRetentionDays(body.mail_log_retention_days);
    if (retentionError) {
      return c.json({ code: 400, message: retentionError }, 400);
    }
  }
  if (WEBHOOK_LOG_RETENTION_KEY in body) {
    const retentionError = validateWebhookLogRetentionDays(body[WEBHOOK_LOG_RETENTION_KEY]);
    if (retentionError) {
      return c.json({ code: 400, message: retentionError }, 400);
    }
  }
  if (COMMENT_CLOSE_AFTER_DAYS_KEY in body) {
    const closeError = validateCommentCloseAfterDays(body[COMMENT_CLOSE_AFTER_DAYS_KEY]);
    if (closeError) {
      return c.json({ code: 400, message: closeError }, 400);
    }
  }

  // 评论功能设置：与 PUT /admin/settings 同一套校验（导入文件同样不可信）
  const commentFeatureError = validateCommentFeatureSettings(body);
  if (commentFeatureError) {
    return c.json({ code: 400, message: commentFeatureError }, 400);
  }
  const rateLimitError = validateRateLimitSettings(body);
  if (rateLimitError) {
    return c.json({ code: 400, message: rateLimitError }, 400);
  }
  const notificationError = validateNotificationSettings(body);
  if (notificationError) {
    return c.json({ code: 400, message: notificationError }, 400);
  }

  // 多管理员邮箱：与 PUT /admin/settings 同一套校验（口径见 doc/admin_emails.md）
  const adminConfig = await getAdminConfig(c.env);
  const adminWrite = validateAdminSettingsBody(body, adminConfig.admins);
  if (adminWrite.error) {
    return c.json({ code: 400, message: adminWrite.error }, 400);
  }

  const updated: string[] = [];
  for (const [key, value] of Object.entries(body)) {
    if (!allowList.has(key) || value === undefined || value === null) continue;
    // 导出的敏感字段是空串：留空表示「未修改」，不得覆盖已有值
    if (SENSITIVE_SETTINGS.has(key) && String(value) === "") continue;
    // 与 PUT /admin/settings 一致：存归一化后的值（开关小写、地址去空格、列表重新序列化）
    if (key === "emoji_enabled") await setSetting(c.env, key, normalizeEmojiEnabled(value));
    else if (key === "emoji_cdn_url") await setSetting(c.env, key, String(value).trim());
    else if (key === "emoji_cdn_urls") await setSetting(c.env, key, emojiCdnUrlsJson ?? '[]');
    else if (key === AVATAR_ENABLED_KEY) await setSetting(c.env, key, normalizeAvatarEnabled(value));
    else if (key === AVATAR_SOURCE_KEY) await setSetting(c.env, key, normalizeAvatarSource(String(value)));
    else if (key === AVATAR_CUSTOM_URL_KEY) await setSetting(c.env, key, normalizeAvatarCustomUrl(value));
    else if (key === ADMIN_EMAILS_KEY) await setSetting(c.env, key, adminWrite.adminEmailsJson ?? '[]');
    else if (key === NOTIFY_EMAIL_KEY) await setSetting(c.env, key, adminWrite.notifyEmail ?? '');
    else if (LINK_SWITCH_KEYS.includes(key as (typeof LINK_SWITCH_KEYS)[number])) {
      await setSetting(c.env, key, normalizeSwitch(value));
    } else if (key === LINK_DORMANT_DAYS_KEY) await setSetting(c.env, key, String(parseDormantDays(value)));
    else if (key === MAIL_LOG_RETENTION_KEY) {
      await setSetting(c.env, key, String(resolveMailLogRetentionDays(value)));
    } else if (key === WEBHOOK_LOG_RETENTION_KEY) {
      await setSetting(c.env, key, String(resolveWebhookLogRetentionDays(value)));
    } else if (key === COMMENT_CLOSE_AFTER_DAYS_KEY) {
      await setSetting(c.env, key, String(resolveCommentCloseAfterDays(value)));
    } else if (key === VERIFY_BASE_URL_KEY) await setSetting(c.env, key, normalizeVerifyBaseUrl(value));
    else if (key === EMAIL_VERIFY_ENABLED_KEY) await setSetting(c.env, key, normalizeEmailVerifyEnabled(value));
    else if (key === VERIFY_PROVIDER_KEY) await setSetting(c.env, key, normalizeVerifyProvider(value));
    else if (key === CAP_INSTANCE_URL_KEY) await setSetting(c.env, key, normalizeVerifyBaseUrl(value));
    else if (key === CAP_WIDGET_URL_KEY) await setSetting(c.env, key, normalizeVerifyProviderKey(value));
    else if (key === TURNSTILE_SITE_KEY || key === HCAPTCHA_SITE_KEY || key === CAP_SITE_KEY) {
      await setSetting(c.env, key, normalizeVerifyProviderKey(value));
    } else if (key === TURNSTILE_SECRET_KEY || key === HCAPTCHA_SECRET_KEY || key === CAP_SECRET_KEY) {
      const secret = normalizeVerifyProviderKey(value);
      if (secret === '') continue;
      await setSetting(c.env, key, secret);
    }
    else if (COMMENT_SWITCH_KEYS.includes(key as (typeof COMMENT_SWITCH_KEYS)[number])) {
      await setSetting(c.env, key, normalizeCommentSwitch(value));
    } else if (key === COMMENT_SORT_ORDER_KEY) {
      await setSetting(c.env, key, normalizeCommentSortOrder(value));
    } else if (key === COMMENT_SORT_OPTIONS_KEY) {
      await setSetting(c.env, key, normalizeCommentSortOptions(value));
    } else if (key === ADMIN_TOKEN_TTL_MINUTES_KEY) {
      await setSetting(c.env, key, normalizeAdminTokenTtl(value));
    } else if (normalizeRateLimitSetting(key, value) !== null) {
      await setSetting(c.env, key, normalizeRateLimitSetting(key, value)!);
    } else if (normalizeNotificationSetting(key, value) !== null) {
      await setSetting(c.env, key, normalizeNotificationSetting(key, value)!);
    } else if (key === "admin_email") await setSetting(c.env, key, String(value));
    else await setSetting(c.env, key, String(value));
    updated.push(key);
  }

  return c.json({
    code: 200,
    message: `设置导入完成，已更新 ${updated.length} 项`,
    data: { updated },
  });
};
