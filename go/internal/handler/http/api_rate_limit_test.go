package http

import (
	"net/http"
	"testing"

	"momo-backend-go/internal/pkg/utils"
)

func verifyRecordCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := testDB.Get(&n, "SELECT COUNT(*) FROM VerifyRecord"); err != nil {
		t.Fatalf("统计 VerifyRecord 失败: %v", err)
	}
	return n
}

func setVerifyTestSettings(t *testing.T, values map[string]string) {
	t.Helper()
	for k, v := range values {
		if err := utils.SetSetting(k, v); err != nil {
			t.Fatalf("设置 %s 失败: %v", k, err)
		}
	}
}

func TestVerifyChallengeRateLimit(t *testing.T) {
	resetState(t)
	setVerifyTestSettings(t, map[string]string{
		"comment_verify_enabled":                   "true",
		"comment_verify_secret":                    "feedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedface",
		"verify_challenge_rate_limit":              "2",
		"verify_challenge_rate_window_seconds":     "60",
	})
	remote := "203.0.113.31:1234"
	body := `{"post_slug":"/posts/rate-limit"}`
	for i := 0; i < 2; i++ {
		w := call(t, "POST", "/api/verify/challenge", body, nil, remote)
		requireStatus(t, w, http.StatusOK)
	}
	before := verifyRecordCount(t)
	w := call(t, "POST", "/api/verify/challenge", body, nil, remote)
	requireStatus(t, w, http.StatusTooManyRequests)
	if m := decodeJSON(t, w); m["message"] != "Too many requests. Please slow down." {
		t.Errorf("429 文案不符: %v", m)
	}
	if after := verifyRecordCount(t); after != before {
		t.Errorf("被限流的请求不应写入 VerifyRecord: before=%d after=%d", before, after)
	}
}

func TestVerifySolutionRateLimit(t *testing.T) {
	resetState(t)
	setVerifyTestSettings(t, map[string]string{
		"comment_verify_enabled":              "true",
		"comment_verify_secret":               "feedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedface",
		"verify_solution_rate_limit":          "1",
		"verify_solution_rate_window_seconds": "60",
	})
	remote := "203.0.113.32:1234"
	first := call(t, "POST", "/api/verify/solution", `{}`, nil, remote)
	if first.Code == http.StatusTooManyRequests {
		t.Fatalf("第一次请求不应被限流")
	}
	second := call(t, "POST", "/api/verify/solution", `{}`, nil, remote)
	requireStatus(t, second, http.StatusTooManyRequests)
	if m := decodeJSON(t, second); m["message"] != "Too many requests. Please slow down." {
		t.Errorf("429 文案不符: %v", m)
	}
}

func TestVerifyRateLimitZeroDisables(t *testing.T) {
	resetState(t)
	setVerifyTestSettings(t, map[string]string{
		"comment_verify_enabled":              "true",
		"comment_verify_secret":               "feedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedface",
		"verify_challenge_rate_limit":         "0",
	})
	remote := "203.0.113.33:1234"
	for i := 0; i < 4; i++ {
		w := call(t, "POST", "/api/verify/challenge", `{"post_slug":"/p"}`, nil, remote)
		requireStatus(t, w, http.StatusOK)
	}
}

func TestVerifyRateLimitSettingsValidation(t *testing.T) {
	resetState(t)
	login := callJSON(t, "POST", "/admin/login", `{"name":"momo","password":"momo"}`)
	requireStatus(t, login, http.StatusOK)
	token, _ := decodeJSON(t, login)["token"].(string)
	if token == "" {
		t.Fatal("登录未返回 token")
	}

	invalid := callWithToken(t, "PUT", "/admin/settings", `{"verify_challenge_rate_limit":"abc"}`, token)
	requireStatus(t, invalid, http.StatusBadRequest)
	if m := decodeJSON(t, invalid); m["message"] != "verify_challenge_rate_limit 必须是 0-100000 之间的整数" {
		t.Errorf("非法限流值文案不符: %v", m)
	}

	windowInvalid := callWithToken(t, "PUT", "/admin/settings", `{"verify_solution_rate_window_seconds":"0"}`, token)
	requireStatus(t, windowInvalid, http.StatusBadRequest)
	if m := decodeJSON(t, windowInvalid); m["message"] != "verify_solution_rate_window_seconds 必须是 1-86400 之间的整数" {
		t.Errorf("非法窗口文案不符: %v", m)
	}

	ok := callWithToken(t, "PUT", "/admin/settings", `{"verify_challenge_rate_limit":" 060 "}`, token)
	requireStatus(t, ok, http.StatusOK)
	if got := utils.GetSetting("verify_challenge_rate_limit"); got != "60" {
		t.Errorf("归一化后应为 60，实际 %q", got)
	}
}

func TestPublicTokenEndpointsShareRateLimitBucket(t *testing.T) {
	resetState(t)
	remote := "203.0.113.34:1234"
	for i := 0; i < 30; i++ {
		w := call(t, "GET", "/api/verify-email/verify", "", nil, remote)
		requireStatus(t, w, http.StatusOK)
	}
	limited := call(t, "GET", "/api/verify-email/verify", "", nil, remote)
	requireStatus(t, limited, http.StatusTooManyRequests)
	if m := decodeJSON(t, limited); m["message"] != "Too many requests. Please slow down." {
		t.Errorf("429 文案不符: %v", m)
	}
	sameBucket := call(t, "GET", "/api/link-sync/confirm", "", nil, remote)
	requireStatus(t, sameBucket, http.StatusTooManyRequests)
	otherIP := call(t, "GET", "/api/verify-email/verify", "", nil, "203.0.113.35:1234")
	requireStatus(t, otherIP, http.StatusOK)
}
