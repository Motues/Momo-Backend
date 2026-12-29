package model

// PublicCommentsPageOptions 公开评论列表 SQL 分页查询参数（三端口径一致）。
type PublicCommentsPageOptions struct {
	Nested       bool
	Sort         string
	PinEnabled   bool
	LikesEnabled bool
	Page         int
	Limit        int
}

// PublicCommentsPage 公开评论列表的分页查询结果：
// Total 是根评论数（嵌套）或全部已审核评论数（扁平）；
// Roots 是当前页根评论（嵌套）或当前页评论（扁平），按最终排序排好；
// All 是当前页评论集合（嵌套时包含全部子孙回复，按 pub_date ASC, id ASC）。
type PublicCommentsPage struct {
	Total int64
	Roots []*Comment
	All   []*Comment
}
