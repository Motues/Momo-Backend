package http

import (
	"fmt"
	"html"
	"log"
	"momo-backend-go/internal/pkg/utils"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// GetCommentCount 公开评论数：GET /api/comments/count?post_slug=...（只统计 approved）
func (h *CommentHandler) GetCommentCount(c *gin.Context) {
	postSlug := strings.TrimSpace(c.Query("post_slug"))
	if postSlug == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "post_slug is required"})
		return
	}
	clientIP := utils.GetClientIP(c)
	rateLimit := utils.ResolveCommentListRateLimit(utils.GetSetting(utils.CommentListRateLimitKey))
	rateWindow := time.Duration(utils.ResolveCommentListRateWindowSeconds(utils.GetSetting(utils.CommentListRateWindowSecondsKey))) * time.Second
	if rateLimit > 0 && !utils.AllowRequest("comments:get:"+clientIP, rateLimit, rateWindow) {
		c.JSON(http.StatusTooManyRequests, gin.H{"code": 429, "message": "Too many requests. Please slow down."})
		return
	}
	count, err := h.Repo.CountApprovedBySlug(c.Request.Context(), postSlug)
	if err != nil {
		log.Printf("[ERROR] Failed to count comments: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to count comments"})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Comment count fetched",
		"data":    gin.H{"count": count},
	})
}

func unsubscribePage(title, body string) string {
	return fmt.Sprintf(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:32px;line-height:1.7;color:#333"><h1>%s</h1><p>%s</p></body></html>`,
		html.EscapeString(title), html.EscapeString(title), html.EscapeString(body))
}

// UnsubscribeReply 回复通知退订页：GET /api/comments/unsubscribe?token=...
func (h *CommentHandler) UnsubscribeReply(c *gin.Context) {
	email, ok := utils.VerifyReplyUnsubscribeToken(strings.TrimSpace(c.Query("token")))
	if !ok {
		c.Data(http.StatusBadRequest, "text/html; charset=utf-8",
			[]byte(unsubscribePage("退订链接无效", "链接已失效或参数不完整，请回到评论区重新操作。")))
		return
	}
	if err := utils.SetReplyNotifyOptOut(email, true); err != nil {
		log.Printf("[ERROR] Failed to save unsubscribe preference: %v", err)
		c.Data(http.StatusInternalServerError, "text/html; charset=utf-8",
			[]byte(unsubscribePage("退订失败", "服务器暂时无法保存退订偏好，请稍后重试。")))
		return
	}
	c.Data(http.StatusOK, "text/html; charset=utf-8",
		[]byte(unsubscribePage("已退订回复通知", email+" 将不再收到评论回复通知邮件。")))
}
