import type { Context } from "hono";
import { generateTempKey } from "../../utils/security/security";
import { checkAdminCredentials, getSetting, isDefaultAdmin } from "../../utils/settings/settings";
import {
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  resolveAdminTokenTtlMinutes,
} from "../../utils/comment/commentFeatures";
import { getClientIP } from "../../utils/security/ip";
import LogService from "../../utils/core/log";
import { isIPBlocked, recordFailedAttempt, recordSuccessfulLogin } from "../../utils/security/ipSecurity";
import {
  LOGIN_ATTEMPT_LIMIT_KEY,
  LOGIN_ATTEMPT_WINDOW_MINUTES_KEY,
  LOGIN_LOCKOUT_MINUTES_KEY,
  resolveLoginRateLimitPolicy,
} from "../../utils/security/rateLimitConfig";
import { recordAdminLoginHistory } from "../../utils/security/loginHistory";

export default async (c: Context): Promise<Response> => {
  const data = await c.req.json().catch(() => null);
  const ip = getClientIP(c);
  const userAgent = c.req.header("user-agent") || "";
  const [attemptLimitRaw, lockoutRaw, attemptWindowRaw] = await Promise.all([
    getSetting(LOGIN_ATTEMPT_LIMIT_KEY),
    getSetting(LOGIN_LOCKOUT_MINUTES_KEY),
    getSetting(LOGIN_ATTEMPT_WINDOW_MINUTES_KEY),
  ]);
  const loginPolicy = resolveLoginRateLimitPolicy(attemptLimitRaw, lockoutRaw, attemptWindowRaw);

  // 类型校验：非字符串（如 {"password":{}}）直接 400，
  // 否则 bcrypt 会抛错并被全局 handler 吞成 500，而该次失败不会计入锁定计数
  if (typeof data?.name !== "string" || typeof data?.password !== "string") {
    return c.json({ code: 400, message: "name and password must be strings" }, 400);
  }

  // 检查IP是否被阻止
  if (isIPBlocked(ip)) {
    LogService.warn("Blocked IP attempted to login", { ip });
    await recordAdminLoginHistory({
      username: typeof data?.name === "string" ? data.name : "",
      ip,
      userAgent,
      success: false,
      reason: "ip_blocked",
    });
    return c.json(
      {
        code: 403,
        message: "IP is blocked due to multiple failed login attempts",
      },
      403
    );
  }

  if (!(await checkAdminCredentials(data.name, data.password))) {
    const isBlocked = recordFailedAttempt(ip, loginPolicy);
    LogService.warn("Login failed", { ip, failedAttempts: isBlocked });
    await recordAdminLoginHistory({ username: data.name, ip, userAgent, success: false, reason: "invalid_credentials" });
    if (isBlocked) {
      return c.json(
        {
          code: 403,
          message: "IP is blocked due to multiple failed login attempts",
        },
        403
      );
    }
    return c.json({ code: 401, message: "Invalid username or password" }, 401);
  }

  // 登录成功后清除失败尝试记录
  recordSuccessfulLogin(ip);
  await recordAdminLoginHistory({ username: data.name, ip, userAgent, success: true });
  LogService.info("Login successful", { ip });

  // 生成临时密钥（键为随机 ID，不再使用用户名）
  // 有效期来自设置项 admin_token_ttl_minutes（默认 60 分钟；脏值 / 越界由 resolve 函数兜底）
  const ttlMinutes = resolveAdminTokenTtlMinutes(await getSetting(ADMIN_TOKEN_TTL_MINUTES_KEY));
  const tempKey = await generateTempKey(ttlMinutes * 60 * 1000, {
    ip,
    userAgent,
    user: data.name,
  });
  const needChangePassword = await isDefaultAdmin();

  return c.json({
    code: 200,
    message: "Login successful",
    token: tempKey,
    needChangePassword,
  });
};
