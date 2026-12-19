package verify

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"momo-backend-go/internal/pkg/utils/security"
	"momo-backend-go/internal/pkg/utils/settings"
)

// 第三方人机验证（Turnstile / hCaptcha）服务端站点校验。

const (
	TurnstileSiteverifyURL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
	HCaptchaSiteverifyURL  = "https://api.hcaptcha.com/siteverify"
	TurnstileAction        = "momo_comment"
	DefaultCapWidgetURL    = "https://cdn.jsdelivr.net/npm/cap-widget@0.1.69"
	providerTimeout        = 5 * time.Second
)

// ProviderConfig 当前生效的人机验证 provider 与第三方配置（secret 只在服务端使用）。
type ProviderConfig struct {
	Provider    string
	SiteKey     string
	SecretKey   string
	Ready       bool
	InstanceURL string
	WidgetURL   string
}

// CapAPIEndpoint 拼接 Cap 站点 API 端点：<实例>/<site-key>/ 。
func CapAPIEndpoint(instanceURL, siteKey string) string {
	base := strings.TrimRight(strings.TrimSpace(instanceURL), "/")
	if base == "" {
		return ""
	}
	return base + "/" + url.PathEscape(strings.TrimSpace(siteKey)) + "/"
}

// GetProviderConfig 读取当前生效的人机验证 provider 与第三方配置。
func GetProviderConfig() ProviderConfig {
	provider := NormalizeVerifyProvider(settings.GetSetting(VerifyProviderKey))
	switch provider {
	case "turnstile":
		siteKey := strings.TrimSpace(settings.GetSetting(TurnstileSiteKey))
		secretKey := strings.TrimSpace(settings.GetSetting(TurnstileSecretKey))
		return ProviderConfig{Provider: provider, SiteKey: siteKey, SecretKey: secretKey, Ready: siteKey != "" && secretKey != ""}
	case "hcaptcha":
		siteKey := strings.TrimSpace(settings.GetSetting(HCaptchaSiteKey))
		secretKey := strings.TrimSpace(settings.GetSetting(HCaptchaSecretKey))
		return ProviderConfig{Provider: provider, SiteKey: siteKey, SecretKey: secretKey, Ready: siteKey != "" && secretKey != ""}
	case "cap":
		instanceURL := NormalizeVerifyBaseURL(settings.GetSetting(CapInstanceURLKey))
		siteKey := strings.TrimSpace(settings.GetSetting(CapSiteKey))
		secretKey := strings.TrimSpace(settings.GetSetting(CapSecretKey))
		widgetURL := strings.TrimSpace(settings.GetSetting(CapWidgetURLKey))
		return ProviderConfig{
			Provider:    provider,
			SiteKey:     siteKey,
			SecretKey:   secretKey,
			Ready:       instanceURL != "" && siteKey != "" && secretKey != "",
			InstanceURL: instanceURL,
			WidgetURL:   widgetURL,
		}
	default:
		return ProviderConfig{Provider: "pow", Ready: true}
	}
}

// GetExpectedProviderHost 按现有 Origin → Referer → post_url 口径取期望来源主机（小写、忽略端口）。
func GetExpectedProviderHost(origin, referer, postURL string) string {
	parsed := security.PickBoundOrigin(security.RequestSourceInput{
		Origin:  origin,
		Referer: referer,
		PostURL: postURL,
	})
	if parsed == nil {
		return ""
	}
	return parsed.Host
}

// ProviderHTTPHook 可注入的 HTTP 调用（测试离线用）。
type ProviderHTTPHook func(req *http.Request) (*http.Response, error)

func defaultProviderHTTPDo(req *http.Request) (*http.Response, error) {
	client := &http.Client{Timeout: providerTimeout}
	return client.Do(req)
}

var providerHTTPHook ProviderHTTPHook = defaultProviderHTTPDo

// SetVerifyProviderHTTPHookForTest 注入/恢复第三方 siteverify 的 HTTP 调用。
func SetVerifyProviderHTTPHookForTest(fn ProviderHTTPHook) {
	if fn == nil {
		providerHTTPHook = defaultProviderHTTPDo
		return
	}
	providerHTTPHook = fn
}

// VerifyProviderToken 调用 Turnstile / hCaptcha / Cap 的 siteverify；异常 fail-closed 为 provider unavailable。
// 返回 ok 与失败 reason（成功时 reason 为空串）。
func VerifyProviderToken(provider, token, siteKey, secretKey, capInstanceURL, remoteIP, expectedHost string) (bool, string) {
	isTurnstile := provider == "turnstile"
	isCap := provider == "cap"
	endpoint := HCaptchaSiteverifyURL
	if isCap {
		endpoint = CapAPIEndpoint(capInstanceURL, siteKey) + "siteverify"
	} else if isTurnstile {
		endpoint = TurnstileSiteverifyURL
	}

	var body string
	contentType := "application/x-www-form-urlencoded"
	if isCap {
		payload, err := json.Marshal(map[string]string{"secret": secretKey, "response": token})
		if err != nil {
			return false, "provider unavailable"
		}
		body = string(payload)
		contentType = "application/json"
	} else {
		form := url.Values{}
		form.Set("secret", secretKey)
		form.Set("response", token)
		if remoteIP != "" {
			form.Set("remoteip", remoteIP)
		}
		if isTurnstile {
			form.Set("action", TurnstileAction)
		} else {
			form.Set("sitekey", siteKey)
		}
		body = form.Encode()
	}

	req, err := http.NewRequest(http.MethodPost, endpoint, strings.NewReader(body))
	if err != nil {
		return false, "provider unavailable"
	}
	req.Header.Set("Content-Type", contentType)

	resp, err := providerHTTPHook(req)
	if err != nil || resp == nil {
		return false, "provider unavailable"
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return false, "provider unavailable"
	}
	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	if err != nil {
		return false, "provider unavailable"
	}
	var payload map[string]any
	if err := json.Unmarshal(respBody, &payload); err != nil || payload == nil {
		return false, "provider unavailable"
	}
	success, ok := payload["success"].(bool)
	if !ok || !success {
		return false, "provider verification failed"
	}
	if isTurnstile {
		if action, ok := payload["action"].(string); ok && action != "" && action != TurnstileAction {
			return false, "provider verification failed"
		}
	}
	if !isCap {
		if hostname, ok := payload["hostname"].(string); ok {
			hostname = strings.TrimSpace(hostname)
			if hostname != "" && expectedHost != "" && !strings.EqualFold(hostname, strings.TrimSpace(expectedHost)) {
				return false, "provider hostname mismatch"
			}
		}
	}
	return true, ""
}
