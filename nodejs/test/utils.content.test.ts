import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getResponseComment, getResponseCommentAdmin } from "../src/utils/comment/content";
import { db } from "../src/orm/client";
import { setSetting } from "../src/utils/settings/settings";
import { hashVisitor } from "../src/utils/comment/commentFeatures";
import { honeypotField } from "../src/utils/verify/verify";
import { makeComment } from "./helpers";

const SLUG = "/posts/content-test";

/** 生成 n 条平铺评论（id 从 1 开始，发布时间递增） */
function makeMany(n: number, overrides: Record<string, unknown> = {}) {
  return Array.from({ length: n }, (_, i) =>
    makeComment({
      id: i + 1,
      pub_date: new Date(Date.UTC(2024, 0, 1, 0, i)),
      content_text: `评论 ${i + 1}`,
      ...overrides,
    })
  );
}

describe("utils/content — getResponseComment 平面模式", () => {
  it("comments 为 null 时返回空列表与默认配置项", async () => {
    const res = await getResponseComment(null, 3, 15, false, SLUG);
    expect(res.code).toBe(200);
    expect(res.message).toBe("Comments fetched successfully");
    expect(res.data.comments).toEqual([]);
    expect(res.data.pagination).toEqual({ page: 3, limit: 15, totalPage: 0 });
    expect(res.data.blogger_badge_enabled).toBe("false");
    expect(res.data.blogger_badge_text).toBe("");
    expect(res.data.placeholder_name).toBe("");
    expect(res.data.placeholder_email).toBe("");
    expect(res.data.placeholder_content).toBe("");
    expect(res.data.placeholder_url).toBe("");
    expect(res.data.admin_comment_key_configured).toBe("false");
    expect(res.data.admin_email_hash).toBe("");
    expect(res.data.verify_enabled).toBe("false");
    expect(res.data.verify_honeypot).toBe("");
  });

  it("空数组时 totalPage 兜底为 1", async () => {
    const res = await getResponseComment([], 1, 20, false, SLUG);
    expect(res.data.comments).toEqual([]);
    expect(res.data.pagination.totalPage).toBe(1);
  });

  it("字段映射：id/作者/头像/正文/ISO 时间/父级", async () => {
    const res = await getResponseComment(
      [
        makeComment({
          id: 7,
          author: "张三",
          email: "test@example.com",
          url: "https://example.com",
          content_text: "纯文本",
          content_html: "<p>纯文本</p>",
          parent_id: 3,
        }),
      ],
      1,
      20,
      false,
      SLUG
    );
    const comment = (res.data.comments as any[])[0];
    expect(comment.id).toBe(7);
    expect(comment.author).toBe("张三");
    expect(comment.url).toBe("https://example.com");
    expect(comment.contentText).toBe("纯文本");
    expect(comment.contentHtml).toBe("<p>纯文本</p>");
    expect(comment.pubDate).toBe("2024-01-02T03:04:05.000Z");
    expect(comment.parentId).toBe(3);
    expect(comment.avatar).toBe(
      "https://open.motues.top/avatar?name=55502f40dc8b7c769880b10874abc9d0&mode=cravatar&variant=beam"
    );
  });

  it("url 为空时下发 undefined 而不是 null", async () => {
    const res = await getResponseComment([makeComment({ url: null })], 1, 20, false, SLUG);
    expect((res.data.comments as any[])[0].url).toBeUndefined();
  });

  it("isBlogger 仅在邮箱等于 admin_email 时为 true", async () => {
    await setSetting("admin_email", "admin@example.com");
    const res = await getResponseComment(
      [
        makeComment({ id: 1, email: "admin@example.com" }),
        makeComment({ id: 2, email: "someone@example.com" }),
      ],
      1,
      20,
      false,
      SLUG
    );
    const [first, second] = res.data.comments as any[];
    expect(first.isBlogger).toBe(true);
    expect(second.isBlogger).toBe(false);
  });

  it("徽章与占位符配置原样下发", async () => {
    await setSetting("blogger_badge_enabled", "true");
    await setSetting("blogger_badge_text", "博主");
    await setSetting("placeholder_name", "昵称");
    await setSetting("placeholder_email", "邮箱");
    await setSetting("placeholder_content", "说点什么");
    await setSetting("placeholder_url", "网站");
    const res = await getResponseComment([], 1, 20, false, SLUG);
    expect(res.data.blogger_badge_enabled).toBe("true");
    expect(res.data.blogger_badge_text).toBe("博主");
    expect(res.data.placeholder_name).toBe("昵称");
    expect(res.data.placeholder_email).toBe("邮箱");
    expect(res.data.placeholder_content).toBe("说点什么");
    expect(res.data.placeholder_url).toBe("网站");
  });

  it("admin_email_hash 仅在博主密钥功能开启时下发（避免离线枚举管理员邮箱）", async () => {
    await setSetting("admin_email", "Admin@Example.com");
    await setSetting("admin_comment_key", "secret-key");
    await setSetting("admin_comment_key_enabled", "false");

    const disabled = await getResponseComment([], 1, 20, false, SLUG);
    expect(disabled.data.admin_email_hash).toBe("");
    expect(disabled.data.admin_comment_key_configured).toBe("false");

    await setSetting("admin_comment_key_enabled", "true");
    const enabled = await getResponseComment([], 1, 20, false, SLUG);
    expect(enabled.data.admin_email_hash).toBe(
      crypto.createHash("sha256").update("admin@example.com").digest("hex")
    );
    expect(enabled.data.admin_comment_key_configured).toBe("true");
  });

  it("开启人机验证时下发 verify_enabled 与蜜罐字段", async () => {
    const secret = "feedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedface";
    await setSetting("comment_verify_secret", secret);
    await setSetting("comment_verify_enabled", "true");
    const res = await getResponseComment([], 1, 20, false, SLUG);
    expect(res.data.verify_enabled).toBe("true");
    expect(res.data.verify_honeypot).toBe(honeypotField(SLUG, secret));
  });

  it("分页：按页截取且 totalPage 向上取整", async () => {
    const comments = makeMany(25);
    const page1 = await getResponseComment(comments, 1, 10, false, SLUG);
    expect((page1.data.comments as any[]).map((c) => c.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(page1.data.pagination).toEqual({ page: 1, limit: 10, totalPage: 3 });

    const page3 = await getResponseComment(comments, 3, 10, false, SLUG);
    expect((page3.data.comments as any[]).map((c) => c.id)).toEqual([21, 22, 23, 24, 25]);
  });

  it("页码越界返回空列表但 totalPage 正确", async () => {
    const res = await getResponseComment(makeMany(25), 99, 10, false, SLUG);
    expect(res.data.comments).toEqual([]);
    expect(res.data.pagination).toEqual({ page: 99, limit: 10, totalPage: 3 });
  });

  it("limit=0 时防御性下限为 1（不会出现 Infinity/空页）", async () => {
    const res = await getResponseComment(makeMany(3), 1, 0, false, SLUG);
    expect((res.data.comments as any[]).length).toBe(1);
    expect(res.data.pagination).toEqual({ page: 1, limit: 0, totalPage: 3 });
  });
});

describe("utils/content — getResponseComment 嵌套模式", () => {
  it("父子关系被解析为 replies", async () => {
    const comments = [
      makeComment({ id: 1, parent_id: null, content_text: "根" }),
      makeComment({ id: 2, parent_id: 1, content_text: "回复1" }),
      makeComment({ id: 3, parent_id: 1, content_text: "回复2" }),
      makeComment({ id: 4, parent_id: null, content_text: "根2" }),
      makeComment({ id: 5, parent_id: 2, content_text: "二级回复" }),
    ];
    const res = await getResponseComment(comments, 1, 20, true, SLUG);
    const roots = res.data.comments as any[];
    expect(roots.map((c) => c.id)).toEqual([1, 4]);
    expect(roots[0].replies.map((c: any) => c.id)).toEqual([2, 3]);
    expect(roots[0].replies[0].replies.map((c: any) => c.id)).toEqual([5]);
    expect(roots[0].replies[0].pubDate).toBe("2024-01-02T03:04:05.000Z");
    expect(roots[1].replies).toEqual([]);
  });

  it("父评论不在结果集中时孤儿评论作为顶层返回", async () => {
    const comments = [
      makeComment({ id: 1, parent_id: null }),
      makeComment({ id: 9, parent_id: 999 }),
    ];
    const res = await getResponseComment(comments, 1, 20, true, SLUG);
    const roots = res.data.comments as any[];
    expect(roots.map((c) => c.id)).toEqual([1, 9]);
  });

  it("嵌套分页只对根评论生效", async () => {
    const comments = [
      makeComment({ id: 1, parent_id: null }),
      makeComment({ id: 2, parent_id: 1 }),
      makeComment({ id: 3, parent_id: 1 }),
      makeComment({ id: 4, parent_id: null }),
      makeComment({ id: 5, parent_id: 4 }),
    ];
    const res = await getResponseComment(comments, 1, 1, true, SLUG);
    const roots = res.data.comments as any[];
    expect(roots.length).toBe(1);
    expect(roots[0].id).toBe(1);
    expect(roots[0].replies.length).toBe(2);
    expect(res.data.pagination).toEqual({ page: 1, limit: 1, totalPage: 2 });
  });

  it("嵌套模式同样带 isBlogger 标记", async () => {
    await setSetting("admin_email", "admin@example.com");
    const res = await getResponseComment(
      [makeComment({ id: 1, email: "admin@example.com", parent_id: null })],
      1,
      20,
      true,
      SLUG
    );
    expect((res.data.comments as any[])[0].isBlogger).toBe(true);
  });
});

describe("utils/content — getResponseCommentAdmin", () => {
  it("comments 为 null 时返回空列表与固定分页", async () => {
    const res = await getResponseCommentAdmin(null, 2);
    expect(res.code).toBe(200);
    expect(res.data.comments).toEqual([]);
    expect(res.data.pagination).toEqual({ page: 1, limit: 20, totalPage: 0 });
  });

  it("固定每页 10 条并映射后台字段", async () => {
    const res = await getResponseCommentAdmin(
      [
        makeComment({
          id: 5,
          pub_date: new Date("2024-03-04T05:06:07.000Z"),
          post_slug: "/posts/a",
          ip_address: "1.2.3.4",
          os: "Windows 10",
          browser: "Chrome 120",
          status: "pending",
          url: null,
        }),
      ],
      1
    );
    expect(res.data.pagination).toEqual({ page: 1, limit: 10, totalPage: 1 });
    const comment = res.data.comments[0] as any;
    expect(comment.id).toBe(5);
    expect(comment.pubDate).toBe("2024-03-04T05:06:07.000Z");
    expect(comment.postSlug).toBe("/posts/a");
    expect(comment.ipAddress).toBe("1.2.3.4");
    expect(comment.os).toBe("Windows 10");
    expect(comment.browser).toBe("Chrome 120");
    expect(comment.status).toBe("pending");
    expect(comment.url).toBeUndefined();
  });

  it("空字段回退为空串", async () => {
    const res = await getResponseCommentAdmin(
      [makeComment({ ip_address: null, os: null, browser: null })],
      1
    );
    const comment = res.data.comments[0] as any;
    expect(comment.ipAddress).toBe("");
    expect(comment.os).toBe("");
    expect(comment.browser).toBe("");
  });

  it("后台头像按来源配置生成，且不受 avatar_enabled 影响", async () => {
    await setSetting("avatar_enabled", "false");
    await setSetting("avatar_source", "gravatar");
    try {
      const res = await getResponseCommentAdmin(
        [makeComment({ email: "a@example.com", author: "A" })],
        1
      );
      expect((res.data.comments[0] as any).avatar).toBe(
        "https://gravatar.com/avatar/b418773a2c51fb9777a1648346fa7394?s=200&d=identicon"
      );
    } finally {
      // 复位，避免影响同文件后面的公开列表用例
      await setSetting("avatar_enabled", "true");
      await setSetting("avatar_source", "default");
    }
  });

  it("后台头像默认走内置默认源", async () => {
    const res = await getResponseCommentAdmin(
      [makeComment({ email: "test@example.com", author: "张三" })],
      1
    );
    expect((res.data.comments[0] as any).avatar).toBe(
      "https://open.motues.top/avatar?name=55502f40dc8b7c769880b10874abc9d0&mode=cravatar&variant=beam"
    );
  });

  it("分页：25 条数据 → 3 页，第 3 页 5 条", async () => {
    const comments = makeMany(25);
    const page2 = await getResponseCommentAdmin(comments, 2);
    expect((page2.data.comments as any[]).map((c) => c.id)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);
    expect(page2.data.pagination).toEqual({ page: 2, limit: 10, totalPage: 3 });

    const page3 = await getResponseCommentAdmin(comments, 3);
    expect((page3.data.comments as any[]).length).toBe(5);
  });
});

describe("utils/content — 排序 / 评论区 meta / 点赞字段", () => {
  /** 平铺评论：时间递增、插入顺序与时间顺序一致 */
  function commentsWithTimes(): ReturnType<typeof makeComment>[] {
    return [1000, 2000, 3000].map((ms, i) =>
      makeComment({
        id: 101 + i,
        pub_date: new Date(1_700_000_000_000 + ms),
        content_text: `c${i + 1}`,
      })
    );
  }

  it("meta 四个字段始终存在，缺省为 false / oldest / true / [newest,oldest]", async () => {
    const res = await getResponseComment([], 1, 20, false, SLUG);
    expect(res.data.comment_likes_enabled).toBe("false");
    expect(res.data.comment_sort_order).toBe("oldest");
    expect(res.data.comment_sort_switchable).toBe("true");
    expect(res.data.comment_sort_options).toEqual(["newest", "oldest"]);
  });

  it("meta 跟随设置归一化（未知排序回落 oldest、切换 fail-open、点赞 fail-closed）", async () => {
    await setSetting("comment_sort_order", "newest");
    await setSetting("comment_sort_switchable", "FALSE");
    await setSetting("comment_likes_enabled", "TRUE");
    const res = await getResponseComment([], 1, 20, false, SLUG);
    expect(res.data.comment_sort_order).toBe("newest");
    expect(res.data.comment_sort_switchable).toBe("false");
    expect(res.data.comment_likes_enabled).toBe("true");

    await setSetting("comment_sort_order", "weird");
    const fallback = await getResponseComment([], 1, 20, false, SLUG);
    expect(fallback.data.comment_sort_order).toBe("oldest");
    // 复位，避免影响其它用例
    await setSetting("comment_sort_order", "oldest");
    await setSetting("comment_sort_switchable", "true");
    await setSetting("comment_likes_enabled", "false");
  });

  it("meta.comment_sort_options 随点赞开关剔除 hottest，默认排序不命中时回落第一项", async () => {
    await setSetting("comment_sort_options", "hottest,newest");
    await setSetting("comment_sort_order", "hottest");
    const disabled = await getResponseComment([], 1, 20, false, SLUG);
    expect(disabled.data.comment_sort_options).toEqual(["newest"]);
    expect(disabled.data.comment_sort_order).toBe("newest");

    await setSetting("comment_likes_enabled", "true");
    const enabled = await getResponseComment([], 1, 20, false, SLUG);
    expect(enabled.data.comment_sort_options).toEqual(["newest", "hottest"]);
    expect(enabled.data.comment_sort_order).toBe("hottest");
    await setSetting("comment_likes_enabled", "false");
    await setSetting("comment_sort_options", "");
    await setSetting("comment_sort_order", "oldest");
  });

  it("flat：sort=newest 整表倒序；sort=oldest 升序", async () => {
    const comments = commentsWithTimes();
    const newest = await getResponseComment(comments, 1, 20, false, SLUG, "", { sort: "newest" });
    expect((newest.data.comments as any[]).map((c) => c.id)).toEqual([103, 102, 101]);
    const oldest = await getResponseComment(comments, 1, 20, false, SLUG, "", { sort: "oldest" });
    expect((oldest.data.comments as any[]).map((c) => c.id)).toEqual([101, 102, 103]);
  });

  it("nested：sort=newest 根倒序，回复恒升序（逐层递归）", async () => {
    const roots = [
      makeComment({ id: 201, parent_id: null, pub_date: new Date(1_700_000_000_000 + 1000) }),
      makeComment({ id: 202, parent_id: null, pub_date: new Date(1_700_000_000_000 + 3000) }),
    ];
    const replies = [
      makeComment({ id: 203, parent_id: 201, pub_date: new Date(1_700_000_000_000 + 1100) }),
      makeComment({ id: 204, parent_id: 201, pub_date: new Date(1_700_000_000_000 + 3100) }),
    ];
    const grandchild = makeComment({
      id: 205,
      parent_id: 203,
      pub_date: new Date(1_700_000_000_000 + 1200),
    });

    const res = await getResponseComment([...roots, ...replies, grandchild], 1, 20, true, SLUG, "", {
      sort: "newest",
    });
    const list = res.data.comments as any[];
    expect(list.map((c) => c.id)).toEqual([202, 201]);
    const oldRoot = list.find((c) => c.id === 201);
    expect(oldRoot.replies.map((c: any) => c.id)).toEqual([203, 204]);
    expect(oldRoot.replies[0].replies.map((c: any) => c.id)).toEqual([205]);
  });

  it("点赞关闭时不下发 likeCount / liked", async () => {
    const res = await getResponseComment([makeComment({ id: 301 })], 1, 20, false, SLUG);
    const comment = (res.data.comments as any[])[0];
    expect(comment.likeCount).toBeUndefined();
    expect(comment.liked).toBeUndefined();
  });

  it("点赞开启时按 visitorHash 下发 likeCount / liked（一次聚合 + 一次本人已赞）", async () => {
    const ip = "203.0.113.42";
    const visitorHash = hashVisitor(ip);
    db.run(
      sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (401, ${visitorHash}, ${Date.now()})`
    );
    db.run(
      sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (401, 'other-visitor', ${Date.now()})`
    );
    await setSetting("comment_likes_enabled", "true");
    try {
      const res = await getResponseComment(
        [makeComment({ id: 401 }), makeComment({ id: 402 })],
        1,
        20,
        false,
        SLUG,
        "",
        { visitorHash }
      );
      const [liked, plain] = res.data.comments as any[];
      expect(liked.likeCount).toBe(2);
      expect(liked.liked).toBe(true);
      expect(plain.likeCount).toBe(0);
      expect(plain.liked).toBe(false);

      // 换一个访客：计数不变、liked 为 false
      const other = await getResponseComment(
        [makeComment({ id: 401 })],
        1,
        20,
        false,
        SLUG,
        "",
        { visitorHash: hashVisitor("203.0.113.99") }
      );
      expect((other.data.comments as any[])[0].likeCount).toBe(2);
      expect((other.data.comments as any[])[0].liked).toBe(false);
    } finally {
      await setSetting("comment_likes_enabled", "false");
    }
  });

  it("getResponseCommentAdmin 下发 likeCount（无点赞为 0，与开关无关）", async () => {
    db.run(
      sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (501, 'v1', ${Date.now()})`
    );
    db.run(
      sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (501, 'v2', ${Date.now()})`
    );
    await setSetting("comment_likes_enabled", "false");
    const res = await getResponseCommentAdmin(
      [makeComment({ id: 501 }), makeComment({ id: 502 })],
      1
    );
    const [liked, plain] = res.data.comments as any[];
    expect(liked.likeCount).toBe(2);
    expect(plain.likeCount).toBe(0);
  });
});
