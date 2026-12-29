package http

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
)

// 三端统一的安全响应头（与 Node / Worker 逐字一致）。
const (
	xContentTypeOptions = "nosniff"
	referrerPolicy      = "strict-origin-when-cross-origin"
	xFrameOptions       = "DENY"
	resultPageCSP       = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)

// 普通 API / 管理接口请求体上限：1 MiB
const BodyLimitBytes = 1024 * 1024

// 导入接口请求体上限：16 MiB
const ImportBodyLimitBytes = 16 * 1024 * 1024

var importBodyPaths = map[string]bool{
	"/admin/data/import/comments": true,
	"/admin/data/import/settings": true,
}

var (
	inlineScriptPattern = regexp.MustCompile(`(?is)<script\b([^>]*)>(.*?)</script>`)
	srcAttrPattern      = regexp.MustCompile(`(?i)\bsrc\s*=`)
)

// inlineScriptHashes 提取 HTML 中内联 <script> 的 CSP SHA-256 hash（base64）。
func inlineScriptHashes(html string) []string {
	matches := inlineScriptPattern.FindAllStringSubmatch(html, -1)
	hashes := make([]string, 0, len(matches))
	for _, m := range matches {
		if srcAttrPattern.MatchString(m[1]) {
			continue
		}
		sum := sha256.Sum256([]byte(m[2]))
		hashes = append(hashes, "'sha256-"+base64.StdEncoding.EncodeToString(sum[:])+"'")
	}
	return hashes
}

// buildDashboardCSP 按 dashboard index.html 生成管理面板 CSP（与 Node / Worker 同一口径）。
func buildDashboardCSP(indexHTML string) string {
	hashes := inlineScriptHashes(indexHTML)
	scriptSrc := "'self'"
	if len(hashes) > 0 {
		scriptSrc += " " + strings.Join(hashes, " ")
	}
	return strings.Join([]string{
		"default-src 'self'",
		"script-src " + scriptSrc,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: http: https:",
		"font-src 'self' data:",
		"connect-src 'self' http: https:",
		"object-src 'none'",
		"base-uri 'self'",
		"frame-ancestors 'none'",
		"form-action 'self'",
	}, "; ")
}

func readDashboardCSP(publicDir string) string {
	data, err := os.ReadFile(filepath.Join(publicDir, "index.html"))
	if err != nil {
		return ""
	}
	return buildDashboardCSP(string(data))
}

func isResultHTMLPath(path string) bool {
	switch path {
	case "/api/verify-email/verify",
		"/api/link-sync/confirm",
		"/api/link-dormant/notice",
		"/api/link-dormant/confirm",
		"/api/link-dormant/update":
		return true
	default:
		return false
	}
}

func isDashboardHTMLPath(path string) bool {
	if path == "/health" || path == "/api" || strings.HasPrefix(path, "/api/") ||
		path == "/admin" || strings.HasPrefix(path, "/admin/") {
		return false
	}
	if isResultHTMLPath(path) {
		return false
	}
	if path == "/" || path == "/index.html" {
		return true
	}
	if strings.HasPrefix(path, "/assets/") {
		return false
	}
	lastSegment := path
	if idx := strings.LastIndex(path, "/"); idx >= 0 {
		lastSegment = path[idx+1:]
	}
	return !strings.Contains(lastSegment, ".")
}

// SecurityHeadersMiddleware 给所有响应加基础安全头，HTML 响应再附加 CSP。
func SecurityHeadersMiddleware(publicDir string) gin.HandlerFunc {
	return func(c *gin.Context) {
		h := c.Writer.Header()
		h.Set("X-Content-Type-Options", xContentTypeOptions)
		h.Set("Referrer-Policy", referrerPolicy)
		h.Set("X-Frame-Options", xFrameOptions)
		path := c.Request.URL.Path
		if isResultHTMLPath(path) {
			h.Set("Content-Security-Policy", resultPageCSP)
		} else if isDashboardHTMLPath(path) {
			if csp := readDashboardCSP(publicDir); csp != "" {
				h.Set("Content-Security-Policy", csp)
			}
		}
		c.Next()
	}
}

func abortPayloadTooLarge(c *gin.Context) {
	c.AbortWithStatusJSON(http.StatusRequestEntityTooLarge, gin.H{
		"code":    413,
		"message": "Request body too large",
	})
}

// BodyLimitMiddleware 限制 /api/* 与 /admin/* 的请求体大小（导入接口单独放宽）。
func BodyLimitMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if !(path == "/api" || strings.HasPrefix(path, "/api/") ||
			path == "/admin" || strings.HasPrefix(path, "/admin/")) {
			c.Next()
			return
		}
		limit := int64(BodyLimitBytes)
		if importBodyPaths[path] {
			limit = ImportBodyLimitBytes
		}
		if c.Request.ContentLength > limit {
			abortPayloadTooLarge(c)
			return
		}
		if c.Request.Body != nil && c.Request.Body != http.NoBody {
			reader := http.MaxBytesReader(nil, c.Request.Body, limit)
			data, err := io.ReadAll(reader)
			if err != nil {
				var maxErr *http.MaxBytesError
				if errors.As(err, &maxErr) {
					abortPayloadTooLarge(c)
					return
				}
				c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{
					"code":    400,
					"message": "Invalid request body",
				})
				return
			}
			_ = c.Request.Body.Close()
			c.Request.Body = io.NopCloser(bytes.NewReader(data))
			c.Request.ContentLength = int64(len(data))
		}
		c.Next()
	}
}

// RegisterNoRoute 统一未知 /api、/admin 路由的 404 行为，并负责管理面板 SPA fallback。
func RegisterNoRoute(r *gin.Engine, publicDir string) {
	r.NoRoute(func(c *gin.Context) {
		path := c.Request.URL.Path
		if path == "/api" || strings.HasPrefix(path, "/api/") {
			c.JSON(http.StatusNotFound, gin.H{"code": 404, "message": "Not found"})
			return
		}
		if path == "/admin" || strings.HasPrefix(path, "/admin/") {
			if !isValidAuthHeader(c.GetHeader("Authorization")) {
				c.JSON(http.StatusUnauthorized, gin.H{"code": 401, "message": "Invalid token"})
				return
			}
			c.JSON(http.StatusNotFound, gin.H{"code": 404, "message": "Not found"})
			return
		}
		if path == "/health" {
			c.JSON(http.StatusNotFound, gin.H{"code": 404, "message": "Not found"})
			return
		}
		data, err := os.ReadFile(filepath.Join(publicDir, "index.html"))
		if err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"code": 503, "message": "Admin panel is not available"})
			return
		}
		if csp := buildDashboardCSP(string(data)); csp != "" {
			c.Header("Content-Security-Policy", csp)
		}
		c.Data(http.StatusOK, "text/html; charset=utf-8", data)
	})
}
