package http

import (
	"momo-backend-go/internal/model"
	"momo-backend-go/internal/pkg/utils"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

func (h *CommentHandler) recordLoginHistory(c *gin.Context, username string, success bool, reason string) {
	entry := &model.AdminLoginHistory{
		CreatedAt: time.Now().UnixMilli(),
		Username:  username,
		IP:        utils.GetClientIP(c),
		UserAgent: c.GetHeader("User-Agent"),
		Success:   1,
		Reason:    reason,
	}
	if !success {
		entry.Success = 0
	}
	_ = h.Repo.RecordAdminLoginHistory(c.Request.Context(), entry)
}

// GetSecuritySessions 当前会话列表 + 登录历史。
func (h *CommentHandler) GetSecuritySessions(c *gin.Context) {
	currentToken := strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
	sessions := utils.ListAdminSessions(currentToken)
	sessionsResp := make([]gin.H, 0, len(sessions))
	for _, s := range sessions {
		sessionsResp = append(sessionsResp, gin.H{
			"id":        s.ID,
			"current":   s.Current,
			"ip":        s.IP,
			"userAgent": s.UserAgent,
			"user":      s.User,
			"createdAt": s.CreatedAt,
			"expiresAt": s.ExpiresAt,
		})
	}

	history, err := h.Repo.ListAdminLoginHistory(c.Request.Context(), 50)
	if err != nil {
		history = nil
	}
	historyResp := make([]gin.H, 0, len(history))
	for _, entry := range history {
		historyResp = append(historyResp, gin.H{
			"time":      time.UnixMilli(entry.CreatedAt).UTC().Format("2006-01-02T15:04:05.000Z"),
			"username":  entry.Username,
			"ip":        entry.IP,
			"userAgent": entry.UserAgent,
			"success":   entry.Success == 1,
			"reason":    entry.Reason,
		})
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Sessions fetched",
		"data": gin.H{
			"sessions": sessionsResp,
			"history":  historyResp,
		},
	})
}

// RevokeAllSessions 吊销全部管理员会话（包括当前会话）。
func (h *CommentHandler) RevokeAllSessions(c *gin.Context) {
	utils.ClearAllTokens()
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "All sessions revoked",
	})
}
