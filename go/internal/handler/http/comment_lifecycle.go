package http

import "momo-backend-go/internal/model"

// partitionPinnedResponses 将置顶评论稳定地排到最前面（仅对启用了置顶功能的公开列表调用）。
func partitionPinnedResponses(list []*model.CommentResponse) []*model.CommentResponse {
	if len(list) <= 1 {
		return list
	}
	pinned := make([]*model.CommentResponse, 0, len(list))
	rest := make([]*model.CommentResponse, 0, len(list))
	for _, item := range list {
		if item.IsPinned {
			pinned = append(pinned, item)
		} else {
			rest = append(rest, item)
		}
	}
	return append(pinned, rest...)
}
