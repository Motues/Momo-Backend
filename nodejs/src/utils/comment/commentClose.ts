export const COMMENT_CLOSE_AFTER_DAYS_KEY = "comment_close_after_days";
export const COMMENT_CLOSE_AFTER_DAYS_DEFAULT = 0;
export const MAX_COMMENT_CLOSE_AFTER_DAYS = 3650;
export const COMMENT_CLOSE_AFTER_DAYS_ERROR = `comment_close_after_days 必须是 0-${MAX_COMMENT_CLOSE_AFTER_DAYS} 之间的整数`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 读取路径的宽容归一化：空/非法 → 0（关闭），<=0 → 0，超过上限夹取到 3650 */
export function resolveCommentCloseAfterDays(raw: unknown): number {
  const text = String(raw ?? "").trim();
  if (text === "") return COMMENT_CLOSE_AFTER_DAYS_DEFAULT;
  if (!/^-?\d+$/.test(text)) return COMMENT_CLOSE_AFTER_DAYS_DEFAULT;
  const days = Number(text);
  if (!Number.isFinite(days)) return COMMENT_CLOSE_AFTER_DAYS_DEFAULT;
  if (days <= 0) return 0;
  return Math.min(days, MAX_COMMENT_CLOSE_AFTER_DAYS);
}

/** 写入路径校验：0–3650 的十进制整数（空串 / 负数 / 小数都不接受） */
export function validateCommentCloseAfterDays(raw: unknown): string | null {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) return COMMENT_CLOSE_AFTER_DAYS_ERROR;
  const days = Number(text);
  if (!Number.isFinite(days) || days > MAX_COMMENT_CLOSE_AFTER_DAYS) {
    return COMMENT_CLOSE_AFTER_DAYS_ERROR;
  }
  return null;
}

/**
 * 文章是否关闭评论：
 * - 手动关闭列表命中 → 关闭；
 * - comment_close_after_days > 0 且已有首条评论（任何状态），首条评论时间 + N 天 <= 现在 → 关闭；
 * - 没有评论时不算自动关闭（等第一条评论开启计时）。
 */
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
