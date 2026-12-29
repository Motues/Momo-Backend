package http

import (
	"crypto/sha256"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

const testIndexHTML = `<!doctype html><html lang="zh-CN"><head><script>window.x=1;</script></head><body><div id="app"></div></body></html>`

func newSecurityTestEngine(t *testing.T, publicDir string) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(gin.Recovery())
	r.Use(SecurityHeadersMiddleware(publicDir))
	r.Use(BodyLimitMiddleware())
	RegisterRoutes(r, testHandler)
	RegisterNoRoute(r, publicDir)
	return r
}

func serveEngineRequest(r *gin.Engine, method, target, body string, headers map[string]string, remote string) *httptest.ResponseRecorder {
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, target, reader)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	if remote == "" {
		remote = nextRemoteAddr()
	}
	req.RemoteAddr = remote
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestSecurityHeadersAndCSP(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(testIndexHTML), 0o600); err != nil {
		t.Fatal(err)
	}
	r := newSecurityTestEngine(t, dir)

	w := serveEngineRequest(r, "GET", "/api/comments?post_slug=/posts/security-test", "", nil, "")
	requireStatus(t, w, http.StatusOK)
	if got := w.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options 期望 nosniff，实际 %q", got)
	}
	if got := w.Header().Get("Referrer-Policy"); got != "strict-origin-when-cross-origin" {
		t.Errorf("Referrer-Policy 不符: %q", got)
	}
	if got := w.Header().Get("X-Frame-Options"); got != "DENY" {
		t.Errorf("X-Frame-Options 期望 DENY，实际 %q", got)
	}
	if got := w.Header().Get("Content-Security-Policy"); got != "" {
		t.Errorf("API JSON 不应带 CSP，实际 %q", got)
	}

	html := serveEngineRequest(r, "GET", "/settings/basic", "", nil, "")
	requireStatus(t, html, http.StatusOK)
	hash := sha256.Sum256([]byte("window.x=1;"))
	wantHash := "'sha256-" + base64.StdEncoding.EncodeToString(hash[:]) + "'"
	csp := html.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "script-src 'self' "+wantHash) {
		t.Errorf("CSP 缺少内联脚本 hash %s: %s", wantHash, csp)
	}
	for _, want := range []string{"frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP 缺少 %s: %s", want, csp)
		}
	}
	if !strings.Contains(html.Body.String(), "<div id=\"app\"></div>") {
		t.Errorf("SPA fallback 未返回 index.html")
	}

	result := serveEngineRequest(r, "GET", "/api/verify-email/verify", "", nil, "")
	requireStatus(t, result, http.StatusOK)
	if got := result.Header().Get("Content-Security-Policy"); got != resultPageCSP {
		t.Errorf("结果页 CSP 不符: %q", got)
	}
}

func TestUnknownRoutesAndAdminAuth(t *testing.T) {
	resetState(t)
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(testIndexHTML), 0o600); err != nil {
		t.Fatal(err)
	}
	r := newSecurityTestEngine(t, dir)

	api404 := serveEngineRequest(r, "GET", "/api/unknown", "", nil, "")
	requireStatus(t, api404, http.StatusNotFound)
	if m := decodeJSON(t, api404); m["code"].(float64) != 404 || m["message"] != "Not found" {
		t.Errorf("未知 /api 响应不符: %v", m)
	}

	noToken := serveEngineRequest(r, "GET", "/admin/unknown", "", nil, "")
	requireStatus(t, noToken, http.StatusUnauthorized)
	if m := decodeJSON(t, noToken); m["message"] != "Invalid token" {
		t.Errorf("无 token 的未知管理路径文案不符: %v", m)
	}

	getLogin := serveEngineRequest(r, "GET", "/admin/login", "", nil, "")
	requireStatus(t, getLogin, http.StatusUnauthorized)

	login := serveEngineRequest(r, "POST", "/admin/login", `{"name":"momo","password":"momo"}`, nil, "")
	requireStatus(t, login, http.StatusOK)
	token, _ := decodeJSON(t, login)["token"].(string)
	if token == "" {
		t.Fatal("登录未返回 token")
	}
	withToken := serveEngineRequest(r, "GET", "/admin/unknown", "", map[string]string{"Authorization": "Bearer " + token}, "")
	requireStatus(t, withToken, http.StatusNotFound)
	if m := decodeJSON(t, withToken); m["message"] != "Not found" {
		t.Errorf("未知管理路径响应不符: %v", m)
	}

	postHealth := serveEngineRequest(r, "POST", "/health", "", nil, "")
	requireStatus(t, postHealth, http.StatusNotFound)
	if m := decodeJSON(t, postHealth); m["message"] != "Not found" {
		t.Errorf("/health 非 GET 响应不符: %v", m)
	}

	spa := serveEngineRequest(r, "GET", "/settings/basic", "", nil, "")
	requireStatus(t, spa, http.StatusOK)
}

func TestMissingAdminPanelReturns503(t *testing.T) {
	r := newSecurityTestEngine(t, t.TempDir())
	w := serveEngineRequest(r, "GET", "/settings/basic", "", nil, "")
	requireStatus(t, w, http.StatusServiceUnavailable)
	m := decodeJSON(t, w)
	if m["code"].(float64) != 503 || m["message"] != "Admin panel is not available" {
		t.Errorf("缺少面板响应不符: %v", m)
	}
}

func TestBodyLimitMiddleware(t *testing.T) {
	r := newSecurityTestEngine(t, t.TempDir())
	overOneMiB := strings.Repeat("x", BodyLimitBytes+1)

	tooLarge := serveEngineRequest(r, "POST", "/api/comments", overOneMiB, nil, "")
	requireStatus(t, tooLarge, http.StatusRequestEntityTooLarge)
	if m := decodeJSON(t, tooLarge); m["code"].(float64) != 413 || m["message"] != "Request body too large" {
		t.Errorf("413 响应不符: %v", m)
	}

	importAllowedThroughBodyLimit := serveEngineRequest(r, "POST", "/admin/data/import/settings", overOneMiB, nil, "")
	if importAllowedThroughBodyLimit.Code == http.StatusRequestEntityTooLarge {
		t.Errorf("导入接口在 1 MiB 时应放宽，不应返回 413")
	}

	importTooLarge := serveEngineRequest(r, "POST", "/admin/data/import/settings", strings.Repeat("x", ImportBodyLimitBytes+1), nil, "")
	requireStatus(t, importTooLarge, http.StatusRequestEntityTooLarge)
}
