import type { Context } from "hono";
import { getClientIP } from "../../utils/security/ip";
import {
  checkVerifyDomain,
  createTicket,
  getDifficulty,
  isVerifyEnabled,
  verifySolution,
  TICKET_TTL_SECONDS,
  VERIFY_PROTOCOL_VERSION,
} from "../../utils/verify/verify";
import {
  getExpectedProviderHost,
  getProviderConfig,
  verifyProviderToken,
} from "../../utils/verify/provider";
import { sanitizePostSlug } from "../../utils/security/security";
import { recordVerifyEvent } from "../../orm/verifyRecordService";
import LogService from "../../utils/core/log";
import { allowRequest } from "../../utils/security/rateLimit";
import { getSetting } from "../../utils/settings/settings";
import {
  VERIFY_SOLUTION_RATE_LIMIT_KEY,
  VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY,
  resolveVerifySolutionRateLimit,
  resolveVerifySolutionRateWindowSeconds,
} from "../../utils/security/rateLimitConfig";

/**
 * 校验无感验证答案并签发票据（POST /api/verify/solution）
 *
 * 请求体（协议 v2）: { post_slug, prefix, sig, nonces: string[], elapsed_ms, hp?, post_url? }
 * 成功返回 ticket，前端在提交评论时带上。
 *
 * 兼容性：v1 客户端提交的是单个 `nonce` 字段，没有 `nonces`。
 * 这种情况下 prefix 载荷里的 v 仍是 1，verifySolution 会返回 PROTOCOL_OUTDATED，
 * 让旧版组件与「答案算错」区分开，便于排障与前端提示升级。
 *
 * 来源域名绑定：开启时先校验来源命中白名单（fail-closed），再用本次请求观测到的来源
 * 哈希与挑战载荷里的 `org` 比对；签出的票据同样带上 `org`，投评论时还要再比一次。
 */
export default async (c: Context): Promise<Response> => {
  try {
    const ip = getClientIP(c);
    const [rateLimitRaw, rateWindowRaw] = await Promise.all([
      getSetting(VERIFY_SOLUTION_RATE_LIMIT_KEY),
      getSetting(VERIFY_SOLUTION_RATE_WINDOW_SECONDS_KEY),
    ]);
    const rateLimit = resolveVerifySolutionRateLimit(rateLimitRaw);
    const rateWindowMs = resolveVerifySolutionRateWindowSeconds(rateWindowRaw) * 1000;
    if (rateLimit > 0 && !allowRequest(`verify:solution:${ip}`, rateLimit, rateWindowMs)) {
      return c.json({ code: 429, message: "Too many requests. Please slow down." }, 429);
    }

    if (!(await isVerifyEnabled())) {
      return c.json({
        code: 200,
        message: "Verification disabled",
        data: { enabled: false, version: VERIFY_PROTOCOL_VERSION },
      });
    }

    const data = await c.req.json();
    const postSlug = sanitizePostSlug(data?.post_slug);
    const elapsedMs = Number(data?.elapsed_ms);
    const providerConfig = await getProviderConfig();
    const externalProvider =
      providerConfig.provider === "pow" ? null : providerConfig.provider;
    const isPow = externalProvider === null;
    // 记录用的公共字段：即使校验失败也尽量把「是哪一次认证」记下来
    const recordBase = {
      challengeId: isPow
        ? extractChallengeId(data?.prefix)
        : sanitizeProviderChallengeId(data?.challenge_id),
      elapsedMs: Number.isFinite(elapsedMs) ? elapsedMs : null,
      // 第三方模式没有哈希难度，记为 NULL；pow 模式仍记录总期望哈希次数
      difficulty: isPow ? await getDifficulty() : null,
      postSlug,
      ip,
    };

    // 来源域名绑定：必须在动手算力校验之前拒绝，白名单外的站点连挑战都不该拿到。
    const domain = await checkVerifyDomain({
      origin: c.req.header("origin"),
      referer: c.req.header("referer"),
      postUrl: data?.post_url,
    });
    if (!domain.ok) {
      LogService.warn("拒绝来源未授权的验证答案提交", { decision: domain.decision, origin: domain.origin, ip });
      await recordVerifyEvent({
        event: "fail",
        reason: `domain:${domain.decision}`,
        origin: domain.origin,
        ...recordBase,
      });
      return c.json(
        {
          code: 403,
          message: "Request source is not allowed. Add this site to the allow-origin list in the dashboard.",
          reason: "DOMAIN_NOT_ALLOWED",
        },
        403
      );
    }

    // 蜜罐字段被填写 => 认定为脚本，静默拒绝
    const honeypot = data?.hp;
    if (honeypot !== undefined && honeypot !== null && String(honeypot).trim() !== "") {
      LogService.warn("人机验证蜜罐命中，已拒绝:", { ip });
      await recordVerifyEvent({ event: "fail", reason: "honeypot", origin: domain.origin, ...recordBase });
      return c.json({ code: 403, message: "Verification failed", reason: "honeypot" }, 403);
    }

    // 第三方人机验证（Turnstile / hCaptcha）：provider 由服务端当前设置决定，忽略请求体 provider。
    if (externalProvider !== null) {
      if (!providerConfig.ready) {
        LogService.error("人机验证第三方配置缺失，拒绝校验答案", {
          provider: providerConfig.provider,
          ip,
        });
        return c.json({ code: 500, message: "Internal server error" }, 500);
      }

      const rawToken = data?.provider_token;
      if (
        rawToken === undefined ||
        rawToken === null ||
        (typeof rawToken === "string" && rawToken.trim() === "")
      ) {
        await recordVerifyEvent({
          event: "fail",
          reason: "missing provider token",
          origin: domain.origin,
          ...recordBase,
        });
        return c.json(
          { code: 403, message: "Verification failed", reason: "missing provider token" },
          403
        );
      }
      if (typeof rawToken !== "string") {
        await recordVerifyEvent({
          event: "fail",
          reason: "malformed provider token",
          origin: domain.origin,
          ...recordBase,
        });
        return c.json(
          { code: 403, message: "Verification failed", reason: "malformed provider token" },
          403
        );
      }
      const token = rawToken.trim();
      if (token.length < 1 || token.length > 8192) {
        await recordVerifyEvent({
          event: "fail",
          reason: "malformed provider token",
          origin: domain.origin,
          ...recordBase,
        });
        return c.json(
          { code: 403, message: "Verification failed", reason: "malformed provider token" },
          403
        );
      }

      const expectedHost = getExpectedProviderHost({
        origin: c.req.header("origin"),
        referer: c.req.header("referer"),
        postUrl: data?.post_url,
      });
      const providerResult = await verifyProviderToken({
        provider: externalProvider,
        token,
        siteKey: providerConfig.siteKey,
        secretKey: providerConfig.secretKey,
        remoteIp: ip,
        expectedHost,
        capInstanceUrl: providerConfig.instanceUrl,
      });
      if (!providerResult.ok) {
        await recordVerifyEvent({
          event: "fail",
          reason: providerResult.reason,
          origin: domain.origin,
          ...recordBase,
        });
        return c.json(
          { code: 403, message: "Verification failed", reason: providerResult.reason },
          403
        );
      }

      const ticket = await createTicket(ip, postSlug, domain.orgHash);
      await recordVerifyEvent({ event: "pass", origin: domain.origin, ...recordBase });
      return c.json({
        code: 200,
        message: "Verification passed",
        data: {
          enabled: true,
          version: VERIFY_PROTOCOL_VERSION,
          ticket,
          expires_in: TICKET_TTL_SECONDS,
        },
      });
    }

    const check = await verifySolution({
      prefix: String(data?.prefix || ""),
      sig: String(data?.sig || ""),
      nonces: data?.nonces,
      elapsedMs: Number(data?.elapsed_ms),
      ip,
      // 必须与签发挑战时的 post_slug 完全一致（挑战载荷里的 slug 由签名保护）
      postSlug,
      orgHash: domain.orgHash,
      instr: data?.instr,
    });

    if (!check.ok) {
      await recordVerifyEvent({ event: "fail", reason: check.reason, origin: domain.origin, ...recordBase });
      return c.json({ code: 403, message: "Verification failed", reason: check.reason }, 403);
    }

    const ticket = await createTicket(ip, postSlug, domain.orgHash);
    await recordVerifyEvent({ event: "pass", origin: domain.origin, ...recordBase });
    return c.json({
      code: 200,
      message: "Verification passed",
      data: { enabled: true, version: VERIFY_PROTOCOL_VERSION, ticket, expires_in: TICKET_TTL_SECONDS },
    });
  } catch (error) {
    LogService.error("验证答案校验异常:", error);
    return c.json({ code: 500, message: "Internal server error" }, 500);
  }
};

/**
 * 从挑战 prefix 里取出挑战 id（cid），仅用于把同一次认证的记录串起来。
 *
 * 这里**不做任何可信性判断**（签名校验是 verifySolution 的职责）：拿到的 cid
 * 只是被当作不透明的分组标签，因此必须严格限制长度与类型，避免把攻击者构造的
 * 超长内容写进记录表。取不到就返回 null，记录照常写入。
 */
function extractChallengeId(prefix: unknown): string | null {
  if (typeof prefix !== "string" || prefix.length === 0 || prefix.length > 4096) return null;
  try {
    const json = Buffer.from(prefix.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    const payload = JSON.parse(json) as { cid?: unknown };
    const cid = payload?.cid;
    if (typeof cid !== "string" || cid.length === 0 || cid.length > 64) return null;
    return cid;
  } catch {
    return null;
  }
}

/** 第三方模式 challenge_id 只用于日志串联，不参与安全判定；限制长度避免写入超长内容。 */
function sanitizeProviderChallengeId(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return null;
  return value;
}
