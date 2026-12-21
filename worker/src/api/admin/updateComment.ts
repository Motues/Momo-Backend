import { Context } from 'hono';
import { Bindings } from '../../bindings';
import { parseMarkdown } from '../../utils/core/markdown';
import { checkContent, sanitizeUrl, countCodePoints, MAX_POST_SLUG, MAX_CONTENT, MAX_CONTENT_HTML, MAX_AUTHOR, MAX_EMAIL, MAX_URL } from '../../utils/security/security';

export const updateComment = async (c: Context<{ Bindings: Bindings }>) => {
  const body = await c.req.json();
  const { id, ...fields } = body || {};

  if (!id) {
    return c.json({
      code: 400,
      message: "Invalid request parameters"
    }, 400);
  }

  const allowed = ['post_slug', 'author', 'email', 'content_text', 'url', 'is_pinned', 'is_featured', 'blogger_liked'];

  for (const key of allowed) {
    if (fields[key] !== undefined && typeof fields[key] !== 'string') {
      const flag = ['is_pinned', 'is_featured', 'blogger_liked'].includes(key);
      if (!flag) return c.json({ code: 400, message: "Invalid field type" }, 400);
      const raw = fields[key];
      if (typeof raw === 'boolean') fields[key] = raw ? 1 : 0;
      else if (raw === 0 || raw === 1 || raw === '0' || raw === '1') fields[key] = Number(raw);
      else return c.json({ code: 400, message: "Invalid field type" }, 400);
    } else if (['is_pinned', 'is_featured', 'blogger_liked'].includes(key) && fields[key] !== undefined) {
      if (fields[key] === '0' || fields[key] === '1') fields[key] = Number(fields[key]);
      else return c.json({ code: 400, message: "Invalid field type" }, 400);
    }
    if (fields[key] !== undefined && !['is_pinned', 'is_featured', 'blogger_liked'].includes(key) && typeof fields[key] !== 'string') {
      return c.json({ code: 400, message: "Invalid field type" }, 400);
    }
  }

  // 后台写路径必须与前台一致地净化，否则可直接写入 javascript: 链接
  if (fields.author !== undefined) fields.author = checkContent(fields.author);
  if (fields.email !== undefined) fields.email = fields.email.trim();
  if (fields.post_slug !== undefined) {
    fields.post_slug = fields.post_slug.trim();
    if (!fields.post_slug) return c.json({ code: 400, message: 'post_slug is required' }, 400);
  }
  if (fields.url !== undefined) fields.url = sanitizeUrl(fields.url);
  if (fields.content_text !== undefined) fields.content_text = checkContent(fields.content_text);

  if (
    (fields.post_slug !== undefined && countCodePoints(fields.post_slug) > MAX_POST_SLUG) ||
    (fields.author !== undefined && fields.author.length > MAX_AUTHOR) ||
    (fields.email !== undefined && fields.email.length > MAX_EMAIL) ||
    (fields.content_text !== undefined && fields.content_text.length > MAX_CONTENT) ||
    (fields.url !== undefined && fields.url.length > MAX_URL)
  ) {
    return c.json({ code: 400, message: "Field length limit exceeded" }, 400);
  }

  // content_html 永不采信客户端输入：
  // Workers 运行时没有 DOM，无法执行完整的 HTML 净化，因此始终由正文重新渲染。
  let sourceText: string | undefined = fields.content_text;
  if (sourceText === undefined) {
    const row = await c.env.MOMO_DB.prepare(
      "SELECT content_text FROM Comment WHERE id = ?"
    ).bind(id).first<{ content_text: string }>();
    sourceText = row?.content_text;
  }
  if (sourceText !== undefined) {
    const rendered = parseMarkdown(sourceText);
    if (rendered.length > MAX_CONTENT_HTML) {
      return c.json({ code: 400, message: "Field length limit exceeded" }, 400);
    }
    fields.content_html = rendered;
  }

  const settable = [...allowed, 'content_html'];
  const sets: string[] = [];
  const values: any[] = [];

  for (const key of settable) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      values.push(fields[key]);
    }
  }

  if (sets.length === 0) {
    return c.json({
      code: 400,
      message: "No fields to update"
    }, 400);
  }

  values.push(id);
  const query = `UPDATE Comment SET ${sets.join(', ')} WHERE id = ?`;
  const { success, meta } = await c.env.MOMO_DB.prepare(query).bind(...values).run();

  if (!success) {
    return c.json({
      code: 500,
      message: "Update failed"
    }, 500);
  }

  // 影响 0 行说明评论不存在：与 Node/Go 统一返回 404
  if (!meta || !meta.changes) {
    return c.json({
      code: 404,
      message: "Comment not found"
    }, 404);
  }

  return c.json({
    code: 200,
    message: "Comment updated"
  });
};
