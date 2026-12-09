package model

// CommentLike 一条「访客对评论点赞」的记录（见 doc/comment_features.md 第 4 节）。
//
// 与 Node 的 schema.ts、Worker 的查询口径同构：
//   - 身份是 visitor_hash = sha256_hex(**原始客户端 IP 字符串**)，不存明文 IP；
//   - (comment_id, visitor_hash) 唯一 → 同一访客对同一评论只有一行，重复点赞天然幂等；
//   - created_at 是 Unix 毫秒整数，与 Comment.pub_date 同一口径。
//
// 删除 / 拒绝评论**不级联清理**点赞行：计数只对 approved 评论查询，残留行无副作用。
type CommentLike struct {
	ID          int64  `db:"id" json:"id"`
	CommentID   int64  `db:"comment_id" json:"commentId"`
	VisitorHash string `db:"visitor_hash" json:"visitorHash"`
	CreatedAt   int64  `db:"created_at" json:"createdAt"`
}
