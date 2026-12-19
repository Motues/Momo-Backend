package http

import (
	"encoding/json"
	"fmt"
	"io"
	stdhttp "net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"momo-backend-go/internal/pkg/utils"
)

const (
	providerSiteKey   = "0x4AAAAAAA_test_site"
	providerSecretKey = "turnstile-test-secret"
	hcSiteKey         = "10000000-ffff-ffff-ffff-000000000001"
	hcSecretKey       = "hcaptcha-test-secret"
	capInstanceURL    = "https://cap.example.com"
	capSiteKey        = "cap-site-key"
	capSecretKey      = "cap-test-secret"
)

type providerCall struct {
	URL         string
	Form        url.Values
	Body        string
	ContentType string
}

func mockProviderHTTP(t *testing.T, status int, body string) *[]providerCall {
	t.Helper()
	calls := &[]providerCall{}
	utils.SetVerifyProviderHTTPHookForTest(func(req *stdhttp.Request) (*stdhttp.Response, error) {
		raw, _ := io.ReadAll(req.Body)
		form, _ := url.ParseQuery(string(raw))
		*calls = append(*calls, providerCall{URL: req.URL.String(), Form: form, Body: string(raw), ContentType: req.Header.Get("Content-Type")})
		return &stdhttp.Response{
			StatusCode: status,
			Body:       io.NopCloser(strings.NewReader(body)),
			Header:     make(stdhttp.Header),
		}, nil
	})
	t.Cleanup(func() { utils.SetVerifyProviderHTTPHookForTest(nil) })
	return calls
}

func mockProviderError(t *testing.T) {
	t.Helper()
	utils.SetVerifyProviderHTTPHookForTest(func(req *stdhttp.Request) (*stdhttp.Response, error) {
		return nil, fmt.Errorf("network down")
	})
	t.Cleanup(func() { utils.SetVerifyProviderHTTPHookForTest(nil) })
}

func enableProvider(t *testing.T, provider string) {
	t.Helper()
	setSetting(t, "comment_verify_enabled", "true")
	setSetting(t, "comment_verify_provider", provider)
	switch provider {
	case "turnstile":
		setSetting(t, "comment_verify_turnstile_site_key", providerSiteKey)
		setSetting(t, "comment_verify_turnstile_secret_key", providerSecretKey)
	case "hcaptcha":
		setSetting(t, "comment_verify_hcaptcha_site_key", hcSiteKey)
		setSetting(t, "comment_verify_hcaptcha_secret_key", hcSecretKey)
	case "cap":
		setSetting(t, "comment_verify_cap_instance_url", capInstanceURL)
		setSetting(t, "comment_verify_cap_site_key", capSiteKey)
		setSetting(t, "comment_verify_cap_secret_key", capSecretKey)
	}
}

func challengeProvider(t *testing.T, provider, slug, addr string) (string, map[string]any) {
	t.Helper()
	enableProvider(t, provider)
	w := call(t, "POST", "/api/verify/challenge", fmt.Sprintf(`{"post_slug":%q}`, slug), map[string]string{"Origin": "https://blog.example.com"}, addr)
	requireStatus(t, w, 200)
	payload := decodeJSON(t, w)
	data, ok := payload["data"].(map[string]any)
	if !ok {
		t.Fatalf("challenge data 不是对象: %s", w.Body.String())
	}
	challengeID, _ := data["challenge_id"].(string)
	return challengeID, data
}

func TestVerifyProviderChallenge(t *testing.T) {
	resetState(t)
	addr := nextRemoteAddr()
	challengeID, data := challengeProvider(t, "turnstile", "/posts/provider", addr)
	if data["enabled"] != true || data["version"] != float64(2) {
		t.Errorf("enabled/version 不对: %v", data)
	}
	if data["provider"] != "turnstile" || data["site_key"] != providerSiteKey {
		t.Errorf("provider/site_key 不对: %v", data)
	}
	if data["post_slug"] != "/posts/provider" {
		t.Errorf("post_slug 不对: %v", data)
	}
	if len(challengeID) != 22 {
		t.Errorf("challenge_id 应为 22 位 base64url，实际 %q", challengeID)
	}
	for _, key := range []string{"pow", "prefix", "sig", "instr", "expires_in"} {
		if _, exists := data[key]; exists {
			t.Errorf("第三方模式不应下发 %s: %v", key, data)
		}
	}
	rows := listVerifyRows(t)
	if len(rows) != 1 || rows[0].Event != "challenge" || rows[0].Difficulty.Valid {
		t.Errorf("challenge 记录不对: %+v", rows)
	}
	if rows[0].ChallengeID.String != challengeID {
		t.Errorf("challenge_id 记录不对: %+v", rows[0])
	}

	// hCaptcha 自己的 site_key
	resetState(t)
	_, hcData := challengeProvider(t, "hcaptcha", "/posts/hc", nextRemoteAddr())
	if hcData["provider"] != "hcaptcha" || hcData["site_key"] != hcSiteKey {
		t.Errorf("hCaptcha challenge 不对: %v", hcData)
	}

	// Cap 下发站点端点与组件脚本地址
	setSetting(t, "comment_verify_cap_widget_url", "https://cap.example.com/assets/widget.js")
	_, capData := challengeProvider(t, "cap", "/posts/cap", nextRemoteAddr())
	if capData["provider"] != "cap" || capData["site_key"] != capSiteKey {
		t.Errorf("Cap challenge provider/site_key 不对: %v", capData)
	}
	if capData["cap_api_endpoint"] != capInstanceURL+"/"+capSiteKey+"/" {
		t.Errorf("Cap api endpoint 不对: %v", capData)
	}
	if capData["cap_widget_url"] != "https://cap.example.com/assets/widget.js" {
		t.Errorf("Cap widget url 不对: %v", capData)
	}
	for _, key := range []string{"pow", "prefix", "sig", "instr", "expires_in"} {
		if _, exists := capData[key]; exists {
			t.Errorf("Cap 模式不应下发 %s: %v", key, capData)
		}
	}
}

func TestVerifyProviderChallengePowStillWorks(t *testing.T) {
	resetState(t)
	enableVerify(t, "1000")
	w := callJSON(t, "POST", "/api/verify/challenge", `{"post_slug":"/posts/pow"}`)
	requireStatus(t, w, 200)
	data := decodeJSON(t, w)["data"].(map[string]any)
	if data["provider"] != "pow" {
		t.Errorf("pow 模式 provider 应为 pow: %v", data)
	}
	if _, ok := data["pow"].(map[string]any); !ok {
		t.Errorf("pow 模式应下发 pow: %v", data)
	}
}

func TestVerifyProviderChallengeMissingKeysFailClosed(t *testing.T) {
	resetState(t)
	setSetting(t, "comment_verify_enabled", "true")
	setSetting(t, "comment_verify_provider", "turnstile")
	w := callJSON(t, "POST", "/api/verify/challenge", `{"post_slug":"/posts/misconfigured"}`)
	requireStatus(t, w, 500)
	if decodeJSON(t, w)["message"] != "Internal server error" {
		t.Errorf("错误文案不对: %s", w.Body.String())
	}
}

func TestVerifyProviderSolutionTurnstile(t *testing.T) {
	resetState(t)
	addr := nextRemoteAddr()
	challengeID, _ := challengeProvider(t, "turnstile", "/posts/provider", addr)
	calls := mockProviderHTTP(t, 200, `{"success":true,"hostname":"blog.example.com","action":"momo_comment"}`)

	body := fmt.Sprintf(`{"post_slug":"/posts/provider","post_url":"https://blog.example.com/posts/provider","provider_token":" turnstile-token ","challenge_id":%q,"elapsed_ms":1200,"hp":""}`, challengeID)
	w := call(t, "POST", "/api/verify/solution", body, map[string]string{"Origin": "https://blog.example.com"}, addr)
	requireStatus(t, w, 200)
	var payload verifySolutionPayload
	decodeInto(t, w, &payload)
	if payload.Code != 200 || payload.Message != "Verification passed" || payload.Data.Ticket == "" {
		t.Errorf("solution 响应不对: %s", w.Body.String())
	}
	if len(*calls) != 1 {
		t.Fatalf("应调用 siteverify 一次，实际 %d", len(*calls))
	}
	call0 := (*calls)[0]
	if call0.URL != "https://challenges.cloudflare.com/turnstile/v0/siteverify" {
		t.Errorf("siteverify URL 不对: %s", call0.URL)
	}
	if call0.Form.Get("secret") != providerSecretKey || call0.Form.Get("response") != "turnstile-token" {
		t.Errorf("siteverify 表单不对: %v", call0.Form)
	}
	if call0.Form.Get("action") != "momo_comment" || call0.Form.Get("remoteip") == "" {
		t.Errorf("action/remoteip 不对: %v", call0.Form)
	}

	rows := listVerifyRows(t)
	if len(rows) != 2 || rows[0].Event != "challenge" || rows[1].Event != "pass" {
		t.Errorf("VerifyRecord 事件顺序不对: %+v", rows)
	}
	if rows[0].Difficulty.Valid || rows[1].Difficulty.Valid {
		t.Errorf("第三方模式 difficulty 应为 NULL: %+v", rows)
	}

	commentBody := fmt.Sprintf(`{"post_slug":"/posts/provider","author":"测试","email":"tester@example.com","content":"验证通过的评论","verify_ticket":%q}`, payload.Data.Ticket)
	commentW := call(t, "POST", "/api/comments", commentBody, nil, addr)
	requireStatus(t, commentW, 200)
}

func TestVerifyProviderSolutionHCaptcha(t *testing.T) {
	resetState(t)
	addr := nextRemoteAddr()
	challengeID, _ := challengeProvider(t, "hcaptcha", "/posts/hc", addr)
	calls := mockProviderHTTP(t, 200, `{"success":true,"hostname":"blog.example.com"}`)
	body := fmt.Sprintf(`{"post_slug":"/posts/hc","post_url":"https://blog.example.com/posts/hc","provider_token":"hc-token","challenge_id":%q}`, challengeID)
	w := call(t, "POST", "/api/verify/solution", body, map[string]string{"Origin": "https://blog.example.com"}, addr)
	requireStatus(t, w, 200)
	if len(*calls) != 1 || (*calls)[0].URL != "https://api.hcaptcha.com/siteverify" {
		t.Errorf("hCaptcha siteverify 调用不对: %+v", *calls)
	}
	if (*calls)[0].Form.Get("sitekey") != hcSiteKey || (*calls)[0].Form.Get("response") != "hc-token" {
		t.Errorf("hCaptcha 表单不对: %v", (*calls)[0].Form)
	}
}

func TestVerifyProviderSolutionCap(t *testing.T) {
	resetState(t)
	addr := nextRemoteAddr()
	challengeID, _ := challengeProvider(t, "cap", "/posts/cap", addr)
	calls := mockProviderHTTP(t, 200, `{"success":true}`)
	body := fmt.Sprintf(`{"post_slug":"/posts/cap","post_url":"https://blog.example.com/posts/cap","provider_token":" cap-token ","challenge_id":%q}`, challengeID)
	w := call(t, "POST", "/api/verify/solution", body, map[string]string{"Origin": "https://blog.example.com"}, addr)
	requireStatus(t, w, 200)
	if len(*calls) != 1 {
		t.Fatalf("应调用 siteverify 一次，实际 %d", len(*calls))
	}
	call0 := (*calls)[0]
	if call0.URL != capInstanceURL+"/"+capSiteKey+"/siteverify" {
		t.Errorf("Cap siteverify URL 不对: %s", call0.URL)
	}
	if !strings.HasPrefix(call0.ContentType, "application/json") {
		t.Errorf("Cap Content-Type 应为 application/json，实际 %q", call0.ContentType)
	}
	var sent map[string]string
	if err := json.Unmarshal([]byte(call0.Body), &sent); err != nil {
		t.Errorf("Cap 请求体不是 JSON: %v (%s)", err, call0.Body)
	} else if sent["secret"] != capSecretKey || sent["response"] != "cap-token" {
		t.Errorf("Cap secret/response 不对: %v", sent)
	}
}

func TestVerifyProviderTokenValidation(t *testing.T) {
	resetState(t)
	addr := nextRemoteAddr()
	challengeID, _ := challengeProvider(t, "turnstile", "/posts/provider", addr)
	mockProviderHTTP(t, 200, `{"success":true}`)
	for _, tc := range []struct {
		name   string
		body   string
		reason string
	}{
		{"missing", fmt.Sprintf(`{"post_slug":"/posts/provider","post_url":"https://blog.example.com/posts/provider","challenge_id":%q}`, challengeID), "missing provider token"},
		{"blank", fmt.Sprintf(`{"post_slug":"/posts/provider","provider_token":"   "}`), "missing provider token"},
		{"non-string", `{"post_slug":"/posts/provider","provider_token":123}`, "malformed provider token"},
		{"too-long", fmt.Sprintf(`{"post_slug":"/posts/provider","provider_token":%q}`, strings.Repeat("x", 8193)), "malformed provider token"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := call(t, "POST", "/api/verify/solution", tc.body, map[string]string{"Origin": "https://blog.example.com"}, addr)
			requireStatus(t, w, 403)
			var payload verifySolutionPayload
			decodeInto(t, w, &payload)
			if payload.Reason != tc.reason {
				t.Errorf("reason 期望 %q，实际 %q", tc.reason, payload.Reason)
			}
		})
	}
}

func TestVerifyProviderRejections(t *testing.T) {
	resetState(t)
	addr := nextRemoteAddr()
	challengeID, _ := challengeProvider(t, "turnstile", "/posts/provider", addr)
	body := fmt.Sprintf(`{"post_slug":"/posts/provider","post_url":"https://blog.example.com/posts/provider","provider_token":"tok","challenge_id":%q}`, challengeID)
	callSolution := func() *httptest.ResponseRecorder {
		return call(t, "POST", "/api/verify/solution", body, map[string]string{"Origin": "https://blog.example.com"}, addr)
	}

	mockProviderHTTP(t, 200, `{"success":false,"error-codes":["invalid-input-response"]}`)
	w := callSolution()
	requireStatus(t, w, 403)
	if decodeJSON(t, w)["reason"] != "provider verification failed" {
		t.Errorf("拒绝原因不对: %s", w.Body.String())
	}

	mockProviderHTTP(t, 200, `{"success":true,"hostname":"evil.example.com","action":"momo_comment"}`)
	w = callSolution()
	requireStatus(t, w, 403)
	if decodeJSON(t, w)["reason"] != "provider hostname mismatch" {
		t.Errorf("hostname mismatch 原因不对: %s", w.Body.String())
	}

	mockProviderError(t)
	w = callSolution()
	requireStatus(t, w, 403)
	if decodeJSON(t, w)["reason"] != "provider unavailable" {
		t.Errorf("unavailable 原因不对: %s", w.Body.String())
	}

	mockProviderHTTP(t, 500, `{}`)
	w = callSolution()
	requireStatus(t, w, 403)
	if decodeJSON(t, w)["reason"] != "provider unavailable" {
		t.Errorf("非 2xx 原因不对: %s", w.Body.String())
	}

	rows := listVerifyRows(t)
	failReasons := make([]string, 0)
	for _, row := range rows {
		if row.Event == "fail" {
			failReasons = append(failReasons, row.Reason.String)
		}
	}
	want := []string{"provider verification failed", "provider hostname mismatch", "provider unavailable", "provider unavailable"}
	if strings.Join(failReasons, ",") != strings.Join(want, ",") {
		t.Errorf("fail reasons 期望 %v，实际 %v", want, failReasons)
	}
}

func TestVerifyProviderSettings(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	// 非法 provider
	w := callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_provider":"recaptcha"}`, token)
	requireStatus(t, w, 400)
	if decodeJSON(t, w)["message"] != "comment_verify_provider 只能是 pow、turnstile、hcaptcha 或 cap" {
		t.Errorf("非法 provider 文案不对: %s", w.Body.String())
	}

	// 开启 Turnstile 缺 key
	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_enabled":"true","comment_verify_provider":"turnstile"}`, token)
	requireStatus(t, w, 400)
	if decodeJSON(t, w)["message"] != "Turnstile 验证开启时必须填写 Site Key 和 Secret Key" {
		t.Errorf("Turnstile 缺 key 文案不对: %s", w.Body.String())
	}

	// 同时提供 site/secret 成功
	body := fmt.Sprintf(`{"comment_verify_enabled":"true","comment_verify_provider":"turnstile","comment_verify_turnstile_site_key":%q,"comment_verify_turnstile_secret_key":%q}`, providerSiteKey, providerSecretKey)
	w = callWithToken(t, "PUT", "/admin/settings", body, token)
	requireStatus(t, w, 200)

	// 读取 secret 置空
	w = callWithToken(t, "GET", "/admin/settings?type=security", "", token)
	requireStatus(t, w, 200)
	data := decodeJSON(t, w)["data"].(map[string]any)
	if data["comment_verify_turnstile_site_key"] != providerSiteKey {
		t.Errorf("site key 应返回: %v", data)
	}
	if data["comment_verify_turnstile_secret_key"] != "" {
		t.Errorf("secret 应返回空串: %v", data)
	}

	// secret 留空不修改
	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_turnstile_secret_key":""}`, token)
	requireStatus(t, w, 200)
	if utils.GetSetting("comment_verify_turnstile_secret_key") != providerSecretKey {
		t.Errorf("空 secret 不应覆盖已有值: %q", utils.GetSetting("comment_verify_turnstile_secret_key"))
	}

	// 切换到 hCaptcha 缺 key
	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_provider":"hcaptcha"}`, token)
	requireStatus(t, w, 400)
	if decodeJSON(t, w)["message"] != "hCaptcha 验证开启时必须填写 Site Key 和 Secret Key" {
		t.Errorf("hCaptcha 缺 key 文案不对: %s", w.Body.String())
	}

	// 关闭总开关后切 provider 不要求 key
	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_enabled":"false","comment_verify_provider":"hcaptcha"}`, token)
	requireStatus(t, w, 200)

	// 导出置空 + sensitiveOmitted
	w = callWithToken(t, "GET", "/admin/data/export/settings", "", token)
	requireStatus(t, w, 200)
	payload := decodeJSON(t, w)
	exportData := payload["data"].(map[string]any)
	settingsMap := exportData["settings"].(map[string]any)
	if settingsMap["comment_verify_turnstile_secret_key"] != "" || settingsMap["comment_verify_hcaptcha_secret_key"] != "" {
		t.Errorf("导出 secret 应为空: %v", settingsMap)
	}
	omitted, _ := exportData["sensitiveOmitted"].([]any)
	foundOmitted := false
	for _, item := range omitted {
		if item == "comment_verify_turnstile_secret_key" {
			foundOmitted = true
		}
	}
	if !foundOmitted {
		t.Errorf("sensitiveOmitted 应包含 turnstile secret: %v", omitted)
	}

	// 导入空 secret 不覆盖
	importBody := fmt.Sprintf(`{"comment_verify_provider":"turnstile","comment_verify_turnstile_site_key":"new-site","comment_verify_turnstile_secret_key":""}`)
	w = callWithToken(t, "POST", "/admin/data/import/settings", importBody, token)
	requireStatus(t, w, 200)
	if utils.GetSetting("comment_verify_turnstile_site_key") != "new-site" {
		t.Errorf("导入 site key 未生效: %q", utils.GetSetting("comment_verify_turnstile_site_key"))
	}
	if utils.GetSetting("comment_verify_turnstile_secret_key") != providerSecretKey {
		t.Errorf("导入空 secret 不应覆盖已有值: %q", utils.GetSetting("comment_verify_turnstile_secret_key"))
	}

	// Cap 校验：非法 URL / 缺配置 / 成功保存与敏感 secret
	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_cap_instance_url":"ftp://cap.example.com"}`, token)
	requireStatus(t, w, 400)
	if decodeJSON(t, w)["message"] != "comment_verify_cap_instance_url 必须是 http(s) 开头的完整地址" {
		t.Errorf("Cap 实例地址校验文案不对: %s", w.Body.String())
	}
	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_cap_widget_url":"not-a-url"}`, token)
	requireStatus(t, w, 400)
	if decodeJSON(t, w)["message"] != "comment_verify_cap_widget_url 必须是 http(s) 开头的完整地址" {
		t.Errorf("Cap 组件地址校验文案不对: %s", w.Body.String())
	}
	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_enabled":"true","comment_verify_provider":"cap"}`, token)
	requireStatus(t, w, 400)
	if decodeJSON(t, w)["message"] != "Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key" {
		t.Errorf("Cap 缺配置文案不对: %s", w.Body.String())
	}
	capBody := fmt.Sprintf(`{"comment_verify_enabled":"true","comment_verify_provider":"cap","comment_verify_cap_instance_url":%q,"comment_verify_cap_site_key":%q,"comment_verify_cap_secret_key":%q,"comment_verify_cap_widget_url":"https://cap.example.com/assets/widget.js"}`, capInstanceURL+"/", capSiteKey, capSecretKey)
	w = callWithToken(t, "PUT", "/admin/settings", capBody, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("comment_verify_cap_instance_url"); got != capInstanceURL {
		t.Errorf("Cap 实例地址应去末尾斜杠，实际 %q", got)
	}
	w = callWithToken(t, "GET", "/admin/settings?type=security", "", token)
	requireStatus(t, w, 200)
	capSettings := decodeJSON(t, w)["data"].(map[string]any)
	if capSettings["comment_verify_cap_secret_key"] != "" || capSettings["comment_verify_cap_site_key"] != capSiteKey {
		t.Errorf("Cap 设置读取不对: %v", capSettings)
	}
	w = callWithToken(t, "GET", "/admin/data/export/settings", "", token)
	requireStatus(t, w, 200)
	capExport := decodeJSON(t, w)["data"].(map[string]any)
	capExportSettings := capExport["settings"].(map[string]any)
	if capExportSettings["comment_verify_cap_secret_key"] != "" {
		t.Errorf("导出 Cap secret 应为空: %v", capExportSettings)
	}
	capOmitted, _ := capExport["sensitiveOmitted"].([]any)
	capOmittedFound := false
	for _, item := range capOmitted {
		if item == "comment_verify_cap_secret_key" {
			capOmittedFound = true
		}
	}
	if !capOmittedFound {
		t.Errorf("sensitiveOmitted 应包含 cap secret: %v", capOmitted)
	}
	capImportBody := `{"comment_verify_cap_secret_key":"","comment_verify_cap_site_key":"new-cap-site"}`
	w = callWithToken(t, "POST", "/admin/data/import/settings", capImportBody, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("comment_verify_cap_site_key"); got != "new-cap-site" {
		t.Errorf("导入 Cap site key 未生效: %q", got)
	}
	if got := utils.GetSetting("comment_verify_cap_secret_key"); got != capSecretKey {
		t.Errorf("导入空 Cap secret 不应覆盖已有值: %q", got)
	}
}

func TestVerifyProviderNormalization(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	w := callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_provider":"  TURNSTILE  "}`, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("comment_verify_provider"); got != "turnstile" {
		t.Errorf("provider 应 trim+lower 为 turnstile，实际 %q", got)
	}

	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_verify_provider":""}`, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("comment_verify_provider"); got != "pow" {
		t.Errorf("空 provider 应归一为 pow，实际 %q", got)
	}
}
