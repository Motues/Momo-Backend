import { describe, it, expect, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../src/orm/client";
import { setSetting } from "../src/utils/settings/settings";
import { api, json, seedComment, useTrustProxy, resetTables, clearSettings } from "./helpers";

/**
 * 评论点赞接口验收（`POST/DELETE /api/comments/:id/like`）。
 *
 * 契约（三端逐字一致）：
 *  - 成功 200，data = { commentId, likeCount, liked }
 *  - 功能关闭 403 `Comment likes are disabled`
 *  - id 非正整数 400 `Invalid comment id`
 *  - 评论不存在 / 未过审 404 `Comment not found`
 *  - 30 次 / 60 秒 / IP 429 `Too many requests. Please slow down.`
 *  - like / unlike 幂等；身份 = sha256(客户端 IP)，同一访客对同一评论只计一次
 */

const TOUCHED = ["comment_likes_enabled"];

let ipSequence = 0;
function uniqueIp(): string {
  ipSequence += 1;
  return `198.20.${Math.floor(ipSequence / 250)}.${(ipSequence % 250) + 1}`;
}

function requestLike(id: number | string, ip: string, method: "POST" | "DELETE" = "POST") {
  return api(`/api/comments/${id}/like`, { method, ip });
}

beforeEach(async () => {
  useTrustProxy();
  resetTables();
  clearSettings(TOUCHED);
  await setSetting("comment_likes_enabled", "true");
});

afterEach(() => {
  clearSettings(TOUCHED);
});

describe("POST /api/comments/:id/like — 成功与幂等", () => {
  it("前导零 id 合法：\"01\" 视为 1 并指向 id=1（三端解析口径）", async () => {
    // 本文件首个用例：测试库重建后自增从 1 开始
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    expect(id).toBe(1);

    const res = await requestLike("01", uniqueIp());
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      code: 200,
      message: "Comment liked",
      data: { commentId: 1, likeCount: 1, liked: true },
    });
  });

  it("博主赞过（blogger_liked=1）的评论点赞数在访客赞基础上 +1", async () => {
    const id = seedComment({
      post_slug: "/posts/like",
      status: "approved",
      blogger_liked: 1,
    });
    const ip = uniqueIp();
    const res = await requestLike(id, ip);
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      code: 200,
      message: "Comment liked",
      data: { commentId: id, likeCount: 2, liked: true },
    });
    const unliked = await json(await requestLike(id, ip, "DELETE"));
    expect(unliked.data).toEqual({ commentId: id, likeCount: 1, liked: false });
  });

  it("点赞成功：返回最新 likeCount 与 liked，并按 sha256(IP) 落库", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ip = uniqueIp();
    const res = await requestLike(id, ip);

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      code: 200,
      message: "Comment liked",
      data: { commentId: id, likeCount: 1, liked: true },
    });

    const rows = db.all(sql`SELECT * FROM "CommentLike" WHERE "comment_id" = ${id}`) as any[];
    expect(rows).toHaveLength(1);
    expect(rows[0].visitor_hash).toBe(
      crypto.createHash("sha256").update(ip).digest("hex")
    );
    // 不落明文 IP
    expect(JSON.stringify(rows[0])).not.toContain(ip);
    expect(typeof rows[0].created_at).toBe("number");
    expect(Number.isInteger(rows[0].created_at)).toBe(true);
  });

  it("重复点赞幂等：200 且计数不增加", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ip = uniqueIp();
    expect((await requestLike(id, ip)).status).toBe(200);

    const second = await requestLike(id, ip);
    expect(second.status).toBe(200);
    expect((await json(second)).data).toEqual({ commentId: id, likeCount: 1, liked: true });

    const count = db.get(
      sql`SELECT COUNT(*) AS n FROM "CommentLike" WHERE "comment_id" = ${id}`
    ) as any;
    expect(count.n).toBe(1);
  });

  it("不同 IP 各自计一次；同一 IP 重复不重复计", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ipA = uniqueIp();
    const ipB = uniqueIp();

    expect((await requestLike(id, ipA)).status).toBe(200);
    expect((await requestLike(id, ipA)).status).toBe(200);
    expect((await requestLike(id, ipB)).status).toBe(200);

    const last = await json(await requestLike(id, ipB));
    expect(last.data.likeCount).toBe(2);
  });

  it("点赞计数按评论隔离", async () => {
    const first = seedComment({ post_slug: "/posts/like", status: "approved" });
    const second = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ip = uniqueIp();

    await requestLike(first, ip);
    const body = await json(await requestLike(second, ip));
    expect(body.data).toEqual({ commentId: second, likeCount: 1, liked: true });
  });
});

describe("DELETE /api/comments/:id/like — 取消点赞与幂等", () => {
  it("取消点赞成功：返回 liked=false 与最新计数", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ip = uniqueIp();
    await requestLike(id, ip);

    const res = await requestLike(id, ip, "DELETE");
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      code: 200,
      message: "Comment unliked",
      data: { commentId: id, likeCount: 0, liked: false },
    });

    const count = db.get(
      sql`SELECT COUNT(*) AS n FROM "CommentLike" WHERE "comment_id" = ${id}`
    ) as any;
    expect(count.n).toBe(0);
  });

  it("重复 DELETE 不报错（200，计数保持 0）", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ip = uniqueIp();

    const first = await requestLike(id, ip, "DELETE");
    expect(first.status).toBe(200);
    expect((await json(first)).data).toEqual({ commentId: id, likeCount: 0, liked: false });

    const second = await requestLike(id, ip, "DELETE");
    expect(second.status).toBe(200);
    expect((await json(second)).message).toBe("Comment unliked");
  });

  it("只取消本人的赞，不影响其他人的计数", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ipA = uniqueIp();
    const ipB = uniqueIp();
    await requestLike(id, ipA);
    await requestLike(id, ipB);

    const res = await json(await requestLike(id, ipA, "DELETE"));
    expect(res.data.likeCount).toBe(1);

    // A 此刻的 liked 为 false，B 仍为 true（重复 like 重新置为 true 且不重复计数）
    const again = await json(await requestLike(id, ipA));
    expect(again.data).toEqual({ commentId: id, likeCount: 2, liked: true });
  });
});

describe("评论点赞 — 错误路径", () => {
  it("功能关闭时 POST / DELETE 都返回 403", async () => {
    await setSetting("comment_likes_enabled", "false");
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });

    for (const method of ["POST", "DELETE"] as const) {
      const res = await requestLike(id, uniqueIp(), method);
      expect(res.status, method).toBe(403);
      expect(await json(res)).toEqual({ code: 403, message: "Comment likes are disabled" });
    }
    // 关闭时不产生任何点赞行
    const count = db.get(sql`SELECT COUNT(*) AS n FROM "CommentLike"`) as any;
    expect(count.n).toBe(0);
  });

  it("id 非正整数 / 带符号 / 小数返回 400", async () => {
    for (const id of ["abc", "0", "-1", "+1", "1.5", "1e3"]) {
      const res = await requestLike(id, uniqueIp());
      expect(res.status, id).toBe(400);
      expect((await json(res)).message, id).toBe("Invalid comment id");
    }
  });

  it("任意评论的前导零 id（如 \"007\"）解析为同一评论", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const res = await requestLike(`0${id}`, uniqueIp());
    expect(res.status).toBe(200);
    expect((await json(res)).data).toEqual({ commentId: id, likeCount: 1, liked: true });
  });

  it("评论不存在返回 404", async () => {
    const res = await requestLike(999999, uniqueIp());
    expect(res.status).toBe(404);
    expect(await json(res)).toEqual({ code: 404, message: "Comment not found" });
  });

  it.each(["pending", "rejected", "deleted"])("评论状态为 %s 时按不存在处理（404）", async (status) => {
    const id = seedComment({ post_slug: "/posts/like", status });
    const res = await requestLike(id, uniqueIp());
    expect(res.status).toBe(404);
    expect((await json(res)).message).toBe("Comment not found");
  });
});

describe("评论点赞 — 限流（30 次 / 60 秒 / IP）", () => {
  it("同一 IP 第 31 次返回 429，其他 IP 不受影响", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ip = uniqueIp();
    for (let i = 0; i < 30; i++) {
      const res = await requestLike(id, ip);
      expect(res.status, `第 ${i + 1} 次`).toBe(200);
    }
    const blocked = await requestLike(id, ip);
    expect(blocked.status).toBe(429);
    expect(await json(blocked)).toEqual({
      code: 429,
      message: "Too many requests. Please slow down.",
    });

    // 换 IP 正常
    expect((await requestLike(id, uniqueIp())).status).toBe(200);
  });

  it("限流按 IP 维度，且 DELETE 与 POST 共用同一个桶", async () => {
    const id = seedComment({ post_slug: "/posts/like", status: "approved" });
    const ip = uniqueIp();
    for (let i = 0; i < 30; i++) {
      expect((await requestLike(id, ip)).status).toBe(200);
    }
    const res = await requestLike(id, ip, "DELETE");
    expect(res.status).toBe(429);
  });
});
