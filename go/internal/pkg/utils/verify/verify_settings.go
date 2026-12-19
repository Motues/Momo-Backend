package verify

import (
	"momo-backend-go/internal/pkg/utils/comment"
	"momo-backend-go/internal/pkg/utils/settings"
	"net/url"
	"strings"
)

// API 地址（verify_base_url）与邮箱验证开关（email_verify_enabled）的写入口径。
//
// 与 Node / Worker 三端逐条一致（唯一事实来源：doc/api/admin-settings.md）：
//   - 空串允许（表示未配置）；
//   - 非空必须是 http(s):// 开头的绝对地址，不能带 query / hash / 用户名密码；
//   - 写入时去首尾空格与末尾 /。
//
// 依赖关系：
//   - email_verify_enabled = "true" 需要 API 地址非空；
//   - link_sync_enabled = "true" 需要 API 地址非空；
//   - link_dormant_notice_enabled = "true" 需要 API 地址非空。
//
// 后两者不再依赖 email_verify_enabled（见 doc/link_security.md）。
const (
	VerifyBaseURLKey       = "verify_base_url"
	EmailVerifyEnabledKey  = "email_verify_enabled"
	MaxVerifyBaseURLLength = 500

	// 可选第三方人机验证（Turnstile / hCaptcha）设置键
	VerifyProviderKey  = "comment_verify_provider"
	VerifyEnabledKey   = "comment_verify_enabled"
	TurnstileSiteKey   = "comment_verify_turnstile_site_key"
	TurnstileSecretKey = "comment_verify_turnstile_secret_key"
	HCaptchaSiteKey    = "comment_verify_hcaptcha_site_key"
	HCaptchaSecretKey  = "comment_verify_hcaptcha_secret_key"
	CapInstanceURLKey  = "comment_verify_cap_instance_url"
	CapSiteKey         = "comment_verify_cap_site_key"
	CapSecretKey       = "comment_verify_cap_secret_key"
	CapWidgetURLKey    = "comment_verify_cap_widget_url"
)

// VerifyProviderSettingKeys 涉及第三方验证 provider 及其依赖链的设置键。
var VerifyProviderSettingKeys = []string{
	VerifyEnabledKey,
	VerifyProviderKey,
	CapInstanceURLKey,
	CapWidgetURLKey,
	TurnstileSiteKey,
	TurnstileSecretKey,
	HCaptchaSiteKey,
	HCaptchaSecretKey,
	CapSiteKey,
	CapSecretKey,
}

// 三端逐字一致的错误文案
const (
	VerifyBaseURLError             = "verify_base_url 必须是 http(s) 开头的完整地址"
	VerifyBaseURLTooLongError      = "verify_base_url 不能超过 500 个字符"
	EmailVerifyEnabledError        = "email_verify_enabled 只能是 true 或 false"
	EmailVerifyNeedsBaseURLError   = "邮箱验证开启时必须填写 API 地址"
	LinkSyncNeedsBaseURLError      = "历史链接同步开启时必须填写 API 地址"
	DormantNoticeNeedsBaseURLError = "休眠提醒邮件开启时必须填写 API 地址"
	VerifyProviderError            = "comment_verify_provider 只能是 pow、turnstile、hcaptcha 或 cap"
	TurnstileNeedsKeysError        = "Turnstile 验证开启时必须填写 Site Key 和 Secret Key"
	HCaptchaNeedsKeysError         = "hCaptcha 验证开启时必须填写 Site Key 和 Secret Key"
	CapNeedsConfigError            = "Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key"
	CapInstanceURLError            = "comment_verify_cap_instance_url 必须是 http(s) 开头的完整地址"
	CapInstanceURLTooLongError     = "comment_verify_cap_instance_url 不能超过 500 个字符"
	CapWidgetURLError              = "comment_verify_cap_widget_url 必须是 http(s) 开头的完整地址"
	CapWidgetURLTooLongError       = "comment_verify_cap_widget_url 不能超过 500 个字符"
)

// NormalizeVerifyBaseURL 写入前的归一化：去首尾空格、去末尾 /；空串保持空串。
func NormalizeVerifyBaseURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	return strings.TrimRight(trimmed, "/")
}

// ValidateVerifyBaseURL 写入校验：空串允许；否则必须是合法的 http(s) 绝对地址。
// 通过校验返回空串，否则返回错误信息。
func ValidateVerifyBaseURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if len(trimmed) > MaxVerifyBaseURLLength {
		return VerifyBaseURLTooLongError
	}
	lower := strings.ToLower(trimmed)
	if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		return VerifyBaseURLError
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" {
		return VerifyBaseURLError
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return VerifyBaseURLError
	}
	if parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return VerifyBaseURLError
	}
	return ""
}

func validateHTTPURL(raw, invalidMessage, tooLongMessage string, allowQuery bool) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if len(trimmed) > MaxVerifyBaseURLLength {
		return tooLongMessage
	}
	lower := strings.ToLower(trimmed)
	if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		return invalidMessage
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" {
		return invalidMessage
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return invalidMessage
	}
	if parsed.User != nil || parsed.Fragment != "" || (!allowQuery && parsed.RawQuery != "") {
		return invalidMessage
	}
	return ""
}

// ValidateCapInstanceURL Cap 实例根地址（不含 site key）校验：空串允许，非空须为 http(s) 绝对地址。
func ValidateCapInstanceURL(raw string) string {
	return validateHTTPURL(raw, CapInstanceURLError, CapInstanceURLTooLongError, false)
}

// ValidateCapWidgetURL Cap 验证组件脚本地址校验：可选，非空须为 http(s) 绝对地址。
func ValidateCapWidgetURL(raw string) string {
	return validateHTTPURL(raw, CapWidgetURLError, CapWidgetURLTooLongError, true)
}

// NormalizeEmailVerifyEnabled 开关归一化：只保留 true / false，其余（含空串）按空串处理。
func NormalizeEmailVerifyEnabled(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "true":
		return "true"
	case "false":
		return "false"
	default:
		return ""
	}
}

// ValidateEmailVerifyEnabled 开关写入校验：只接受 "" / "true" / "false"（忽略大小写与两侧空格）。
func ValidateEmailVerifyEnabled(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "true", "false":
		return ""
	default:
		return EmailVerifyEnabledError
	}
}

// ValidateApiURLDependents 交叉校验：请求体优先、否则回落到库中现值，判断
// 「开启某个依赖 API 地址的功能时，API 地址是否为空」。
func ValidateApiURLDependents(body map[string]string) string {
	effective := func(key string) string {
		if value, ok := body[key]; ok {
			return value
		}
		return settings.GetSetting(key)
	}

	if NormalizeVerifyBaseURL(effective(VerifyBaseURLKey)) != "" {
		return ""
	}
	if NormalizeEmailVerifyEnabled(effective(EmailVerifyEnabledKey)) == "true" {
		return EmailVerifyNeedsBaseURLError
	}
	if comment.ResolveLinkSecurityEnabled(effective(comment.LinkSyncEnabledKey)) {
		return LinkSyncNeedsBaseURLError
	}
	if comment.ResolveLinkSecurityEnabled(effective(comment.LinkDormantNoticeEnabledKey)) {
		return DormantNoticeNeedsBaseURLError
	}
	return ""
}

// HasApiURLDependencyKey 请求体是否涉及 API 地址依赖链（用于避免无意义的交叉校验）。
func HasApiURLDependencyKey(body map[string]string) bool {
	for _, key := range []string{
		VerifyBaseURLKey,
		EmailVerifyEnabledKey,
		comment.LinkSyncEnabledKey,
		comment.LinkDormantNoticeEnabledKey,
	} {
		if _, ok := body[key]; ok {
			return true
		}
	}
	return false
}

// NormalizeVerifyProvider provider 归一化：空串或未知值按 pow（读取路径的 fail-safe 默认）。
func NormalizeVerifyProvider(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "turnstile":
		return "turnstile"
	case "hcaptcha":
		return "hcaptcha"
	case "cap":
		return "cap"
	default:
		return "pow"
	}
}

// ValidateVerifyProvider provider 写入校验：接受空串（归一为 pow）、pow、turnstile、hcaptcha、cap。
func ValidateVerifyProvider(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "pow", "turnstile", "hcaptcha", "cap":
		return ""
	default:
		return VerifyProviderError
	}
}

// NormalizeVerifyProviderKey site key / secret key 写入归一化：仅去两侧空白。
func NormalizeVerifyProviderKey(raw string) string {
	return strings.TrimSpace(raw)
}

// HasVerifyProviderDependencyKey 请求体是否涉及第三方验证设置及其依赖链。
func HasVerifyProviderDependencyKey(body map[string]string) bool {
	for _, key := range VerifyProviderSettingKeys {
		if _, ok := body[key]; ok {
			return true
		}
	}
	return false
}

// ValidateVerifyProviderDependents 交叉校验：生效的 comment_verify_enabled == "true" 且
// provider 为 turnstile / hcaptcha 时，对应站点的 site key 与 secret key 均不得为空。
//
// 请求体优先、否则回落到库中现值；secret 在请求体里为空串表示「不修改」，
// 因此有效 secret 必须回落到库中已有值。
func ValidateVerifyProviderDependents(body map[string]string) string {
	effective := func(key string) string {
		if value, ok := body[key]; ok {
			return strings.TrimSpace(value)
		}
		return strings.TrimSpace(settings.GetSetting(key))
	}
	effectiveSecret := func(key string) string {
		if value, ok := body[key]; ok {
			if trimmed := strings.TrimSpace(value); trimmed != "" {
				return trimmed
			}
		}
		return strings.TrimSpace(settings.GetSetting(key))
	}

	if strings.ToLower(effective(VerifyEnabledKey)) != "true" {
		return ""
	}

	provider := NormalizeVerifyProvider(effective(VerifyProviderKey))
	if provider == "turnstile" {
		if effective(TurnstileSiteKey) == "" || effectiveSecret(TurnstileSecretKey) == "" {
			return TurnstileNeedsKeysError
		}
	} else if provider == "hcaptcha" {
		if effective(HCaptchaSiteKey) == "" || effectiveSecret(HCaptchaSecretKey) == "" {
			return HCaptchaNeedsKeysError
		}
	} else if provider == "cap" {
		if NormalizeVerifyBaseURL(effective(CapInstanceURLKey)) == "" || effective(CapSiteKey) == "" || effectiveSecret(CapSecretKey) == "" {
			return CapNeedsConfigError
		}
	}
	return ""
}
