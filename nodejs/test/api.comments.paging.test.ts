import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { api, json, resetTables, seedComment, useTrustProxy } from "./helpers";

const SLUG = "/posts/paging";
let ipSeq = 0;
function uniqueIp(): string {
  ipSeq += 1;
  return `198.19.${Math.floor(ipSeq / 250)}.${ipSeq % 250}`;
}

async function list(path: string) {
  const res = await api(path, { ip: uniqueIp() });
  expect(res.status).toBe(200);
  return await json(res);
}

beforeAll(() => {
  useTrustProxy();
});

beforeEach(() => {
  resetTables();
});

describe("GET /api/comments — 分页上界与 SQL 分页", () => {
  it("page 夹取到 1–100000，非正数回落 1；limit 非正数回落 20，最大 50", async () => {
    seedComment({ post_slug: SLUG, pub_date: 1000 });
    const huge = await list(`/api/comments?post_slug=${SLUG}&page=999999999&limit=999`);
    expect(huge.data.comments).toEqual([]);
    expect(huge.data.pagination).toEqual({ page: 100000, limit: 50, totalPage: 1 });

    const negativeLimit = await list(`/api/comments?post_slug=${SLUG}&limit=-5`);
    expect(negativeLimit.data.pagination.limit).toBe(20);
    const zeroLimit = await list(`/api/comments?post_slug=${SLUG}&limit=0`);
    expect(zeroLimit.data.pagination.limit).toBe(20);
    const negativePage = await list(`/api/comments?post_slug=${SLUG}&page=-2`);
    expect(negativePage.data.pagination.page).toBe(1);
  });

  it("嵌套分页只取当前页根评论与其回复，totalPage 按根评论总数", async () => {
    for (let i = 0; i < 60; i++) {
      const root = seedComment({ post_slug: SLUG, author: `Root${i}`, pub_date: 1000 + i });
      for (let j = 0; j < 3; j++) {
        seedComment({ post_slug: SLUG, author: `Reply${i}-${j}`, parent_id: root, pub_date: 5000 + i * 10 + j });
      }
    }
    const page2 = await list(`/api/comments?post_slug=${SLUG}&page=2&limit=20`);
    expect(page2.data.comments).toHaveLength(20);
    expect(page2.data.comments[0].author).toBe("Root20");
    expect(page2.data.comments[0].replies).toHaveLength(3);
    expect(page2.data.comments[0].replies.map((r: any) => r.author)).toEqual([
      "Reply20-0",
      "Reply20-1",
      "Reply20-2",
    ]);
    expect(page2.data.pagination).toEqual({ page: 2, limit: 20, totalPage: 3 });
  });

  it("父评论未通过审核或父评论不存在的已审核评论作为顶层返回", async () => {
    const pending = seedComment({ post_slug: SLUG, author: "Pending", status: "pending", pub_date: 1000 });
    seedComment({ post_slug: SLUG, author: "OrphanPending", parent_id: pending, pub_date: 2000 });
    seedComment({ post_slug: SLUG, author: "OrphanMissing", parent_id: 999999, pub_date: 3000 });
    const res = await list(`/api/comments?post_slug=${SLUG}`);
    expect(res.data.comments.map((c: any) => c.author)).toEqual(["OrphanPending", "OrphanMissing"]);
  });

  it("扁平模式 SQL 分页与排序", async () => {
    for (let i = 0; i < 25; i++) {
      seedComment({ post_slug: SLUG, author: `C${i}`, pub_date: 1000 + i });
    }
    const page = await list(`/api/comments?post_slug=${SLUG}&nested=false&sort=newest&limit=10&page=2`);
    expect(page.data.comments.map((c: any) => c.author)).toEqual([
      "C14", "C13", "C12", "C11", "C10", "C9", "C8", "C7", "C6", "C5",
    ]);
    expect(page.data.pagination).toEqual({ page: 2, limit: 10, totalPage: 3 });
  });
});
