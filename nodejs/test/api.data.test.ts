import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { sql } from "drizzle-orm";
import router from "../src/middleware/routes";
import { db } from "../src/orm/client";
import { setSetting, getSetting, getAllSettings } from "../src/utils/settings/settings";
import { isTrustProxyEnabled } from "../src/utils/security/ip";
import { api, json, loginToken, seedComment, useTrustProxy, resetTables, clearSettings } from "./helpers";
import { SETTINGS_EXPORT_DEFAULTS } from "../src/utils/settings/settingsExport";

const RESET_KEYS = [
  "site_name",
  "admin_email",
  "admin_name",
  "admin_password",
  "comment_verify_secret",
  "smtp_host",
  "smtp_port",
  "email_user",
  "email_password",
  "email_secure",
  "allow_origin",
  "email_enabled",
  "comment_auto_approve",
  "comment_spam_keywords",
  "comment_spam_max_links",
  "comment_spam_min_length",
  "comment_spam_duplicate_window",
  "ip_blacklist",
  "email_blacklist",
  "admin_comment_key",
  "admin_comment_key_enabled",
  "trust_proxy",
  // 导出快照里的表情默认值：本文件有用例会改写它们，必须一起清理
  "emoji_enabled",
  "emoji_cdn_url",
  "emoji_cdn_urls",
  // 评论区功能设置（导出快照的默认值，导入用例会改写）
  "admin_token_ttl_minutes",
  "comment_likes_enabled",
  "comment_sort_order",
  "comment_sort_switchable",
  "comment_sort_options",
];

beforeEach(() => {
  useTrustProxy();
  resetTables();
  clearSettings(RESET_KEYS);
});

afterEach(() => {
  clearSettings(RESET_KEYS);
});

describe("GET /admin/data/export/comments", () => {
  it("缺少 token 返回 401", async () => {
    expect((await api("/admin/data/export/comments")).status).toBe(401);
  });

  it("导出结构与字段映射正确，并按 pub_date 升序", async () => {
    const child = seedComment({
      post_slug: "/posts/export",
      author: "甲",
      email: "a@x.com",
      status: "approved",
      pub_date: Date.UTC(2024, 5, 1),
      content_text: "父",
      url: null,
      ip_address: null,
      os: null,
      browser: null,
    });
    seedComment({
      post_slug: "/posts/export",
      author: "乙",
      email: "b@x.com",
      status: "pending",
      parent_id: child,
      pub_date: Date.UTC(2024, 5, 2),
      content_text: "子",
      url: "https://example.com",
      os: "Windows 10",
      browser: "Chrome 120",
    });

    const token = await loginToken();
    const res = await api("/admin/data/export/comments", { token });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.code).toBe(200);
    expect(body.data.type).toBe("comments");
    expect(body.data.version).toBeTypeOf("string");
    expect(body.data.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(body.data.total).toBe(2);

    const [first, second] = body.data.comments;
    expect(first.id).toBe(child);
    expect(first.pubDate).toBe("2024-06-01T00:00:00.000Z");
    expect(first.url).toBeUndefined();
    expect(first.ipAddress).toBe("");
    expect(first.os).toBe("");
    expect(first.browser).toBe("");
    expect(first.parentId).toBeUndefined();
    expect(first.status).toBe("approved");

    expect(second.parentId).toBe(child);
    expect(second.postSlug).toBe("/posts/export");
    expect(second.url).toBe("https://example.com");
    expect(second.pubDate).toBe("2024-06-02T00:00:00.000Z");
  });

  it("空库导出 total=0", async () => {
    const token = await loginToken();
    const body = await json(await api("/admin/data/export/comments", { token }));
    expect(body.data.total).toBe(0);
    expect(body.data.comments).toEqual([]);
  });
});

describe("POST /admin/data/import/comments", () => {
  it("缺少 token 返回 401", async () => {
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      body: { comments: [] },
    });
    expect(res.status).toBe(401);
  });

  it("请求体缺少 comments 数组返回 400", async () => {
    const token = await loginToken();
    for (const body of [{}, { comments: "not-array" }, { comments: null }]) {
      const res = await api("/admin/data/import/comments", { method: "POST", token, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await json(res)).message).toContain("comments");
    }
  });

  it("导入成功：默认 pending、重新渲染 content_html、净化 url", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          {
            postSlug: "/imported",
            author: "导入用户",
            email: "imp@x.com",
            contentText: "**加粗**",
            contentHtml: "<script>bad</script>",
            url: "javascript:alert(1)",
          },
        ],
      },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.imported).toBe(1);
    expect(body.data.errors).toBeUndefined();

    const row = db.get(sql`SELECT * FROM "Comment" WHERE "post_slug" = '/imported'`) as any;
    expect(row.status).toBe("pending"); // 缺省状态最安全
    expect(row.content_html).toContain("<strong>加粗</strong>");
    expect(row.content_html).not.toContain("script");
    // 相对公开提交路径（会写入空串）不同，导入路径对空 url 直接不写该列
    expect(row.url).toBeNull();
  });

  it("缺字段的条目被跳过并返回逐条错误信息", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { author: "无 slug", email: "a@x.com", contentText: "x" },
          { postSlug: "/ok-1", email: "a@x.com", contentText: "x" },
          { postSlug: "/ok-2", author: "无邮箱", contentText: "x" },
          { postSlug: "/ok-3", author: "无内容", email: "a@x.com" },
          { postSlug: "/good", author: "完整", email: "a@x.com", contentText: "x" },
        ],
      },
    });
    const body = await json(res);
    expect(body.data.imported).toBe(1);
    expect(body.data.errors).toHaveLength(4);
    expect(body.data.errors[0]).toContain("第 1 条");
    expect(body.data.errors[1]).toContain("第 2 条");
    expect(body.message).toContain("成功 1 条");
    expect(body.message).toContain("失败 4 条");
  });

  it("超长字段被拒绝并计入错误", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { postSlug: "/too-long", author: "a", email: "a@x.com", contentText: "x".repeat(2001) },
          { postSlug: `/${"a".repeat(200)}`, author: "a", email: "a@x.com", contentText: "x" },
        ],
      },
    });
    const body = await json(res);
    expect(body.data.imported).toBe(0);
    expect(body.data.errors).toHaveLength(2);
    expect(body.data.errors[0]).toContain("超出长度限制");
  });

  it("pub_date 兼容毫秒整数、数字字符串与 ISO 字符串，非法值退回当前时间", async () => {
    const token = await loginToken();
    const before = Date.now();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { postSlug: "/d1", author: "a", email: "a@x.com", contentText: "x", pubDate: 1700000000000 },
          { postSlug: "/d2", author: "a", email: "a@x.com", contentText: "x", pubDate: "1700000000000" },
          { postSlug: "/d3", author: "a", email: "a@x.com", contentText: "x", pub_date: "2024-01-02T03:04:05.000Z" },
          { postSlug: "/d4", author: "a", email: "a@x.com", contentText: "x", pubDate: "not-a-date" },
          { postSlug: "/d5", author: "a", email: "a@x.com", contentText: "x" },
        ],
      },
    });
    expect((await json(res)).data.imported).toBe(5);

    const pubDateOf = (slug: string) =>
      (db.get(sql`SELECT "pub_date" FROM "Comment" WHERE "post_slug" = ${slug}`) as any).pub_date;
    expect(pubDateOf("/d1")).toBe(1700000000000);
    expect(pubDateOf("/d2")).toBe(1700000000000);
    expect(pubDateOf("/d3")).toBe(Date.parse("2024-01-02T03:04:05.000Z"));
    expect(pubDateOf("/d4")).toBeGreaterThanOrEqual(before);
    // 完全不给 pubDate 时 Node 不发该列，落到 SQLite 默认值 strftime('%s')*1000：
    // 结果是「秒级精度」的时间戳（毫秒部分为 0），与 Go/Worker 的毫秒值略有差异
    expect(pubDateOf("/d5") % 1000).toBe(0);
    expect(Math.abs(pubDateOf("/d5") - Date.now())).toBeLessThan(5000);
  });

  it("导入接受 snake_case 字段与显式 status / parentId", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          {
            post_slug: "/snake",
            author: "a",
            email: "a@x.com",
            content_text: "内容",
            status: "approved",
            parent_id: 42,
            ip_address: "1.2.3.4",
            os: "Linux",
            browser: "Firefox",
            user_agent: "UA",
          },
        ],
      },
    });
    expect((await json(res)).data.imported).toBe(1);
    const row = db.get(sql`SELECT * FROM "Comment" WHERE "post_slug" = '/snake'`) as any;
    expect(row.status).toBe("approved");
    expect(row.parent_id).toBe(42);
    expect(row.ip_address).toBe("1.2.3.4");
    expect(row.os).toBe("Linux");
    expect(row.browser).toBe("Firefox");
    expect(row.user_agent).toBe("UA");
  });

  it("空数组导入成功且不写库", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", { method: "POST", token, body: { comments: [] } });
    const body = await json(res);
    expect(body.data.imported).toBe(0);
    const count = db.get(sql`SELECT COUNT(*) AS n FROM "Comment"`) as any;
    expect(count.n).toBe(0);
    // 注意：Go 端对空数组返回 400，Node/Worker 返回 200，属于跨端差异（详见报告）
  });

  it("单条插入失败时记录该条错误但继续导入其余条目", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          // parentId 是不可绑定的对象 → better-sqlite3 绑定参数时抛错，被逐条 catch 捕获
          { postSlug: "/bad-parent", author: "a", email: "a@x.com", contentText: "x", parentId: { oops: 1 } },
          { postSlug: "/good-after-error", author: "a", email: "a@x.com", contentText: "x" },
        ],
      },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.imported).toBe(1);
    expect(body.data.errors).toHaveLength(1);
    expect(body.data.errors[0]).toContain("第 1 条");
    const good = db.get(
      sql`SELECT * FROM "Comment" WHERE "post_slug" = '/good-after-error'`
    ) as any;
    expect(good).toBeTruthy();
  });

  it("导出 → 导入 往返后数据一致", async () => {
    const parent = seedComment({
      post_slug: "/roundtrip",
      author: "甲",
      email: "a@x.com",
      status: "approved",
      pub_date: Date.UTC(2024, 2, 3),
      content_text: "父 <b>x</b>",
      content_html: "<p>父 </p>",
      url: "https://example.com",
      ip_address: "1.2.3.4",
      os: "Windows 10",
      browser: "Chrome 120",
    });
    seedComment({
      post_slug: "/roundtrip",
      author: "乙",
      email: "b@x.com",
      status: "pending",
      parent_id: parent,
      pub_date: Date.UTC(2024, 2, 4),
      content_text: "子",
    });

    const token = await loginToken();
    const before = await json(await api("/admin/data/export/comments", { token }));

    resetTables();
    const imported = await json(
      await api("/admin/data/import/comments", {
        method: "POST",
        token,
        body: { comments: before.data.comments },
      })
    );
    expect(imported.data.imported).toBe(2);

    const after = await json(await api("/admin/data/export/comments", { token }));
    // id 会重新自增；content_html 会被重新渲染（导入时不信任文件里的 HTML），
    // 因此这两项单独断言，其余字段应完全一致
    const normalize = (list: any[]) =>
      list.map(({ id, contentHtml, parentId, ...rest }) => rest);
    expect(after.data.total).toBe(2);
    expect(normalize(after.data.comments)).toEqual(normalize(before.data.comments));

    const afterParent = after.data.comments.find((c: any) => c.author === "甲");
    const afterChild = after.data.comments.find((c: any) => c.author === "乙");
    expect(afterParent.contentHtml).toContain("&lt;b&gt;x&lt;/b&gt;"); // 由 content_text 重新渲染
    expect(afterChild.contentHtml).toContain("子");

    // 导入按源 id → 新自增 id 重映射 parentId，往返后回复关系仍然指向新的父评论。
    expect(afterChild.parentId).toBe(afterParent.id);
  });

  it("子评论排在父评论前面时也能按源 id 还原 parentId", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { id: 100, postSlug: "/remap", author: "child", email: "c@x.com", contentText: "子", parentId: 200 },
          { id: 200, postSlug: "/remap", author: "parent", email: "p@x.com", contentText: "父" },
        ],
      },
    });
    expect((await json(res)).data.imported).toBe(2);
    const parent = db.get(sql`SELECT * FROM "Comment" WHERE post_slug = '/remap' AND author = 'parent'`) as any;
    const child = db.get(sql`SELECT * FROM "Comment" WHERE post_slug = '/remap' AND author = 'child'`) as any;
    expect(parent.id).not.toBe(200);
    expect(child.parent_id).toBe(parent.id);
  });

  it("导入到已有数据的库时 parentId 映射到导入后的新父 id", async () => {
    const token = await loginToken();
    seedComment({ post_slug: "/existing", status: "approved", content_text: "原有" });
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { id: 10, postSlug: "/remap-existing", author: "parent", email: "p@x.com", contentText: "父" },
          { id: 20, postSlug: "/remap-existing", author: "child", email: "c@x.com", contentText: "子", parentId: 10 },
        ],
      },
    });
    expect((await json(res)).data.imported).toBe(2);
    const parent = db.get(sql`SELECT * FROM "Comment" WHERE post_slug = '/remap-existing' AND author = 'parent'`) as any;
    const child = db.get(sql`SELECT * FROM "Comment" WHERE post_slug = '/remap-existing' AND author = 'child'`) as any;
    expect(parent.id).not.toBe(10);
    expect(child.parent_id).toBe(parent.id);
  });

  it("clientKey/parentKey 支持子评论在前，并返回包含 clientKey 与源 id 的 idMap", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { clientKey: "child", parentKey: "parent", id: 100, postSlug: "/keys", author: "child", email: "c@x.com", contentText: "子" },
          { clientKey: "parent", id: 200, postSlug: "/keys", author: "parent", email: "p@x.com", contentText: "父" },
        ],
      },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.imported).toBe(2);
    expect(body.data.errors).toBeUndefined();
    const parent = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'parent'`) as any;
    const child = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'child'`) as any;
    expect(parent.id).not.toBe(200);
    expect(child.parent_id).toBe(parent.id);
    expect(body.data.idMap).toEqual({
      child: child.id,
      parent: parent.id,
      "100": child.id,
      "200": parent.id,
    });
    expect(typeof body.data.idMap.child).toBe("number");
  });

  it("接受 client_key / parent_key 下划线写法", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { client_key: "p", post_slug: "/snake-key", author: "parent", email: "p@x.com", content_text: "父" },
          { client_key: "c", parent_key: "p", post_slug: "/snake-key", author: "child", email: "c@x.com", content_text: "子" },
        ],
      },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.imported).toBe(2);
    const parent = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'parent'`) as any;
    const child = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'child'`) as any;
    expect(child.parent_id).toBe(parent.id);
    expect(body.data.idMap).toMatchObject({ p: parent.id, c: child.id });
  });

  it("临时 key 的缺父、自引用、重复与非法格式按统一文案逐条失败", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { clientKey: "a", postSlug: "/err", author: "A", email: "a@x.com", contentText: "ok" },
          { clientKey: "a", postSlug: "/err", author: "dup", email: "a@x.com", contentText: "dup" },
          { postSlug: "/err", author: "missing", email: "a@x.com", contentText: "miss", parentKey: "nope" },
          { postSlug: "/err", author: "self", email: "a@x.com", contentText: "self", clientKey: "s", parentKey: "s" },
          { postSlug: "/err", author: "bad", email: "a@x.com", contentText: "bad", clientKey: 123 },
          { postSlug: "/err", author: "blank", email: "a@x.com", contentText: "blank", parentKey: "   " },
          { postSlug: "/err", author: "toolong", email: "a@x.com", contentText: "long", clientKey: "x".repeat(201) },
          { postSlug: "/err", author: "badp", email: "a@x.com", contentText: "badp", parentId: { oops: 1 } },
          { clientKey: "ok", id: 7, postSlug: "/err", author: "OK", email: "a@x.com", contentText: "okay" },
        ],
      },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.imported).toBe(2);
    expect(body.data.errors).toEqual([
      "第 2 条导入失败，clientKey 重复",
      "第 3 条导入失败，父评论 clientKey 未找到",
      "第 4 条导入失败，父评论不能指向自身",
      "第 5 条导入失败，请检查数据格式",
      "第 6 条导入失败，请检查数据格式",
      "第 7 条导入失败，请检查数据格式",
      "第 8 条导入失败，请检查数据格式",
    ]);
    const rowA = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'A'`) as any;
    const row = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'OK'`) as any;
    expect(body.data.idMap).toEqual({ a: rowA.id, ok: row.id, "7": row.id });
    const count = db.get(sql`SELECT COUNT(*) AS n FROM "Comment"`) as any;
    expect(count.n).toBe(2);
  });

  it("父评论自身失败时依赖它的子评论同样失败（不静默变顶级）", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { clientKey: "p", parentKey: "missing", postSlug: "/chain", author: "parent", email: "p@x.com", contentText: "p" },
          { clientKey: "c", parentKey: "p", postSlug: "/chain", author: "child", email: "c@x.com", contentText: "c" },
          { clientKey: "ok", postSlug: "/chain", author: "ok", email: "o@x.com", contentText: "ok" },
        ],
      },
    });
    const body = await json(res);
    expect(body.data.imported).toBe(1);
    expect(body.data.errors).toEqual([
      "第 1 条导入失败，父评论 clientKey 未找到",
      "第 2 条导入失败，父评论 clientKey 未找到",
    ]);
    expect(body.data.idMap.ok).toBeTypeOf("number");
    expect(body.data.idMap.p).toBeUndefined();
    expect(body.data.idMap.c).toBeUndefined();
  });

  it("parentKey 优先于旧 parentId，旧 id/parentId 映射保持兼容", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/comments", {
      method: "POST",
      token,
      body: {
        comments: [
          { id: 10, postSlug: "/compat", author: "P", email: "p@x.com", contentText: "父" },
          { id: 20, postSlug: "/compat", author: "legacy", email: "l@x.com", contentText: "旧", parentId: 10 },
          { clientKey: "k", postSlug: "/compat", author: "keyed", email: "k@x.com", contentText: "key", parentKey: "kp", parentId: 10 },
          { clientKey: "kp", postSlug: "/compat", author: "keyparent", email: "kp@x.com", contentText: "key parent" },
        ],
      },
    });
    const body = await json(res);
    expect(body.data.imported).toBe(4);
    const legacyParent = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'P'`) as any;
    const legacyChild = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'legacy'`) as any;
    const keyParent = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'keyparent'`) as any;
    const keyChild = db.get(sql`SELECT * FROM "Comment" WHERE "author" = 'keyed'`) as any;
    expect(legacyChild.parent_id).toBe(legacyParent.id);
    expect(keyChild.parent_id).toBe(keyParent.id);
    expect(keyChild.parent_id).not.toBe(legacyParent.id);
    expect(body.data.idMap["10"]).toBe(legacyParent.id);
    expect(body.data.idMap["20"]).toBe(legacyChild.id);
    expect(body.data.idMap.k).toBe(keyChild.id);
    expect(body.data.idMap.kp).toBe(keyParent.id);
  });

  it("并发导入时两个请求的父子关系与 idMap 不串", async () => {
    const token = await loginToken();
    const makeBody = (tag: string) => ({
      comments: [
        { clientKey: "root", postSlug: `/concurrent-${tag}`, author: `parent-${tag}`, email: `p-${tag}@x.com`, contentText: `parent-${tag}` },
        { clientKey: "child", parentKey: "root", postSlug: `/concurrent-${tag}`, author: `child-${tag}`, email: `c-${tag}@x.com`, contentText: `child-${tag}` },
      ],
    });
    const [resA, resB] = await Promise.all([
      api("/admin/data/import/comments", { method: "POST", token, body: makeBody("a") }),
      api("/admin/data/import/comments", { method: "POST", token, body: makeBody("b") }),
    ]);
    expect([resA.status, resB.status]).toEqual([200, 200]);
    const [bodyA, bodyB] = [await json(resA), await json(resB)];
    expect(bodyA.data.imported).toBe(2);
    expect(bodyB.data.imported).toBe(2);
    const rows = db.all(sql`SELECT * FROM "Comment" WHERE "post_slug" IN ('/concurrent-a', '/concurrent-b')`) as any[];
    for (const [tag, body] of [["a", bodyA], ["b", bodyB]] as const) {
      const parent = rows.find((r) => r.author === `parent-${tag}`);
      const child = rows.find((r) => r.author === `child-${tag}`);
      expect(parent).toBeTruthy();
      expect(child).toBeTruthy();
      expect(child.parent_id).toBe(parent.id);
      expect(body.data.idMap.root).toBe(parent.id);
      expect(body.data.idMap.child).toBe(child.id);
    }
    const allIds = rows.map((r) => r.id);
    expect(new Set(allIds).size).toBe(4);
    expect(bodyA.data.idMap.root).not.toBe(bodyB.data.idMap.root);
  });

  it("数据库事务失败时整批回滚并返回 500 导入失败", async () => {
    const token = await loginToken();
    db.run(sql`CREATE TRIGGER import_fail_guard BEFORE INSERT ON "Comment" WHEN NEW.author = 'FAIL_TRIGGER' BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    try {
      const res = await api("/admin/data/import/comments", {
        method: "POST",
        token,
        body: {
          comments: [
            { clientKey: "good", postSlug: "/rollback", author: "good", email: "g@x.com", contentText: "ok" },
            { clientKey: "bad", postSlug: "/rollback", author: "FAIL_TRIGGER", email: "b@x.com", contentText: "bad" },
          ],
        },
      });
      expect(res.status).toBe(500);
      expect(await json(res)).toEqual({ code: 500, message: "导入失败" });
      const count = db.get(sql`SELECT COUNT(*) AS n FROM "Comment"`) as any;
      expect(count.n).toBe(0);
    } finally {
      db.run(sql`DROP TRIGGER IF EXISTS import_fail_guard`);
    }
  });
});

describe("GET /admin/data/export/settings", () => {
  it("缺少 token 返回 401", async () => {
    expect((await api("/admin/data/export/settings")).status).toBe(401);
  });

  it("导出白名单设置，敏感字段置空并记录 sensitiveOmitted", async () => {
    const token = await loginToken();
    await setSetting("site_name", "站点");
    await setSetting("admin_name", "momo");
    await setSetting("email_password", "smtp-secret");
    await setSetting("admin_comment_key", "blogger-key");
    await setSetting("admin_password", "$2b$10$deadbeef");

    const body = await json(await api("/admin/data/export/settings", { token }));
    expect(body.data.type).toBe("settings");
    expect(body.data.settings.site_name).toBe("站点");
    expect(body.data.settings.admin_name).toBe("momo");
    expect(body.data.settings.email_password).toBe("");
    expect(body.data.settings.admin_comment_key).toBe("");
    expect(body.data.settings.admin_password).toBeUndefined();
    expect(body.data.settings.comment_verify_secret).toBeUndefined();
    expect(body.data.settings.email_enabled).toBe("true");
    expect(body.data.sensitiveOmitted.sort()).toEqual(["admin_comment_key", "email_password"]);
  });

  it("敏感字段为空时不记入 sensitiveOmitted", async () => {
    const token = await loginToken();
    const body = await json(await api("/admin/data/export/settings", { token }));
    expect(body.data.sensitiveOmitted).toEqual([]);
  });

  it("空库导出是完整快照：55 个键全部出现，表情按生效默认值补全", async () => {
    const token = await loginToken();
    const body = await json(await api("/admin/data/export/settings", { token }));
    const settings = body.data.settings as Record<string, string>;

    expect(Object.keys(settings)).toHaveLength(Object.keys(SETTINGS_EXPORT_DEFAULTS).length);
    // 从没在面板里保存过表情设置 —— 过去这里完全没有 emoji_*，备份看不出表情状态
    expect(settings.emoji_enabled).toBe("true");
    expect(JSON.parse(settings.emoji_cdn_urls)).toEqual([
      "https://open.motues.top/emoji/owo.json",
    ]);
    // 其它未保存过的设置同样补默认值（而不是消失）
    expect(settings.site_name).toBe("Momo Blog");
    expect(settings.email_secure).toBe("false");
    expect(settings.link_dormant_notice_enabled).toBe("false");
  });

  it("库里的值覆盖默认值，未存的键仍补齐", async () => {
    const token = await loginToken();
    await setSetting("emoji_enabled", "false");
    await setSetting("emoji_cdn_urls", '["https://cdn.example.com/owo.json"]');

    const body = await json(await api("/admin/data/export/settings", { token }));
    expect(body.data.settings.emoji_enabled).toBe("false");
    expect(body.data.settings.emoji_cdn_urls).toBe('["https://cdn.example.com/owo.json"]');
    expect(Object.keys(body.data.settings)).toHaveLength(Object.keys(SETTINGS_EXPORT_DEFAULTS).length);
  });
});

describe("POST /admin/data/import/settings", () => {
  it("缺少 token 返回 401", async () => {
    expect(
      (await api("/admin/data/import/settings", { method: "POST", body: { site_name: "x" } })).status
    ).toBe(401);
  });

  it("非法 ip_blacklist 返回 400", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: { ip_blacklist: "not-json" },
    });
    expect(res.status).toBe(400);
    expect(await getSetting("ip_blacklist")).toBeNull();
  });

  it("请求体不是 JSON 对象时返回 400", async () => {
    const token = await loginToken();
    const res = await router.request("/admin/data/import/settings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.7",
      },
      body: JSON.stringify("just-a-string"),
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain("有效的设置数据");
  });

  it("白名单内的键被写入，白名单外的键被忽略", async () => {
    const token = await loginToken();
    const res = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: {
        site_name: "导入站名",
        comment_auto_approve: "false",
        unknown_key: "应被忽略",
        admin_password: "不应写入",
      },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.updated.sort()).toEqual(["comment_auto_approve", "site_name"]);
    expect(await getSetting("site_name")).toBe("导入站名");
    expect(await getSetting("comment_auto_approve")).toBe("false");
    expect(await getSetting("unknown_key")).toBeNull();
    expect(await getSetting("admin_password")).toBeNull();
  });

  it("敏感字段为空串时不覆盖已有值", async () => {
    const token = await loginToken();
    await setSetting("email_password", "keep-me");
    await setSetting("admin_comment_key", "keep-key");

    const res = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: { email_password: "", admin_comment_key: "", site_name: "新名字" },
    });
    const body = await json(res);
    expect(body.data.updated).toEqual(["site_name"]);
    expect(await getSetting("email_password")).toBe("keep-me");
    expect(await getSetting("admin_comment_key")).toBe("keep-key");
  });

  it("审核自动化规则：非法值整批拒绝，合法值写入", async () => {
    const token = await loginToken();

    const bad = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: { site_name: "不应写入", comment_spam_max_links: "51" },
    });
    expect(bad.status).toBe(400);
    expect((await json(bad)).message).toContain("comment_spam_max_links");
    expect(await getSetting("site_name")).toBeNull();

    const good = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: {
        comment_spam_keywords: JSON.stringify(["加微信"]),
        comment_spam_max_links: "5",
        comment_spam_min_length: "0",
        comment_spam_duplicate_window: "60",
      },
    });
    expect(good.status).toBe(200);
    const body = await json(good);
    expect(body.data.updated.sort()).toEqual([
      "comment_spam_duplicate_window",
      "comment_spam_keywords",
      "comment_spam_max_links",
      "comment_spam_min_length",
    ]);
    expect(await getSetting("comment_spam_max_links")).toBe("5");
  });

  it("导入 trust_proxy 立即生效", async () => {
    const token = await loginToken();
    expect(isTrustProxyEnabled()).toBe(true); // 测试里默认开启，便于控制 IP

    await api("/admin/data/import/settings", { method: "POST", token, body: { trust_proxy: "false" } });
    expect(isTrustProxyEnabled()).toBe(false);
  });

  it("评论区功能设置：导入时校验并归一化落库", async () => {
    const token = await loginToken();

    // 非法值整批拒绝（导入文件同样不可信）
    for (const [key, value, message] of [
      ["comment_likes_enabled", "yes", "comment_likes_enabled 只能是 true 或 false"],
      ["comment_sort_switchable", "on", "comment_sort_switchable 只能是 true 或 false"],
      ["comment_sort_order", "new", "comment_sort_order 只能是 newest、oldest 或 hottest"],
      ["comment_sort_options", "newest,sideways", "comment_sort_options 只能是 newest、oldest 或 hottest 的组合"],
      ["admin_token_ttl_minutes", "0", "admin_token_ttl_minutes 必须是 1-43200 之间的整数"],
    ] as [string, string, string][]) {
      const res = await api("/admin/data/import/settings", {
        method: "POST",
        token,
        body: { site_name: "不应写入", [key]: value },
      });
      expect(res.status, `${key}=${value}`).toBe(400);
      expect((await json(res)).message, `${key}=${value}`).toBe(message);
      expect(await getSetting(key), `${key}=${value}`).toBeNull();
      expect(await getSetting("site_name"), `${key}=${value}`).toBeNull();
    }

    // 合法值归一化后落库
    const ok = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: {
        comment_likes_enabled: " TRUE ",
        comment_sort_switchable: "False",
        comment_sort_order: " NEWEST ",
        comment_sort_options: " HOTTEST, newest ",
        admin_token_ttl_minutes: " 0060 ",
      },
    });
    expect(ok.status).toBe(200);
    expect(await getSetting("comment_likes_enabled")).toBe("true");
    expect(await getSetting("comment_sort_switchable")).toBe("false");
    expect(await getSetting("comment_sort_order")).toBe("newest");
    expect(await getSetting("comment_sort_options")).toBe("newest,hottest");
    expect(await getSetting("admin_token_ttl_minutes")).toBe("60");
    // 导出快照能带上这些键
    const exported = await json(await api("/admin/data/export/settings", { token }));
    expect(exported.data.settings.comment_likes_enabled).toBe("true");
    expect(exported.data.settings.comment_sort_order).toBe("newest");
    expect(exported.data.settings.comment_sort_switchable).toBe("false");
    expect(exported.data.settings.comment_sort_options).toBe("newest,hottest");
    expect(exported.data.settings.admin_token_ttl_minutes).toBe("60");
  });

  it("导出 → 清空 → 导入 后设置被还原", async () => {
    const token = await loginToken();
    await setSetting("site_name", "往返站名");
    await setSetting("admin_email", "admin@example.com");
    await setSetting("comment_auto_approve", "false");
    await setSetting("email_password", "smtp-secret");

    const exported = await json(await api("/admin/data/export/settings", { token }));

    clearSettings([...RESET_KEYS, "email_password"]);
    expect(await getSetting("site_name")).toBeNull();

    const res = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: exported.data.settings,
    });
    expect(res.status).toBe(200);

    const all = await getAllSettings();
    expect(all.site_name).toBe("往返站名");
    expect(all.admin_email).toBe("admin@example.com");
    expect(all.comment_auto_approve).toBe("false");
    // 导出的敏感字段是空串，因此不会被写入（保持原样：已清空）
    expect(all.email_password).toBeUndefined();
  });
});
