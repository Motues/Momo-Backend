import { allowRequest } from "./rateLimit";

/**
 * 邮件令牌 / 链接确认类公开端点的固定限流（三端一致）：
 * 同一 IP 每 60 秒最多 30 次，所有令牌端点共享同一个桶。
 */
export const PUBLIC_TOKEN_RATE_LIMIT = 30;
export const PUBLIC_TOKEN_RATE_WINDOW_MS = 60 * 1000;

export function allowPublicTokenRequest(ip: string): boolean {
  return allowRequest(`public-token:${ip}`, PUBLIC_TOKEN_RATE_LIMIT, PUBLIC_TOKEN_RATE_WINDOW_MS);
}
