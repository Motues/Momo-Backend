import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { api, json, loginToken, seedComment, useTrustProxy, resetTables, clearSettings, rawComment } from "./helpers";
import { setSetting, getSetting } from "../src/utils/settings/settings";
import { createReplyUnsubscribeToken, isReplyNotifyOptedOut } from "../src/utils/comment/replyNotify";

const RESET_KEYS = [
  "admin_email", "admin_name", "admin_password", "password_changed",
  "comment_featured_enabled", "comment_pin_enabled", "blogger_like_enabled",
  "comment_list_rate_limit", "comment_list_rate_window_seconds",
  "comment_cooldown_seconds", "webhook_url", "webhook_type", "webhook_events",
  "email_notify_new_comment", "email_notify_reply", "reply_notify_opt_out", "reply_unsubscribe_secret",
];

beforeEach(() => {
  useTrustProxy();
  resetTables();
});

afterEach(() => {
  clearSettings(RESET_KEYS);
});

describe("P2 - 设置校验与可配置限流", () => {
  it("限流设置非法值被拒绝，合法值归一化", async () => {
    const token = await loginToken();
    const bad = await api("/admin/settings", { method: "PUT", token, body: { comment_cooldown_seconds: "-1" } });
    expect(bad.status).toBe(400);
    expect((await json(bad)).message).toContain("comment_cooldown_seconds 必须是 0-86400 之间的整数");

    const ok = await api("/admin/settings", { method: "PUT", token, body: { comment_cooldown_seconds: "015", login_attempt_limit: "8" } });
    expect(ok.status).toBe(200);
    expect(await getSetting("comment_cooldown_seconds")).toBe("15");
    expect(await getSetting("login_attempt_limit")).toBe("8");
  });

  it("Webhook 设置校验", async () => {
    const token = await loginToken();
    const badUrl = await api("/admin/settings", { method: "PUT", token, body: { webhook_url: "ftp://example.com" } });
    expect(badUrl.status).toBe(400);
    expect((await json(badUrl)).message).toBe("webhook_url 只允许 http/https 地址");
    const badType = await api("/admin/settings", { method: "PUT", token, body: { webhook_type: "slack" } });
    expect(badType.status).toBe(400);
    const ok = await api("/admin/settings", { method: "PUT", token, body: { webhook_url: "https://open.feishu.cn/hook/x", webhook_events: "mail_failed,new_comment" } });
    expect(ok.status).toBe(200);
    expect(await getSetting("webhook_events")).toBe("new_comment,mail_failed");
  });

  it("公开列表限流次数设置生效（1 次/窗口，第二次 429）", async () => {
    setSetting("comment_list_rate_limit", "1");
    setSetting("comment_list_rate_window_seconds", "60");
    const first = await api("/api/comments/count?post_slug=p", { ip: "198.51.100.201" });
    expect(first.status).toBe(200);
    const second = await api("/api/comments/count?post_slug=p", { ip: "198.51.100.201" });
    expect(second.status).toBe(429);
  });
});

describe("P2 - 评论数、退订与通知偏好", () => {
  it("GET /api/comments/count 只统计 approved 评论", async () => {
    seedComment({ post_slug: "/posts/count", status: "approved" });
    seedComment({ post_slug: "/posts/count", status: "approved" });
    seedComment({ post_slug: "/posts/count", status: "pending" });
    const res = await api("/api/comments/count?post_slug=/posts/count");
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.message).toBe("Comment count fetched");
    expect(body.data.count).toBe(2);
    const missing = await api("/api/comments/count");
    expect(missing.status).toBe(400);
  });

  it("退订链接有效时写入退订列表，无效 token 返回 400", async () => {
    const token = await createReplyUnsubscribeToken("User@Example.com");
    const res = await api(`/api/comments/unsubscribe?token=${encodeURIComponent(token)}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("已退订回复通知");
    expect(await isReplyNotifyOptedOut("user@example.com")).toBe(true);
    const bad = await api("/api/comments/unsubscribe?token=bad");
    expect(bad.status).toBe(400);
  });

  it("提交 notify_reply=false 写入退订，true 移出；非布尔值 400", async () => {
    const base = { post_slug: "/posts/np", author: "A", email: "notify@example.com", content: "hi" };
    const bad = await api("/api/comments", { method: "POST", ip: "198.51.100.202", body: { ...base, notify_reply: "no" } });
    expect(bad.status).toBe(400);
    const off = await api("/api/comments", { method: "POST", ip: "198.51.100.202", body: { ...base, notify_reply: false } });
    expect(off.status).toBe(200);
    expect(await isReplyNotifyOptedOut(base.email)).toBe(true);
    const on = await api("/api/comments", { method: "POST", ip: "198.51.100.204", body: { ...base, content: "hi again", notify_reply: true } });
    expect(on.status).toBe(200);
    expect(await isReplyNotifyOptedOut(base.email)).toBe(false);
  });
});

describe("P2 - 评论管理筛选、回复与生命周期", () => {
  it("管理端列表支持 keyword / 时间范围 / sort 筛选", async () => {
    const token = await loginToken();
    seedComment({ author: "Alice", email: "alice@example.com", content_text: "apple", pub_date: 1000 });
    seedComment({ author: "Bob", email: "bob@example.com", content_text: "banana", pub_date: 2000 });
    seedComment({ author: "Carol", email: "carol@example.com", content_text: "apricot", pub_date: 3000 });
    const byKeyword = await json(await api("/admin/comments/list?keyword=ap", { token }));
    expect(byKeyword.data.comments.map((c: any) => c.author)).toEqual(["Carol", "Alice"]);
    const range = await json(await api("/admin/comments/list?from=1500&to=2500", { token }));
    expect(range.data.comments.map((c: any) => c.author)).toEqual(["Bob"]);
    const oldest = await json(await api("/admin/comments/list?sort=oldest", { token }));
    expect(oldest.data.comments.map((c: any) => c.author)).toEqual(["Alice", "Bob", "Carol"]);
  });

  it("管理员回复 + 生命周期标记 + 公开列表字段与置顶优先", async () => {
    const token = await loginToken();
    setSetting("admin_email", "admin@example.com");
    setSetting("comment_pin_enabled", "true");
    setSetting("comment_featured_enabled", "true");
    setSetting("blogger_like_enabled", "true");
    const parentId = seedComment({ post_slug: "/posts/pin", author: "Parent", email: "p@example.com", pub_date: 1000 });
    const reply = await api("/admin/comments/reply", {
      method: "POST", token, body: { post_slug: "/posts/pin", content: "管理员回复", parent_id: parentId },
    });
    expect(reply.status).toBe(200);
    const replyBody = await json(reply);
    expect(replyBody.message).toBe("Reply posted");
    expect(typeof replyBody.data.id).toBe("number");

    const edit = await api("/admin/comments/edit", {
      method: "PUT", token, body: { id: parentId, is_pinned: 1, is_featured: 1, blogger_liked: 1 },
    });
    expect(edit.status).toBe(200);
    const row = rawComment(parentId);
    expect(row.is_pinned).toBe(1);
    seedComment({ post_slug: "/posts/pin", author: "Other", email: "o@example.com", pub_date: 500 });

    const list = await json(await api("/api/comments?post_slug=/posts/pin"));
    expect(list.data.comments[0].author).toBe("Parent");
    expect(list.data.comments[0].isPinned).toBe(true);
    expect(list.data.comments[0].isFeatured).toBe(true);
    expect(list.data.comments[0].bloggerLiked).toBe(true);
  });
});

describe("P2 - 会话与登录历史", () => {
  it("会话列表包含当前会话与登录历史，吊销全部会话后 token 失效", async () => {
    const token = await loginToken("momo", "momo", "198.51.100.203");
    const res = await api("/admin/security/sessions", { token });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.sessions.some((s: any) => s.current === true)).toBe(true);
    expect(body.data.history[0]).toMatchObject({ username: "momo", success: true });

    const revoke = await api("/admin/security/sessions/revoke-all", { method: "POST", token });
    expect(revoke.status).toBe(200);
    const after = await api("/admin/settings", { token });
    expect(after.status).toBe(401);
  });

  it("改密禁止使用默认密码或用户名", async () => {
    const token = await loginToken();
    const res = await api("/admin/password", {
      method: "PUT", token, body: { old_name: "momo", old_password: "momo", new_name: "administrator", new_password: "administrator" },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("New password must not be the default password or the username");
  });
});
