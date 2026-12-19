import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { parseMarkdown } from '../../utils/core/markdown';
import {
  checkContent,
  countCodePoints,
  MAX_CONTENT,
  MAX_POST_SLUG,
} from '../../utils/security/security';
import { getAdminConfig } from '../../utils/settings/adminEmails';
import { getSetting } from '../../utils/settings/settings';

/** 管理员回复：以管理员身份在指定文章下发表一条已通过评论（可选父评论） */
export const postReply = async (c: Context<{ Bindings: Bindings }>) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const postSlug = typeof body?.post_slug === 'string' ? body.post_slug.trim() : '';
  const rawContent = typeof body?.content === 'string' ? body.content.trim() : '';
  const content = checkContent(rawContent);
  if (!postSlug || !content) {
    return c.json({ code: 400, message: 'post_slug and content are required' }, 400);
  }
  if (countCodePoints(postSlug) > MAX_POST_SLUG || countCodePoints(content) > MAX_CONTENT) {
    return c.json({ code: 400, message: 'Field length limit exceeded' }, 400);
  }

  let parentId: number | null = null;
  if (body?.parent_id !== undefined && body?.parent_id !== null && body?.parent_id !== '') {
    const parsed = Number(body.parent_id);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return c.json({ code: 400, message: 'Invalid parent_id' }, 400);
    }
    const parent = await c.env.MOMO_DB.prepare(
      'SELECT id, post_slug FROM Comment WHERE id = ?'
    )
      .bind(parsed)
      .first<{ id: number; post_slug: string }>();
    if (!parent || parent.post_slug !== postSlug) {
      return c.json({ code: 400, message: 'Parent comment not found' }, 400);
    }
    parentId = parsed;
  }

  const config = await getAdminConfig(c.env);
  const email = (config.admins[0] || '').trim();
  if (!email) {
    return c.json({ code: 400, message: 'Admin email is not configured' }, 400);
  }
  const author = (await getSetting(c.env, 'admin_name')) || 'momo';
  const ip = c.req.header('cf-connecting-ip') || '127.0.0.1';
  const contentHtml = parseMarkdown(content);

  const result = await c.env.MOMO_DB.prepare(`
    INSERT INTO Comment (
      pub_date, post_slug, author, email, url, ip_address,
      os, browser, device, user_agent, content_text, content_html,
      parent_id, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
    .bind(
      Date.now(),
      postSlug,
      author,
      email,
      null,
      ip,
      '',
      '',
      '',
      '',
      content,
      contentHtml,
      parentId,
      'approved'
    )
    .run();
  if (!result.success) {
    return c.json({ code: 500, message: 'Failed to post reply' }, 500);
  }
  const id = Number((result.meta as any)?.last_row_id ?? 0);
  return c.json({ code: 200, message: 'Reply posted', data: { id } });
};
