import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { checkAdminCredentials, getSetting, isDefaultAdmin } from '../../utils/settings/settings';
import {
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  resolveAdminTokenTtlSeconds,
} from '../../utils/comment/commentFeatures';
import {
  LOGIN_ATTEMPT_LIMIT_KEY,
  LOGIN_ATTEMPT_WINDOW_MINUTES_KEY,
  LOGIN_LOCKOUT_MINUTES_KEY,
  resolveLoginRateLimitPolicy,
} from '../../utils/security/rateLimitConfig';
import { recordAdminLoginHistory } from '../../utils/security/loginHistory';

export const adminLogin = async (c: Context<{ Bindings: Bindings }>) => {
  const data = await c.req.json().catch(() => null);

  // 类型校验：非字符串（如 {"password":{}}）直接 400，
  // 否则 bcrypt 会抛错变成 500，且该次失败不计入锁定计数
  if (typeof data?.name !== 'string' || typeof data?.password !== 'string') {
    return c.json({ code: 400, message: "name and password must be strings" }, 400);
  }

  // cf-connecting-ip 由 Cloudflare 在边缘覆写，客户端无法伪造
  const ip = c.req.header('cf-connecting-ip') || "127.0.0.1";
  const userAgent = c.req.header('user-agent') || '';
  
  const blockKey = `block:${ip}`;
  const attemptKey = `attempts:${ip}`;
  const [attemptLimitRaw, lockoutRaw, attemptWindowRaw] = await Promise.all([
    getSetting(c.env, LOGIN_ATTEMPT_LIMIT_KEY),
    getSetting(c.env, LOGIN_LOCKOUT_MINUTES_KEY),
    getSetting(c.env, LOGIN_ATTEMPT_WINDOW_MINUTES_KEY),
  ]);
  const loginPolicy = resolveLoginRateLimitPolicy(attemptLimitRaw, lockoutRaw, attemptWindowRaw);

  // 1. 检查 IP 是否被封禁
  const isBlocked = await c.env.MOMO_AUTH_KV.get(blockKey);
  if (isBlocked) {
    await recordAdminLoginHistory(c.env, {
      username: data.name,
      ip,
      userAgent,
      success: false,
      reason: 'ip_blocked',
    });
    return c.json({ code: 403, message: "IP is blocked due to multiple failed login attempts" }, 403);
  }

  // 2. 验证用户名密码
  const isValid = await checkAdminCredentials(c.env, data.name, data.password);

  if (!isValid) {
    // --- 登录失败逻辑 ---
    // 获取当前失败次数
    const attempts = parseInt(await c.env.MOMO_AUTH_KV.get(attemptKey) || "0") + 1;
    await recordAdminLoginHistory(c.env, {
      username: data.name,
      ip,
      userAgent,
      success: false,
      reason: 'invalid_credentials',
    });
    
    if (attempts >= loginPolicy.maxAttempts) {
      // 达到上限，按配置封禁
      await c.env.MOMO_AUTH_KV.put(blockKey, "1", { expirationTtl: loginPolicy.blockTtlSeconds });
      await c.env.MOMO_AUTH_KV.delete(attemptKey); // 清除尝试计数
      return c.json({
        code: 403,
        message: "IP is blocked due to multiple failed login attempts"
      }, 403);
    } else {
      // 记录失败次数：失败计数在配置的窗口内有效（默认 10 分钟）
      await c.env.MOMO_AUTH_KV.put(attemptKey, attempts.toString(), { expirationTtl: loginPolicy.attemptWindowSeconds });
      return c.json({
        code: 401,
        message: "Invalid username or password",
        }, 401);
    }
  }

  // --- 3. 登录成功逻辑 ---
  await c.env.MOMO_AUTH_KV.delete(attemptKey);
  await recordAdminLoginHistory(c.env, {
    username: data.name,
    ip,
    userAgent,
    success: true,
  });

  // 生成 Token (你的 tempKey)
  const tempKey = crypto.randomUUID();

  // 将 Token 存入 KV：有效期来自设置 admin_token_ttl_minutes（默认 60 分钟，脏值回落 60、
  // 越界夹取到 1–43200 分钟）。KV 的 expirationTtl 单位是秒且最小 60 秒，
  // 分钟下限为 1 恰好等于 60 秒，满足 KV 限制。不做滑动续期，登录响应也不加字段。
  const ttlSeconds = resolveAdminTokenTtlSeconds(
    await getSetting(c.env, ADMIN_TOKEN_TTL_MINUTES_KEY)
  );
  // 我们存入一个对象，包含用户名和登录 IP，增加安全性
  await c.env.MOMO_AUTH_KV.put(`token:${tempKey}`, JSON.stringify({
    user: data.name,
    ip: ip,
    userAgent: userAgent,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString()
  }), { expirationTtl: ttlSeconds });

  const needChangePassword = await isDefaultAdmin(c.env);

  return c.json({
      code: 200,
      message: "Login successful",
      token: tempKey,
      needChangePassword
  });
};
