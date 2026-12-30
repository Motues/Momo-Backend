package http

import (
	"log"
	"momo-backend-go/internal/model"
	"momo-backend-go/internal/pkg/utils"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

// TestWebhook POST /admin/settings/test-webhook
// 绕过 webhook_events 过滤，同步发送一条测试消息并写入 WebhookLog。
func (h *CommentHandler) TestWebhook(c *gin.Context) {
	result, ok := utils.SendWebhookTest()
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Webhook URL is not configured"})
		return
	}
	if result.Status == utils.WebhookStatusSent {
		c.JSON(http.StatusOK, gin.H{
			"code":    200,
			"message": "Webhook test sent successfully",
			"data":    result,
		})
		return
	}
	c.JSON(http.StatusBadRequest, gin.H{
		"code":    400,
		"message": "Webhook test failed",
		"data":    result,
	})
}

// ListWebhookLogs GET /admin/webhook/logs
func (h *CommentHandler) ListWebhookLogs(c *gin.Context) {
	page, err := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err != nil || page < 1 {
		page = 1
	}
	pageSize, err := strconv.Atoi(c.DefaultQuery("pageSize", "20"))
	if err != nil || pageSize < 1 {
		pageSize = 20
	} else if pageSize > 100 {
		pageSize = 100
	}

	status := strings.ToLower(strings.TrimSpace(c.DefaultQuery("status", "all")))
	if status != "sent" && status != "failed" {
		status = "all"
	}
	event := strings.ToLower(strings.TrimSpace(c.DefaultQuery("event", "all")))
	if event != "all" && !utils.WebhookLogEventAllowed(event) {
		event = "all"
	}
	search := strings.ToLower(strings.TrimSpace(c.DefaultQuery("search", "")))

	now := nowMillis()
	since, _ := utils.WebhookLogCutoff(now)
	result, err := h.Repo.ListWebhookLogs(c.Request.Context(), model.WebhookLogQuery{
		Status: status,
		Event:  event,
		Search: search,
		Since:  since,
		Offset: (page - 1) * pageSize,
		Limit:  pageSize,
	})
	if err != nil {
		log.Printf("[ERROR] 查询 Webhook 日志失败: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to fetch webhook logs"})
		return
	}

	list := result.List
	if list == nil {
		list = []model.WebhookLog{}
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Webhook logs fetched",
		"data": gin.H{
			"list":          list,
			"total":         result.Total,
			"page":          page,
			"pageSize":      pageSize,
			"retentionDays": utils.WebhookLogRetentionDaysFromSettings(),
		},
	})
}
