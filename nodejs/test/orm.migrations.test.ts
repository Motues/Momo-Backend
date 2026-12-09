import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { initializeDatabase } from "../src/orm/migrations";

/**
 * 启动自迁移的幂等性（C7）。
 *
 * 每次进程启动都会 `initializeDatabase()`：建表 DDL 与已发布迁移必须是幂等的，
 * 否则旧库每次重启都会报错 / 重复写入 SchemaMigration。
 * 评论点赞的 `0008_comment_like` 是「纯新增表」迁移，重点验证：
 *  - 新库由 SCHEMA_DDL 直接建出 CommentLike（含唯一索引）；
 *  - 重复初始化时迁移只记录一次、不抛错。
 */
describe("ORM 迁移 — initializeDatabase 幂等", () => {
  function tableNames(sqlite: Database.Database): string[] {
    return (
      sqlite
        .prepare(`SELECT "name" FROM sqlite_master WHERE "type" = 'table'`)
        .all() as { name: string }[]
    ).map((row) => row.name);
  }

  it("新库直接建出 CommentLike 表与 (comment_id, visitor_hash) 唯一索引", () => {
    const sqlite = new Database(":memory:");
    try {
      initializeDatabase(sqlite);

      expect(tableNames(sqlite)).toContain("CommentLike");
      const indexes = (
        sqlite
          .prepare(`SELECT "name", "unique" FROM pragma_index_list('CommentLike')`)
          .all() as { name: string; unique: number }[]
      );
      const uniqueIndex = indexes.find((row) => row.name === "idx_cl_comment_visitor");
      expect(uniqueIndex).toBeTruthy();
      expect(uniqueIndex?.unique).toBe(1);

      // 0008 迁移被记录为已应用
      const applied = sqlite
        .prepare(`SELECT "id" FROM "SchemaMigration" WHERE "id" = '0008_comment_like'`)
        .all() as { id: string }[];
      expect(applied).toHaveLength(1);
    } finally {
      sqlite.close();
    }
  });

  it("旧库重复初始化幂等：迁移只记录一次，不抛错", () => {
    const sqlite = new Database(":memory:");
    try {
      initializeDatabase(sqlite);
      expect(() => initializeDatabase(sqlite)).not.toThrow();
      expect(() => initializeDatabase(sqlite)).not.toThrow();

      const rows = sqlite
        .prepare(`SELECT COUNT(*) AS n FROM "SchemaMigration" WHERE "id" = '0008_comment_like'`)
        .get() as { n: number };
      expect(rows.n).toBe(1);
      expect(tableNames(sqlite)).toContain("CommentLike");
    } finally {
      sqlite.close();
    }
  });
});
