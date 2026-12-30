package http

import (
	"momo-backend-go/internal/model"
	"momo-backend-go/internal/pkg/utils"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

func parseClosedPostSlug(raw string) (string, string) {
	slug := strings.TrimSpace(raw)
	if slug == "" {
		return "", "post_slug is required"
	}
	if utf8.RuneCountInString(slug) > MaxPostSlugLen {
		return "", "Field length limit exceeded"
	}
	return slug, ""
}

// ListClosedPosts GET /admin/posts/closed
func (h *CommentHandler) ListClosedPosts(c *gin.Context) {
	list, err := h.Repo.ListClosedPosts(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to fetch closed posts"})
		return
	}
	if list == nil {
		list = []*model.ClosedPost{}
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Closed posts fetched",
		"data": gin.H{
			"list":  list,
			"total": len(list),
		},
	})
}

// ClosePost POST /admin/posts/close
func (h *CommentHandler) ClosePost(c *gin.Context) {
	var body struct {
		PostSlug string `json:"post_slug"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid request body"})
		return
	}
	slug, msg := parseClosedPostSlug(body.PostSlug)
	if msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": msg})
		return
	}
	changed, err := h.Repo.ClosePost(c.Request.Context(), slug, time.Now().UTC().Format("2006-01-02T15:04:05.000Z"))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to close post"})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Post closed",
		"data": gin.H{
			"postSlug": slug,
			"closed":   true,
			"changed":  changed,
		},
	})
}

// ReopenPost DELETE /admin/posts/close?post_slug=...
func (h *CommentHandler) ReopenPost(c *gin.Context) {
	slug, msg := parseClosedPostSlug(c.Query("post_slug"))
	if msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": msg})
		return
	}
	changed, err := h.Repo.ReopenPost(c.Request.Context(), slug)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to reopen post"})
		return
	}
	message := "Post reopened"
	if !changed {
		message = "Post is not closed"
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": message,
		"data": gin.H{
			"postSlug": slug,
			"closed":   false,
			"changed":  changed,
		},
	})
}

// postIsClosed 统一计算文章是否关闭评论（手动关闭 或 首条评论 N 天后自动关闭）。
func (h *CommentHandler) postIsClosed(c *gin.Context, slug string, nowMs int64) bool {
	manual, err := h.Repo.IsPostManuallyClosed(c.Request.Context(), slug)
	if err != nil {
		manual = false
	}
	first, hasFirst, err := h.Repo.FirstCommentAtBySlug(c.Request.Context(), slug)
	if err != nil {
		hasFirst = false
	}
	days := utils.ResolveCommentCloseAfterDays(utils.GetSetting(utils.CommentCloseAfterDaysKey))
	return utils.IsPostClosed(manual, first, hasFirst, days, nowMs)
}
