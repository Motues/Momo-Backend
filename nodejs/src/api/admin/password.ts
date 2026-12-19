import type { Context } from "hono";
import { DEFAULT_ADMIN_PASSWORD, checkAdminCredentials, changeAdminName, changeAdminPassword } from "../../utils/settings/settings";
import { checkKey, extractToken, clearAllTempKeys } from "../../utils/security/security";
import LogService from "../../utils/core/log";

export default async (c: Context): Promise<Response> => {
  const authHeader = c.req.header("Authorization") || "";
  const key = extractToken(authHeader);
  if (!key || !checkKey(key)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }

  const body = await c.req.json().catch(() => null);
  const { old_name, old_password, new_name, new_password } = (body ?? {}) as Record<string, unknown>;

  if (
    typeof old_name !== "string" || typeof old_password !== "string" ||
    typeof new_name !== "string" ||
    (new_password !== undefined && typeof new_password !== "string") ||
    !old_name || !old_password || !new_name
  ) {
    return c.json(
      { code: 400, message: "old_name, old_password, new_name, new_password are required" },
      400
    );
  }

  // new_password 可省略/留空：仅修改用户名时保留原密码（历史短密码也不会被误拒）。
  // 若同时改密，则最小长度与 Go/Worker 统一为 8 位（C10）。
  const nextPassword = typeof new_password === "string" ? new_password : "";
  const changingPassword = nextPassword !== "";
  if (!changingPassword && new_name === old_name) {
    return c.json(
      { code: 400, message: "old_name, old_password, new_name, new_password are required" },
      400
    );
  }
  if (
    changingPassword &&
    (nextPassword === DEFAULT_ADMIN_PASSWORD || nextPassword === new_name || nextPassword === old_name)
  ) {
    return c.json(
      { code: 400, message: "New password must not be the default password or the username" },
      400
    );
  }
  if (changingPassword && nextPassword.length < 8) {
    return c.json({ code: 400, message: "New password must be at least 8 characters" }, 400);
  }

  // 验证旧凭据
  const valid = await checkAdminCredentials(old_name, old_password);
  if (!valid) {
    return c.json({ code: 401, message: "Current credentials are incorrect" }, 401);
  }

  // 更新用户名；仅在提供了新密码时同时更新密码
  if (changingPassword) {
    await changeAdminPassword(new_name, nextPassword);
  } else {
    await changeAdminName(new_name, old_password);
  }

  // 吊销全部已签发的会话：改密后旧 token 立即失效
  clearAllTempKeys();

  LogService.info("Admin credentials changed", { oldName: old_name, newName: new_name });

  return c.json({
    code: 200,
    message: "Admin credentials updated successfully. Please login again.",
  });
};
