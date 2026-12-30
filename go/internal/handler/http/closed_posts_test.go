package http

import (
	"fmt"
	"net/url"
	"strings"
	"testing"
	"time"

	"momo-backend-go/internal/model"
	"momo-backend-go/internal/pkg/utils"
)

func TestCommentCloseSettingValidation(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	w := callWithToken(t, "PUT", "/admin/settings", `{"comment_close_after_days":"abc","site_name":"不应写入"}`, token)
	requireStatus(t, w, 400)
	if got := decodeJSON(t, w)["message"]; got != "comment_close_after_days 必须是 0-3650 之间的整数" {
		t.Fatalf("错误文案错误: %v", got)
	}
	if got := utils.GetSetting("site_name"); got != "" {
		t.Fatalf("非法请求不应写入 site_name: %q", got)
	}

	w = callWithToken(t, "PUT", "/admin/settings", `{"comment_close_after_days":" 030 "}`, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("comment_close_after_days"); got != "30" {
		t.Fatalf("归一化错误: %q", got)
	}

	w = callWithToken(t, "GET", "/admin/data/export/settings", "", token)
	requireStatus(t, w, 200)
	exported := decodeJSON(t, w)
	settings := exported["data"].(map[string]interface{})["settings"].(map[string]interface{})
	if settings["comment_close_after_days"] != "30" {
		t.Fatalf("导出应包含 comment_close_after_days=30，实际 %v", settings["comment_close_after_days"])
	}

	w = callWithToken(t, "POST", "/admin/data/import/settings", `{"comment_close_after_days":"7"}`, token)
	requireStatus(t, w, 200)
	if got := utils.GetSetting("comment_close_after_days"); got != "7" {
		t.Fatalf("导入后应为 7，实际 %q", got)
	}
}

func TestClosedPostsAdminEndpoints(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	w := callWithToken(t, "GET", "/admin/posts/closed", "", token)
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["message"]; got != "Closed posts fetched" {
		t.Fatalf("message 错误: %v", got)
	}

	w = call(t, "POST", "/admin/posts/close", `{}`, map[string]string{"Authorization": "Bearer " + token}, "")
	requireStatus(t, w, 400)
	if got := decodeJSON(t, w)["message"]; got != "post_slug is required" {
		t.Fatalf("缺少 post_slug 文案错误: %v", got)
	}

	longSlug := strings.Repeat("x", 201)
	w = callWithToken(t, "POST", "/admin/posts/close", fmt.Sprintf(`{"post_slug":%q}`, longSlug), token)
	requireStatus(t, w, 400)
	if got := decodeJSON(t, w)["message"]; got != "Field length limit exceeded" {
		t.Fatalf("超长文案错误: %v", got)
	}

	w = callWithToken(t, "POST", "/admin/posts/close", `{"post_slug":" /posts/closed "}`, token)
	requireStatus(t, w, 200)
	body := decodeJSON(t, w)
	if body["message"] != "Post closed" {
		t.Fatalf("关闭 message 错误: %v", body["message"])
	}
	data := body["data"].(map[string]interface{})
	if data["postSlug"] != "/posts/closed" || data["closed"] != true || data["changed"] != true {
		t.Fatalf("关闭响应错误: %v", data)
	}

	w = callWithToken(t, "POST", "/admin/posts/close", `{"post_slug":"/posts/closed"}`, token)
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["data"].(map[string]interface{})["changed"]; got != false {
		t.Fatalf("重复关闭 changed 应为 false，实际 %v", got)
	}

	w = callWithToken(t, "GET", "/admin/posts/closed", "", token)
	requireStatus(t, w, 200)
	listData := decodeJSON(t, w)["data"].(map[string]interface{})
	if listData["total"].(float64) != 1 {
		t.Fatalf("列表总数错误: %v", listData["total"])
	}
	first := listData["list"].([]interface{})[0].(map[string]interface{})
	if first["postSlug"] != "/posts/closed" {
		t.Fatalf("列表项错误: %v", first)
	}

	w = callWithToken(t, "DELETE", "/admin/posts/close?post_slug="+url.QueryEscape("/posts/closed"), "", token)
	requireStatus(t, w, 200)
	body = decodeJSON(t, w)
	if body["message"] != "Post reopened" || body["data"].(map[string]interface{})["changed"] != true {
		t.Fatalf("恢复响应错误: %v", body)
	}
	w = callWithToken(t, "DELETE", "/admin/posts/close?post_slug="+url.QueryEscape("/posts/closed"), "", token)
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["message"]; got != "Post is not closed" {
		t.Fatalf("未关闭恢复文案错误: %v", got)
	}

	w = callWithToken(t, "DELETE", "/admin/posts/close", "", token)
	requireStatus(t, w, 400)
	if got := decodeJSON(t, w)["message"]; got != "post_slug is required" {
		t.Fatalf("DELETE 缺少 post_slug 文案错误: %v", got)
	}
}

func TestClosedPostPublicBehavior(t *testing.T) {
	resetState(t)
	token := adminToken(t)
	seedComment(t, &model.Comment{PostSlug: "/posts/closed", Author: "A", Email: "a@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})

	w := callWithToken(t, "POST", "/admin/posts/close", `{"post_slug":"/posts/closed"}`, token)
	requireStatus(t, w, 200)

	w = callJSON(t, "GET", "/api/comments?post_slug="+url.QueryEscape("/posts/closed"), "")
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["data"].(map[string]interface{})["comments_closed"]; got != true {
		t.Fatalf("关闭后列表 comments_closed 应为 true，实际 %v", got)
	}

	w = callJSON(t, "POST", "/api/comments", `{"post_slug":"/posts/closed","author":"访客","email":"guest@example.com","content":"hello"}`)
	requireStatus(t, w, 403)
	body := decodeJSON(t, w)
	if body["message"] != "Comments are closed for this post" || body["reason"] != "COMMENTS_CLOSED" {
		t.Fatalf("关闭评论提交响应错误: %v", body)
	}

	w = callWithToken(t, "DELETE", "/admin/posts/close?post_slug="+url.QueryEscape("/posts/closed"), "", token)
	requireStatus(t, w, 200)
	w = callJSON(t, "GET", "/api/comments?post_slug="+url.QueryEscape("/posts/closed"), "")
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["data"].(map[string]interface{})["comments_closed"]; got != false {
		t.Fatalf("恢复后 comments_closed 应为 false，实际 %v", got)
	}
	w = callJSON(t, "POST", "/api/comments", `{"post_slug":"/posts/closed","author":"访客","email":"guest@example.com","content":"hello"}`)
	requireStatus(t, w, 200)
}

func TestCommentAutoCloseByFirstComment(t *testing.T) {
	resetState(t)
	setSetting(t, "comment_close_after_days", "1")
	now := time.Now().UnixMilli()

	// 无评论：不自动关闭
	w := callJSON(t, "GET", "/api/comments?post_slug="+url.QueryEscape("/posts/fresh"), "")
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["data"].(map[string]interface{})["comments_closed"]; got != false {
		t.Fatalf("无评论不应自动关闭")
	}
	w = callJSON(t, "POST", "/api/comments", `{"post_slug":"/posts/fresh","author":"A","email":"a@example.com","content":"first"}`)
	requireStatus(t, w, 200)

	// 首条评论在 2 天前 → 已自动关闭
	seedComment(t, &model.Comment{PostSlug: "/posts/old", Author: "A", Email: "a@x.com", ContentText: "old", ContentHTML: "<p>old</p>", Status: "approved", PubDate: now - 2*86400000})
	w = callJSON(t, "GET", "/api/comments?post_slug="+url.QueryEscape("/posts/old"), "")
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["data"].(map[string]interface{})["comments_closed"]; got != true {
		t.Fatalf("2 天前的首条评论应自动关闭")
	}
	w = callJSON(t, "POST", "/api/comments", `{"post_slug":"/posts/old","author":"A","email":"a@example.com","content":"hello"}`)
	requireStatus(t, w, 403)
	if got := decodeJSON(t, w)["reason"]; got != "COMMENTS_CLOSED" {
		t.Fatalf("自动关闭 reason 错误: %v", got)
	}

	// 首条评论在 30 秒前 → 未到期
	seedComment(t, &model.Comment{PostSlug: "/posts/recent", Author: "A", Email: "a@x.com", ContentText: "recent", ContentHTML: "<p>recent</p>", Status: "approved", PubDate: now - 30000})
	w = callJSON(t, "GET", "/api/comments?post_slug="+url.QueryEscape("/posts/recent"), "")
	requireStatus(t, w, 200)
	if got := decodeJSON(t, w)["data"].(map[string]interface{})["comments_closed"]; got != false {
		t.Fatalf("30 秒前的首条评论不应自动关闭")
	}
}

func TestAdminReplyWhenPostClosed(t *testing.T) {
	resetState(t)
	token := adminToken(t)
	setSetting(t, "admin_email", "admin@example.com")
	seedComment(t, &model.Comment{PostSlug: "/posts/closed", Author: "A", Email: "a@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})
	w := callWithToken(t, "POST", "/admin/posts/close", `{"post_slug":"/posts/closed"}`, token)
	requireStatus(t, w, 200)
	w = callWithToken(t, "POST", "/admin/comments/reply", `{"post_slug":"/posts/closed","content":"管理员回复"}`, token)
	requireStatus(t, w, 200)
}
