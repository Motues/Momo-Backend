package mail

import (
	"encoding/json"
	"fmt"
	"time"

	"momo-backend-go/internal/pkg/utils/settings"
)

const (
	MailRetryQueueKey    = "mail_retry_queue"
	mailRetryMaxAttempts = 3
	mailRetryBaseDelayMs = int64(5 * 60 * 1000)
)

type queuedMail struct {
	Type     string `json:"type"`
	To       string `json:"to"`
	Subject  string `json:"subject"`
	HTML     string `json:"html"`
	Attempts int    `json:"attempts"`
	NextAt   int64  `json:"nextAt"`
}

func readMailRetryQueue() []queuedMail {
	raw := settings.GetSetting(MailRetryQueueKey)
	if raw == "" {
		return nil
	}
	var queue []queuedMail
	if err := json.Unmarshal([]byte(raw), &queue); err != nil {
		return nil
	}
	return queue
}

func writeMailRetryQueue(queue []queuedMail) {
	if len(queue) > 20 {
		queue = queue[len(queue)-20:]
	}
	raw, err := json.Marshal(queue)
	if err != nil {
		return
	}
	_ = settings.SetSetting(MailRetryQueueKey, string(raw))
}

func enqueueFailedMail(mailType, to, subject, htmlContent string) {
	queue := readMailRetryQueue()
	queue = append(queue, queuedMail{
		Type:     mailType,
		To:       to,
		Subject:  subject,
		HTML:     htmlContent,
		Attempts: 1,
		NextAt:   time.Now().UnixMilli() + mailRetryBaseDelayMs,
	})
	writeMailRetryQueue(queue)
}

// ProcessMailRetryQueue 重试失败邮件队列（最多 3 次，指数退避；由邮件列表等入口惰性触发）。
func ProcessMailRetryQueue() {
	queue := readMailRetryQueue()
	if len(queue) == 0 {
		return
	}
	service := GetService()
	if service == nil || !service.IsAvailable() {
		return
	}
	now := time.Now().UnixMilli()
	remaining := make([]queuedMail, 0, len(queue))
	for _, item := range queue {
		if item.Attempts >= mailRetryMaxAttempts {
			go SendWebhookEvent("mail_retry_exhausted", "邮件重试次数已用尽",
				fmt.Sprintf("类型：%s\n收件人：%s\n主题：%s\n原因：达到最大重试次数", item.Type, item.To, item.Subject))
			continue
		}
		if now < item.NextAt {
			remaining = append(remaining, item)
			continue
		}
		err := service.sendRawInternal(item.Type, item.To, item.Subject, item.HTML, false)
		if err != nil {
			attempts := item.Attempts + 1
			if attempts < mailRetryMaxAttempts {
				item.Attempts = attempts
				item.NextAt = now + mailRetryBaseDelayMs*int64(1<<(attempts-1))
				remaining = append(remaining, item)
			} else {
				go SendWebhookEvent("mail_retry_exhausted", "邮件重试次数已用尽",
					fmt.Sprintf("类型：%s\n收件人：%s\n主题：%s\n错误：%s", item.Type, item.To, item.Subject, err.Error()))
			}
		}
	}
	writeMailRetryQueue(remaining)
}
