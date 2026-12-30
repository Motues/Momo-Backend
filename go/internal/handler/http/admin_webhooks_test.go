package http

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"momo-backend-go/internal/model"
	"momo-backend-go/internal/pkg/utils"
)

type webhookRecorder struct {
	mu       sync.Mutex
	requests []map[string]interface{}
	status   int
}

func (r *webhookRecorder) count() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.requests)
}

func (r *webhookRecorder) bodyAt(i int) map[string]interface{} {
	r.mu.Lock()
	defer r.mu.Unlock()
	if i < 0 || i >= len(r.requests) {
		return nil
	}
	return r.requests[i]
}

func startWebhookTestServer(t *testing.T, status int) (*httptest.Server, *webhookRecorder) {
	t.Helper()
	rec := &webhookRecorder{status: status}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]interface{}
		_ = json.Unmarshal(raw, &body)
		rec.mu.Lock()
		rec.requests = append(rec.requests, body)
		rec.mu.Unlock()
		w.WriteHeader(rec.status)
		_, _ = w.Write([]byte("{}"))
	}))
	t.Cleanup(srv.Close)
	return srv, rec
}

func waitWebhookRequests(t *testing.T, rec *webhookRecorder, want int) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if rec.count() >= want {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("等待 Webhook 请求超时：期望至少 %d 个，实际 %d 个", want, rec.count())
}

func TestWebhookSettingsValidation(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	w := callWithToken(t, "PUT", "/admin/settings",
		`{"webhook_events":"mail_retry_exhausted,new_comment,comment_approved,comment_rejected,dormant_notice"}`, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("webhook_events"); got != "new_comment,comment_approved,comment_rejected,dormant_notice,mail_retry_exhausted" {
		t.Fatalf("webhook_events 归一化结果错误: %q", got)
	}

	w = callWithToken(t, "PUT", "/admin/settings", `{"webhook_events":"new_comment,unknown_event"}`, token)
	requireStatus(t, w, 400)
	wantMsg := "webhook_events 只能包含 new_comment / pending_comment / comment_approved / comment_rejected / verify_failed / mail_failed / dormant_notice / mail_retry_exhausted"
	if got := decodeJSON(t, w)["message"]; got != wantMsg {
		t.Fatalf("非法 webhook_events 文案错误: %v", got)
	}

	w = callWithToken(t, "PUT", "/admin/settings", `{"webhook_log_retention_days":" 045 "}`, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("webhook_log_retention_days"); got != "45" {
		t.Fatalf("webhook_log_retention_days 归一化错误: %q", got)
	}
	for _, bad := range []string{"", "-1", "1.5", "3651", "abc"} {
		body := fmt.Sprintf(`{"webhook_log_retention_days":%q,"site_name":"不应写入"}`, bad)
		w = callWithToken(t, "PUT", "/admin/settings", body, token)
		requireStatus(t, w, 400)
		if got := decodeJSON(t, w)["message"]; got != "webhook_log_retention_days 必须是 0-3650 之间的整数" {
			t.Fatalf("保留天数 %q 文案错误: %v", bad, got)
		}
	}
	w = callWithToken(t, "GET", "/admin/settings?type=email", "", token)
	requireStatus(t, w, 200)
	var payload settingsPayload
	decodeInto(t, w, &payload)
	if payload.Data["webhook_log_retention_days"] != "45" {
		t.Fatalf("email 分组应返回 webhook_log_retention_days=45，实际 %q", payload.Data["webhook_log_retention_days"])
	}
}

func TestTestWebhookSuccessAndLogs(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	w := callWithToken(t, "POST", "/admin/settings/test-webhook", "", token)
	requireStatus(t, w, 400)
	if got := decodeJSON(t, w)["message"]; got != "Webhook URL is not configured" {
		t.Fatalf("未配置 Webhook 文案错误: %v", got)
	}

	srv, rec := startWebhookTestServer(t, http.StatusNoContent)
	setSetting(t, "webhook_url", srv.URL)
	setSetting(t, "webhook_type", "auto")

	w = callWithToken(t, "POST", "/admin/settings/test-webhook", "", token)
	requireStatus(t, w, 200)
	body := decodeJSON(t, w)
	if body["message"] != "Webhook test sent successfully" {
		t.Fatalf("message 错误: %v", body["message"])
	}
	data, _ := body["data"].(map[string]interface{})
	if data["status"] != "sent" || data["error"] != "" {
		t.Fatalf("测试发送结果错误: %v", data)
	}
	if rec.count() != 1 {
		t.Fatalf("Webhook 服务器应收到 1 个请求，实际 %d", rec.count())
	}
	reqBody := rec.bodyAt(0)
	if reqBody["event"] != "test" {
		t.Fatalf("测试事件名应为 test，实际 %v", reqBody["event"])
	}
	msg, _ := reqBody["message"].(string)
	if !strings.Contains(msg, "[Momo] Webhook 测试") {
		t.Fatalf("测试消息内容错误: %q", msg)
	}

	w = callWithToken(t, "GET", "/admin/webhook/logs?event=test", "", token)
	requireStatus(t, w, 200)
	logsBody := decodeJSON(t, w)
	if logsBody["message"] != "Webhook logs fetched" {
		t.Fatalf("logs message 错误: %v", logsBody["message"])
	}
	logData := logsBody["data"].(map[string]interface{})
	if logData["total"].(float64) != 1 || logData["retentionDays"].(float64) != 30 {
		t.Fatalf("logs 元信息错误: %v", logData)
	}
	list := logData["list"].([]interface{})
	first := list[0].(map[string]interface{})
	if first["event"] != "test" || first["type"] != "generic" || first["status"] != "sent" {
		t.Fatalf("log 字段错误: %v", first)
	}
	raw, _ := json.Marshal(first)
	if strings.Contains(string(raw), srv.URL) {
		t.Fatalf("WebhookLog 不应保存 URL: %s", raw)
	}
}

func TestTestWebhookFailure(t *testing.T) {
	resetState(t)
	token := adminToken(t)
	srv, _ := startWebhookTestServer(t, http.StatusInternalServerError)
	setSetting(t, "webhook_url", srv.URL)
	setSetting(t, "webhook_type", "discord")

	w := callWithToken(t, "POST", "/admin/settings/test-webhook", "", token)
	requireStatus(t, w, 400)
	body := decodeJSON(t, w)
	if body["message"] != "Webhook test failed" {
		t.Fatalf("失败 message 错误: %v", body["message"])
	}
	data := body["data"].(map[string]interface{})
	if data["status"] != "failed" || data["statusCode"].(float64) != 500 || data["error"] != "HTTP 500" {
		t.Fatalf("失败结果错误: %v", data)
	}
	w = callWithToken(t, "GET", "/admin/webhook/logs?status=failed", "", token)
	requireStatus(t, w, 200)
	logData := decodeJSON(t, w)["data"].(map[string]interface{})
	if logData["total"].(float64) != 1 {
		t.Fatalf("失败日志条数错误: %v", logData["total"])
	}
}

func TestWebhookLogRetentionWindow(t *testing.T) {
	resetState(t)
	token := adminToken(t)
	old := time.Now().Add(-10 * 24 * time.Hour).UTC().Format("2006-01-02T15:04:05.000Z")
	fresh := time.Now().Add(-time.Second).UTC().Format("2006-01-02T15:04:05.000Z")
	if _, err := testDB.Exec(
		`INSERT INTO WebhookLog (event, type, status, status_code, duration_ms, error, created_at)
		 VALUES ('new_comment','generic','sent',204,1,NULL,?),('new_comment','generic','sent',204,1,NULL,?)`, old, fresh,
	); err != nil {
		t.Fatalf("插入 WebhookLog 失败: %v", err)
	}
	setSetting(t, "webhook_log_retention_days", "7")
	w := callWithToken(t, "GET", "/admin/webhook/logs", "", token)
	requireStatus(t, w, 200)
	logData := decodeJSON(t, w)["data"].(map[string]interface{})
	if logData["total"].(float64) != 1 || logData["retentionDays"].(float64) != 7 {
		t.Fatalf("保留窗口结果错误: %v", logData)
	}
	list := logData["list"].([]interface{})
	if list[0].(map[string]interface{})["createdAt"] != fresh {
		t.Fatalf("应只返回窗口内最新一条")
	}
	setSetting(t, "webhook_log_retention_days", "0")
	w = callWithToken(t, "GET", "/admin/webhook/logs", "", token)
	requireStatus(t, w, 200)
	logData = decodeJSON(t, w)["data"].(map[string]interface{})
	if logData["total"].(float64) != 2 {
		t.Fatalf("永久保留应返回 2 条，实际 %v", logData["total"])
	}
}

func TestCommentStatusWebhookEvents(t *testing.T) {
	resetState(t)
	token := adminToken(t)
	srv, rec := startWebhookTestServer(t, http.StatusNoContent)
	setSetting(t, "webhook_url", srv.URL)
	setSetting(t, "webhook_events", "comment_approved,comment_rejected")
	comment := seedComment(t, &model.Comment{PostSlug: "/posts/hook", Author: "Hook", Email: "hook@example.com", ContentText: "hook body", ContentHTML: "<p>hook body</p>", Status: "pending", PubDate: 1000})

	w := callWithToken(t, "PUT", fmt.Sprintf("/admin/comments/status?id=%d&status=approved", comment.ID), "", token)
	requireStatus(t, w, 200)
	waitWebhookRequests(t, rec, 1)
	body := rec.bodyAt(0)
	if body["event"] != "comment_approved" {
		t.Fatalf("事件应为 comment_approved，实际 %v", body["event"])
	}
	msg, _ := body["message"].(string)
	if !strings.Contains(msg, "文章：/posts/hook") || !strings.Contains(msg, "作者：Hook") {
		t.Fatalf("评论通过事件消息错误: %q", msg)
	}

	// 已是 approved 再点一次：不重复发
	w = callWithToken(t, "PUT", fmt.Sprintf("/admin/comments/status?id=%d&status=approved", comment.ID), "", token)
	requireStatus(t, w, 200)
	time.Sleep(100 * time.Millisecond)
	if rec.count() != 1 {
		t.Fatalf("重复 approves 不应重复发送事件，实际 %d 个请求", rec.count())
	}

	w = callWithToken(t, "PUT", fmt.Sprintf("/admin/comments/status?id=%d&status=rejected", comment.ID), "", token)
	requireStatus(t, w, 200)
	waitWebhookRequests(t, rec, 2)
	if rec.bodyAt(1)["event"] != "comment_rejected" {
		t.Fatalf("事件应为 comment_rejected，实际 %v", rec.bodyAt(1)["event"])
	}
}

func TestMailRetryExhaustedWebhook(t *testing.T) {
	resetState(t)
	token := adminToken(t)
	srv, rec := startWebhookTestServer(t, http.StatusNoContent)
	setSetting(t, "webhook_url", srv.URL)
	setSetting(t, "webhook_events", "mail_retry_exhausted")
	setSetting(t, "smtp_host", "127.0.0.1")
	setSetting(t, "email_user", "u@example.com")
	setSetting(t, "email_password", "x")
	now := time.Now().UnixMilli()
	queue := fmt.Sprintf(`[{"type":"test","to":"future@example.com","subject":"future","html":"<p>x</p>","attempts":1,"nextAt":%d},{"type":"test","to":"exhausted@example.com","subject":"exhausted","html":"<p>x</p>","attempts":3,"nextAt":0}]`, now+60000)
	setSetting(t, "mail_retry_queue", queue)

	w := callWithToken(t, "GET", "/admin/mails", "", token)
	requireStatus(t, w, 200)
	waitWebhookRequests(t, rec, 1)
	body := rec.bodyAt(0)
	if body["event"] != "mail_retry_exhausted" {
		t.Fatalf("事件应为 mail_retry_exhausted，实际 %v", body["event"])
	}
	msg, _ := body["message"].(string)
	if !strings.Contains(msg, "exhausted@example.com") {
		t.Fatalf("重试耗尽事件消息错误: %q", msg)
	}
	var remaining string
	if err := testDB.Get(&remaining, "SELECT value FROM Settings WHERE key = 'mail_retry_queue'"); err != nil {
		t.Fatalf("读取重试队列失败: %v", err)
	}
	if !strings.Contains(remaining, "future@example.com") || strings.Contains(remaining, "exhausted@example.com") {
		t.Fatalf("队列应保留未到期项并丢弃已耗尽项: %s", remaining)
	}
}
