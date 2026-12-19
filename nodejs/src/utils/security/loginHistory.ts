import { desc } from "drizzle-orm";
import { db, schema } from "../../orm/client";
import LogService from "../core/log";

export interface AdminLoginHistoryInput {
  username: string;
  ip: string;
  userAgent: string;
  success: boolean;
  reason?: string;
}

/** 记录一次管理员登录尝试；日志写入失败不影响登录响应 */
export async function recordAdminLoginHistory(input: AdminLoginHistoryInput): Promise<void> {
  try {
    db.insert(schema.adminLoginHistory)
      .values({
        created_at: Date.now(),
        username: String(input.username ?? "").slice(0, 100),
        ip: String(input.ip ?? "").slice(0, 100),
        user_agent: String(input.userAgent ?? "").slice(0, 500),
        success: input.success ? 1 : 0,
        reason: String(input.reason ?? "").slice(0, 100),
      })
      .run();
  } catch (error) {
    LogService.error("Failed to record admin login history:", error);
  }
}

export async function getAdminLoginHistory(limit = 50) {
  try {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const rows = db
      .select()
      .from(schema.adminLoginHistory)
      .orderBy(desc(schema.adminLoginHistory.created_at), desc(schema.adminLoginHistory.id))
      .limit(safeLimit)
      .all();
    return rows.map((row) => ({
      time: new Date(row.created_at).toISOString(),
      username: row.username,
      ip: row.ip,
      userAgent: row.user_agent,
      success: row.success === 1,
      reason: row.reason,
    }));
  } catch (error) {
    LogService.error("Failed to read admin login history:", error);
    return [];
  }
}
