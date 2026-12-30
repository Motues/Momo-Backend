import { Bindings } from '../../bindings';
import { getSetting } from '../settings/settings';
import { toMillis } from '../core/time';

export const COMMENT_CLOSE_AFTER_DAYS_KEY = 'comment_close_after_days';
export const COMMENT_CLOSE_AFTER_DAYS_DEFAULT = 0;
export const MAX_COMMENT_CLOSE_AFTER_DAYS = 3650;
export const COMMENT_CLOSE_AFTER_DAYS_ERROR = `comment_close_after_days 必须是 0-${MAX_COMMENT_CLOSE_AFTER_DAYS} 之间的整数`;

const DAY_MS = 86400000;

export function resolveCommentCloseAfterDays(raw: unknown): number {
	const text = String(raw ?? '').trim();
	if (text === '') return COMMENT_CLOSE_AFTER_DAYS_DEFAULT;
	if (!/^-?\d+$/.test(text)) return COMMENT_CLOSE_AFTER_DAYS_DEFAULT;
	const days = Number(text);
	if (!Number.isFinite(days)) return COMMENT_CLOSE_AFTER_DAYS_DEFAULT;
	if (days <= 0) return 0;
	return Math.min(days, MAX_COMMENT_CLOSE_AFTER_DAYS);
}

export function validateCommentCloseAfterDays(raw: unknown): string | null {
	const text = String(raw ?? '').trim();
	if (!/^\d+$/.test(text)) return COMMENT_CLOSE_AFTER_DAYS_ERROR;
	const days = Number(text);
	if (!Number.isFinite(days) || days > MAX_COMMENT_CLOSE_AFTER_DAYS) {
		return COMMENT_CLOSE_AFTER_DAYS_ERROR;
	}
	return null;
}

export function isPostClosedState(input: {
	manualClosed: boolean;
	firstCommentAt: number | null;
	closeAfterDays: number;
	nowMs: number;
}): boolean {
	if (input.manualClosed) return true;
	if (input.closeAfterDays <= 0 || input.firstCommentAt === null) return false;
	return input.nowMs >= input.firstCommentAt + input.closeAfterDays * DAY_MS;
}

/** 文章是否关闭评论（手动关闭列表 或 首条评论 N 天后自动关闭） */
export async function isPostClosed(env: Bindings, postSlug: string, nowMs: number = Date.now()): Promise<boolean> {
	const [manual, firstRow, daysRaw] = await Promise.all([
		env.MOMO_DB.prepare('SELECT 1 AS closed FROM ClosedPost WHERE post_slug = ?').bind(postSlug).first<{ closed: number }>(),
		env.MOMO_DB.prepare('SELECT MIN(pub_date) AS first FROM Comment WHERE post_slug = ?')
			.bind(postSlug)
			.first<{ first: number | null }>(),
		getSetting(env, COMMENT_CLOSE_AFTER_DAYS_KEY),
	]);
	const firstValue = firstRow?.first ?? null;
	return isPostClosedState({
		manualClosed: manual !== null && manual !== undefined,
		firstCommentAt: firstValue === null ? null : toMillis(firstValue),
		closeAfterDays: resolveCommentCloseAfterDays(daysRaw),
		nowMs,
	});
}
