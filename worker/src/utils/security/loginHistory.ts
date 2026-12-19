import { Bindings } from '../../bindings';

export interface AdminLoginHistoryInput {
  username: string;
  ip: string;
  userAgent: string;
  success: boolean;
  reason?: string;
}

/** 记录一次管理员登录尝试；写入失败不影响登录响应 */
export async function recordAdminLoginHistory(env: Bindings, input: AdminLoginHistoryInput): Promise<void> {
  try {
    await env.MOMO_DB.prepare(`
      INSERT INTO AdminLoginHistory (created_at, username, ip, user_agent, success, reason)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
      .bind(
        Date.now(),
        String(input.username ?? '').slice(0, 100),
        String(input.ip ?? '').slice(0, 100),
        String(input.userAgent ?? '').slice(0, 500),
        input.success ? 1 : 0,
        String(input.reason ?? '').slice(0, 100)
      )
      .run();
  } catch (error) {
    console.warn('[login-history] record failed:', error);
  }
}

export async function getAdminLoginHistory(env: Bindings, limit = 50) {
  try {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const { results } = await env.MOMO_DB.prepare(
      'SELECT * FROM AdminLoginHistory ORDER BY created_at DESC, id DESC LIMIT ?'
    )
      .bind(safeLimit)
      .all<any>();
    return (results || []).map((row: any) => ({
      time: new Date(Number(row.created_at)).toISOString(),
      username: row.username || '',
      ip: row.ip || '',
      userAgent: row.user_agent || '',
      success: Number(row.success) === 1,
      reason: row.reason || '',
    }));
  } catch (error) {
    console.warn('[login-history] list failed:', error);
    return [];
  }
}
