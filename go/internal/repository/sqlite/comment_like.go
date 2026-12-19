package sqlite

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// 评论点赞（CommentLike，见 doc/comment_features.md 第 3、4 节）。
//
// 表由 InitSchema 的建表 DDL（新库）或 0008 迁移（旧库）建出；
// (comment_id, visitor_hash) 唯一索引保证同一访客对同一评论只有一行。
// 删除 / 拒绝评论不级联清理点赞行：计数只对 approved 评论查询（调用方保证 id 集来自已审核评论）。

// AddLike 幂等写入一条点赞：重复点赞命中唯一索引后 **忽略**（不新增行、也不刷新 created_at）。
func (r *commentRepo) AddLike(ctx context.Context, commentID int64, visitorHash string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT OR IGNORE INTO "CommentLike" (comment_id, visitor_hash, created_at) VALUES (?, ?, ?)`,
		commentID, visitorHash, time.Now().UnixMilli())
	return err
}

// RemoveLike 删除一条点赞：本来就没有时删除 0 行，同样算成功（幂等 unlike）。
func (r *commentRepo) RemoveLike(ctx context.Context, commentID int64, visitorHash string) error {
	_, err := r.db.ExecContext(ctx,
		`DELETE FROM "CommentLike" WHERE comment_id = ? AND visitor_hash = ?`,
		commentID, visitorHash)
	return err
}

// GetLikeCountForComment 单条评论的点赞数（含博主赞：blogger_liked=1 时 +1）。
func (r *commentRepo) GetLikeCountForComment(ctx context.Context, commentID int64) (int64, error) {
	var count int64
	err := r.db.GetContext(ctx, &count,
		`SELECT COALESCE((SELECT COUNT(*) FROM "CommentLike" WHERE comment_id = ?), 0)
		      + COALESCE((SELECT CASE WHEN blogger_liked = 1 THEN 1 ELSE 0 END FROM "Comment" WHERE id = ?), 0)`,
		commentID, commentID)
	return count, err
}

// commentIDPlaceholders 为一组评论 id 生成 IN (...) 的占位符与参数（调用方保证 ids 非空）。
//
// 只拼问号不拼值，不存在注入面；id 只接 int64。
func commentIDPlaceholders(ids []int64) (string, []interface{}) {
	placeholders := make([]string, len(ids))
	args := make([]interface{}, len(ids))
	for i, id := range ids {
		placeholders[i] = "?"
		args[i] = id
	}
	return strings.Join(placeholders, ", "), args
}

// GetLikeCounts 对一批评论 id 做**一次**聚合查询取点赞数（列表接口避免 N+1）。
// 含博主赞：blogger_liked=1 时 +1；返回的 map 只包含计数 > 0 的 id（调用方按 0 处理）。
func (r *commentRepo) GetLikeCounts(ctx context.Context, commentIDs []int64) (map[int64]int64, error) {
	result := make(map[int64]int64, len(commentIDs))
	if len(commentIDs) == 0 {
		return result, nil
	}

	holders, args := commentIDPlaceholders(commentIDs)
	query := fmt.Sprintf(`
		SELECT comment_id, SUM(cnt) AS count FROM (
			SELECT comment_id, COUNT(*) AS cnt FROM "CommentLike"
			WHERE comment_id IN (%s) GROUP BY comment_id
			UNION ALL
			SELECT id AS comment_id, 1 AS cnt FROM "Comment"
			WHERE id IN (%s) AND blogger_liked = 1
		) GROUP BY comment_id`, holders, holders)
	queryArgs := append(append([]interface{}{}, args...), args...)

	var rows []struct {
		CommentID int64 `db:"comment_id"`
		Count     int64 `db:"count"`
	}
	if err := r.db.SelectContext(ctx, &rows, query, queryArgs...); err != nil {
		return nil, err
	}
	for _, row := range rows {
		if row.Count > 0 {
			result[row.CommentID] = row.Count
		}
	}
	return result, nil
}

// GetLikedCommentIDs 一次查询取回该访客在这批评论里已点赞的 id 集合（列表接口避免 N+1）。
func (r *commentRepo) GetLikedCommentIDs(ctx context.Context, commentIDs []int64, visitorHash string) (map[int64]bool, error) {
	result := make(map[int64]bool, len(commentIDs))
	if len(commentIDs) == 0 || visitorHash == "" {
		return result, nil
	}

	holders, args := commentIDPlaceholders(commentIDs)
	query := fmt.Sprintf(`
		SELECT comment_id FROM "CommentLike"
		WHERE visitor_hash = ? AND comment_id IN (%s)`, holders)
	queryArgs := append([]interface{}{visitorHash}, args...)

	var ids []int64
	if err := r.db.SelectContext(ctx, &ids, query, queryArgs...); err != nil {
		return nil, err
	}
	for _, id := range ids {
		result[id] = true
	}
	return result, nil
}
