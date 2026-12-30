import { Bindings } from '../../bindings';
import { getSetting } from '../settings/settings';

/**
 * Webhook 投递日志（WebhookLog）。
 *
 * 只记录真正尝试过的推送（webhook_url 为空或事件未订阅不记录）；
 * 不保存 webhook URL 与消息正文，避免把 URL 里的密钥或评论内容落库。
 * 保留天数由 webhook_log_retention_days 决定（默认 30 天，0 = 永久保留），
 * 写日志时顺手清理过期行，列表接口也只返回窗口内的行。
 */

/** Webhook 事件（三端逐字一致；顺序同时决定 webhook_events 归一化顺序） */
export const WEBHOOK_EVENT_VALUES = [
	'new_comment',
	'pending_comment',
	'comment_approved',
	'comment_rejected',
	'verify_failed',
	'mail_failed',
	'dormant_notice',
	'mail_retry_exhausted',
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENT_VALUES)[number];

/** WebhookLog.event 额外允许测试发送的 event 名 */
export const WEBHOOK_LOG_EVENT_VALUES = [...WEBHOOK_EVENT_VALUES, 'test'] as const;

export const WEBHOOK_LOG_STATUSES = ['sent', 'failed'] as const;
export type WebhookLogStatus = (typeof WEBHOOK_LOG_STATUSES)[number];

export const WEBHOOK_LOG_RETENTION_KEY = 'webhook_log_retention_days';
export const WEBHOOK_LOG_RETENTION_DAYS = 30;
export const MAX_WEBHOOK_LOG_RETENTION_DAYS = 3650;
export const WEBHOOK_LOG_RETENTION_ERROR = `webhook_log_retention_days 必须是 0-${MAX_WEBHOOK_LOG_RETENTION_DAYS} 之间的整数`;

export const WEBHOOK_LOG_ERROR_MAX_LENGTH = 500;
const DAY_MS = 86400000;

export function resolveWebhookLogRetentionDays(raw: unknown): number {
	const text = String(raw ?? '').trim();
	if (text === '') return WEBHOOK_LOG_RETENTION_DAYS;
	if (!/^-?\d+$/.test(text)) return WEBHOOK_LOG_RETENTION_DAYS;
	const days = Number(text);
	if (!Number.isFinite(days)) return WEBHOOK_LOG_RETENTION_DAYS;
	if (days <= 0) return 0;
	return Math.min(days, MAX_WEBHOOK_LOG_RETENTION_DAYS);
}

export function validateWebhookLogRetentionDays(raw: unknown): string | null {
	const text = String(raw ?? '').trim();
	if (!/^\d+$/.test(text)) return WEBHOOK_LOG_RETENTION_ERROR;
	const days = Number(text);
	if (!Number.isFinite(days) || days > MAX_WEBHOOK_LOG_RETENTION_DAYS) {
		return WEBHOOK_LOG_RETENTION_ERROR;
	}
	return null;
}

export async function getWebhookLogRetentionDays(env: Bindings): Promise<number> {
	return resolveWebhookLogRetentionDays(await getSetting(env, WEBHOOK_LOG_RETENTION_KEY));
}

export function webhookLogCutoff(nowMs: number, days: number): string | null {
	if (days <= 0) return null;
	return new Date(nowMs - days * DAY_MS).toISOString();
}

function truncateError(raw: unknown): string {
	const text = String(raw ?? '');
	return text.length > WEBHOOK_LOG_ERROR_MAX_LENGTH ? text.slice(0, WEBHOOK_LOG_ERROR_MAX_LENGTH) : text;
}

export interface WebhookLogInput {
	event: string;
	type: string;
	status: WebhookLogStatus;
	statusCode?: number | null;
	durationMs: number;
	error?: string | null;
	nowMs?: number;
}

/** 写入一行 Webhook 投递日志并顺手清理过期行；绝不抛错。 */
export async function writeWebhookLog(env: Bindings, input: WebhookLogInput): Promise<void> {
	try {
		const now = input.nowMs ?? Date.now();
		const days = await getWebhookLogRetentionDays(env);
		const statusCode =
			typeof input.statusCode === 'number' && Number.isFinite(input.statusCode) ? Math.trunc(input.statusCode) : null;
		const durationMs =
			typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
				? Math.max(0, Math.trunc(input.durationMs))
				: 0;
		await env.MOMO_DB.prepare(
			`INSERT INTO WebhookLog (event, type, status, status_code, duration_ms, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
		)
			.bind(
				input.event,
				input.type,
				input.status,
				statusCode,
				durationMs,
				input.status === 'failed' ? truncateError(input.error) : null,
				new Date(now).toISOString()
			)
			.run();
		const cutoff = webhookLogCutoff(now, days);
		if (cutoff) {
			await env.MOMO_DB.prepare('DELETE FROM WebhookLog WHERE created_at < ?').bind(cutoff).run();
		}
	} catch (error) {
		console.error('WebhookLog 写入失败（已忽略）:', error);
	}
}
