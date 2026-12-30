import { Context } from 'hono';
import { Bindings } from '../../bindings';
import {
	getWebhookLogRetentionDays,
	webhookLogCutoff,
	WEBHOOK_LOG_EVENT_VALUES,
} from '../../utils/mail/webhookLog';
import { sendWebhookTest } from '../../utils/mail/notificationConfig';

/** `POST /admin/settings/test-webhook`：绕过 webhook_events 过滤，同步发送测试消息并写日志。 */
export const testWebhook = async (c: Context<{ Bindings: Bindings }>) => {
	try {
		const result = await sendWebhookTest(c.env);
		if (!result) {
			return c.json({ code: 400, message: 'Webhook URL is not configured' }, 400);
		}
		if (result.status === 'sent') {
			return c.json({ code: 200, message: 'Webhook test sent successfully', data: result });
		}
		return c.json({ code: 400, message: 'Webhook test failed', data: result }, 400);
	} catch (error) {
		console.error('[webhook] 测试发送异常:', error);
		return c.json({ code: 400, message: 'Webhook test failed' }, 400);
	}
};

/**
 * `GET /admin/webhook/logs` —— Webhook 投递日志列表。
 *
 * 查询参数：page、pageSize（默认 20，上限 100）、status（all/sent/failed）、
 * event（all 或 8 个事件 + test）、search（对 event 或 error 做不区分大小写模糊匹配）。
 * 只返回保留窗口内的记录（webhook_log_retention_days，0 = 永久保留），
 * 按 created_at DESC, id DESC 排序。
 */
export const listWebhookLogs = async (c: Context<{ Bindings: Bindings }>) => {
	const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1);
	const pageSize = Math.min(Math.max(1, parseInt(c.req.query('pageSize') || '20', 10) || 20), 100);

	const rawStatus = (c.req.query('status') || 'all').trim().toLowerCase();
	const status = rawStatus === 'sent' || rawStatus === 'failed' ? rawStatus : 'all';

	const rawEvent = (c.req.query('event') || 'all').trim().toLowerCase();
	const event = (WEBHOOK_LOG_EVENT_VALUES as readonly string[]).includes(rawEvent) ? rawEvent : 'all';

	const search = (c.req.query('search') || '').trim();

	const retentionDays = await getWebhookLogRetentionDays(c.env);
	const cutoff = webhookLogCutoff(Date.now(), retentionDays);
	const conditions: string[] = [];
	const args: unknown[] = [];
	if (cutoff) {
		conditions.push('created_at >= ?');
		args.push(cutoff);
	}
	if (status !== 'all') {
		conditions.push('status = ?');
		args.push(status);
	}
	if (event !== 'all') {
		conditions.push('event = ?');
		args.push(event);
	}
	if (search) {
		conditions.push("(LOWER(event) LIKE ? OR LOWER(COALESCE(error, '')) LIKE ?)");
		const like = `%${search.toLowerCase()}%`;
		args.push(like, like);
	}
	const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

	const totalRow = await c.env.MOMO_DB.prepare(
		`SELECT COUNT(*) as count FROM WebhookLog ${whereClause}`
	)
		.bind(...args)
		.first<{ count: number }>();

	const { results } = await c.env.MOMO_DB.prepare(
		`SELECT id, event, type, status, status_code, duration_ms, error, created_at
       FROM WebhookLog
       ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`
	)
		.bind(...args, pageSize, (page - 1) * pageSize)
		.all<{
			id: number;
			event: string;
			type: string;
			status: string;
			status_code: number | null;
			duration_ms: number;
			error: string | null;
			created_at: string;
		}>();

	const list = (results || []).map((row) => ({
		id: row.id,
		event: row.event,
		type: row.type,
		status: row.status,
		statusCode: row.status_code ?? null,
		durationMs: row.duration_ms,
		error: row.error || '',
		createdAt: row.created_at,
	}));

	return c.json({
		code: 200,
		message: 'Webhook logs fetched',
		data: {
			list,
			total: totalRow?.count || 0,
			page,
			pageSize,
			retentionDays,
		},
	});
};
