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

// PostReply 管理员回复：以管理员身份在指定文章下发表一条已通过评论（可选父评论）。
func (h *CommentHandler) PostReply(c *gin.Context) {
	var req struct {
		PostSlug string `json:"post_slug"`
		Content  string `json:"content"`
		ParentID *int64 `json:"parent_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid request body"})
		return
	}
	postSlug := strings.TrimSpace(req.PostSlug)
	content := utils.CheckContent(strings.TrimSpace(req.Content))
	if postSlug == "" || content == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "post_slug and content are required"})
		return
	}
	if utf8.RuneCountInString(postSlug) > 200 || utf8.RuneCountInString(content) > 2000 {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}

	var parentID interface{}
	if req.ParentID != nil {
		if *req.ParentID <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid parent_id"})
			return
		}
		parent, err := h.Repo.GetByID(c.Request.Context(), *req.ParentID)
		if err != nil || parent.PostSlug != postSlug {
			c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Parent comment not found"})
			return
		}
		parentID = *req.ParentID
	}

	admins := utils.ResolveAdminEmailsFromSettings()
	email := ""
	if len(admins) > 0 {
		email = strings.TrimSpace(admins[0])
	}
	if email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Admin email is not configured"})
		return
	}
	author := utils.GetSetting("admin_name")
	if author == "" {
		author = "momo"
	}
	ip := utils.GetClientIP(c)
	comment := &model.Comment{
		PubDate:     time.Now().UnixMilli(),
		PostSlug:    postSlug,
		Author:      author,
		Email:       email,
		IPAddress:   &ip,
		ContentText: content,
		ContentHTML: utils.SanitizeHtml(utils.ParseMarkdown(content)),
		Status:      "approved",
	}
	if parentID != nil {
		id := parentID.(int64)
		comment.ParentID = &id
	}
	if err := h.Repo.Create(c.Request.Context(), comment); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to post reply"})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Reply posted",
		"data":    gin.H{"id": comment.ID},
	})
}
