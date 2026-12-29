package security

import "time"

// 邮件令牌 / 链接确认类公开端点的固定限流（三端一致）：
// 同一 IP 每 60 秒最多 30 次，所有令牌端点共享同一个桶。
const (
	PublicTokenRateLimit  = 30
	PublicTokenRateWindow = 60 * time.Second
)

// AllowPublicTokenRequest 检查共享令牌限流桶是否放行本次请求。
func AllowPublicTokenRequest(ip string) bool {
	return AllowRequest("public-token:"+ip, PublicTokenRateLimit, PublicTokenRateWindow)
}
