import { Bindings } from '../../bindings';

/**
 * 评论点赞（CommentLike）的数据访问与身份口径。
 *
 * 口径（三端一致，见 doc/comment_features.md 第 3、4 节）：
 *  - 身份 = `visitor_hash = sha256_hex(原始客户端 IP 字符串)`，不存明文 IP；
 *  - 同一 `(comment_id, visitor_hash)` 只保留一行（唯一索引 `idx_cl_comment_visitor`），
 *    like / unlike 天然幂等；
 *  - `created_at` 是 Unix 毫秒整数（与 `Comment.pub_date` 口径一致）；
 *  - 删除 / 拒绝评论不级联清理点赞行：计数只针对调用方传入的（即已审核通过的）评论 id；
 *  - 列表接口对「本次响应实际返回的评论 id 集合」**一次聚合 + 一次本人已赞查询**，禁止 N+1。
 */

/** D1 单条 SQL 的绑定参数有限：IN 列表分批查询（每批仍是一条查询，不是 N+1） */
const ID_CHUNK = 50;

/** 点赞身份：sha256_hex(原始客户端 IP 字符串) */
export async function hashVisitorIp(ip: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
	return Array.from(new Uint8Array(digest))
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('');
}

/** 去重并过滤非法 id（只保留正安全整数） */
function normalizeIds(commentIds: number[]): number[] {
	const unique = new Set<number>();
	for (const id of commentIds) {
		if (Number.isSafeInteger(id) && id > 0) unique.add(id);
	}
	return Array.from(unique);
}

function chunks<T>(items: T[], size: number): T[][] {
	const result: T[][] = [];
	for (let start = 0; start < items.length; start += size) {
		result.push(items.slice(start, start + size));
	}
	return result;
}

function placeholders(count: number): string {
	return Array.from({ length: count }, () => '?').join(', ');
}

/**
 * 一次聚合查询取这批评论的点赞数（GROUP BY comment_id）。
 *
 * 返回 `Map<comment_id, count>`；没有点赞的评论不出现在 Map 里（调用方按 0 处理）。
 */
export async function getCommentLikeCounts(
	env: Bindings,
	commentIds: number[]
): Promise<Map<number, number>> {
	const result = new Map<number, number>();
	const ids = normalizeIds(commentIds);
	if (ids.length === 0) return result;

  for (const chunk of chunks(ids, ID_CHUNK)) {
    const ph = placeholders(chunk.length);
    // 博主赞（blogger_liked = 1）按一票计入：CommentLike 计数 + 博主赞 1 票
    const { results } = await env.MOMO_DB.prepare(
      `SELECT comment_id, SUM(cnt) AS count FROM (
         SELECT comment_id, COUNT(*) AS cnt FROM CommentLike
          WHERE comment_id IN (${ph}) GROUP BY comment_id
         UNION ALL
         SELECT id AS comment_id, 1 AS cnt FROM Comment
          WHERE id IN (${ph}) AND blogger_liked = 1
       ) GROUP BY comment_id`
    )
      .bind(...chunk, ...chunk)
      .all<{ comment_id: number; count: number }>();
    for (const row of results || []) {
      result.set(Number(row.comment_id), Number(row.count) || 0);
    }
  }
	return result;
}

/**
 * 一次查询取「本人」（按 visitor_hash 区分）已赞的评论 id 集合。
 * 用于列表接口下发 `liked`，同样按批查询。
 */
export async function getLikedCommentIds(
	env: Bindings,
	commentIds: number[],
	visitorHash: string
): Promise<Set<number>> {
	const result = new Set<number>();
	const ids = normalizeIds(commentIds);
	if (ids.length === 0) return result;

	for (const chunk of chunks(ids, ID_CHUNK)) {
		const { results } = await env.MOMO_DB.prepare(
			`SELECT comment_id FROM CommentLike
              WHERE visitor_hash = ? AND comment_id IN (${placeholders(chunk.length)})`
		)
			.bind(visitorHash, ...chunk)
			.all<{ comment_id: number }>();
		for (const row of results || []) {
			result.add(Number(row.comment_id));
		}
	}
	return result;
}

/** 点赞（幂等）：唯一索引冲突时忽略，重复调用不新增行、不报错 */
export async function addCommentLike(
	env: Bindings,
	commentId: number,
	visitorHash: string,
	nowMs: number = Date.now()
): Promise<void> {
	await env.MOMO_DB.prepare(
		`INSERT INTO CommentLike (comment_id, visitor_hash, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(comment_id, visitor_hash) DO NOTHING`
	)
		.bind(commentId, visitorHash, nowMs)
		.run();
}

/** 取消点赞（幂等）：本来就没有点赞行也不报错 */
export async function removeCommentLike(
	env: Bindings,
	commentId: number,
	visitorHash: string
): Promise<void> {
	await env.MOMO_DB.prepare(
		'DELETE FROM CommentLike WHERE comment_id = ? AND visitor_hash = ?'
	)
		.bind(commentId, visitorHash)
		.run();
}

/** 单条评论的点赞总数（like / unlike 之后立刻回给调用方的最新状态） */
export async function countCommentLikes(env: Bindings, commentId: number): Promise<number> {
  const row = await env.MOMO_DB.prepare(
    `SELECT COALESCE((SELECT COUNT(*) FROM CommentLike WHERE comment_id = ?), 0)
            + COALESCE((SELECT 1 FROM Comment WHERE id = ? AND blogger_liked = 1), 0) AS count`
  )
    .bind(commentId, commentId)
    .first<{ count: number }>();
  return Number(row?.count) || 0;
}
