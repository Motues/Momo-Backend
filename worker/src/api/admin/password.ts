import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { DEFAULT_ADMIN_PASSWORD, checkAdminCredentials, changeAdminName, changeAdminPassword } from '../../utils/settings/settings';

/** 吊销全部已签发的会话（改密/登出后调用） */
async function revokeAllTokens(env: Bindings, exceptToken?: string) {
  let cursor: string | undefined;
  do {
    const listed = await env.MOMO_AUTH_KV.list({ prefix: 'token:', cursor });
    for (const key of listed.keys) {
      if (exceptToken && key.name === `token:${exceptToken}`) continue;
      await env.MOMO_AUTH_KV.delete(key.name);
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
}

export const changePassword = async (c: Context<{ Bindings: Bindings }>) => {
  const body = await c.req.json().catch(() => null);
  const { old_name, old_password, new_name, new_password } = (body ?? {}) as Record<string, unknown>;

  if (
    typeof old_name !== 'string' || typeof old_password !== 'string' ||
    typeof new_name !== 'string' ||
    (new_password !== undefined && typeof new_password !== 'string') ||
    !old_name || !old_password || !new_name
  ) {
    return c.json({ code: 400, message: "old_name, old_password, new_name, new_password are required" }, 400);
  }

  // new_password 可省略/留空：仅修改用户名时保留原密码（历史短密码不会被误拒）。
  // 若同时改密，则最小长度与 Node/Go 统一为 8 位（C10）。
  const nextPassword = typeof new_password === 'string' ? new_password : '';
  const changingPassword = nextPassword !== '';
  if (!changingPassword && new_name === old_name) {
    return c.json({ code: 400, message: "old_name, old_password, new_name, new_password are required" }, 400);
  }
  if (
    changingPassword &&
    (nextPassword === DEFAULT_ADMIN_PASSWORD || nextPassword === new_name || nextPassword === old_name)
  ) {
    return c.json({ code: 400, message: "New password must not be the default password or the username" }, 400);
  }
  if (changingPassword && nextPassword.length < 8) {
    return c.json({ code: 400, message: "New password must be at least 8 characters" }, 400);
  }

  const valid = await checkAdminCredentials(c.env, old_name, old_password);
  if (!valid) {
    return c.json({ code: 401, message: "Current credentials are incorrect" }, 401);
  }

  if (changingPassword) {
    await changeAdminPassword(c.env, new_name, nextPassword);
  } else {
    await changeAdminName(c.env, new_name, old_password);
  }

  // 吊销全部已签发的 token：改密后旧 token 立即失效
  const currentToken = c.req.header('Authorization')?.replace('Bearer ', '');
  await revokeAllTokens(c.env, currentToken);

  console.log(`Admin credentials changed: ${old_name} -> ${new_name}`);

  return c.json({
    code: 200,
    message: "Admin credentials updated successfully. Please login again.",
  });
};

export const adminLogout = async (c: Context<{ Bindings: Bindings }>) => {
  const token = c.req.header('Authorization')?.replace('Bearer ', '');
  if (token) {
    await c.env.MOMO_AUTH_KV.delete(`token:${token}`);
  }
  return c.json({ code: 200, message: "Logged out" });
};
