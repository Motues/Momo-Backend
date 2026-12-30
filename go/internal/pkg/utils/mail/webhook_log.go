package mail

import (
	"log"
	"momo-backend-go/internal/pkg/utils/comment"
	"momo-backend-go/internal/pkg/utils/core"
	"momo-backend-go/internal/pkg/utils/settings"
	"strconv"
	"strings"
	"time"
)

/*
Webhook 投递日志（WebhookLog）。

写入点在 SendWebhookEvent / SendWebhookTest（真正尝试推送时），上层业务只调用
SendWebhookEvent；不保存 webhook URL 与消息正文（URL 可能携带密钥），
只记录事件、解析后的类型、状态、HTTP 状态码、耗时与错误。
保留天数由设置项 webhook_log_retention_days 决定（默认 30 天，0 = 永久保留），
每次写入顺手清理超窗口的行，列表接口也只返回窗口内的行。
*/

const (
	// WebhookLogRetentionKey Webhook 投递日志保留天数的设置键
	WebhookLogRetentionKey = "webhook_log_retention_days"
	// WebhookLogRetentionDays 默认保留天数
	WebhookLogRetentionDays = 30
	// MaxWebhookLogRetentionDays 保留天数上限
	MaxWebhookLogRetentionDays = 3650

	// WebhookStatusSent 推送成功（HTTP 2xx）
	WebhookStatusSent = "sent"
	// WebhookStatusFailed 推送失败（非 2xx / 网络错误 / 超时）
	WebhookStatusFailed = "failed"

	webhookLogMaxErrorLen = 500
)

const webhookLogRetentionMessage = "webhook_log_retention_days 必须是 0-3650 之间的整数"

// ResolveWebhookLogRetentionDays 读取路径的保守归一化：
// 未配置 / 非整数 → 30；0 或负数 → 永久保留；超过上限 → 3650。
func ResolveWebhookLogRetentionDays(stored string) int {
	text := strings.TrimSpace(stored)
	if text == "" {
		return WebhookLogRetentionDays
	}
	negative := strings.HasPrefix(text, "-")
	if negative {
		text = strings.TrimPrefix(text, "-")
	}
	days, ok := core.ParseDecimalDays(text)
	if !ok {
		return WebhookLogRetentionDays
	}
	if negative || days <= 0 {
		return 0
	}
	if days > MaxWebhookLogRetentionDays {
		return MaxWebhookLogRetentionDays
	}
	return days
}

// ValidateWebhookLogRetentionDays 写入路径校验：0–3650 的十进制整数。
func ValidateWebhookLogRetentionDays(raw string) (string, string) {
	days, ok := core.ParseDecimalDays(strings.TrimSpace(raw))
	if !ok || days > MaxWebhookLogRetentionDays {
		return "", webhookLogRetentionMessage
	}
	return strconv.Itoa(days), ""
}

// WebhookLogRetentionDaysFromSettings 读取当前生效的保留天数（0 = 永久保留）。
func WebhookLogRetentionDaysFromSettings() int {
	return ResolveWebhookLogRetentionDays(settings.GetSetting(WebhookLogRetentionKey))
}

// WebhookLogCutoff 返回保留窗口的起点（ISO 8601 UTC）与是否启用窗口。
func WebhookLogCutoff(nowMs int64) (string, bool) {
	days := WebhookLogRetentionDaysFromSettings()
	if days <= 0 {
		return "", false
	}
	return comment.FormatTrustTime(nowMs - int64(days)*comment.DayMillis), true
}

// RecordWebhookLog 记一行 Webhook 投递日志并顺手清理过期行；失败只写服务端日志。
func RecordWebhookLog(event, kind, status string, statusCode *int, durationMs int64, errMsg string) {
	if settings.SettingsDB() == nil {
		return
	}
	nowMs := time.Now().UnixMilli()
	createdAt := comment.FormatTrustTime(nowMs)
	if durationMs < 0 {
		durationMs = 0
	}
	var errorValue interface{}
	if status == WebhookStatusFailed {
		errorValue = truncateWebhookError(errMsg)
	}
	var statusCodeValue interface{}
	if statusCode != nil {
		statusCodeValue = *statusCode
	}
	if _, err := settings.SettingsDB().Exec(
		`INSERT INTO WebhookLog (event, type, status, status_code, duration_ms, error, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		event, kind, status, statusCodeValue, durationMs, errorValue, createdAt,
	); err != nil {
		log.Printf("[WARN] 写入 Webhook 日志失败（不影响推送）: %v", err)
		return
	}
	if cutoff, ok := WebhookLogCutoff(nowMs); ok {
		if _, err := settings.SettingsDB().Exec(
			`DELETE FROM WebhookLog WHERE created_at < ?`, cutoff,
		); err != nil {
			log.Printf("[WARN] 清理过期 Webhook 日志失败: %v", err)
		}
	}
}

func truncateWebhookError(errMsg string) string {
	errMsg = strings.TrimSpace(errMsg)
	if len(errMsg) <= webhookLogMaxErrorLen {
		return errMsg
	}
	return errMsg[:webhookLogMaxErrorLen]
}
