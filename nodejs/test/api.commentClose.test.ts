import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { api, json, loginToken, seedComment, resetTables, clearSettings, useTrustProxy } from "./helpers";
import { setSetting, getSetting } from "../src/utils/settings/settings";

const RESET_KEYS = [
  "comment_close_after_days",
  "allow_origin",
  "comment_verify_enabled",
  "comment_auto_approve",
  "admin_email",
  "admin_emails",
  "admin_comment_key",
  "admin_comment_key_enabled",
];

beforeEach(() => {
  useTrustProxy();
  resetTables();
});

afterEach(() => {
  clearSettings(RESET_KEYS);
});

const closedPayload = { post_slug: "/posts/closed", author: "访客", email: "guest@example.com", content: "hello" };

describe("按文章关闭评论 - 设置", () => {
  it("comment_close_after_days 校验、归一化与导出", async () => {
    const token = await loginToken();
    const bad = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_close_after_days: "abc", site_name: "不应写入" },
    });
    expect(bad.status).toBe(400);
    expect((await json(bad)).message).toBe("comment_close_after_days 必须是 0-3650 之间的整数");
    expect(await getSetting("site_name")).toBeNull();

    const ok = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_close_after_days: " 030 " },
    });
    expect(ok.status).toBe(200);
    expect(await getSetting("comment_close_after_days")).toBe("30");
    const exported = await json(await api("/admin/data/export/settings", { token }));
    expect(exported.data.settings.comment_close_after_days).toBe("30");

    const imported = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: { comment_close_after_days: "7" },
    });
    expect(imported.status).toBe(200);
    expect(await getSetting("comment_close_after_days")).toBe("7");
  });
});

describe("按文章关闭评论 - 管理接口", () => {
  it("关闭、列表、幂等关闭、恢复与未关闭恢复", async () => {
    const token = await loginToken();
    const auth = await api("/admin/posts/closed");
    expect(auth.status).toBe(401);

    const missing = await api("/admin/posts/close", { method: "POST", token, body: {} });
    expect(missing.status).toBe(400);
    expect((await json(missing)).message).toBe("post_slug is required");

    const tooLong = await api("/admin/posts/close", {
      method: "POST",
      token,
      body: { post_slug: "x".repeat(201) },
    });
    expect(tooLong.status).toBe(400);
    expect((await json(tooLong)).message).toBe("Field length limit exceeded");

    const first = await api("/admin/posts/close", {
      method: "POST",
      token,
      body: { post_slug: " /posts/closed " },
    });
    expect(first.status).toBe(200);
    const firstBody = await json(first);
    expect(firstBody.message).toBe("Post closed");
    expect(firstBody.data).toMatchObject({ postSlug: "/posts/closed", closed: true, changed: true });

    const second = await api("/admin/posts/close", {
      method: "POST",
      token,
      body: { post_slug: "/posts/closed" },
    });
    expect((await json(second)).data.changed).toBe(false);

    const list = await json(await api("/admin/posts/closed", { token }));
    expect(list.message).toBe("Closed posts fetched");
    expect(list.data.total).toBe(1);
    expect(list.data.list[0].postSlug).toBe("/posts/closed");
    expect(typeof list.data.list[0].createdAt).toBe("string");

    const reopen = await api("/admin/posts/close?post_slug=%2Fposts%2Fclosed", { method: "DELETE", token });
    expect(reopen.status).toBe(200);
    const reopenBody = await json(reopen);
    expect(reopenBody.message).toBe("Post reopened");
    expect(reopenBody.data).toMatchObject({ postSlug: "/posts/closed", closed: false, changed: true });

    const reopenAgain = await api("/admin/posts/close?post_slug=%2Fposts%2Fclosed", { method: "DELETE", token });
    expect((await json(reopenAgain)).message).toBe("Post is not closed");
  });

  it("DELETE 缺少 post_slug 返回 400", async () => {
    const token = await loginToken();
    const res = await api("/admin/posts/close", { method: "DELETE", token });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("post_slug is required");
  });
});

describe("按文章关闭评论 - 公开接口", () => {
  it("手动关闭后提交返回 403 COMMENTS_CLOSED，列表 meta 为 true；恢复后可提交", async () => {
    const token = await loginToken();
    seedComment({ post_slug: "/posts/closed", status: "approved" });

    await api("/admin/posts/close", { method: "POST", token, body: { post_slug: "/posts/closed" } });
    const list = await json(await api("/api/comments?post_slug=" + encodeURIComponent("/posts/closed")));
    expect(list.data.comments_closed).toBe(true);

    const blocked = await api("/api/comments", {
      method: "POST",
      ip: "203.0.113.61",
      body: closedPayload,
    });
    expect(blocked.status).toBe(403);
    const blockedBody = await json(blocked);
    expect(blockedBody.message).toBe("Comments are closed for this post");
    expect(blockedBody.reason).toBe("COMMENTS_CLOSED");

    await api("/admin/posts/close?post_slug=" + encodeURIComponent("/posts/closed"), { method: "DELETE", token });
    const reopenedList = await json(await api("/api/comments?post_slug=" + encodeURIComponent("/posts/closed")));
    expect(reopenedList.data.comments_closed).toBe(false);
    const ok = await api("/api/comments", {
      method: "POST",
      ip: "203.0.113.62",
      body: closedPayload,
    });
    expect(ok.status).toBe(200);
  });

  it("自动关闭：按文章首条评论时间起算 N 天；无评论不关闭", async () => {
    await setSetting("comment_close_after_days", "1");
    const now = Date.now();
    // 无评论：不自动关闭
    const emptyList = await json(await api("/api/comments?post_slug=" + encodeURIComponent("/posts/fresh")));
    expect(emptyList.data.comments_closed).toBe(false);
    const firstOk = await api("/api/comments", {
      method: "POST",
      ip: "203.0.113.63",
      body: { post_slug: "/posts/fresh", author: "A", email: "a@example.com", content: "first" },
    });
    expect(firstOk.status).toBe(200);

    // 首条评论在 2 天前 → 已过 1 天自动关闭
    seedComment({ post_slug: "/posts/old", pub_date: now - 2 * 86400000, status: "approved" });
    const oldList = await json(await api("/api/comments?post_slug=" + encodeURIComponent("/posts/old")));
    expect(oldList.data.comments_closed).toBe(true);
    const blocked = await api("/api/comments", {
      method: "POST",
      ip: "203.0.113.64",
      body: { ...closedPayload, post_slug: "/posts/old" },
    });
    expect(blocked.status).toBe(403);
    expect((await json(blocked)).reason).toBe("COMMENTS_CLOSED");

    // 首条评论在 30 秒前 → 未到期
    seedComment({ post_slug: "/posts/recent", pub_date: now - 30000, status: "approved" });
    const recentList = await json(await api("/api/comments?post_slug=" + encodeURIComponent("/posts/recent")));
    expect(recentList.data.comments_closed).toBe(false);
  });

  it("管理员回复不受关闭影响", async () => {
    const token = await loginToken();
    setSetting("admin_email", "admin@example.com");
    seedComment({ post_slug: "/posts/closed", status: "approved" });
    await api("/admin/posts/close", { method: "POST", token, body: { post_slug: "/posts/closed" } });
    const reply = await api("/admin/comments/reply", {
      method: "POST",
      token,
      body: { post_slug: "/posts/closed", content: "管理员回复" },
    });
    expect(reply.status).toBe(200);
  });
});
