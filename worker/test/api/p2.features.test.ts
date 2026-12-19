import { describe, it, expect, beforeEach } from 'vitest';
import { adminToken, api, bearer } from '../helpers/http';
import { createSchema, seedComment, seedSettings, testEnv } from '../helpers/db';
import { createReplyUnsubscribeToken, isReplyNotifyOptedOut } from '../../src/utils/comment/replyNotify';

let token: string;
beforeEach(async () => {
  await createSchema();
  token = await adminToken();
});

describe('P2 - Worker 新能力', () => {
  it('评论数只统计 approved', async () => {
    await seedComment({ post_slug: 'p', status: 'approved' });
    await seedComment({ post_slug: 'p', status: 'approved' });
    await seedComment({ post_slug: 'p', status: 'pending' });
    const res = await api('/api/comments/count?post_slug=p');
    expect(res.status).toBe(200);
    expect(res.body.data.count).toBe(2);
    expect((await api('/api/comments/count')).status).toBe(400);
  });

  it('退订 token 生效且失效 token 返回 400 HTML', async () => {
    const t = await createReplyUnsubscribeToken(testEnv, 'User@Example.com');
    const res = await api(`/api/comments/unsubscribe?token=${encodeURIComponent(t)}`);
    expect(res.status).toBe(200);
    expect(res.body).toContain('已退订回复通知');
    expect(await isReplyNotifyOptedOut(testEnv, 'user@example.com')).toBe(true);
    expect((await api('/api/comments/unsubscribe?token=bad')).status).toBe(400);
  });

  it('管理员列表筛选、管理员回复与生命周期字段', async () => {
    await seedSettings({ admin_email: 'admin@example.com', comment_pin_enabled: 'true', comment_featured_enabled: 'true', blogger_like_enabled: 'true' });
    const parent = await seedComment({ post_slug: 'pin', author: 'Alice', email: 'a@example.com', content_text: 'apple', pub_date: 1000 });
    await seedComment({ post_slug: 'pin', author: 'Bob', email: 'b@example.com', content_text: 'banana', pub_date: 2000 });
    const filtered = await api('/admin/comments/list?keyword=ap&sort=oldest', { headers: { Authorization: `Bearer ${token}` } });
    expect(filtered.body.data.comments.map((c: any) => c.author)).toEqual(['Alice']);
    const reply = await api('/admin/comments/reply', {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: { post_slug: 'pin', content: '管理员回复', parent_id: parent },
    });
    expect(reply.status).toBe(200);
    const replyId = reply.body.data.id;
    const edit = await api('/admin/comments/edit', {
      method: 'PUT', headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: { id: parent, is_pinned: 1, is_featured: 1, blogger_liked: 1 },
    });
    expect(edit.status).toBe(200);
    const list = await api('/api/comments?post_slug=pin');
    expect(list.body.data.comments[0].author).toBe('Alice');
    expect(list.body.data.comments[0].isPinned).toBe(true);
    expect(list.body.data.comments[0].isFeatured).toBe(true);
    expect(list.body.data.comments[0].bloggerLiked).toBe(true);
    expect(list.body.data.comments[0].replies[0].id).toBe(replyId);
  });

  it('会话列表包含当前会话，吊销全部后失效', async () => {
    const res = await api('/admin/security/sessions', { headers: bearer(token) });
    expect(res.status).toBe(200);
    expect(res.body.data.sessions.some((s: any) => s.current)).toBe(true);
    expect(res.body.data.history[0]).toMatchObject({ username: 'momo', success: true });
    const revoke = await api('/admin/security/sessions/revoke-all', { method: 'POST', headers: bearer(token) });
    expect(revoke.status).toBe(200);
    expect((await api('/admin/settings', { headers: bearer(token) })).status).toBe(401);
  });

  it('设置校验与通知偏好', async () => {
    const invalid = await api('/admin/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: { comment_cooldown_seconds: '-1' },
    });
    expect(invalid.status).toBe(400);
    const badUrl = await api('/admin/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: { webhook_url: 'ftp://x' },
    });
    expect(badUrl.status).toBe(400);
    const badNotify = await api('/api/comments', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: { post_slug: 'x', author: 'A', email: 'a@example.com', content: 'hi', notify_reply: 'nope' },
    });
    expect(badNotify.status).toBe(400);
  });
});
