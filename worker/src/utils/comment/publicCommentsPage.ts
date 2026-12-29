import { Bindings } from '../../bindings';

export interface PublicCommentRow {
  id: number;
  author: string;
  email: string;
  url: string | null;
  contentText: string;
  contentHtml: string;
  pubDate: number;
  parentId: number | null;
  isPinned: number;
  isFeatured: number;
  bloggerLiked: number;
}

export interface PublicCommentsPageOptions {
  nested: boolean;
  sort: 'oldest' | 'newest' | 'hottest';
  pinEnabled: boolean;
  likesEnabled: boolean;
  page: number;
  limit: number;
}

export interface PublicCommentsPageResult {
  total: number;
  rootCount: number;
  /** 当前页根评论 + 子孙回复（嵌套）或当前页评论（扁平），按 pub_date ASC, id ASC 返回 */
  rows: PublicCommentRow[];
}

const SELECT_COLUMNS = `c.id, c.author, c.email, c.url, c.content_text as contentText,
  c.content_html as contentHtml, c.pub_date as pubDate, c.parent_id as parentId,
  c.is_pinned as isPinned, c.is_featured as isFeatured, c.blogger_liked as bloggerLiked`;

function buildOrder(alias: string, opts: PublicCommentsPageOptions): string {
  const pinPrefix = opts.pinEnabled
    ? `(CASE WHEN ${alias}.is_pinned = 1 THEN 0 ELSE 1 END) ASC, `
    : '';
  if (opts.sort === 'hottest' && opts.likesEnabled) {
    return `${pinPrefix}(COALESCE(lc.cnt, 0) + CASE WHEN ${alias}.blogger_liked = 1 THEN 1 ELSE 0 END) DESC, ${alias}.pub_date DESC, ${alias}.id DESC`;
  }
  if (opts.sort === 'newest' || opts.sort === 'hottest') {
    return `${pinPrefix}${alias}.pub_date DESC, ${alias}.id DESC`;
  }
  return `${pinPrefix}${alias}.pub_date ASC, ${alias}.id ASC`;
}

const HOT_JOIN = (alias: string): string =>
  `LEFT JOIN (SELECT comment_id, COUNT(*) AS cnt FROM CommentLike GROUP BY comment_id) lc ON lc.comment_id = ${alias}.id`;

/** 公开列表 SQL 分页（与 Node / Go 同口径；只取当前页及其必要子孙回复） */
export async function getPublicCommentsPage(
  env: Bindings,
  postSlug: string,
  opts: PublicCommentsPageOptions
): Promise<PublicCommentsPageResult> {
  const offset = Math.max(0, (opts.page - 1) * opts.limit);
  const useHot = opts.sort === 'hottest' && opts.likesEnabled;

  if (!opts.nested) {
    const countRow = await env.MOMO_DB.prepare(
      `SELECT COUNT(*) AS total FROM Comment WHERE post_slug = ? AND status = 'approved'`
    )
      .bind(postSlug)
      .first<{ total: number }>();
    const total = Number(countRow?.total ?? 0);
    if (total === 0 || offset >= total) {
      return { total, rootCount: 0, rows: [] };
    }
    const order = buildOrder('c2', opts);
    const hotJoin = useHot ? HOT_JOIN('c2') : '';
    const { results } = await env.MOMO_DB.prepare(
      `SELECT ${SELECT_COLUMNS}
       FROM Comment c
       JOIN (
         SELECT c2.id AS id FROM Comment c2
         ${hotJoin}
         WHERE c2.post_slug = ? AND c2.status = 'approved'
         ORDER BY ${order}
         LIMIT ? OFFSET ?
       ) page ON page.id = c.id
       ORDER BY c.pub_date ASC, c.id ASC`
    )
      .bind(postSlug, opts.limit, offset)
      .all<PublicCommentRow>();
    const rows = results || [];
    return { total, rootCount: rows.length, rows };
  }

  const rootCondition = `c.post_slug = ? AND c.status = 'approved' AND (c.parent_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM Comment p WHERE p.id = c.parent_id AND p.post_slug = c.post_slug AND p.status = 'approved'))`;
  const countRow = await env.MOMO_DB.prepare(
    `SELECT COUNT(*) AS total FROM Comment c WHERE ${rootCondition}`
  )
    .bind(postSlug)
    .first<{ total: number }>();
  const total = Number(countRow?.total ?? 0);
  if (total === 0 || offset >= total) {
    return { total, rootCount: 0, rows: [] };
  }

  const order = buildOrder('c', opts);
  const hotJoin = useHot ? HOT_JOIN('c') : '';
  const { results: rootResults } = await env.MOMO_DB.prepare(
    `SELECT c.id FROM Comment c
     ${hotJoin}
     WHERE ${rootCondition}
     ORDER BY ${order}
     LIMIT ? OFFSET ?`
  )
    .bind(postSlug, opts.limit, offset)
    .all<{ id: number }>();
  const roots = rootResults || [];
  if (roots.length === 0) {
    return { total, rootCount: 0, rows: [] };
  }

  const placeholders = roots.map(() => '?').join(', ');
  const rootIds = roots.map((r) => r.id);
  const { results } = await env.MOMO_DB.prepare(
    `WITH RECURSIVE tree(id) AS (
       SELECT id FROM Comment WHERE id IN (${placeholders}) AND post_slug = ? AND status = 'approved'
       UNION
       -- CROSS JOIN 固定连接顺序，确保递归项走 idx_comment_parent，而不是重扫整篇文章
       SELECT c.id FROM tree t CROSS JOIN Comment c
         ON c.parent_id = t.id AND c.post_slug = ? AND c.status = 'approved'
     )
     SELECT ${SELECT_COLUMNS}
     FROM Comment c JOIN tree t ON t.id = c.id
     ORDER BY c.pub_date ASC, c.id ASC`
  )
    .bind(...rootIds, postSlug, postSlug)
    .all<PublicCommentRow>();
  return { total, rootCount: roots.length, rows: results || [] };
}
