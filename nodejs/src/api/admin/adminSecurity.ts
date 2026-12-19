import type { Context } from "hono";
import {
  checkKey,
  clearAllTempKeys,
  extractToken,
  listTempKeySessions,
} from "../../utils/security/security";
import { getAdminLoginHistory } from "../../utils/security/loginHistory";

function checkAuth(c: Context): boolean {
  const authHeader = c.req.header("Authorization") || "";
  const key = extractToken(authHeader);
  return Boolean(key && checkKey(key));
}

/** 当前会话列表 + 登录历史 */
export async function getSecuritySessions(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  const currentToken = extractToken(c.req.header("Authorization") || "");
  const sessions = listTempKeySessions(currentToken);
  const history = await getAdminLoginHistory(50);
  return c.json({
    code: 200,
    message: "Sessions fetched",
    data: { sessions, history },
  });
}

/** 吊销全部管理员会话（包括当前会话） */
export async function revokeAllSessions(c: Context): Promise<Response> {
  if (!checkAuth(c)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  clearAllTempKeys();
  return c.json({ code: 200, message: "All sessions revoked" });
}
