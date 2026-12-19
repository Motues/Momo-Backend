import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { sha256Hex } from '../../utils/settings/adminEmails';
import { getAdminLoginHistory } from '../../utils/security/loginHistory';

/** 当前会话列表 + 登录历史 */
export const getSecuritySessions = async (c: Context<{ Bindings: Bindings }>) => {
  const currentToken = c.req.header('Authorization')?.replace('Bearer ', '') || '';
  const sessions: Array<{
    id: string;
    current: boolean;
    ip: string;
    userAgent: string;
    user: string;
    createdAt: string;
    expiresAt: string;
  }> = [];
  let cursor: string | undefined;
  do {
    const listed = await c.env.MOMO_AUTH_KV.list({ prefix: 'token:', cursor });
    for (const key of listed.keys) {
      const token = key.name.slice('token:'.length);
      const raw = await c.env.MOMO_AUTH_KV.get(key.name);
      if (!raw) continue;
      let data: any = {};
      try {
        data = JSON.parse(raw);
      } catch {
        data = {};
      }
      sessions.push({
        id: (await sha256Hex(token)).slice(0, 16),
        current: token === currentToken,
        ip: String(data.ip || ''),
        userAgent: String(data.userAgent || ''),
        user: String(data.user || ''),
        createdAt: String(data.createdAt || ''),
        expiresAt: String(data.expiresAt || ''),
      });
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
  sessions.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const history = await getAdminLoginHistory(c.env, 50);
  return c.json({
    code: 200,
    message: 'Sessions fetched',
    data: { sessions, history },
  });
};

/** 吊销全部管理员会话（包括当前会话） */
export const revokeAllSessions = async (c: Context<{ Bindings: Bindings }>) => {
  let cursor: string | undefined;
  do {
    const listed = await c.env.MOMO_AUTH_KV.list({ prefix: 'token:', cursor });
    for (const key of listed.keys) {
      await c.env.MOMO_AUTH_KV.delete(key.name);
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
  return c.json({ code: 200, message: 'All sessions revoked' });
};
