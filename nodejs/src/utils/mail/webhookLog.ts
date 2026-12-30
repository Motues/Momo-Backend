import { desc, eq, gte, like, or, and, count, sql } from "drizzle-orm";
import { db, schema } from "../../orm/client";
import { getSetting } from "../settings/settings";

/**
 * Webhook 投递日志（管理面板「通知设置 → Webhook」的数据源）。
 *
 * 只记录真正尝试过的推送（webhook_url 为空或事件未订阅时不记录）；
 * 不保存 webhook URL 与消息正文，避免把 URL 里的密钥或评论内容落库。
 * 保留天数由设置项 webhook_log_retention_days 决定（默认 30 天，0 = 永久保留），
 * 写日志时顺手清理过期行，列表接口也只返回窗口内的行。
 */

/** Webhook 事件（三端逐字一致；顺序同时决定 webhook_events 归一化顺序） */
export const WEBHOOK_EVENT_VALUES = [
  "new_comment",
  "pending_comment",
  "comment_approved",
  "comment_rejected",
  "verify_failed",
  "mail_failed",
  "dormant_notice",
  "mail_retry_exhausted",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENT_VALUES)[number];

/** WebhookLog.event 额外允许测试发送的 event 名 */
export const WEBHOOK_LOG_EVENT_VALUES = [...WEBHOOK_EVENT_VALUES, "test"] as const;

export const WEBHOOK_LOG_STATUSES = ["sent", "failed"] as const;
export type WebhookLogStatus = (typeof WEBHOOK_LOG_STATUSES)[number];

/** 保留天数的设置键（面板「通知设置 → Webhook」写入） */
export const WEBHOOK_LOG_RETENTION_KEY = "webhook_log_retention_days";
/** 默认保留天数（未配置 / 脏值时的回退值） */
export const WEBHOOK_LOG_RETENTION_DAYS = 30;
/** 保留天数上限（与邮件日志 / 认证记录同一口径） */
export const MAX_WEBHOOK_LOG_RETENTION_DAYS = 3650;
/** 非法保留天数的错误文案（三端逐字一致） */
export const WEBHOOK_LOG_RETENTION_ERROR = `webhook_log_retention_days 必须是 0-${MAX_WEBHOOK_LOG_RETENTION_DAYS} 之间的整数`;

const MAX_ERROR_LENGTH = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

export function resolveWebhookLogRetentionDays(raw: unknown): number {
  const text = String(raw ?? "").trim();
  if (text === "") return WEBHOOK_LOG_RETENTION_DAYS;
  if (!/^-?\d+$/.test(text)) return WEBHOOK_LOG_RETENTION_DAYS;
  const days = Number(text);
  if (!Number.isFinite(days)) return WEBHOOK_LOG_RETENTION_DAYS;
  if (days <= 0) return 0;
  return Math.min(days, MAX_WEBHOOK_LOG_RETENTION_DAYS);
}

export function validateWebhookLogRetentionDays(raw: unknown): string | null {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) return WEBHOOK_LOG_RETENTION_ERROR;
  const days = Number(text);
  if (!Number.isFinite(days) || days > MAX_WEBHOOK_LOG_RETENTION_DAYS) {
    return WEBHOOK_LOG_RETENTION_ERROR;
  }
  return null;
}

export async function getWebhookLogRetentionDays(): Promise<number> {
  return resolveWebhookLogRetentionDays(await getSetting(WEBHOOK_LOG_RETENTION_KEY));
}

const retentionCutoff = (days: number, nowMs: number = Date.now()): string | null =>
  days > 0 ? new Date(nowMs - days * DAY_MS).toISOString() : null;

const errorMessage = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return text.length > MAX_ERROR_LENGTH ? `${text.slice(0, MAX_ERROR_LENGTH)}…` : text;
};

/**
 * 写一条 Webhook 投递日志并清理过期行；失败只打服务端日志，绝不影响推送结果。
 */
export async function logWebhookDelivery(entry: {
  event: string;
  type: string;
  status: WebhookLogStatus;
  statusCode?: number | null;
  durationMs: number;
  error?: unknown;
}): Promise<void> {
  try {
    const nowMs = Date.now();
    const days = await getWebhookLogRetentionDays();
    const statusCode =
      typeof entry.statusCode === "number" && Number.isFinite(entry.statusCode)
        ? Math.trunc(entry.statusCode)
        : null;
    const durationMs =
      typeof entry.durationMs === "number" && Number.isFinite(entry.durationMs)
        ? Math.max(0, Math.trunc(entry.durationMs))
        : 0;
    db.insert(schema.webhookLogs)
      .values({
        event: String(entry.event ?? ""),
        type: String(entry.type ?? "generic"),
        status: entry.status,
        status_code: statusCode,
        duration_ms: durationMs,
        error: entry.status === "failed" ? errorMessage(entry.error) : null,
        created_at: new Date(nowMs).toISOString(),
      })
      .run();
    const cutoff = retentionCutoff(days, nowMs);
    if (cutoff) {
      db.run(sql`DELETE FROM "WebhookLog" WHERE "created_at" < ${cutoff}`);
    }
  } catch (error) {
    console.error("[webhookLog] 写入 Webhook 日志失败:", error);
  }
}

export interface WebhookLogListResult {
  list: {
    id: number;
    event: string;
    type: string;
    status: string;
    statusCode: number | null;
    durationMs: number;
    error: string;
    createdAt: string;
  }[];
  total: number;
  page: number;
  pageSize: number;
  retentionDays: number;
}

export async function listWebhookLogs(options: {
  page?: number;
  pageSize?: number;
  status?: string;
  event?: string;
  search?: string;
}): Promise<WebhookLogListResult> {
  const page = Math.max(1, Number(options.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(options.pageSize) || 20));
  const rawStatus = String(options.status ?? "").trim().toLowerCase();
  const wantedStatus = (WEBHOOK_LOG_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : "all";
  const rawEvent = String(options.event ?? "").trim().toLowerCase();
  const wantedEvent = (WEBHOOK_LOG_EVENT_VALUES as readonly string[]).includes(rawEvent) ? rawEvent : "all";
  const keyword = String(options.search ?? "").trim();

  const retentionDays = await getWebhookLogRetentionDays();
  const cutoff = retentionCutoff(retentionDays);
  const conditions = [];
  if (cutoff) conditions.push(gte(schema.webhookLogs.created_at, cutoff));
  if (wantedStatus !== "all") conditions.push(eq(schema.webhookLogs.status, wantedStatus));
  if (wantedEvent !== "all") conditions.push(eq(schema.webhookLogs.event, wantedEvent));
  if (keyword !== "") {
    conditions.push(
      or(
        like(schema.webhookLogs.event, `%${keyword}%`),
        like(schema.webhookLogs.error, `%${keyword}%`)
      )!
    );
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const totalRow = db
    .select({ value: count() })
    .from(schema.webhookLogs)
    .where(where)
    .all() as unknown as { value: number }[];
  const total = totalRow[0]?.value ?? 0;

  const rows = db
    .select()
    .from(schema.webhookLogs)
    .where(where)
    .orderBy(desc(schema.webhookLogs.created_at), desc(schema.webhookLogs.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all() as unknown as {
    id: number;
    event: string;
    type: string;
    status: string;
    status_code: number | null;
    duration_ms: number;
    error: string | null;
    created_at: string;
  }[];

  return {
    list: rows.map((row) => ({
      id: row.id,
      event: row.event,
      type: row.type,
      status: row.status,
      statusCode: row.status_code ?? null,
      durationMs: row.duration_ms,
      error: row.error ?? "",
      createdAt: row.created_at,
    })),
    total,
    page,
    pageSize,
    retentionDays,
  };
}
