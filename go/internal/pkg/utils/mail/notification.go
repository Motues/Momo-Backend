package mail

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"time"

	"momo-backend-go/internal/pkg/utils/settings"
)

const (
	EmailNotifyNewCommentKey = "email_notify_new_comment"
	EmailNotifyReplyKey      = "email_notify_reply"
	WebhookURLKey            = "webhook_url"
	WebhookTypeKey           = "webhook_type"
	WebhookEventsKey         = "webhook_events"
)

var NotificationSettings = []string{
	EmailNotifyNewCommentKey,
	EmailNotifyReplyKey,
	WebhookURLKey,
	WebhookTypeKey,
	WebhookEventsKey,
}

var webhookEventValues = []string{"new_comment", "pending_comment", "verify_failed", "mail_failed"}
var webhookTypeValues = []string{"auto", "feishu", "dingtalk", "discord", "telegram"}

func containsString(list []string, value string) bool {
	for _, item := range list {
		if item == value {
			return true
		}
	}
	return false
}

func ValidateNotificationSettings(body map[string]string) string {
	for _, key := range []string{EmailNotifyNewCommentKey, EmailNotifyReplyKey} {
		if raw, ok := body[key]; ok {
			value := strings.ToLower(strings.TrimSpace(raw))
			if value != "" && value != "true" && value != "false" {
				return key + " 只能是 true 或 false"
			}
		}
	}
	if raw, ok := body[WebhookURLKey]; ok {
		value := strings.TrimSpace(raw)
		if value != "" {
			if len([]rune(value)) > 500 {
				return "webhook_url 不能超过 500 个字符"
			}
			for _, r := range value {
				if r < 0x20 || r == 0x7f {
					return "webhook_url 不能包含控制字符"
				}
			}
			u, err := url.Parse(value)
			if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
				return "webhook_url 只允许 http/https 地址"
			}
		}
	}
	if raw, ok := body[WebhookTypeKey]; ok {
		value := strings.ToLower(strings.TrimSpace(raw))
		if value != "" && !containsString(webhookTypeValues, value) {
			return "webhook_type 只能是 auto / feishu / dingtalk / discord / telegram"
		}
	}
	if raw, ok := body[WebhookEventsKey]; ok {
		for _, token := range strings.Split(raw, ",") {
			text := strings.ToLower(strings.TrimSpace(token))
			if text != "" && !containsString(webhookEventValues, text) {
				return "webhook_events 只能包含 new_comment / pending_comment / verify_failed / mail_failed"
			}
		}
	}
	return ""
}

func NormalizeNotificationSetting(key, raw string) (string, bool) {
	switch key {
	case EmailNotifyNewCommentKey, EmailNotifyReplyKey:
		return strings.ToLower(strings.TrimSpace(raw)), true
	case WebhookURLKey:
		return strings.TrimSpace(raw), true
	case WebhookTypeKey:
		value := strings.ToLower(strings.TrimSpace(raw))
		if value == "" {
			value = "auto"
		}
		return value, true
	case WebhookEventsKey:
		seen := map[string]bool{}
		for _, token := range strings.Split(raw, ",") {
			text := strings.ToLower(strings.TrimSpace(token))
			if text != "" {
				seen[text] = true
			}
		}
		ordered := make([]string, 0, len(webhookEventValues))
		for _, event := range webhookEventValues {
			if seen[event] {
				ordered = append(ordered, event)
			}
		}
		return strings.Join(ordered, ","), true
	default:
		return "", false
	}
}

// IsEmailEventEnabled 读取事件级邮件通知开关（fail-open：只有明确 false 才关闭）
func IsEmailEventEnabled(key string) bool {
	return strings.ToLower(strings.TrimSpace(settings.GetSetting(key))) != "false"
}

func resolveWebhookType(configured, target string) string {
	if configured != "" && configured != "auto" {
		return configured
	}
	lower := strings.ToLower(target)
	switch {
	case strings.Contains(lower, "feishu"), strings.Contains(lower, "larksuite"):
		return "feishu"
	case strings.Contains(lower, "dingtalk"):
		return "dingtalk"
	case strings.Contains(lower, "discord"):
		return "discord"
	case strings.Contains(lower, "telegram"):
		return "telegram"
	default:
		return "generic"
	}
}

func BuildWebhookPayload(kind, event, message, target string) map[string]interface{} {
	resolved := resolveWebhookType(kind, target)
	switch resolved {
	case "feishu":
		return map[string]interface{}{"msg_type": "text", "content": map[string]string{"text": message}}
	case "dingtalk":
		return map[string]interface{}{"msgtype": "text", "text": map[string]string{"content": message}}
	case "discord":
		if len([]rune(message)) > 1900 {
			message = string([]rune(message)[:1900])
		}
		return map[string]interface{}{"content": message}
	case "telegram":
		chatID := ""
		if u, err := url.Parse(target); err == nil {
			chatID = u.Query().Get("chat_id")
		}
		if len([]rune(message)) > 4000 {
			message = string([]rune(message)[:4000])
		}
		return map[string]interface{}{"chat_id": chatID, "text": message}
	default:
		return map[string]interface{}{"event": event, "message": message}
	}
}

// SendWebhookEvent 推送 Webhook 事件；所有错误只记日志，不影响业务请求。
func SendWebhookEvent(event, title, message string) {
	target := strings.TrimSpace(settings.GetSetting(WebhookURLKey))
	if target == "" {
		return
	}
	eventsRaw := settings.GetSetting(WebhookEventsKey)
	if strings.TrimSpace(eventsRaw) == "" {
		eventsRaw = strings.Join(webhookEventValues, ",")
	}
	allowed := false
	for _, token := range strings.Split(eventsRaw, ",") {
		if strings.ToLower(strings.TrimSpace(token)) == event {
			allowed = true
			break
		}
	}
	if !allowed {
		return
	}
	kind := settings.GetSetting(WebhookTypeKey)
	if strings.TrimSpace(kind) == "" {
		kind = "auto"
	}
	body := BuildWebhookPayload(kind, event, "[Momo] "+title+"\n"+message, target)
	raw, err := json.Marshal(body)
	if err != nil {
		return
	}
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Post(target, "application/json", bytes.NewReader(raw))
	if err != nil {
		return
	}
	defer resp.Body.Close()
}
