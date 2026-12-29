#!/usr/bin/env node
/**
 * 公开评论列表分页 + 索引的轻量基准（离线、可复现）。
 *
 * 用临时内存 SQLite 生成 1k / 10k 条评论（含多级回复、待审核/删除状态、置顶与点赞），
 * 对比三组路径：
 *   1. 旧口径：只有旧的 `idx_post_slug` / `idx_status` 单列索引，全量拉取已通过评论后
 *      在内存里挑根评论并分页；
 *   2. 加新索引后仍全量拉取：验证复合索引本身对旧查询的帮助；
 *   3. 新链路：新增 4 个索引 + SQL 层根评论分页（count + 当前页根评论 + 递归 CTE 取
 *      当前页子孙回复），三端生产查询的结构与此一致。
 *
 * 同时打印各查询的 `EXPLAIN QUERY PLAN`，确认索引确实被使用。基准只统计 SQLite
 * 执行与行物化 / 内存根筛选耗时（不包含完整嵌套评论树组装），以中位数表示。
 *
 * 用法：
 *   node scripts/benchmark-comments.mjs
 *   node scripts/benchmark-comments.mjs --sizes=1000,10000 --page=2 --limit=20 --iterations=20
 *
 * 依赖 Node.js 与 nodejs/node_modules 中的 better-sqlite3（与 Node 后端同一驱动）。
 */
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requireFromNode = createRequire(join(ROOT, 'nodejs', 'package.json'));
const Database = requireFromNode('better-sqlite3');

function parseIntArg(name, fallback, argv) {
  const prefix = `--${name}=`;
  const raw = argv.find((arg) => arg.startsWith(prefix));
  if (!raw) return fallback;
  const value = Number(raw.slice(prefix.length));
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--${name} 必须是正整数，实际：${raw.slice(prefix.length)}`);
  }
  return value;
}

const argv = process.argv.slice(2);
const sizesRaw = argv.find((arg) => arg.startsWith('--sizes='))?.slice('--sizes='.length);
const sizes = sizesRaw
  ? sizesRaw.split(',').map((part) => Number(part.trim()))
  : [1000, 10000];
if (sizes.some((n) => !Number.isInteger(n) || n < 2)) {
  throw new Error(`--sizes 必须是至少为 2 的整数列表，实际：${sizesRaw}`);
}
const page = parseIntArg('page', 2, argv);
const limit = parseIntArg('limit', 20, argv);
const iterations = parseIntArg('iterations', 20, argv);
for (const arg of argv) {
  if (!['--sizes', '--page', '--limit', '--iterations'].some((name) => arg.startsWith(`${name}=`))) {
    throw new Error(`未知参数：${arg}`);
  }
}

const SLUG = '/posts/bench';

const BASE_DDL = `
  CREATE TABLE "Comment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pub_date" INTEGER NOT NULL DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000),
    "post_slug" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "url" TEXT,
    "ip_address" TEXT,
    "device" TEXT,
    "browser" TEXT,
    "content_text" TEXT NOT NULL,
    "content_html" TEXT NOT NULL,
    "parent_id" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "os" TEXT,
    "user_agent" TEXT,
    "is_pinned" INTEGER NOT NULL DEFAULT 0,
    "is_featured" INTEGER NOT NULL DEFAULT 0,
    "blogger_liked" INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX idx_post_slug ON "Comment"("post_slug");
  CREATE INDEX idx_status ON "Comment"("status");
  CREATE TABLE "CommentLike" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "comment_id" INTEGER NOT NULL,
    "visitor_hash" TEXT NOT NULL,
    "created_at" INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX idx_cl_comment_visitor ON "CommentLike"("comment_id", "visitor_hash");
  CREATE INDEX idx_cl_comment ON "CommentLike"("comment_id");
`;

const NEW_INDEXES_DDL = `
  CREATE INDEX idx_comment_post_status_date ON "Comment"("post_slug", "status", "pub_date", "id");
  CREATE INDEX idx_comment_parent ON "Comment"("parent_id");
`;

const ROOT_CONDITION = `c."post_slug" = ? AND c."status" = 'approved' AND (
  c."parent_id" IS NULL OR NOT EXISTS (
    SELECT 1 FROM "Comment" p
    WHERE p."id" = c."parent_id"
      AND p."post_slug" = c."post_slug"
      AND p."status" = 'approved'
  )
)`;

const OLD_SQL = `
  SELECT * FROM "Comment"
  WHERE "post_slug" = ? AND "status" = 'approved'
  ORDER BY "pub_date" ASC, "id" ASC
`;
const COUNT_SQL = `SELECT COUNT(*) AS n FROM "Comment" c WHERE ${ROOT_CONDITION}`;
const PAGE_SQL = `
  SELECT c.* FROM "Comment" c
  WHERE ${ROOT_CONDITION}
  ORDER BY c."pub_date" ASC, c."id" ASC
  LIMIT ? OFFSET ?
`;
const descendantsSql = (placeholders) => `
  WITH RECURSIVE tree("id") AS (
    SELECT "id" FROM "Comment"
    WHERE "id" IN (${Array.from({ length: placeholders }, () => '?').join(', ')})
      AND "post_slug" = ? AND "status" = 'approved'
    UNION
    -- 固定从 tree 驱动，命中 idx_comment_parent（避免 SQLite 重扫整篇文章）
    SELECT c."id" FROM tree t CROSS JOIN "Comment" c
      ON c."parent_id" = t."id" AND c."post_slug" = ? AND c."status" = 'approved'
  )
  SELECT c.* FROM "Comment" c JOIN tree t ON t."id" = c."id"
  ORDER BY c."pub_date" ASC, c."id" ASC
`;

/** 确定性伪随机数，保证每次生成的评论树相同 */
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function seedComments(db, total) {
  const rng = makeRng(0x51f15e);
  const insertComment = db.prepare(`
    INSERT INTO "Comment" (
      pub_date, post_slug, author, email, content_text, content_html, parent_id,
      status, is_pinned, is_featured, blogger_liked
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertLike = db.prepare(
    'INSERT OR IGNORE INTO "CommentLike" (comment_id, visitor_hash, created_at) VALUES (?, ?, ?)'
  );
  const roots = [];
  const replies = [];
  let approved = 0;
  let pinned = 0;
  const baseTime = 1_700_000_000_000;

  db.transaction(() => {
    for (let i = 1; i <= total; i++) {
      const bucket = rng();
      let parentId = null;
      if (bucket >= 0.6 && roots.length > 0) {
        if (bucket < 0.9 || replies.length === 0) {
          parentId = roots[Math.floor(rng() * roots.length)];
        } else {
          parentId = replies[Math.floor(rng() * replies.length)];
        }
      }
      const statusRoll = rng();
      const status = statusRoll < 0.94 ? 'approved' : statusRoll < 0.98 ? 'pending' : 'deleted';
      const isPinned = status === 'approved' && rng() < 0.01 ? 1 : 0;
      const isFeatured = rng() < 0.05 ? 1 : 0;
      const bloggerLiked = rng() < 0.03 ? 1 : 0;
      const author = `User${i % 97}`;
      const text = `评论 ${i}：用于公开列表分页基准的正文`;
      const info = insertComment.run(
        baseTime + i * 1000,
        SLUG,
        author,
        `user${i % 97}@example.com`,
        text,
        `<p>${text}</p>`,
        parentId,
        status,
        isPinned,
        isFeatured,
        bloggerLiked
      );
      const id = Number(info.lastInsertRowid);
      if (parentId === null) roots.push(id);
      else replies.push(id);
      if (status !== 'approved') continue;
      approved++;
      if (isPinned) pinned++;
      // 约 1/5 的评论带 1–3 个访客点赞，确保 CommentLike 数据不是空的
      if (i % 5 === 0) {
        const likeCount = 1 + (i % 3);
        for (let k = 0; k < likeCount; k++) {
          insertLike.run(id, `visitor-${k}-${i}`, baseTime + i * 1000 + k);
        }
      }
    }
  })();

  return { total, approved, pinned, roots: roots.length, replies: replies.length };
}

function measure(fn, runs) {
  fn(); // 预热
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  const median = samples.length % 2 === 1 ? samples[mid] : (samples[mid - 1] + samples[mid]) / 2;
  return { median, min: samples[0], max: samples[samples.length - 1] };
}

function formatMs(value) {
  return `${value.toFixed(3)} ms`;
}

function explain(db, sql, params) {
  return db
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...params)
    .map((row) => row.detail)
    .join(' | ');
}

function runOneSize(total) {
  const db = new Database(':memory:');
  db.exec(BASE_DDL);
  const stats = seedComments(db, total);

  const oldStmt = db.prepare(OLD_SQL);
  const offset = (page - 1) * limit;

  // 旧口径：全量拉取 + 内存挑根评论 + 内存分页。
  const oldFetch = (stmt) => {
    const rows = stmt.all(SLUG);
    const approvedIds = new Set(rows.map((row) => row.id));
    const roots = [];
    for (const row of rows) {
      if (row.parent_id == null || !approvedIds.has(row.parent_id)) roots.push(row);
    }
    return {
      rowsFetched: rows.length,
      rootCount: roots.length,
      pageIds: roots.slice(offset, offset + limit).map((row) => row.id),
    };
  };

  const oldWithoutIdx = measure(() => oldFetch(oldStmt), iterations);
  const oldPlanWithoutIdx = explain(db, OLD_SQL, [SLUG]);

  db.exec(NEW_INDEXES_DDL);
  const oldWithIdx = measure(() => oldFetch(oldStmt), iterations);
  const oldPlanWithIdx = explain(db, OLD_SQL, [SLUG]);

  const countStmt = db.prepare(COUNT_SQL);
  const pageStmt = db.prepare(PAGE_SQL);
  const descendantStmt = db.prepare(descendantsSql(limit));

  // 新链路：count + 当前页根评论 + 当前页子孙回复（结构与生产查询一致）。
  const newPath = () => {
    const totalRoots = Number(countStmt.get(SLUG)?.n ?? 0);
    const roots = pageStmt.all(SLUG, limit, offset);
    const ids = roots.map((row) => row.id);
    let all = [];
    if (ids.length > 0) {
      const padded = ids.slice();
      while (padded.length < limit) padded.push(-1);
      all = descendantStmt.all(...padded, SLUG, SLUG);
    }
    return { totalRoots, rootCount: roots.length, allRows: all.length, pageIds: ids };
  };

  const newWithIdx = measure(() => newPath(), iterations);
  const probe = newPath();
  const oldProbe = oldFetch(oldStmt);
  if (JSON.stringify(probe.pageIds) !== JSON.stringify(oldProbe.pageIds)) {
    throw new Error(
      `新旧分页结果不一致（N=${total}）：new=${JSON.stringify(probe.pageIds)} old=${JSON.stringify(oldProbe.pageIds)}`
    );
  }
  if (probe.totalRoots !== oldProbe.rootCount) {
    throw new Error(
      `新旧根评论总数不一致（N=${total}）：new=${probe.totalRoots} old=${oldProbe.rootCount}`
    );
  }

  const descendantPlan = explain(db, descendantsSql(limit), [
    ...probe.pageIds,
    ...Array(Math.max(0, limit - probe.pageIds.length)).fill(-1),
    SLUG,
    SLUG,
  ]);

  const speedup = newWithIdx.median > 0 ? oldWithIdx.median / newWithIdx.median : Infinity;

  console.log(`\n=== ${total} 条评论（${SLUG}，page=${page}，limit=${limit}，${iterations} 次中位数）===`);
  console.log(
    `数据：总 ${stats.total}，approved ${stats.approved}，根评论 ${stats.roots}，回复 ${stats.replies}，置顶 ${stats.pinned}，本页取到 ${probe.rootCount} 个根评论 / ${probe.allRows} 行（含回复）`
  );
  console.log(`EXPLAIN 旧全量拉取（仅旧索引）：${oldPlanWithoutIdx}`);
  console.log(`EXPLAIN 旧全量拉取（加新索引后）：${oldPlanWithIdx}`);
  console.log(`EXPLAIN 新根评论 count：${explain(db, COUNT_SQL, [SLUG])}`);
  console.log(`EXPLAIN 新根评论分页：${explain(db, PAGE_SQL, [SLUG, limit, offset])}`);
  console.log(`EXPLAIN 新子孙回复递归 CTE：${descendantPlan}`);
  console.log(
    `旧口径（无新索引）全量拉取 + 内存分页：${formatMs(oldWithoutIdx.median)}（每轮拉取 ${oldProbe.rowsFetched} 行）`
  );
  console.log(
    `旧口径（有新索引）全量拉取 + 内存分页：${formatMs(oldWithIdx.median)}（每轮拉取 ${oldProbe.rowsFetched} 行）`
  );
  console.log(
    `新链路 SQL 分页（count + page + 递归回复）：${formatMs(newWithIdx.median)}（每轮实际取回 ${1 + probe.rootCount + probe.allRows} 行）`
  );
  console.log(
    `索引 + SQL 分页相对旧口径（无新索引）加速：${(oldWithoutIdx.median / newWithIdx.median).toFixed(2)}x；相对旧全量（有新索引）：${speedup.toFixed(2)}x`
  );

  db.close();
}

for (const total of sizes) runOneSize(total);
