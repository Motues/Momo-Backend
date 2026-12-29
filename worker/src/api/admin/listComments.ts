import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { toIsoString } from '../../utils/core/time';
import { getAllSettings } from '../../utils/settings/settings';
import { getCommentLikeCounts } from '../../utils/comment/commentLike';
import {
  AVATAR_CUSTOM_URL_KEY,
  AVATAR_SOURCE_KEY,
  buildAvatarUrl,
  resolveAvatarConfig
} from '../../utils/comment/avatar';

/**
 * 评论列表（GET /admin/comments/list）
 *
 * 查询参数：
 *  - page：页码，默认 1
 *  - status：状态精确匹配（approved / pending / rejected / deleted），空值不筛选
 *  - postSlug：文章标识**精确匹配**（不是前缀），两端空白裁剪，空串/纯空白不筛选
 *
 * 多个筛选条件之间是 AND；响应结构与分页口径不变（每页固定 10 条，按 pub_date 倒序）。
 * 注意：公开评论区 / 数据导出走的是各自独立的查询，不共用本文件。
 */
export const listComments = async (c: Context<{ Bindings: Bindings }>) => {
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1);
  const status = c.req.query('status') || '';
  // 文章标识：精确匹配（`/posts/a` 不能命中 `/posts/ab`）
  const postSlug = (c.req.query('postSlug') || '').trim();
  const keyword = (c.req.query('keyword') || '').trim();
  const parseOptionalMillis = (raw: string | undefined): number | undefined => {
    const text = String(raw ?? '').trim();
    if (!/^\d+$/.test(text)) return undefined;
    const value = Number(text);
    return Number.isSafeInteger(value) ? value : undefined;
  };
  const from = parseOptionalMillis(c.req.query('from'));
  const to = parseOptionalMillis(c.req.query('to'));
  const sort = (c.req.query('sort') || 'newest').trim().toLowerCase();
  const limit = 10;
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const args: any[] = [];
  if (status) {
    conditions.push("status = ?");
    args.push(status);
  }
  if (postSlug) {
    conditions.push("post_slug = ?");
    args.push(postSlug);
  }
  if (keyword) {
    const pattern = `%${keyword}%`;
    conditions.push("(author LIKE ? OR email LIKE ? OR content_text LIKE ?)");
    args.push(pattern, pattern, pattern);
  }
  if (from !== undefined) {
    conditions.push("pub_date >= ?");
    args.push(from);
  }
  if (to !== undefined) {
    conditions.push("pub_date <= ?");
    args.push(to);
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderClause = sort === 'oldest' ? 'pub_date ASC' : 'pub_date DESC';

  const totalCount = await c.env.MOMO_DB.prepare(
    `SELECT COUNT(*) as count FROM Comment ${whereClause}`
  ).bind(...args).first<{ count: number }>();

  const { results } = await c.env.MOMO_DB.prepare(
    `SELECT * FROM Comment ${whereClause} ORDER BY ${orderClause} LIMIT ? OFFSET ?`
  ).bind(...args, limit, offset).all();

  // 后台列表的头像**不受 avatar_enabled 影响**：开关只约束访客可见结果，管理面板用它识别评论者；
  // 关闭头像时也不该把同一段 340 字符的内联 SVG 塞进每一行。来源配置与公开列表同一套。
  const settings = await getAllSettings(c.env);
  const avatarConfig = resolveAvatarConfig(
    settings[AVATAR_SOURCE_KEY],
    settings[AVATAR_CUSTOM_URL_KEY]
  );
  // 与公开列表一致：哈希失败只让该行退回空头像，不让整个后台列表 500
  const avatarOf = (email: unknown, author: unknown) =>
    buildAvatarUrl(avatarConfig, String(email ?? ''), String(author ?? '')).catch(() => '');

  // 点赞数：对当页评论 id 集合做一次聚合查询（不是 N+1）；无论点赞开关是否开启都下发，
  // 没有点赞的评论为 0（口径见 doc/comment_features.md 第 5 节）
  const likeCounts = await getCommentLikeCounts(
    c.env,
    (results || []).map((row: any) => Number(row.id))
  );

  const comments = await Promise.all((results || []).map(async (row: any) => ({
    id: row.id,
    // pub_date 在库里是毫秒整数，响应契约统一为 ISO 字符串（与 Node/Go 一致）
    pubDate: toIsoString(row.pub_date),
    postSlug: row.post_slug,
    author: row.author,
    email: row.email,
    url: row.url || undefined,
    avatar: await avatarOf(row.email, row.author),
    ipAddress: row.ip_address || '',
    os: row.os || '',
    browser: row.browser || '',
    contentText: row.content_text,
    contentHtml: row.content_html,
    status: row.status,
    // 点赞数（无点赞为 0，始终存在）
    likeCount: likeCounts.get(Number(row.id)) ?? 0,
    isPinned: Number(row.is_pinned) === 1,
    isFeatured: Number(row.is_featured) === 1,
    bloggerLiked: Number(row.blogger_liked) === 1,
  })));

  return c.json({
    code: 200,
    message: 'Comments fetched successfully',
    data: {
      comments: comments,
      pagination: {
        page,
        limit,
        totalPage: Math.ceil((totalCount?.count || 0) / limit)
      }
    }
  });
};
