package comment

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"strings"

	"momo-backend-go/internal/pkg/utils/settings"
)

const (
	ReplyNotifyOptOutKey      = "reply_notify_opt_out"
	ReplyUnsubscribeSecretKey = "reply_unsubscribe_secret"
)

func normalizeReplyEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func getReplyNotifyOptOutList() []string {
	raw := settings.GetSetting(ReplyNotifyOptOutKey)
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	var parsed []string
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return nil
	}
	seen := map[string]bool{}
	result := make([]string, 0, len(parsed))
	for _, item := range parsed {
		normalized := normalizeReplyEmail(item)
		if normalized == "" || seen[normalized] {
			continue
		}
		seen[normalized] = true
		result = append(result, normalized)
	}
	return result
}

// IsReplyNotifyOptedOut 判断邮箱是否已退订回复通知。
func IsReplyNotifyOptedOut(email string) bool {
	normalized := normalizeReplyEmail(email)
	if normalized == "" {
		return false
	}
	for _, item := range getReplyNotifyOptOutList() {
		if item == normalized {
			return true
		}
	}
	return false
}

// SetReplyNotifyOptOut 写入/移除邮箱的回复通知退订状态。
func SetReplyNotifyOptOut(email string, optOut bool) error {
	normalized := normalizeReplyEmail(email)
	if normalized == "" {
		return nil
	}
	list := getReplyNotifyOptOutList()
	set := map[string]bool{}
	for _, item := range list {
		set[item] = true
	}
	if optOut {
		set[normalized] = true
	} else {
		delete(set, normalized)
	}
	values := make([]string, 0, len(set))
	for item := range set {
		values = append(values, item)
	}
	// 简单排序，保证三端写入结果稳定
	for i := 0; i < len(values); i++ {
		for j := i + 1; j < len(values); j++ {
			if values[j] < values[i] {
				values[i], values[j] = values[j], values[i]
			}
		}
	}
	raw, err := json.Marshal(values)
	if err != nil {
		return err
	}
	return settings.SetSetting(ReplyNotifyOptOutKey, string(raw))
}

func getReplyUnsubscribeSecret() (string, error) {
	if existing := settings.GetSetting(ReplyUnsubscribeSecretKey); existing != "" {
		return existing, nil
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	created := hex.EncodeToString(buf)
	if err := settings.SetSetting(ReplyUnsubscribeSecretKey, created); err != nil {
		return "", err
	}
	return created, nil
}

func signReplyUnsubscribe(secret, normalizedEmail string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(normalizedEmail))
	return hex.EncodeToString(mac.Sum(nil))
}

// CreateReplyUnsubscribeToken 生成回复通知退订 token。
func CreateReplyUnsubscribeToken(email string) (string, error) {
	normalized := normalizeReplyEmail(email)
	secret, err := getReplyUnsubscribeSecret()
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString([]byte(normalized))
	return encoded + "." + signReplyUnsubscribe(secret, normalized), nil
}

// VerifyReplyUnsubscribeToken 校验退订 token 并返回归一化邮箱。
func VerifyReplyUnsubscribeToken(token string) (string, bool) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return "", false
	}
	decoded, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", false
	}
	email := normalizeReplyEmail(string(decoded))
	if email == "" {
		return "", false
	}
	secret, err := getReplyUnsubscribeSecret()
	if err != nil {
		return "", false
	}
	expected := signReplyUnsubscribe(secret, email)
	if !hmac.Equal([]byte(expected), []byte(parts[1])) {
		return "", false
	}
	return email, true
}

// BuildReplyUnsubscribeURL 生成回复通知退订链接。
func BuildReplyUnsubscribeURL(baseURL, email string) (string, error) {
	token, err := CreateReplyUnsubscribeToken(email)
	if err != nil {
		return "", err
	}
	return strings.TrimRight(baseURL, "/") + "/api/comments/unsubscribe?token=" + token, nil
}
