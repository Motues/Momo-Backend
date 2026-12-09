package sqlite

import (
	"context"
	"testing"
	"time"
)

/*
评论点赞仓库（CommentLike）：
  - AddLike / RemoveLike 幂等；
  - (comment_id, visitor_hash) 唯一去重；
  - GetLikeCounts / GetLikedCommentIDs 只做一次批量查询（列表接口避免 N+1）。
*/

func TestCommentLikeAddRemoveIdempotent(t *testing.T) {
	db, repo := newTestRepo(t)
	ctx := context.Background()
	comment := mustCreate(t, repo, sampleComment("/p", "a", "a@x.com", 1000, "approved"))

	// 重复 AddLike：只保留一行
	for i := 0; i < 3; i++ {
		if err := repo.AddLike(ctx, comment.ID, "hash-a"); err != nil {
			t.Fatalf("第 %d 次 AddLike 失败: %v", i+1, err)
		}
	}
	var rows int
	if err := db.Get(&rows, `SELECT COUNT(*) FROM "CommentLike"`); err != nil {
		t.Fatalf("统计点赞行失败: %v", err)
	}
	if rows != 1 {
		t.Errorf("重复点赞应只保留一行，实际 %d 行", rows)
	}

	// created_at 是 Unix 毫秒整数
	var createdAt int64
	if err := db.Get(&createdAt, `SELECT created_at FROM "CommentLike"`); err != nil {
		t.Fatalf("读取 created_at 失败: %v", err)
	}
	if createdAt < 1_000_000_000_000 || createdAt > time.Now().UnixMilli()+1000 {
		t.Errorf("created_at 应为当前 Unix 毫秒，实际 %d", createdAt)
	}

	count, err := repo.GetLikeCountForComment(ctx, comment.ID)
	if err != nil {
		t.Fatalf("GetLikeCountForComment 失败: %v", err)
	}
	if count != 1 {
		t.Errorf("点赞数期望 1，实际 %d", count)
	}

	// 重复 RemoveLike 不报错，计数归零
	for i := 0; i < 2; i++ {
		if err := repo.RemoveLike(ctx, comment.ID, "hash-a"); err != nil {
			t.Fatalf("第 %d 次 RemoveLike 失败: %v", i+1, err)
		}
	}
	if err := db.Get(&rows, `SELECT COUNT(*) FROM "CommentLike"`); err != nil {
		t.Fatalf("统计点赞行失败: %v", err)
	}
	if rows != 0 {
		t.Errorf("取消点赞后不应有残留行，实际 %d 行", rows)
	}
	count, _ = repo.GetLikeCountForComment(ctx, comment.ID)
	if count != 0 {
		t.Errorf("取消点赞后计数期望 0，实际 %d", count)
	}
}

func TestCommentLikeCountsAndLikedIDs(t *testing.T) {
	_, repo := newTestRepo(t)
	ctx := context.Background()

	c1 := mustCreate(t, repo, sampleComment("/p", "a", "a@x.com", 1000, "approved"))
	c2 := mustCreate(t, repo, sampleComment("/p", "b", "b@x.com", 2000, "approved"))
	c3 := mustCreate(t, repo, sampleComment("/p", "c", "c@x.com", 3000, "approved"))

	// c1：3 人赞；c2：1 人赞；c3：0
	for _, hash := range []string{"h1", "h2", "h3"} {
		if err := repo.AddLike(ctx, c1.ID, hash); err != nil {
			t.Fatalf("AddLike 失败: %v", err)
		}
	}
	if err := repo.AddLike(ctx, c2.ID, "h1"); err != nil {
		t.Fatalf("AddLike 失败: %v", err)
	}

	counts, err := repo.GetLikeCounts(ctx, []int64{c1.ID, c2.ID, c3.ID})
	if err != nil {
		t.Fatalf("GetLikeCounts 失败: %v", err)
	}
	if counts[c1.ID] != 3 || counts[c2.ID] != 1 {
		t.Errorf("批量计数不正确: %v", counts)
	}
	if _, ok := counts[c3.ID]; ok {
		t.Errorf("无点赞的 id 不应出现在 map 里（调用方按 0 处理）: %v", counts)
	}

	liked, err := repo.GetLikedCommentIDs(ctx, []int64{c1.ID, c2.ID, c3.ID}, "h1")
	if err != nil {
		t.Fatalf("GetLikedCommentIDs 失败: %v", err)
	}
	if !liked[c1.ID] || !liked[c2.ID] {
		t.Errorf("h1 应已赞 c1 与 c2，实际 %v", liked)
	}
	if liked[c3.ID] {
		t.Errorf("h1 未赞 c3，实际 %v", liked)
	}

	// 空集合 / 空访客身份都应返回空 map 且不报错
	if counts, err := repo.GetLikeCounts(ctx, nil); err != nil || len(counts) != 0 {
		t.Errorf("空 id 集合应返回空 map，实际 %v / %v", counts, err)
	}
	if liked, err := repo.GetLikedCommentIDs(ctx, []int64{c1.ID}, ""); err != nil || len(liked) != 0 {
		t.Errorf("空 visitor_hash 应返回空 map，实际 %v / %v", liked, err)
	}
}

func TestCommentLikeUniqueIndexOnCommentVisitor(t *testing.T) {
	db, repo := newTestRepo(t)
	comment := mustCreate(t, repo, sampleComment("/p", "a", "a@x.com", 1000, "approved"))

	if _, err := db.Exec(`INSERT INTO "CommentLike" (comment_id, visitor_hash, created_at) VALUES (?, ?, ?)`,
		comment.ID, "dup-hash", 1); err != nil {
		t.Fatalf("首次写入失败: %v", err)
	}
	// 直接 INSERT 绕过 AddLike：唯一索引必须拒绝
	if _, err := db.Exec(`INSERT INTO "CommentLike" (comment_id, visitor_hash, created_at) VALUES (?, ?, ?)`,
		comment.ID, "dup-hash", 2); err == nil {
		t.Errorf("(comment_id, visitor_hash) 唯一索引应拒绝重复行")
	}
}
