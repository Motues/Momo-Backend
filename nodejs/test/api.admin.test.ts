import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { sql } from "drizzle-orm";
import router from "../src/middleware/routes";
import { db } from "../src/orm/client";
import { setSetting, getSetting } from "../src/utils/settings/settings";
import { checkKey, clearAllTempKeys } from "../src/utils/security/security";
import { isTrustProxyEnabled } from "../src/utils/security/ip";
import { api, json, loginToken, seedComment, useTrustProxy, resetTables, clearSettings } from "./helpers";

/** 每条用例独立 IP，避免登录失败锁定（内存态）互相影响 */
let ipSequence = 0;
function uniqueIp(): string {
  ipSequence += 1;
  return `198.19.${Math.floor(ipSequence / 250)}.${(ipSequence % 250) + 1}`;
}

const RESET_KEYS = [
  "admin_name",
  "admin_password",
  "password_changed",
  "trust_proxy",
  "allow_origin",
  "ip_blacklist",
  "comment_auto_approve",
  "comment_spam_keywords",
  "comment_spam_max_links",
  "comment_spam_min_length",
  "comment_spam_duplicate_window",
  "admin_email",
  "admin_comment_key",
  "admin_comment_key_enabled",
  "site_name",
  "placeholder_name",
  "email_enabled",
  "email_blacklist",
  "avatar_enabled",
  "avatar_source",
  "avatar_custom_url",
  // 评论区功能设置 + 管理员登录有效期
  "admin_token_ttl_minutes",
  "comment_likes_enabled",
  "comment_sort_order",
  "comment_sort_switchable",
  "comment_sort_options",
];

beforeEach(() => {
  useTrustProxy();
  resetTables();
});

afterEach(() => {
  clearSettings(RESET_KEYS);
  delete process.env.TRUST_PROXY;
});

describe("admin 认证 — token 校验", () => {
  it("访问受保护接口缺少 Authorization 头返回 401", async () => {
    for (const path of [
      "/admin/comments/list",
      "/admin/settings",
      "/admin/stats/overview",
      "/admin/stats/users",
      "/admin/data/export/comments",
    ]) {
      const res = await router.request(path, { headers: { "cf-connecting-ip": uniqueIp() } });
      expect(res.status, path).toBe(401);
      expect((await json(res)).message).toBe("Invalid token");
    }
  });

  it("伪造 token 返回 401", async () => {
    const res = await api("/admin/comments/list", { token: "11111111-2222-3333-4444-555555555555" });
    expect(res.status).toBe(401);
  });

  it("空 Bearer 值返回 401", async () => {
    const res = await router.request("/admin/comments/list", {
      headers: { Authorization: "Bearer ", "cf-connecting-ip": uniqueIp() },
    });
    expect(res.status).toBe(401);
  });

  it("登录后携带 token 访问返回 200", async () => {
    const token = await loginToken();
    const res = await api("/admin/comments/list", { token });
    expect(res.status).toBe(200);
    expect((await json(res)).code).toBe(200);
  });

  it("不带 Bearer 前缀直接放 token 也接受（extractToken 兜底）", async () => {
    const token = await loginToken();
    const res = await router.request("/admin/comments/list", {
      headers: { Authorization: token, "cf-connecting-ip": uniqueIp() },
    });
    expect(res.status).toBe(200);
  });
});

/**
 * `/admin/comments/list` 的文章标识筛选（数据统计页「热门文章 Top 5」点击跳转用）。
 *
 * 精确匹配：`/posts/a` 不应命中 `/posts/ab`；`trim` 后为空表示不筛选。
 */
describe("GET /admin/comments/list — 按文章标识筛选", () => {
  it("postSlug 精确匹配，不做前缀匹配", async () => {
    seedComment({ post_slug: "/posts/a", author: "甲", email: "a@x.com" });
    seedComment({ post_slug: "/posts/ab", author: "乙", email: "b@x.com" });
    seedComment({ post_slug: "/posts/b", author: "丙", email: "c@x.com" });

    const token = await loginToken();
    const body = await json(await api("/admin/comments/list?postSlug=/posts/a", { token }));
    expect(body.data.comments).toHaveLength(1);
    expect(body.data.comments[0].postSlug).toBe("/posts/a");
    expect(body.data.pagination.totalPage).toBe(1);
  });

  it("可与 status 组合筛选", async () => {
    seedComment({ post_slug: "/posts/a", status: "pending" });
    seedComment({ post_slug: "/posts/a", status: "approved" });

    const token = await loginToken();
    const body = await json(
      await api("/admin/comments/list?postSlug=/posts/a&status=pending", { token })
    );
    expect(body.data.comments).toHaveLength(1);
    expect(body.data.comments[0].status).toBe("pending");
  });

  it("postSlug 为空或只有空白时不筛选", async () => {
    seedComment({ post_slug: "/posts/a" });
    seedComment({ post_slug: "/posts/b" });

    const token = await loginToken();
    const empty = await json(await api("/admin/comments/list?postSlug=", { token }));
    expect(empty.data.comments).toHaveLength(2);
    const blank = await json(await api("/admin/comments/list?postSlug=%20%20", { token }));
    expect(blank.data.comments).toHaveLength(2);
  });

  it("没有匹配的评论时返回空列表", async () => {
    seedComment({ post_slug: "/posts/a" });

    const token = await loginToken();
    const body = await json(await api("/admin/comments/list?postSlug=/posts/none", { token }));
    expect(body.data.comments).toEqual([]);
    expect(body.data.pagination.totalPage).toBe(0);
  });
});

describe("GET /admin/comments/list — 点赞数", () => {
  it("blogger_liked=1 的评论 likeCount 计入博主赞 +1", async () => {
    const token = await loginToken();
    const likedByBlogger = seedComment({
      post_slug: "/posts/like-count-blogger",
      status: "approved",
      blogger_liked: 1,
    });
    seedComment({ post_slug: "/posts/like-count-blogger", status: "approved", blogger_liked: 0 });
    const body = await json(
      await api("/admin/comments/list?postSlug=/posts/like-count-blogger", { token })
    );
    const byId = new Map(body.data.comments.map((c: any) => [c.id, c]));
    expect(byId.get(likedByBlogger).likeCount).toBe(1);
    const other = body.data.comments.find((c: any) => c.id !== likedByBlogger);
    expect(other.likeCount).toBe(0);
  });

  it("对当页评论下发 likeCount（无点赞为 0；与点赞总开关无关）", async () => {
    const a = seedComment({ post_slug: "/posts/like-count", status: "approved" });
    const b = seedComment({ post_slug: "/posts/like-count", status: "approved" });
    // 即便点赞总开关关闭，管理端也要能看到点赞数
    await setSetting("comment_likes_enabled", "false");
    db.run(
      sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (${a},'hash-1',${Date.now()})`
    );
    db.run(
      sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (${a},'hash-2',${Date.now()})`
    );

    const token = await loginToken();
    const body = await json(await api("/admin/comments/list?postSlug=/posts/like-count", { token }));
    const byId = new Map<number, any>(body.data.comments.map((c: any) => [c.id, c]));
    expect(byId.get(a).likeCount).toBe(2);
    expect(byId.get(b).likeCount).toBe(0);
  });

  it("一次聚合查询覆盖整页（多评论各自计数互不串味）", async () => {
    const ids = [0, 1, 2].map(() =>
      seedComment({ post_slug: "/posts/like-count-page", status: "approved" })
    );
    // 0 号 1 赞、1 号 3 赞、2 号 0 赞
    db.run(
      sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (${ids[0]},'h1',${Date.now()})`
    );
    for (const hash of ["h1", "h2", "h3"]) {
      db.run(
        sql`INSERT INTO "CommentLike" ("comment_id","visitor_hash","created_at") VALUES (${ids[1]},${hash},${Date.now()})`
      );
    }

    const token = await loginToken();
    const body = await json(
      await api("/admin/comments/list?postSlug=/posts/like-count-page", { token })
    );
    const byId = new Map<number, any>(body.data.comments.map((c: any) => [c.id, c]));
    expect(byId.get(ids[0]).likeCount).toBe(1);
    expect(byId.get(ids[1]).likeCount).toBe(3);
    expect(byId.get(ids[2]).likeCount).toBe(0);
  });
});

describe("POST /admin/login", () => {
  it("默认凭据登录成功并返回 token", async () => {
    const res = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "momo", password: "momo" },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.code).toBe(200);
    expect(body.message).toBe("Login successful");
    expect(typeof body.token).toBe("string");
    expect(body.token).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.needChangePassword).toBe(true);
  });

  it("改密后 needChangePassword 为 false", async () => {
    await setSetting("password_changed", "true");
    await setSetting("admin_name", "momo");
    await setSetting("admin_password", "momo2");
    const res = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "momo", password: "momo2" },
    });
    expect((await json(res)).needChangePassword).toBe(false);
  });

  it("密码错误返回 401 且不返回 token", async () => {
    const res = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "momo", password: "wrong-password" },
    });
    expect(res.status).toBe(401);
    const body = await json(res);
    expect(body.code).toBe(401);
    expect(body.message).toBe("Invalid username or password");
    expect(body.token).toBeUndefined();
  });

  it("用户名错误返回 401", async () => {
    const res = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "someone-else", password: "momo" },
    });
    expect(res.status).toBe(401);
  });

  it("非字符串字段返回 400（而不是 500）", async () => {
    for (const body of [{ password: {} }, { name: [], password: "momo" }, { name: "momo", password: 123 }, {}]) {
      const res = await api("/admin/login", { method: "POST", ip: uniqueIp(), body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await json(res)).message).toBe("name and password must be strings");
    }
  });

  it("请求体不是合法 JSON 返回 400", async () => {
    const res = await router.request("/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": uniqueIp() },
      body: "{{{",
    });
    expect(res.status).toBe(400);
  });

  it("同一 IP 连续失败 5 次后进入锁定（第 5 次即返回 403）", async () => {
    const ip = uniqueIp();
    for (let i = 1; i <= 4; i++) {
      const res = await api("/admin/login", {
        method: "POST",
        ip,
        body: { name: "momo", password: "bad" },
      });
      expect(res.status, `第 ${i} 次`).toBe(401);
    }
    const fifth = await api("/admin/login", {
      method: "POST",
      ip,
      body: { name: "momo", password: "bad" },
    });
    expect(fifth.status).toBe(403);
    expect((await json(fifth)).message).toContain("IP is blocked");
  });

  it("已锁定 IP 即使凭据正确也被拒绝", async () => {
    const ip = uniqueIp();
    for (let i = 0; i < 5; i++) {
      await api("/admin/login", { method: "POST", ip, body: { name: "momo", password: "bad" } });
    }
    const res = await api("/admin/login", {
      method: "POST",
      ip,
      body: { name: "momo", password: "momo" },
    });
    expect(res.status).toBe(403);
  });

  it("锁定只针对该 IP，其他 IP 不受影响", async () => {
    const blocked = uniqueIp();
    for (let i = 0; i < 5; i++) {
      await api("/admin/login", {
        method: "POST",
        ip: blocked,
        body: { name: "momo", password: "bad" },
      });
    }
    const res = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "momo", password: "momo" },
    });
    expect(res.status).toBe(200);
  });

  it("成功登录会清除该 IP 的失败计数", async () => {
    const ip = uniqueIp();
    for (let i = 0; i < 4; i++) {
      await api("/admin/login", { method: "POST", ip, body: { name: "momo", password: "bad" } });
    }
    expect(
      (await api("/admin/login", { method: "POST", ip, body: { name: "momo", password: "momo" } }))
        .status
    ).toBe(200);

    // 计数已清零：再失败 4 次仍然是 401
    for (let i = 1; i <= 4; i++) {
      const res = await api("/admin/login", {
        method: "POST",
        ip,
        body: { name: "momo", password: "bad" },
      });
      expect(res.status, `第 ${i} 次`).toBe(401);
    }
  });

  it("每次登录签发不同的 token，且旧的仍然有效（多会话并存）", async () => {
    const ip = uniqueIp();
    const first = await loginToken("momo", "momo", ip);
    const second = await loginToken("momo", "momo", ip);
    expect(first).not.toBe(second);
    expect((await api("/admin/comments/list", { token: first })).status).toBe(200);
    expect((await api("/admin/comments/list", { token: second })).status).toBe(200);
  });
});

describe("POST /admin/login — token 有效期（admin_token_ttl_minutes）", () => {
  /** 断言 token 在 afterMs 时仍有效 / 在 afterMs 时已失效 */
  async function expectTtl(token: string, aliveMs: number, deadMs: number) {
    const now = Date.now();
    const spy = vi.spyOn(Date, "now");
    try {
      spy.mockReturnValue(now + aliveMs);
      expect(checkKey(token), `+${aliveMs}ms 应有效`).toBe(true);
      spy.mockReturnValue(now + deadMs);
      expect(checkKey(token), `+${deadMs}ms 应失效`).toBe(false);
    } finally {
      spy.mockRestore();
    }
  }

  afterEach(() => {
    vi.restoreAllMocks();
    clearAllTempKeys();
  });

  it("默认 60 分钟（不再是历史硬编码的 20 分钟）", async () => {
    const token = await loginToken();
    await expectTtl(token, 60 * 60 * 1000 - 1000, 60 * 60 * 1000 + 1000);
  });

  it("使用设置值：admin_token_ttl_minutes=1 → 1 分钟", async () => {
    await setSetting("admin_token_ttl_minutes", "1");
    const token = await loginToken();
    await expectTtl(token, 30 * 1000, 61 * 1000);
  });

  it("脏值回落 60 分钟", async () => {
    await setSetting("admin_token_ttl_minutes", "abc");
    const token = await loginToken();
    await expectTtl(token, 60 * 60 * 1000 - 1000, 60 * 60 * 1000 + 1000);
  });

  it("越界值夹取：999999 → 43200 分钟", async () => {
    await setSetting("admin_token_ttl_minutes", "999999");
    const token = await loginToken();
    await expectTtl(token, 43200 * 60 * 1000 - 1000, 43200 * 60 * 1000 + 1000);
  });

  it("越界值夹取：0 / 负数 → 1 分钟", async () => {
    for (const raw of ["0", "-5"]) {
      await setSetting("admin_token_ttl_minutes", raw);
      const token = await loginToken();
      await expectTtl(token, 30 * 1000, 61 * 1000);
    }
  });
});

describe("POST /admin/logout", () => {
  it("缺少 token 返回 401", async () => {
    const res = await api("/admin/logout", { method: "POST" });
    expect(res.status).toBe(401);
  });

  it("登出后 token 立即失效", async () => {
    const token = await loginToken();
    const res = await api("/admin/logout", { method: "POST", token });
    expect(res.status).toBe(200);
    expect((await json(res)).message).toBe("Logged out");

    expect((await api("/admin/comments/list", { token })).status).toBe(401);
  });

  it("登出只吊销自己的 token，不影响其他会话", async () => {
    const a = await loginToken();
    const b = await loginToken();
    await api("/admin/logout", { method: "POST", token: a });
    expect((await api("/admin/comments/list", { token: b })).status).toBe(200);
  });
});

describe("GET /admin/settings", () => {
  it("缺少 token 返回 401", async () => {
    expect((await api("/admin/settings")).status).toBe(401);
  });

  it("默认返回白名单字段与 email_enabled 默认值", async () => {
    const token = await loginToken();
    await setSetting("site_name", "我的站");
    const res = await api("/admin/settings", { token });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.code).toBe(200);
    expect(body.data.site_name).toBe("我的站");
    expect(body.data.email_enabled).toBe("true");
  });

  it("敏感字段读取时始终置空或被彻底排除", async () => {
    const token = await loginToken();
    await setSetting("admin_password", "$2b$10$abcdefghijklmnopqrstuv");
    await setSetting("email_password", "smtp-secret");
    await setSetting("admin_comment_key", "blogger-key");
    await setSetting("comment_verify_secret", "verify-secret");

    const body = await json(await api("/admin/settings", { token }));
    // admin_password 与 comment_verify_secret 根本不在白名单里，不会下发
    expect(body.data.admin_password).toBeUndefined();
    expect(body.data.comment_verify_secret).toBeUndefined();
    // email_password / admin_comment_key 在白名单内但被置空
    expect(body.data.email_password).toBe("");
    expect(body.data.admin_comment_key).toBe("");
  });

  it("type=basic 只返回基础分组字段", async () => {
    const token = await loginToken();
    const basicKeys = [
      "site_name",
      "admin_email",
      "verify_base_url",
      "email_verify_enabled",
      "comment_auto_approve",
      "comment_spam_keywords",
      "comment_spam_max_links",
      "comment_spam_min_length",
      "comment_spam_duplicate_window",
      "blogger_badge_enabled",
      "blogger_badge_text",
      "placeholder_name",
      "placeholder_email",
      "placeholder_content",
      "placeholder_url",
      "comment_likes_enabled",
      "comment_sort_order",
      "comment_sort_switchable",
      "comment_sort_options",
    ];
    for (const key of basicKeys) await setSetting(key, "1");
    // 混入一个非基础分组的键，确认不会被返回
    await setSetting("ip_blacklist", "[]");

    const body = await json(await api("/admin/settings?type=basic", { token }));
    expect(Object.keys(body.data).sort()).toEqual([...basicKeys, "email_enabled"].sort());
    expect(body.data.ip_blacklist).toBeUndefined();
  });

  it("type 命中 Object.prototype 成员时回退全量白名单（而不是 500）", async () => {
    // settings.ts 使用 `type in SETTINGS_GROUPS` 时会命中原型链上的成员
    // （toString / constructor / valueOf ...），导致 keys 不是数组而抛 TypeError → 500。
    // 修复为 hasOwnProperty 判断后，这类 type 视为未知分组 → 回退全量白名单。
    const token = await loginToken();
    await setSetting("admin_email", "admin@example.com");

    for (const type of ["toString", "constructor", "valueOf", "hasOwnProperty"]) {
      const res = await api(`/admin/settings?type=${type}`, { token });
      expect(res.status, type).toBe(200);
      const body = await json(res);
      expect(body.code, type).toBe(200);
      expect(body.data.admin_email, type).toBe("admin@example.com");
    }
  });

  it("未知 type 回退到全量白名单", async () => {
    const token = await loginToken();
    await setSetting("admin_email", "admin@example.com");
    const body = await json(await api("/admin/settings?type=unknown-group", { token }));
    expect(body.data.admin_email).toBe("admin@example.com");
  });

  it("环境变量强制指定 trust_proxy 时下发 override 标记", async () => {
    const token = await loginToken();
    process.env.TRUST_PROXY = "true";
    const body = await json(await api("/admin/settings?type=security", { token }));
    expect(body.data.trust_proxy_override).toBe("env");
  });
});

describe("PUT /admin/settings", () => {
  it("缺少 token 返回 401", async () => {
    const res = await api("/admin/settings", { method: "PUT", body: { site_name: "x" } });
    expect(res.status).toBe(401);
  });

  it("白名单外的键返回 400 且不写入任何字段", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { site_name: "不应写入", unknown_key: "1" },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain("is not allowed");
    expect(await getSetting("site_name")).toBeNull();
  });

  it("白名单字段写入后可在 GET 中读回", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        site_name: "新站名",
        comment_auto_approve: "false",
        blogger_badge_enabled: "true",
        blogger_badge_text: "楼主",
        admin_email: "admin@example.com",
      },
    });
    expect(res.status).toBe(200);

    const body = await json(await api("/admin/settings", { token }));
    expect(body.data.site_name).toBe("新站名");
    expect(body.data.comment_auto_approve).toBe("false");
    expect(body.data.blogger_badge_enabled).toBe("true");
    expect(body.data.blogger_badge_text).toBe("楼主");
    expect(body.data.admin_email).toBe("admin@example.com");
  });

  it("数值与布尔值会被转成字符串存储", async () => {
    const token = await loginToken();
    await api("/admin/settings", { method: "PUT", token, body: { smtp_port: 587 } });
    expect(await getSetting("smtp_port")).toBe("587");
  });

  it("email_password 传空串时不覆盖已有密码", async () => {
    const token = await loginToken();
    await setSetting("email_password", "keep-me");
    await api("/admin/settings", { method: "PUT", token, body: { email_password: "" } });
    expect(await getSetting("email_password")).toBe("keep-me");
  });

  it("非法 ip_blacklist 返回 400，合法的写入", async () => {
    const token = await loginToken();
    const bad = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { ip_blacklist: "not-json" },
    });
    expect(bad.status).toBe(400);
    expect(await getSetting("ip_blacklist")).toBeNull();

    const good = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { ip_blacklist: JSON.stringify(["1.2.3.4", "10.0.0.0/8"]) },
    });
    expect(good.status).toBe(200);
    expect(await getSetting("ip_blacklist")).toBe('["1.2.3.4","10.0.0.0/8"]');
  });

  it("审核自动化规则校验：非法值整批拒绝", async () => {
    const token = await loginToken();

    for (const [key, value] of [
      ["comment_spam_keywords", "{oops"],
      ["comment_spam_keywords", '["a",1]'],
      ["comment_spam_max_links", "51"],
      ["comment_spam_max_links", "abc"],
      ["comment_spam_max_links", "-1"],
      ["comment_spam_min_length", "2001"],
      ["comment_spam_duplicate_window", "10081"],
    ] as [string, string][]) {
      const res = await api("/admin/settings", {
        method: "PUT",
        token,
        body: { site_name: "不应写入", [key]: value },
      });
      expect(res.status, `${key}=${value}`).toBe(400);
      expect((await json(res)).message, `${key}=${value}`).toContain(key);
      // 校验在写入之前完成：整批都不落地
      expect(await getSetting(key), `${key}=${value}`).toBeNull();
      expect(await getSetting("site_name"), `${key}=${value}`).toBeNull();
    }
  });

  it("审核自动化规则校验：合法值写入并可读回", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        comment_spam_keywords: JSON.stringify(["加微信", "casino"]),
        comment_spam_max_links: "5",
        comment_spam_min_length: "0",
        comment_spam_duplicate_window: "60",
      },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_spam_keywords")).toBe('["加微信","casino"]');
    expect(await getSetting("comment_spam_max_links")).toBe("5");
    expect(await getSetting("comment_spam_min_length")).toBe("0");
    expect(await getSetting("comment_spam_duplicate_window")).toBe("60");

    const body = await json(await api("/admin/settings?type=basic", { token }));
    expect(body.data.comment_spam_max_links).toBe("5");
    expect(body.data.comment_spam_keywords).toBe('["加微信","casino"]');
  });

  it("头像来源：type=avatar 只返回三个头像键", async () => {
    const token = await loginToken();
    await setSetting("avatar_enabled", "true");
    await setSetting("avatar_source", "gravatar");
    await setSetting("avatar_custom_url", "");
    const body = await json(await api("/admin/settings?type=avatar", { token }));
    // 分组只回库里有值的键；email_enabled 始终附带默认值（与其它分组的既有行为一致）
    expect(Object.keys(body.data).sort()).toEqual([
      "avatar_custom_url",
      "avatar_enabled",
      "avatar_source",
      "email_enabled",
    ]);
  });

  it("头像来源：非法来源 / 非法模板整批拒绝", async () => {
    const token = await loginToken();
    for (const [key, value] of [
      ["avatar_source", "github"],
      ["avatar_enabled", "yes"],
      ["avatar_custom_url", "javascript:alert(1)"],
      ["avatar_custom_url", "https://x/{foo}"],
      ["avatar_custom_url", "https://x/\n{hash}"],
    ] as [string, string][]) {
      const res = await api("/admin/settings", {
        method: "PUT",
        token,
        body: { site_name: "不应写入", [key]: value },
      });
      expect(res.status, `${key}=${value}`).toBe(400);
      expect(await getSetting(key), `${key}=${value}`).toBeNull();
      expect(await getSetting("site_name"), `${key}=${value}`).toBeNull();
    }
  });

  it("头像来源：选择 custom 但未填地址返回 400", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { avatar_source: "custom" },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("选择自定义头像来源时必须填写头像地址");
    expect(await getSetting("avatar_source")).toBeNull();
  });

  it("头像来源：合法写入后归一化（来源小写、模板 trim）并可读回", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        avatar_source: "  CUSTOM  ",
        avatar_custom_url: "  https://cdn.example.com/{hash}.png  ",
      },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("avatar_source")).toBe("custom");
    expect(await getSetting("avatar_custom_url")).toBe("https://cdn.example.com/{hash}.png");

    const body = await json(await api("/admin/settings?type=avatar", { token }));
    expect(body.data.avatar_source).toBe("custom");
    expect(body.data.avatar_custom_url).toBe("https://cdn.example.com/{hash}.png");
  });

  it("头像来源：切回 default 时可同时清空模板", async () => {
    const token = await loginToken();
    await setSetting("avatar_source", "custom");
    await setSetting("avatar_custom_url", "https://cdn.example.com/{hash}");

    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { avatar_source: "default", avatar_custom_url: "" },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("avatar_source")).toBe("default");
    expect(await getSetting("avatar_custom_url")).toBe("");
  });

  it("审核自动化的空串阈值允许写入（表示使用默认值）", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_spam_max_links: "", comment_spam_min_length: "", comment_spam_duplicate_window: "" },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_spam_max_links")).toBe("");
  });

  it("传入 trust_proxy 立即生效（不等缓存过期）", async () => {
    const token = await loginToken();
    await api("/admin/settings", { method: "PUT", token, body: { trust_proxy: "true" } });
    expect(isTrustProxyEnabled()).toBe(true);
    await api("/admin/settings", { method: "PUT", token, body: { trust_proxy: "false" } });
    expect(isTrustProxyEnabled()).toBe(false);
  });

  it("请求体是 JSON 字符串（非对象）时返回 400", async () => {
    const token = await loginToken();
    const res = await router.request("/admin/settings", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "cf-connecting-ip": uniqueIp(),
      },
      body: JSON.stringify("just-a-string"),
    });
    expect(res.status).toBe(400);
  });

  it("POST /admin/settings/test-email 未配置管理员邮箱返回 400", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings/test-email", { method: "POST", token });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain("Admin email is not configured");
  });

  it("POST /admin/settings/test-email 未配置 SMTP 返回 400", async () => {
    const token = await loginToken();
    await setSetting("admin_email", "admin@example.com");
    const res = await api("/admin/settings/test-email", { method: "POST", token });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain("SMTP");
  });

  it("POST /admin/settings/test-email 缺少 token 返回 401", async () => {
    expect((await api("/admin/settings/test-email", { method: "POST" })).status).toBe(401);
  });
});

describe("PUT /admin/settings — 评论区功能设置与登录有效期", () => {
  it("5 个新键的校验文案逐字一致，且整批不落库", async () => {
    const token = await loginToken();
    const cases: [string, string, string][] = [
      ["comment_likes_enabled", "yes", "comment_likes_enabled 只能是 true 或 false"],
      ["comment_likes_enabled", "1", "comment_likes_enabled 只能是 true 或 false"],
      ["comment_sort_switchable", "on", "comment_sort_switchable 只能是 true 或 false"],
      ["comment_sort_switchable", "0", "comment_sort_switchable 只能是 true 或 false"],
      ["comment_sort_order", "new", "comment_sort_order 只能是 newest、oldest 或 hottest"],
      ["comment_sort_order", "OLDEST2", "comment_sort_order 只能是 newest、oldest 或 hottest"],
      ["comment_sort_options", "newest,sideways", "comment_sort_options 只能是 newest、oldest 或 hottest 的组合"],
      ["comment_sort_options", "oldest;newest", "comment_sort_options 只能是 newest、oldest 或 hottest 的组合"],
      ["admin_token_ttl_minutes", "", "admin_token_ttl_minutes 必须是 1-43200 之间的整数"],
      ["admin_token_ttl_minutes", "0", "admin_token_ttl_minutes 必须是 1-43200 之间的整数"],
      ["admin_token_ttl_minutes", "43201", "admin_token_ttl_minutes 必须是 1-43200 之间的整数"],
      ["admin_token_ttl_minutes", "1.5", "admin_token_ttl_minutes 必须是 1-43200 之间的整数"],
      ["admin_token_ttl_minutes", "abc", "admin_token_ttl_minutes 必须是 1-43200 之间的整数"],
    ];
    for (const [key, value, message] of cases) {
      const res = await api("/admin/settings", {
        method: "PUT",
        token,
        body: { site_name: "不应写入", [key]: value },
      });
      expect(res.status, `${key}=${value}`).toBe(400);
      expect((await json(res)).message, `${key}=${value}`).toBe(message);
      expect(await getSetting(key), `${key}=${value}`).toBeNull();
      expect(await getSetting("site_name"), `${key}=${value}`).toBeNull();
    }
  });

  it("写入归一化：开关/排序 trim+lower，TTL 存 String(Number(...))", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        comment_likes_enabled: " TRUE ",
        comment_sort_switchable: " False ",
        comment_sort_order: " NEWEST ",
        comment_sort_options: " HOTTEST, newest ",
        admin_token_ttl_minutes: " 0060 ",
      },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_likes_enabled")).toBe("true");
    expect(await getSetting("comment_sort_switchable")).toBe("false");
    expect(await getSetting("comment_sort_order")).toBe("newest");
    expect(await getSetting("comment_sort_options")).toBe("newest,hottest");
    expect(await getSetting("admin_token_ttl_minutes")).toBe("60");
  });

  it("空串：开关与排序允许写入（表示回落默认值），TTL 不允许", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        comment_likes_enabled: "",
        comment_sort_switchable: "",
        comment_sort_order: "",
        comment_sort_options: "",
      },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_likes_enabled")).toBe("");
    expect(await getSetting("comment_sort_switchable")).toBe("");
    expect(await getSetting("comment_sort_order")).toBe("");
    expect(await getSetting("comment_sort_options")).toBe("");
  });

  it("GET 分组：basic 下发四个评论键、account 下发 TTL", async () => {
    const token = await loginToken();
    await setSetting("comment_likes_enabled", "true");
    await setSetting("comment_sort_order", "newest");
    await setSetting("comment_sort_switchable", "false");
    await setSetting("comment_sort_options", "newest,hottest");
    await setSetting("admin_token_ttl_minutes", "120");

    const basic = await json(await api("/admin/settings?type=basic", { token }));
    expect(basic.data.comment_likes_enabled).toBe("true");
    expect(basic.data.comment_sort_order).toBe("newest");
    expect(basic.data.comment_sort_switchable).toBe("false");
    expect(basic.data.comment_sort_options).toBe("newest,hottest");

    const account = await json(await api("/admin/settings?type=account", { token }));
    expect(account.data.admin_token_ttl_minutes).toBe("120");
    // 明确不存在于其他分组（避免面板路由互相串味）
    expect(account.data.comment_likes_enabled).toBeUndefined();
    expect(basic.data.admin_token_ttl_minutes).toBeUndefined();
  });
});

describe("PUT /admin/comments/status", () => {
  it("缺少 token 返回 401", async () => {
    const id = seedComment({ post_slug: "/posts/status" });
    expect((await api(`/admin/comments/status?id=${id}&status=approved`, { method: "PUT" })).status).toBe(
      401
    );
  });

  it("缺少/非法 id 返回 400", async () => {
    const token = await loginToken();
    expect(
      (await api("/admin/comments/status?status=approved", { method: "PUT", token })).status
    ).toBe(400);
    expect(
      (await api("/admin/comments/status?id=0&status=approved", { method: "PUT", token })).status
    ).toBe(400);
    expect(
      (await api("/admin/comments/status?id=abc&status=approved", { method: "PUT", token })).status
    ).toBe(400);
  });

  it("非法状态枚举返回 400", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/status", status: "pending" });
    const res = await api(`/admin/comments/status?id=${id}&status=spam`, { method: "PUT", token });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain("Invalid status");
    const row = db.get(sql`SELECT "status" FROM "Comment" WHERE "id" = ${id}`) as any;
    expect(row.status).toBe("pending");
  });

  it.each(["pending", "approved", "rejected", "deleted"])("合法状态 %s 可写入", async (status) => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/status", status: "pending" });
    const res = await api(`/admin/comments/status?id=${id}&status=${status}`, { method: "PUT", token });
    expect(res.status).toBe(200);
    const row = db.get(sql`SELECT "status" FROM "Comment" WHERE "id" = ${id}`) as any;
    expect(row.status).toBe(status);
  });

  it("approved/rejected 只改本条，不级联子评论", async () => {
    const token = await loginToken();
    const parent = seedComment({ post_slug: "/posts/cascade", status: "pending" });
    const child = seedComment({
      post_slug: "/posts/cascade",
      status: "pending",
      parent_id: parent,
    });

    await api(`/admin/comments/status?id=${parent}&status=approved`, { method: "PUT", token });
    const childRow = db.get(sql`SELECT "status" FROM "Comment" WHERE "id" = ${child}`) as any;
    expect(childRow.status).toBe("pending");
  });

  it("deleted 级联到全部子孙评论", async () => {
    const token = await loginToken();
    const root = seedComment({ post_slug: "/posts/cascade2", status: "approved" });
    const child = seedComment({ post_slug: "/posts/cascade2", status: "approved", parent_id: root });
    const grandchild = seedComment({
      post_slug: "/posts/cascade2",
      status: "approved",
      parent_id: child,
    });
    const unrelated = seedComment({ post_slug: "/posts/cascade2", status: "approved" });

    const res = await api(`/admin/comments/status?id=${root}&status=deleted`, { method: "PUT", token });
    expect(res.status).toBe(200);

    const statusOf = (id: number) =>
      (db.get(sql`SELECT "status" FROM "Comment" WHERE "id" = ${id}`) as any).status;
    expect(statusOf(root)).toBe("deleted");
    expect(statusOf(child)).toBe("deleted");
    expect(statusOf(grandchild)).toBe("deleted");
    expect(statusOf(unrelated)).toBe("approved");
  });

  it("pending 同样级联到子孙评论", async () => {
    const token = await loginToken();
    const root = seedComment({ post_slug: "/posts/cascade3", status: "approved" });
    const child = seedComment({ post_slug: "/posts/cascade3", status: "approved", parent_id: root });

    await api(`/admin/comments/status?id=${root}&status=pending`, { method: "PUT", token });
    const statusOf = (id: number) =>
      (db.get(sql`SELECT "status" FROM "Comment" WHERE "id" = ${id}`) as any).status;
    expect(statusOf(root)).toBe("pending");
    expect(statusOf(child)).toBe("pending");
  });

  it("对不存在的 id 返回 404（而不是 500）", async () => {
    // updateCommentStatus 更新后查不到记录会抛异常，被全局 onError 兜底成 500；
    // handler 现在先做存在性校验并返回 404。
    const token = await loginToken();
    const res = await api("/admin/comments/status?id=999999&status=approved", { method: "PUT", token });
    expect(res.status).toBe(404);
    expect((await json(res)).message).toBe("Comment not found");
  });

  it("负数 id 同样返回 404", async () => {
    const token = await loginToken();
    const res = await api("/admin/comments/status?id=-1&status=approved", { method: "PUT", token });
    expect(res.status).toBe(404);
  });
});

describe("PUT /admin/comments/edit", () => {
  it("缺少 token 返回 401", async () => {
    const id = seedComment({ post_slug: "/posts/edit" });
    expect(
      (await api("/admin/comments/edit", { method: "PUT", body: { id, author: "x" } })).status
    ).toBe(401);
  });

  it("缺少 id / 无可更新字段返回 400", async () => {
    const token = await loginToken();
    expect(
      (await api("/admin/comments/edit", { method: "PUT", token, body: { author: "x" } })).status
    ).toBe(400);
    const id = seedComment({ post_slug: "/posts/edit" });
    const res = await api("/admin/comments/edit", { method: "PUT", token, body: { id } });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("No fields to update");
  });

  it("字段类型错误返回 400", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/edit" });
    for (const field of ["post_slug", "author", "email", "content_text", "content_html", "url"]) {
      const res = await api("/admin/comments/edit", {
        method: "PUT",
        token,
        body: { id, [field]: 123 },
      });
      expect(res.status, field).toBe(400);
      expect((await json(res)).message).toBe("Invalid field type");
    }
  });

  it("超出长度上限返回 400", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/edit" });
    const res = await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, content_text: "x".repeat(2001) },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("Field length limit exceeded");
  });

  it("更新作者/邮箱并落库", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/edit" });
    const res = await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, author: "新昵称", email: "  new@example.com  " },
    });
    expect(res.status).toBe(200);

    const row = db.get(sql`SELECT * FROM "Comment" WHERE "id" = ${id}`) as any;
    expect(row.author).toBe("新昵称");
    expect(row.email).toBe("new@example.com"); // 邮箱被 trim
  });

  it("更新来源文章并去除两端空白", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/old" });
    const res = await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, post_slug: "  /posts/new  " },
    });
    expect(res.status).toBe(200);

    const row = db.get(sql`SELECT * FROM "Comment" WHERE "id" = ${id}`) as any;
    expect(row.post_slug).toBe("/posts/new");
  });

  it("来源文章为空或超出 200 码点返回 400", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/old" });

    const empty = await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, post_slug: "   " },
    });
    expect(empty.status).toBe(400);
    expect((await json(empty)).message).toBe("post_slug is required");

    const tooLong = await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, post_slug: "文".repeat(201) },
    });
    expect(tooLong.status).toBe(400);
    expect((await json(tooLong)).message).toBe("Field length limit exceeded");

    const ok = await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, post_slug: "文".repeat(200) },
    });
    expect(ok.status).toBe(200);
  });

  it("只改 content_text 时自动重新渲染 content_html", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/edit", content_html: "<p>旧</p>" });
    await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, content_text: "**加粗**" },
    });
    const row = db.get(sql`SELECT * FROM "Comment" WHERE "id" = ${id}`) as any;
    expect(row.content_text).toBe("**加粗**");
    expect(row.content_html).toContain("<strong>加粗</strong>");
  });

  it("url 走协议白名单，content_html 被净化", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/edit" });
    await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: {
        id,
        url: "javascript:alert(1)",
        content_html: '<p>ok</p><script>alert(1)</script>',
      },
    });
    const row = db.get(sql`SELECT * FROM "Comment" WHERE "id" = ${id}`) as any;
    expect(row.url).toBe("");
    expect(row.content_html).toBe("<p>ok</p>");
  });

  it("后台改作者时同样过滤 XSS", async () => {
    const token = await loginToken();
    const id = seedComment({ post_slug: "/posts/edit" });
    await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id, author: "<script>x</script>清理后" },
    });
    const row = db.get(sql`SELECT * FROM "Comment" WHERE "id" = ${id}`) as any;
    expect(row.author).toBe("清理后");
  });

  it("对不存在的 id 返回 404（而不是 500）", async () => {
    const token = await loginToken();
    const res = await api("/admin/comments/edit", {
      method: "PUT",
      token,
      body: { id: 999999, author: "x" },
    });
    expect(res.status).toBe(404);
    expect((await json(res)).message).toBe("Comment not found");
  });
});

describe("PUT /admin/comments/post-slug", () => {
  it("缺少 token 返回 401", async () => {
    const res = await api("/admin/comments/post-slug", {
      method: "PUT",
      body: { from_slug: "/posts/old", post_slug: "/posts/new" },
    });
    expect(res.status).toBe(401);
    expect((await json(res)).message).toBe("Invalid token");
  });

  it("参数缺失、类型错误、空标识、超长或相同标识返回 400", async () => {
    const token = await loginToken();
    const cases: Array<[unknown, string]> = [
      [{}, "Invalid request parameters"],
      [{ from_slug: 1, post_slug: "/posts/new" }, "Invalid request parameters"],
      [{ from_slug: "/posts/old", post_slug: null }, "Invalid request parameters"],
      [{ from_slug: "   ", post_slug: "/posts/new" }, "from_slug is required"],
      [{ from_slug: "/posts/old", post_slug: "  " }, "post_slug is required"],
      [{ from_slug: "/posts/old", post_slug: "文".repeat(201) }, "Field length limit exceeded"],
      [{ from_slug: "/posts/same", post_slug: "  /posts/same  " }, "from_slug and post_slug must be different"],
    ];
    for (const [body, message] of cases) {
      const res = await api("/admin/comments/post-slug", { method: "PUT", token, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await json(res)).message, JSON.stringify(body)).toBe(message);
    }
  });

  it("迁移旧文章下全部状态评论，保留 ID、回复关系与点赞，并合并到新文章", async () => {
    const token = await loginToken();
    const root = seedComment({ post_slug: "/posts/old", status: "approved", author: "root" });
    const child = seedComment({
      post_slug: "/posts/old",
      status: "pending",
      parent_id: root,
      author: "child",
    });
    const rejected = seedComment({ post_slug: "/posts/old", status: "rejected", author: "rejected" });
    const deleted = seedComment({ post_slug: "/posts/old", status: "deleted", author: "deleted" });
    const other = seedComment({ post_slug: "/posts/other", author: "other" });
    const existingNew = seedComment({ post_slug: "/posts/new", author: "existing-new" });
    db.run(sql`
      INSERT INTO "CommentLike" ("comment_id", "visitor_hash", "created_at")
      VALUES (${root}, 'visitor-1', ${1700000000000})
    `);

    const res = await api("/admin/comments/post-slug", {
      method: "PUT",
      token,
      body: { from_slug: "  /posts/old  ", post_slug: "  /posts/new  " },
    });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      code: 200,
      message: "Comments migrated successfully",
      data: { updated: 4 },
    });

    const rows = db.all(sql`SELECT id, post_slug, parent_id, status FROM "Comment" ORDER BY id`) as any[];
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(root)).toMatchObject({ post_slug: "/posts/new", status: "approved", parent_id: null });
    expect(byId.get(child)).toMatchObject({ post_slug: "/posts/new", parent_id: root, status: "pending" });
    expect(byId.get(rejected)).toMatchObject({ post_slug: "/posts/new", status: "rejected" });
    expect(byId.get(deleted)).toMatchObject({ post_slug: "/posts/new", status: "deleted" });
    expect(byId.get(other)?.post_slug).toBe("/posts/other");
    expect(byId.get(existingNew)?.post_slug).toBe("/posts/new");

    const like = db.get(sql`SELECT comment_id FROM "CommentLike" WHERE visitor_hash = 'visitor-1'`) as any;
    expect(like.comment_id).toBe(root);

    const again = await api("/admin/comments/post-slug", {
      method: "PUT",
      token,
      body: { from_slug: "/posts/old", post_slug: "/posts/new" },
    });
    expect(again.status).toBe(200);
    expect((await json(again)).data).toEqual({ updated: 0 });
  });
});

describe("PUT /admin/password", () => {
  it("缺少 token 返回 401", async () => {
    const res = await api("/admin/password", {
      method: "PUT",
      body: { old_name: "momo", old_password: "momo", new_name: "momo", new_password: "12345678" },
    });
    expect(res.status).toBe(401);
  });

  it("字段缺失或类型错误返回 400", async () => {
    const token = await loginToken();
    for (const body of [
      {},
      { old_name: "momo", old_password: "momo", new_name: "momo" },
      { old_name: 1, old_password: "momo", new_name: "momo", new_password: "12345678" },
    ]) {
      const res = await api("/admin/password", { method: "PUT", token, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it("请求体不是合法 JSON 返回 400", async () => {
    const token = await loginToken();
    const res = await router.request("/admin/password", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "cf-connecting-ip": uniqueIp(),
      },
      body: "{{{",
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain("are required");
  });

  it("新密码少于 8 位返回 400", async () => {
    const token = await loginToken();
    const res = await api("/admin/password", {
      method: "PUT",
      token,
      body: { old_name: "momo", old_password: "momo", new_name: "momo", new_password: "1234567" },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain("at least 8 characters");
  });

  it("旧凭据错误返回 401", async () => {
    const token = await loginToken();
    const res = await api("/admin/password", {
      method: "PUT",
      token,
      body: {
        old_name: "momo",
        old_password: "wrong",
        new_name: "momo",
        new_password: "newpassword",
      },
    });
    expect(res.status).toBe(401);
    expect((await json(res)).message).toBe("Current credentials are incorrect");
  });

  it("改密成功后吊销全部会话，新密码可登录", async () => {
    const token = await loginToken();
    const res = await api("/admin/password", {
      method: "PUT",
      token,
      body: {
        old_name: "momo",
        old_password: "momo",
        new_name: "newadmin",
        new_password: "brand-new-pass",
      },
    });
    expect(res.status).toBe(200);

    // 旧 token 立即失效
    expect((await api("/admin/comments/list", { token })).status).toBe(401);

    // 新凭据可用、旧凭据失效
    const login = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "newadmin", password: "brand-new-pass" },
    });
    expect(login.status).toBe(200);
    expect((await json(login)).needChangePassword).toBe(false);

    const oldLogin = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "momo", password: "momo" },
    });
    expect(oldLogin.status).toBe(401);
  });

  it("仅修改用户名时保留原密码（历史短密码不会被 8 位规则误拒）", async () => {
    const token = await loginToken();
    const res = await api("/admin/password", {
      method: "PUT",
      token,
      body: {
        old_name: "momo",
        old_password: "momo",
        new_name: "newadmin",
      },
    });
    expect(res.status).toBe(200);
    expect((await api("/admin/comments/list", { token })).status).toBe(401);

    const login = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "newadmin", password: "momo" },
    });
    expect(login.status).toBe(200);
    const oldLogin = await api("/admin/login", {
      method: "POST",
      ip: uniqueIp(),
      body: { name: "momo", password: "momo" },
    });
    expect(oldLogin.status).toBe(401);
  });
});

describe("用户邮箱黑名单接口", () => {
  it("缺少 token 返回 401", async () => {
    expect(
      (await api("/admin/users/blacklist", { method: "POST", body: { email: "a@b.com" } })).status
    ).toBe(401);
    expect(
      (await api("/admin/users/blacklist?email=a@b.com", { method: "DELETE" })).status
    ).toBe(401);
  });

  it("缺少 email 返回 400", async () => {
    const token = await loginToken();
    expect((await api("/admin/users/blacklist", { method: "POST", token, body: {} })).status).toBe(400);
    expect((await api("/admin/users/blacklist", { method: "DELETE", token })).status).toBe(400);
  });

  it("添加后小写归一化写入，重复添加幂等", async () => {
    const token = await loginToken();
    const first = await api("/admin/users/blacklist", {
      method: "POST",
      token,
      body: { email: "  Bad@Example.COM " },
    });
    expect(first.status).toBe(200);
    const body = await json(first);
    expect(body.data).toEqual({ email: "bad@example.com", blacklisted: true });
    expect(await getSetting("email_blacklist")).toBe('["bad@example.com"]');

    const second = await api("/admin/users/blacklist", {
      method: "POST",
      token,
      body: { email: "BAD@example.com" },
    });
    expect(second.status).toBe(200);
    expect((await json(second)).message).toBe("User is already in blacklist");
    expect(await getSetting("email_blacklist")).toBe('["bad@example.com"]');
  });

  it("移除黑名单后可再次提交评论", async () => {
    const token = await loginToken();
    await api("/admin/users/blacklist", {
      method: "POST",
      token,
      body: { email: "blocked@example.com" },
    });
    const removed = await api("/admin/users/blacklist?email=BLOCKED@example.com", {
      method: "DELETE",
      token,
    });
    expect(removed.status).toBe(200);
    expect((await json(removed)).data).toEqual({ email: "blocked@example.com", blacklisted: false });
    expect(await getSetting("email_blacklist")).toBe("[]");
  });

  it("移除不存在的邮箱返回 200 且不报错", async () => {
    const token = await loginToken();
    const res = await api("/admin/users/blacklist?email=nobody@example.com", {
      method: "DELETE",
      token,
    });
    expect(res.status).toBe(200);
    expect((await json(res)).message).toBe("User is not in blacklist");
  });
});
