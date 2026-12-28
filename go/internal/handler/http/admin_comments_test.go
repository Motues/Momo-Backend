package http

import (
	"fmt"
	"strings"
	"testing"

	"momo-backend-go/internal/model"
)

type adminCommentItem struct {
	ID          int64   `json:"id"`
	PubDate     string  `json:"pubDate"`
	PostSlug    string  `json:"postSlug"`
	Author      string  `json:"author"`
	Email       string  `json:"email"`
	URL         *string `json:"url"`
	Avatar      string  `json:"avatar"`
	IPAddress   *string `json:"ipAddress"`
	OS          *string `json:"os"`
	Browser     *string `json:"browser"`
	ContentText string  `json:"contentText"`
	ContentHtml string  `json:"contentHtml"`
	Status      string  `json:"status"`
	LikeCount   int64   `json:"likeCount"`
}

type adminCommentsPayload struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    struct {
		Comments   []adminCommentItem `json:"comments"`
		Pagination struct {
			Page      int   `json:"page"`
			Limit     int   `json:"limit"`
			TotalPage int64 `json:"totalPage"`
		} `json:"pagination"`
	} `json:"data"`
}

// seedAdminComments 写入 n 条评论，pub_date 依次递减以便校验排序
func seedAdminComments(t *testing.T, n int, status string) {
	t.Helper()
	for i := 0; i < n; i++ {
		seedComment(t, &model.Comment{
			PostSlug:    fmt.Sprintf("/p%d", i),
			Author:      fmt.Sprintf("author%d", i),
			Email:       fmt.Sprintf("a%d@x.com", i),
			URL:         strPtr("https://x.com"),
			IPAddress:   strPtr("203.0.113.1"),
			OS:          strPtr("Windows 10"),
			Browser:     strPtr("Chrome 120"),
			ContentText: fmt.Sprintf("内容%d", i),
			ContentHTML: fmt.Sprintf("<p>内容%d</p>", i),
			Status:      status,
			PubDate:     int64(1_700_000_000_000 - i*1000),
		})
	}
}

// ---------------------------------------------------------------------------
// GET /admin/comments/list
// ---------------------------------------------------------------------------

func TestListAllComments(t *testing.T) {
	resetState(t)
	seedAdminComments(t, 3, "approved")
	token := adminToken(t)

	w := callWithToken(t, "GET", "/admin/comments/list", "", token)
	requireStatus(t, w, 200)

	var payload adminCommentsPayload
	decodeInto(t, w, &payload)

	if payload.Code != 200 || payload.Message != "Comments fetched successfully" {
		t.Errorf("响应头字段不正确: code=%d message=%q", payload.Code, payload.Message)
	}
	if len(payload.Data.Comments) != 3 {
		t.Fatalf("应返回 3 条评论，实际 %d 条", len(payload.Data.Comments))
	}
	if payload.Data.Pagination.Page != 1 || payload.Data.Pagination.Limit != 10 {
		t.Errorf("默认分页应为 page=1 limit=10，实际 %+v", payload.Data.Pagination)
	}
	if payload.Data.Pagination.TotalPage != 1 {
		t.Errorf("totalPage 期望 1，实际 %d", payload.Data.Pagination.TotalPage)
	}

	// 按 pub_date 降序（最新的在前）
	for i := 1; i < len(payload.Data.Comments); i++ {
		if payload.Data.Comments[i].PubDate >= payload.Data.Comments[i-1].PubDate {
			t.Errorf("评论应按时间降序返回: %q, %q", payload.Data.Comments[i-1].PubDate, payload.Data.Comments[i].PubDate)
			break
		}
	}

	first := payload.Data.Comments[0]
	if first.PostSlug != "/p0" || first.Author != "author0" || first.Email != "a0@x.com" {
		t.Errorf("字段映射不正确: %+v", first)
	}
	if first.Status != "approved" {
		t.Errorf("status 应为 approved，实际 %q", first.Status)
	}
	if first.URL == nil || *first.URL != "https://x.com" {
		t.Errorf("url 映射不正确: %v", first.URL)
	}
	// 后台头像默认走内置默认源（open.motues.top + cravatar/beam）
	if want := "https://open.motues.top/avatar?name=ca2c72b0c941af29019c38c49d596565&mode=cravatar&variant=beam"; first.Avatar != want {
		t.Errorf("avatar 映射不正确: 期望 %q，实际 %q", want, first.Avatar)
	}
	if first.IPAddress == nil || *first.IPAddress != "203.0.113.1" {
		t.Errorf("ipAddress 映射不正确: %v", first.IPAddress)
	}
	if first.OS == nil || *first.OS != "Windows 10" || first.Browser == nil || *first.Browser != "Chrome 120" {
		t.Errorf("os/browser 映射不正确: %v / %v", first.OS, first.Browser)
	}
	if first.ContentText != "内容0" || first.ContentHtml != "<p>内容0</p>" {
		t.Errorf("正文字段映射不正确: %q / %q", first.ContentText, first.ContentHtml)
	}
	if !strings.HasSuffix(first.PubDate, "Z") || len(first.PubDate) != 24 {
		t.Errorf("pubDate 应为毫秒 ISO（UTC），实际 %q", first.PubDate)
	}
}

// TestListAllCommentsLikeCount 管理端评论列表对**当页**评论聚合出 likeCount
// （无论点赞开关是否开启都下发，无点赞为 0；见 doc/comment_features.md 第 5 节）。
func TestListAllCommentsLikeCount(t *testing.T) {
	resetState(t)

	first := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 2000,
	})
	second := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "b", Email: "b@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})

	// 3 个不同访客赞 first、1 个赞 second（点赞开关无需开启：后台始终显示计数）
	for _, hash := range []string{"hash-1", "hash-2", "hash-3"} {
		if err := testRepo.AddLike(t.Context(), first.ID, hash); err != nil {
			t.Fatalf("写入点赞失败: %v", err)
		}
	}
	if err := testRepo.AddLike(t.Context(), second.ID, "hash-1"); err != nil {
		t.Fatalf("写入点赞失败: %v", err)
	}

	token := adminToken(t)
	w := callWithToken(t, "GET", "/admin/comments/list", "", token)
	requireStatus(t, w, 200)

	var payload adminCommentsPayload
	decodeInto(t, w, &payload)
	if len(payload.Data.Comments) != 2 {
		t.Fatalf("应返回 2 条评论，实际 %d 条", len(payload.Data.Comments))
	}
	byID := map[int64]adminCommentItem{}
	for _, item := range payload.Data.Comments {
		byID[item.ID] = item
	}
	if got := byID[first.ID].LikeCount; got != 3 {
		t.Errorf("first.likeCount 期望 3，实际 %d", got)
	}
	if got := byID[second.ID].LikeCount; got != 1 {
		t.Errorf("second.likeCount 期望 1，实际 %d", got)
	}

	// 无点赞的评论必须是 0（字段始终存在）
	third := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "c", Email: "c@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 3000,
	})
	payload = adminCommentsPayload{}
	decodeInto(t, callWithToken(t, "GET", "/admin/comments/list", "", token), &payload)
	for _, item := range payload.Data.Comments {
		if item.ID == third.ID && item.LikeCount != 0 {
			t.Errorf("无点赞评论的 likeCount 期望 0，实际 %d", item.LikeCount)
		}
	}
}

func TestListAllCommentsLikeCountIncludesBloggerLiked(t *testing.T) {
	resetState(t)
	likedByBlogger := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "blogger-liked", Email: "bl@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 2000,
		BloggerLiked: 1,
	})
	seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "plain", Email: "plain@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})

	token := adminToken(t)
	w := callWithToken(t, "GET", "/admin/comments/list", "", token)
	requireStatus(t, w, 200)
	var payload adminCommentsPayload
	decodeInto(t, w, &payload)
	byID := map[int64]adminCommentItem{}
	for _, item := range payload.Data.Comments {
		byID[item.ID] = item
	}
	if got := byID[likedByBlogger.ID].LikeCount; got != 1 {
		t.Errorf("博主赞过评论 likeCount 期望 1，实际 %d", got)
	}
	for id, item := range byID {
		if id != likedByBlogger.ID && item.LikeCount != 0 {
			t.Errorf("无点赞评论 likeCount 期望 0，实际 %d", item.LikeCount)
		}
	}
}

// 后台头像不受 avatar_enabled 影响：开关只约束访客可见结果，管理面板需要它识别评论者。
func TestListAllCommentsAvatarIgnoresEnabled(t *testing.T) {
	resetState(t)
	setSetting(t, "avatar_enabled", "false")
	setSetting(t, "avatar_source", "gravatar")
	seedComment(t, &model.Comment{
		PostSlug:    "/p",
		Author:      "A",
		Email:       "a@example.com",
		ContentText: "x",
		ContentHTML: "<p>x</p>",
		Status:      "approved",
		PubDate:     1_700_000_000_000,
	})
	token := adminToken(t)

	w := callWithToken(t, "GET", "/admin/comments/list", "", token)
	requireStatus(t, w, 200)

	var payload adminCommentsPayload
	decodeInto(t, w, &payload)
	want := "https://gravatar.com/avatar/b418773a2c51fb9777a1648346fa7394?s=200&d=identicon"
	if len(payload.Data.Comments) != 1 || payload.Data.Comments[0].Avatar != want {
		t.Errorf("avatar 应为 %q，实际 %+v", want, payload.Data.Comments)
	}
}

func TestListAllCommentsPagination(t *testing.T) {
	resetState(t)
	seedAdminComments(t, 25, "approved")
	token := adminToken(t)

	for _, tc := range []struct {
		name          string
		query         string
		wantLen       int
		wantPage      int
		wantTotalPage int64
	}{
		{"第一页", "", 10, 1, 3},
		{"第二页", "?page=2", 10, 2, 3},
		{"第三页（不满）", "?page=3", 5, 3, 3},
		{"越界页返回空", "?page=99", 0, 99, 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := callWithToken(t, "GET", "/admin/comments/list"+tc.query, "", token)
			requireStatus(t, w, 200)

			var payload adminCommentsPayload
			decodeInto(t, w, &payload)

			if len(payload.Data.Comments) != tc.wantLen {
				t.Errorf("条数期望 %d，实际 %d", tc.wantLen, len(payload.Data.Comments))
			}
			if payload.Data.Pagination.Page != tc.wantPage {
				t.Errorf("page 期望 %d，实际 %d", tc.wantPage, payload.Data.Pagination.Page)
			}
			if payload.Data.Pagination.TotalPage != tc.wantTotalPage {
				t.Errorf("totalPage 期望 %d，实际 %d", tc.wantTotalPage, payload.Data.Pagination.TotalPage)
			}
		})
	}
}

func TestListAllCommentsInvalidPage(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	for _, query := range []string{"?page=0", "?page=-1", "?page=abc", "?page=", "?page=1.5", "?page=%20"} {
		t.Run(query, func(t *testing.T) {
			w := callWithToken(t, "GET", "/admin/comments/list"+query, "", token)
			requireStatus(t, w, 400)
			requireBodyCode(t, w, 400)

			m := decodeJSON(t, w)
			if m["message"] != "Invalid query parameters" {
				t.Errorf("message 期望 Invalid query parameters，实际 %v", m["message"])
			}
		})
	}
}

func TestListAllCommentsStatusFilter(t *testing.T) {
	resetState(t)
	for i := 0; i < 3; i++ {
		seedComment(t, &model.Comment{
			PostSlug: "/p", Author: fmt.Sprintf("a%d", i), Email: fmt.Sprintf("a%d@x.com", i),
			ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: int64(1000 + i),
		})
	}
	for i := 0; i < 2; i++ {
		seedComment(t, &model.Comment{
			PostSlug: "/p", Author: fmt.Sprintf("p%d", i), Email: fmt.Sprintf("p%d@x.com", i),
			ContentText: "t", ContentHTML: "<p>t</p>", Status: "pending", PubDate: int64(2000 + i),
		})
	}
	seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "d", Email: "d@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "deleted", PubDate: 3000,
	})

	token := adminToken(t)
	for _, tc := range []struct {
		name          string
		query         string
		wantLen       int
		wantTotalPage int64
	}{
		{"不过滤返回全部", "", 6, 1},
		{"approved", "?status=approved", 3, 1},
		{"pending", "?status=pending", 2, 1},
		{"deleted", "?status=deleted", 1, 1},
		{"rejected 无数据", "?status=rejected", 0, 0},
		{"未知状态无数据", "?status=hacked", 0, 0},
		{"SQL 注入式状态无数据", "?status=" + queryEscape("' OR 1=1 --"), 0, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := callWithToken(t, "GET", "/admin/comments/list"+tc.query, "", token)
			requireStatus(t, w, 200)

			var payload adminCommentsPayload
			decodeInto(t, w, &payload)

			if len(payload.Data.Comments) != tc.wantLen {
				t.Errorf("条数期望 %d，实际 %d", tc.wantLen, len(payload.Data.Comments))
			}
			if payload.Data.Pagination.TotalPage != tc.wantTotalPage {
				t.Errorf("totalPage 期望 %d，实际 %d", tc.wantTotalPage, payload.Data.Pagination.TotalPage)
			}
		})
	}
}

// ---------------------------------------------------------------------------
// PUT /admin/comments/status
// ---------------------------------------------------------------------------

func TestUpdateCommentStatus(t *testing.T) {
	for _, status := range []string{"approved", "pending", "rejected", "deleted"} {
		t.Run("设置为 "+status, func(t *testing.T) {
			resetState(t)
			c := seedComment(t, &model.Comment{
				PostSlug: "/p", Author: "a", Email: "a@x.com",
				ContentText: "t", ContentHTML: "<p>t</p>", Status: "pending", PubDate: 1000,
			})

			token := adminToken(t)
			w := callWithToken(t, "PUT", fmt.Sprintf("/admin/comments/status?id=%d&status=%s", c.ID, queryEscape(status)), "", token)
			requireStatus(t, w, 200)
			requireBodyCode(t, w, 200)

			m := decodeJSON(t, w)
			if m["message"] != "Comment status updated" {
				t.Errorf("message 期望 Comment status updated，实际 %v", m["message"])
			}
			if got := commentByID(t, c.ID).Status; got != status {
				t.Errorf("数据库状态期望 %q，实际 %q", status, got)
			}
		})
	}
}

func TestUpdateCommentStatusInvalidEnum(t *testing.T) {
	resetState(t)
	c := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
	token := adminToken(t)

	for _, status := range []string{"hacked", "APPROVED", "Approved", " approved", "approved ", "", "spam", "0", "1"} {
		t.Run("status="+status, func(t *testing.T) {
			w := callWithToken(t, "PUT",
				fmt.Sprintf("/admin/comments/status?id=%d&status=%s", c.ID, queryEscape(status)), "", token)
			requireStatus(t, w, 400)
			requireBodyCode(t, w, 400)

			m := decodeJSON(t, w)
			msg, _ := m["message"].(string)
			if !strings.Contains(msg, "Invalid status") {
				t.Errorf("message 应说明状态非法，实际 %q", msg)
			}
			if got := commentByID(t, c.ID).Status; got != "approved" {
				t.Errorf("非法状态不应写库，实际 %q", got)
			}
		})
	}
}

func TestUpdateCommentStatusInvalidID(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	for _, query := range []string{"", "?status=approved", "?id=&status=approved", "?id=abc&status=approved",
		"?id=1.5&status=approved", "?id=%20&status=approved"} {
		t.Run("query="+query, func(t *testing.T) {
			w := callWithToken(t, "PUT", "/admin/comments/status"+query, "", token)
			requireStatus(t, w, 400)
			requireBodyCode(t, w, 400)

			m := decodeJSON(t, w)
			if m["message"] != "Invalid id" {
				t.Errorf("message 期望 Invalid id，实际 %v", m["message"])
			}
		})
	}
}

func TestUpdateCommentStatusNonexistentID(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	// 不存在的 id：三端统一返回 404（与 Node/Worker 一致）
	for _, id := range []int64{0, -1, 999999} {
		w := callWithToken(t, "PUT", fmt.Sprintf("/admin/comments/status?id=%d&status=approved", id), "", token)
		requireStatus(t, w, 404)
		requireBodyCode(t, w, 404)
		if m := decodeJSON(t, w); m["message"] != "Comment not found" {
			t.Errorf("message 期望 Comment not found，实际 %v", m["message"])
		}
	}
}

func TestUpdateCommentStatusCascade(t *testing.T) {
	resetState(t)

	root := seedComment(t, &model.Comment{PostSlug: "/p", Author: "root", Email: "r@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})
	child := seedComment(t, &model.Comment{PostSlug: "/p", Author: "child", Email: "c@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 2000, ParentID: &root.ID})
	unrelated := seedComment(t, &model.Comment{PostSlug: "/p", Author: "other", Email: "o@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 3000})

	token := adminToken(t)
	w := callWithToken(t, "PUT", fmt.Sprintf("/admin/comments/status?id=%d&status=deleted", root.ID), "", token)
	requireStatus(t, w, 200)

	if got := commentByID(t, root.ID).Status; got != "deleted" {
		t.Errorf("根评论状态期望 deleted，实际 %q", got)
	}
	if got := commentByID(t, child.ID).Status; got != "deleted" {
		t.Errorf("子评论应级联为 deleted，实际 %q", got)
	}
	if got := commentByID(t, unrelated.ID).Status; got != "approved" {
		t.Errorf("无关评论不应被级联修改，实际 %q", got)
	}

	// approved 不级联
	root2 := seedComment(t, &model.Comment{PostSlug: "/p2", Author: "root", Email: "r@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "pending", PubDate: 4000})
	child2 := seedComment(t, &model.Comment{PostSlug: "/p2", Author: "child", Email: "c@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "pending", PubDate: 5000, ParentID: &root2.ID})
	w = callWithToken(t, "PUT", fmt.Sprintf("/admin/comments/status?id=%d&status=approved", root2.ID), "", token)
	requireStatus(t, w, 200)
	if got := commentByID(t, child2.ID).Status; got != "pending" {
		t.Errorf("approved 不应级联，实际 %q", got)
	}
}

// ---------------------------------------------------------------------------
// PUT /admin/comments/edit
// ---------------------------------------------------------------------------

func TestUpdateCommentContent(t *testing.T) {
	resetState(t)
	c := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "old", Email: "old@x.com", URL: strPtr("https://old.com"),
		ContentText: "old text", ContentHTML: "<p>old text</p>", Status: "approved", PubDate: 1000,
	})
	token := adminToken(t)

	body := fmt.Sprintf(`{"id":%d,"author":"新作者","email":"new@x.com","content_text":"**新内容**","url":"https://new.com"}`, c.ID)
	w := callWithToken(t, "PUT", "/admin/comments/edit", body, token)
	requireStatus(t, w, 200)
	requireBodyCode(t, w, 200)

	got := commentByID(t, c.ID)
	if got.Author != "新作者" || got.Email != "new@x.com" {
		t.Errorf("作者/邮箱未更新: %+v", got)
	}
	if got.ContentText != "**新内容**" {
		t.Errorf("content_text 期望原始文本，实际 %q", got.ContentText)
	}
	// 只改 content_text 时应自动重渲染 content_html
	if !strings.Contains(got.ContentHTML, "<strong>新内容</strong>") {
		t.Errorf("content_html 应自动按 markdown 重渲染，实际 %q", got.ContentHTML)
	}
	if got.URL == nil || *got.URL != "https://new.com" {
		t.Errorf("url 未更新: %v", got.URL)
	}
	// 未传的字段保持原值
	if got.Status != "approved" || got.PubDate != 1000 || got.PostSlug != "/p" {
		t.Errorf("未传字段不应变化: %+v", got)
	}
}

func TestUpdateCommentContentHTMLIsSanitized(t *testing.T) {
	resetState(t)
	c := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
	token := adminToken(t)

	body := fmt.Sprintf(`{"id":%d,"content_html":"<p>ok</p><script>alert(1)</script><img src=x onerror=alert(1)>"}`, c.ID)
	w := callWithToken(t, "PUT", "/admin/comments/edit", body, token)
	requireStatus(t, w, 200)

	got := commentByID(t, c.ID)
	if !strings.Contains(got.ContentHTML, "<p>ok</p>") {
		t.Errorf("正常 HTML 应保留，实际 %q", got.ContentHTML)
	}
	lower := strings.ToLower(got.ContentHTML)
	for _, bad := range []string{"<script", "onerror"} {
		if strings.Contains(lower, bad) {
			t.Errorf("后台写入路径也必须净化，残留 %q: %q", bad, got.ContentHTML)
		}
	}
}

func TestUpdateCommentPostSlug(t *testing.T) {
	resetState(t)
	c := seedComment(t, &model.Comment{
		PostSlug: "/old", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
	token := adminToken(t)

	body := fmt.Sprintf(`{"id":%d,"post_slug":"  /new  "}`, c.ID)
	w := callWithToken(t, "PUT", "/admin/comments/edit", body, token)
	requireStatus(t, w, 200)
	requireBodyCode(t, w, 200)
	if got := commentByID(t, c.ID); got.PostSlug != "/new" {
		t.Errorf("post_slug 期望去除两端空白后保存 /new，实际 %q", got.PostSlug)
	}

	empty := fmt.Sprintf(`{"id":%d,"post_slug":"   "}`, c.ID)
	w = callWithToken(t, "PUT", "/admin/comments/edit", empty, token)
	requireStatus(t, w, 400)
	m := decodeJSON(t, w)
	if m["message"] != "post_slug is required" {
		t.Errorf("message 期望 post_slug is required，实际 %v", m["message"])
	}
}

func TestUpdateCommentSanitizesAuthorAndURL(t *testing.T) {
	resetState(t)
	c := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com", URL: strPtr("https://old.com"),
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
	token := adminToken(t)

	body := fmt.Sprintf(`{"id":%d,"author":"<script>alert(1)</script>正常","url":"javascript:alert(1)"}`, c.ID)
	w := callWithToken(t, "PUT", "/admin/comments/edit", body, token)
	requireStatus(t, w, 200)

	got := commentByID(t, c.ID)
	if strings.Contains(strings.ToLower(got.Author), "<script") {
		t.Errorf("author 应被清洗，实际 %q", got.Author)
	}
	// javascript: 被白名单拒绝后写入空值（记录：与提交接口写 NULL 不同）
	var url string
	if err := testDB.Get(&url, "SELECT COALESCE(url, '') FROM Comment WHERE id = ?", c.ID); err != nil {
		t.Fatalf("读取 url 失败: %v", err)
	}
	if url != "" {
		t.Errorf("危险 url 应被清空，实际 %q", url)
	}
}

func TestUpdateCommentRequiresFields(t *testing.T) {
	resetState(t)
	c := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
	token := adminToken(t)

	for _, tc := range []struct {
		name string
		body string
	}{
		{"只有 id", fmt.Sprintf(`{"id":%d}`, c.ID)},
		{"所有可选字段为 null", fmt.Sprintf(`{"id":%d,"author":null,"email":null,"content_text":null,"content_html":null,"url":null}`, c.ID)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := callWithToken(t, "PUT", "/admin/comments/edit", tc.body, token)
			requireStatus(t, w, 400)
			requireBodyCode(t, w, 400)

			m := decodeJSON(t, w)
			if m["message"] != "No fields to update" {
				t.Errorf("message 期望 No fields to update，实际 %v", m["message"])
			}
		})
	}
}

func TestUpdateCommentInvalidBody(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	for _, tc := range []struct {
		name string
		body string
	}{
		{"空请求体", ""},
		{"非法 JSON", "{"},
		{"JSON 数组", "[]"},
		{"缺少 id", `{"author":"x"}`},
		{"id 为 0（required 失败）", `{"id":0,"author":"x"}`},
		{"id 为字符串", `{"id":"abc","author":"x"}`},
		{"id 为 null", `{"id":null,"author":"x"}`},
		{"author 类型错误", `{"id":1,"author":123}`},
		{"content_text 类型错误", `{"id":1,"content_text":[]}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := callWithToken(t, "PUT", "/admin/comments/edit", tc.body, token)
			requireStatus(t, w, 400)
			requireBodyCode(t, w, 400)
		})
	}
}

func TestUpdateCommentLengthLimits(t *testing.T) {
	resetState(t)
	c := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
	token := adminToken(t)

	for _, tc := range []struct {
		name       string
		body       string
		wantStatus int
	}{
		{"author 恰好 100 个字符", fmt.Sprintf(`{"id":%d,"author":%q}`, c.ID, strings.Repeat("名", 100)), 200},
		{"author 101 个字符", fmt.Sprintf(`{"id":%d,"author":%q}`, c.ID, strings.Repeat("名", 101)), 400},
		{"content_text 恰好 2000 个字符", fmt.Sprintf(`{"id":%d,"content_text":%q}`, c.ID, strings.Repeat("字", 2000)), 200},
		{"content_text 2001 个字符", fmt.Sprintf(`{"id":%d,"content_text":%q}`, c.ID, strings.Repeat("字", 2001)), 400},
		{"content_html 恰好 50000 字节", fmt.Sprintf(`{"id":%d,"content_html":%q}`, c.ID, strings.Repeat("a", 50000)), 200},
		{"content_html 50001 字节", fmt.Sprintf(`{"id":%d,"content_html":%q}`, c.ID, strings.Repeat("a", 50001)), 400},
		{"url 恰好 500 字节", fmt.Sprintf(`{"id":%d,"url":"https://a.com/%s"}`, c.ID, strings.Repeat("u", 486)), 200},
		{"url 501 字节", fmt.Sprintf(`{"id":%d,"url":"https://a.com/%s"}`, c.ID, strings.Repeat("u", 487)), 400},
		{"email 恰好 254 字节", fmt.Sprintf(`{"id":%d,"email":%q}`, c.ID, strings.Repeat("a", 248)+"@b.com"), 200},
		{"email 255 字节", fmt.Sprintf(`{"id":%d,"email":%q}`, c.ID, strings.Repeat("a", 249)+"@b.com"), 400},
		{"post_slug 恰好 200 个字符", fmt.Sprintf(`{"id":%d,"post_slug":%q}`, c.ID, strings.Repeat("文", 200)), 200},
		{"post_slug 201 个字符", fmt.Sprintf(`{"id":%d,"post_slug":%q}`, c.ID, strings.Repeat("文", 201)), 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := callWithToken(t, "PUT", "/admin/comments/edit", tc.body, token)
			requireStatus(t, w, tc.wantStatus)
			if tc.wantStatus == 400 {
				m := decodeJSON(t, w)
				if m["message"] != "Field length limit exceeded" {
					t.Errorf("message 期望 Field length limit exceeded，实际 %v", m["message"])
				}
			}
		})
	}
}

func TestUpdateCommentNonexistentID(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	// 不存在的 id：三端统一返回 404（与 Node/Worker 一致）
	w := callWithToken(t, "PUT", "/admin/comments/edit", `{"id":999999,"author":"x"}`, token)
	requireStatus(t, w, 404)
	requireBodyCode(t, w, 404)
	if m := decodeJSON(t, w); m["message"] != "Comment not found" {
		t.Errorf("message 期望 Comment not found，实际 %v", m["message"])
	}
}

// ---------------------------------------------------------------------------
// PUT /admin/comments/post-slug
// ---------------------------------------------------------------------------

func TestMigrateCommentsPostSlug(t *testing.T) {
	resetState(t)
	root := seedComment(t, &model.Comment{
		PostSlug: "/posts/old", Author: "root", Email: "root@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
	child := seedComment(t, &model.Comment{
		PostSlug: "/posts/old", Author: "child", Email: "child@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", ParentID: &root.ID, Status: "pending", PubDate: 2000,
	})
	rejected := seedComment(t, &model.Comment{
		PostSlug: "/posts/old", Author: "rejected", Email: "r@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "rejected", PubDate: 3000,
	})
	deleted := seedComment(t, &model.Comment{
		PostSlug: "/posts/old", Author: "deleted", Email: "d@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "deleted", PubDate: 4000,
	})
	other := seedComment(t, &model.Comment{
		PostSlug: "/posts/other", Author: "other", Email: "o@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 5000,
	})
	existingNew := seedComment(t, &model.Comment{
		PostSlug: "/posts/new", Author: "new", Email: "n@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 6000,
	})
	token := adminToken(t)

	body := `{"from_slug":"  /posts/old  ","post_slug":"  /posts/new  "}`
	w := callWithToken(t, "PUT", "/admin/comments/post-slug", body, token)
	requireStatus(t, w, 200)
	requireBodyCode(t, w, 200)

	payload := struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
		Data    struct {
			Updated int64 `json:"updated"`
		} `json:"data"`
	}{}
	decodeInto(t, w, &payload)
	if payload.Message != "Comments migrated successfully" {
		t.Errorf("message 期望 Comments migrated successfully，实际 %q", payload.Message)
	}
	if payload.Data.Updated != 4 {
		t.Errorf("updated 期望 4，实际 %d", payload.Data.Updated)
	}

	for _, c := range []*model.Comment{root, child, rejected, deleted} {
		got := commentByID(t, c.ID)
		if got.PostSlug != "/posts/new" {
			t.Errorf("评论 %d 的 post_slug 期望 /posts/new，实际 %q", c.ID, got.PostSlug)
		}
	}
	if got := commentByID(t, child.ID); got.ParentID == nil || *got.ParentID != root.ID || got.Status != "pending" {
		t.Errorf("子评论 parent_id/status 不应变化: parent=%v status=%q", got.ParentID, got.Status)
	}
	if got := commentByID(t, other.ID); got.PostSlug != "/posts/other" {
		t.Errorf("其他文章评论不应迁移，实际 %q", got.PostSlug)
	}
	if got := commentByID(t, existingNew.ID); got.PostSlug != "/posts/new" {
		t.Errorf("新文章已有评论不应变化，实际 %q", got.PostSlug)
	}

	// 幂等：旧标识下已无评论时 updated 为 0
	w = callWithToken(t, "PUT", "/admin/comments/post-slug", `{"from_slug":"/posts/old","post_slug":"/posts/new"}`, token)
	requireStatus(t, w, 200)
	decodeInto(t, w, &payload)
	if payload.Data.Updated != 0 {
		t.Errorf("重复迁移 updated 期望 0，实际 %d", payload.Data.Updated)
	}
}

func TestMigrateCommentsPostSlugValidation(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	for _, tc := range []struct {
		name    string
		body    string
		message string
	}{
		{"空请求体", "", "Invalid request parameters"},
		{"非法 JSON", "{", "Invalid request parameters"},
		{"JSON 数组", "[]", "Invalid request parameters"},
		{"缺少字段", `{}`, "Invalid request parameters"},
		{"from_slug 类型错误", `{"from_slug":1,"post_slug":"/posts/new"}`, "Invalid request parameters"},
		{"post_slug 为 null", `{"from_slug":"/posts/old","post_slug":null}`, "Invalid request parameters"},
		{"from_slug 为空", `{"from_slug":"   ","post_slug":"/posts/new"}`, "from_slug is required"},
		{"post_slug 为空", `{"from_slug":"/posts/old","post_slug":"  "}`, "post_slug is required"},
		{"post_slug 超长", fmt.Sprintf(`{"from_slug":"/posts/old","post_slug":%q}`, strings.Repeat("文", 201)), "Field length limit exceeded"},
		{"两个标识相同", `{"from_slug":"/posts/same","post_slug":"  /posts/same  "}`, "from_slug and post_slug must be different"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := callWithToken(t, "PUT", "/admin/comments/post-slug", tc.body, token)
			requireStatus(t, w, 400)
			requireBodyCode(t, w, 400)
			if m := decodeJSON(t, w); m["message"] != tc.message {
				t.Errorf("message 期望 %q，实际 %v", tc.message, m["message"])
			}
		})
	}
}
