package http

import (
	"fmt"
	"strings"
	"testing"

	"momo-backend-go/internal/model"
)

/*
GET /api/comments 的排序 / meta / 点赞字段（见 doc/comment_features.md 第 2 节）。

排序口径：
  - 根评论 oldest → pub_date ASC, id ASC；newest → pub_date DESC, id DESC；
  - nested 回复永远 pub_date ASC, id ASC（对话顺序，逐层递归），不受根排序影响；
  - flat 整表按所选排序；分页在排序之后做。
*/

// rootAuthors 返回响应里根评论的 author 顺序
func rootAuthors(list []*commentResp) []string {
	authors := make([]string, 0, len(list))
	for _, c := range list {
		authors = append(authors, c.Author)
	}
	return authors
}

// requireAuthors 断言根评论顺序
func requireAuthors(t *testing.T, got []*commentResp, want []string) {
	t.Helper()
	gotAuthors := rootAuthors(got)
	if fmt.Sprint(gotAuthors) != fmt.Sprint(want) {
		t.Errorf("根评论顺序期望 %v，实际 %v", want, gotAuthors)
	}
}

// replyAuthors 返回某一层回复的 author 顺序
func replyAuthors(list []*commentResp) []string {
	authors := make([]string, 0, len(list))
	for _, c := range list {
		authors = append(authors, c.Author)
	}
	return authors
}

func TestGetCommentsSortOrder(t *testing.T) {
	resetState(t)

	// 按 pub_date 打乱插入：id 顺序 = 插入顺序，便于同时验证 id 次序
	seedComment(t, &model.Comment{PostSlug: "/p", Author: "r1", Email: "r1@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})
	seedComment(t, &model.Comment{PostSlug: "/p", Author: "r2", Email: "r2@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 3000})
	seedComment(t, &model.Comment{PostSlug: "/p", Author: "r3", Email: "r3@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 2000})

	get := func(query string) *commentsPayload {
		t.Helper()
		w := callJSON(t, "GET", "/api/comments?post_slug=/p"+query, "")
		requireStatus(t, w, 200)
		var payload commentsPayload
		decodeInto(t, w, &payload)
		return &payload
	}

	t.Run("缺省 sort 用设置默认值 oldest", func(t *testing.T) {
		payload := get("")
		requireAuthors(t, payload.Data.Comments, []string{"r1", "r3", "r2"})
		if payload.Data.CommentSortOrder != "oldest" {
			t.Errorf("meta comment_sort_order 期望 oldest，实际 %q", payload.Data.CommentSortOrder)
		}
	})

	t.Run("sort=oldest 按 pub_date ASC, id ASC", func(t *testing.T) {
		requireAuthors(t, get("&sort=oldest").Data.Comments, []string{"r1", "r3", "r2"})
	})

	t.Run("sort=newest 按 pub_date DESC, id DESC", func(t *testing.T) {
		requireAuthors(t, get("&sort=newest").Data.Comments, []string{"r2", "r3", "r1"})
	})

	t.Run("非法 sort 回落设置默认值（不报错）", func(t *testing.T) {
		payload := get("&sort=bogus")
		requireAuthors(t, payload.Data.Comments, []string{"r1", "r3", "r2"})

		setSetting(t, "comment_sort_order", "newest")
		payload = get("&sort=bogus")
		requireAuthors(t, payload.Data.Comments, []string{"r2", "r3", "r1"})
		// meta 永远下发设置默认值，而不是本次请求的 sort
		if payload.Data.CommentSortOrder != "newest" {
			t.Errorf("meta comment_sort_order 期望设置默认值 newest，实际 %q", payload.Data.CommentSortOrder)
		}
	})

	t.Run("设置默认 newest 时缺省 sort 即最新在前，显式 oldest 仍可覆盖", func(t *testing.T) {
		setSetting(t, "comment_sort_order", "newest")
		requireAuthors(t, get("").Data.Comments, []string{"r2", "r3", "r1"})
		requireAuthors(t, get("&sort=oldest").Data.Comments, []string{"r1", "r3", "r2"})
	})
}

func TestGetCommentsSortHottest(t *testing.T) {
	resetState(t)
	setSetting(t, "comment_likes_enabled", "true")

	old := seedComment(t, &model.Comment{PostSlug: "/p", Author: "old", Email: "o@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})
	mid := seedComment(t, &model.Comment{PostSlug: "/p", Author: "mid", Email: "m@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 2000})
	fresh := seedComment(t, &model.Comment{PostSlug: "/p", Author: "fresh", Email: "f@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 3000})

	// 旧评论 2 赞、中间 1 赞、新评论 0 赞 → 热门顺序 old, mid, fresh
	for _, id := range []int64{old.ID, old.ID, mid.ID} {
		if err := testRepo.AddLike(t.Context(), id, fmt.Sprintf("visitor-%d", id)); err != nil {
			t.Fatalf("写入点赞失败: %v", err)
		}
	}
	// 同一条评论的同一访客幂等，补第二个访客才能加计数
	if err := testRepo.AddLike(t.Context(), old.ID, "another-visitor"); err != nil {
		t.Fatalf("写入点赞失败: %v", err)
	}

	var payload commentsPayload
	decodeInto(t, callJSON(t, "GET", "/api/comments?post_slug=/p&sort=hottest", ""), &payload)
	requireAuthors(t, payload.Data.Comments, []string{"old", "mid", "fresh"})
	_ = fresh

	// 给中间那条补到 2 赞：同赞时新在前 → mid(2000) 在 old(1000) 之前
	if err := testRepo.AddLike(t.Context(), mid.ID, "another-visitor-2"); err != nil {
		t.Fatalf("写入点赞失败: %v", err)
	}
	payload = commentsPayload{}
	decodeInto(t, callJSON(t, "GET", "/api/comments?post_slug=/p&sort=hottest", ""), &payload)
	requireAuthors(t, payload.Data.Comments, []string{"mid", "old", "fresh"})
}

func TestGetCommentsSortTieBreakByID(t *testing.T) {
	resetState(t)

	// pub_date 完全相同：oldest → id ASC；newest → id DESC
	first := seedComment(t, &model.Comment{PostSlug: "/p", Author: "same-1", Email: "a@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 5000})
	second := seedComment(t, &model.Comment{PostSlug: "/p", Author: "same-2", Email: "b@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 5000})
	if second.ID <= first.ID {
		t.Fatalf("前置条件：第二条评论 id 应更大，实际 %d / %d", first.ID, second.ID)
	}

	var payload commentsPayload
	decodeInto(t, callJSON(t, "GET", "/api/comments?post_slug=/p&sort=oldest", ""), &payload)
	requireAuthors(t, payload.Data.Comments, []string{"same-1", "same-2"})

	payload = commentsPayload{}
	decodeInto(t, callJSON(t, "GET", "/api/comments?post_slug=/p&sort=newest", ""), &payload)
	requireAuthors(t, payload.Data.Comments, []string{"same-2", "same-1"})
}

func TestGetCommentsNestedRepliesAlwaysAscending(t *testing.T) {
	resetState(t)

	rootNew := seedComment(t, &model.Comment{PostSlug: "/p", Author: "root-new", Email: "rn@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 3000})
	seedComment(t, &model.Comment{PostSlug: "/p", Author: "root-old", Email: "ro@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})
	// 刻意让「pub_date 较晚」的回复先插入：排序必须按时间而不是插入顺序
	seedComment(t, &model.Comment{PostSlug: "/p", Author: "reply-late", Email: "rl@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 5000, ParentID: &rootNew.ID})
	seedComment(t, &model.Comment{PostSlug: "/p", Author: "reply-early", Email: "re@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 4000, ParentID: &rootNew.ID})

	nestedNewest := func(query string) *commentsPayload {
		t.Helper()
		w := callJSON(t, "GET", "/api/comments?post_slug=/p&sort=newest"+query, "")
		requireStatus(t, w, 200)
		var payload commentsPayload
		decodeInto(t, w, &payload)
		return &payload
	}

	t.Run("newest 下根评论倒序，但回复仍按 pub_date 升序", func(t *testing.T) {
		payload := nestedNewest("")
		requireAuthors(t, payload.Data.Comments, []string{"root-new", "root-old"})
		if len(payload.Data.Comments[0].Replies) != 2 {
			t.Fatalf("根评论应有 2 条回复，实际 %d 条", len(payload.Data.Comments[0].Replies))
		}
		got := replyAuthors(payload.Data.Comments[0].Replies)
		if fmt.Sprint(got) != fmt.Sprint([]string{"reply-early", "reply-late"}) {
			t.Errorf("回复必须恒升序，实际 %v", got)
		}
	})

	t.Run("oldest 下根评论升序，回复同样升序", func(t *testing.T) {
		w := callJSON(t, "GET", "/api/comments?post_slug=/p&sort=oldest", "")
		var payload commentsPayload
		decodeInto(t, w, &payload)
		requireAuthors(t, payload.Data.Comments, []string{"root-old", "root-new"})
		got := replyAuthors(payload.Data.Comments[1].Replies)
		if fmt.Sprint(got) != fmt.Sprint([]string{"reply-early", "reply-late"}) {
			t.Errorf("回复必须恒升序，实际 %v", got)
		}
	})

	t.Run("分页在排序之后对根评论切片", func(t *testing.T) {
		page1 := nestedNewest("&limit=1&page=1")
		requireAuthors(t, page1.Data.Comments, []string{"root-new"})
		page2 := nestedNewest("&limit=1&page=2")
		requireAuthors(t, page2.Data.Comments, []string{"root-old"})
		if page1.Data.Pagination.TotalPage != 2 {
			t.Errorf("totalPage 期望 2，实际 %d", page1.Data.Pagination.TotalPage)
		}
	})

	t.Run("flat 模式整表按所选排序", func(t *testing.T) {
		w := callJSON(t, "GET", "/api/comments?post_slug=/p&nested=false&sort=newest", "")
		var payload commentsPayload
		decodeInto(t, w, &payload)
		requireAuthors(t, payload.Data.Comments, []string{"reply-late", "reply-early", "root-new", "root-old"})
	})
}

func TestGetCommentsMetaFieldsAlwaysPresent(t *testing.T) {
	resetState(t)

	// 未配置任何设置：点赞默认关闭、默认排序 oldest、允许切换排序（fail-open）
	w := callJSON(t, "GET", "/api/comments?post_slug=/p", "")
	requireStatus(t, w, 200)
	var payload commentsPayload
	decodeInto(t, w, &payload)
	if payload.Data.CommentLikesEnabled != "false" {
		t.Errorf("meta comment_likes_enabled 期望 false，实际 %q", payload.Data.CommentLikesEnabled)
	}
	if payload.Data.CommentSortOrder != "oldest" {
		t.Errorf("meta comment_sort_order 期望 oldest，实际 %q", payload.Data.CommentSortOrder)
	}
	if payload.Data.CommentSortSwitchable != "true" {
		t.Errorf("meta comment_sort_switchable 期望 true，实际 %q", payload.Data.CommentSortSwitchable)
	}
	if fmt.Sprint(payload.Data.CommentSortOptions) != fmt.Sprint([]string{"newest", "oldest"}) {
		t.Errorf("meta comment_sort_options 期望 [newest oldest]，实际 %v", payload.Data.CommentSortOptions)
	}

	// 显式关闭排序切换：meta 必须如实下发 false
	setSetting(t, "comment_sort_switchable", " FALSE ")
	w = callJSON(t, "GET", "/api/comments?post_slug=/p", "")
	payload = commentsPayload{}
	decodeInto(t, w, &payload)
	if payload.Data.CommentSortSwitchable != "false" {
		t.Errorf("meta comment_sort_switchable 期望 false，实际 %q", payload.Data.CommentSortSwitchable)
	}

	// 配置排序选项：点赞关闭时 hottest 被移除；默认排序不命中则回落第一项
	setSetting(t, "comment_sort_options", "oldest,hottest")
	setSetting(t, "comment_sort_order", "hottest")
	w = callJSON(t, "GET", "/api/comments?post_slug=/p", "")
	payload = commentsPayload{}
	decodeInto(t, w, &payload)
	if fmt.Sprint(payload.Data.CommentSortOptions) != fmt.Sprint([]string{"oldest"}) {
		t.Errorf("点赞关闭时 meta comment_sort_options 应只剩 oldest，实际 %v", payload.Data.CommentSortOptions)
	}
	if payload.Data.CommentSortOrder != "oldest" {
		t.Errorf("默认排序不命中时应回落 oldest，实际 %q", payload.Data.CommentSortOrder)
	}

	setSetting(t, "comment_likes_enabled", "true")
	w = callJSON(t, "GET", "/api/comments?post_slug=/p", "")
	payload = commentsPayload{}
	decodeInto(t, w, &payload)
	if fmt.Sprint(payload.Data.CommentSortOptions) != fmt.Sprint([]string{"oldest", "hottest"}) {
		t.Errorf("点赞开启时 meta comment_sort_options 期望 [oldest hottest]，实际 %v", payload.Data.CommentSortOptions)
	}
	if payload.Data.CommentSortOrder != "hottest" {
		t.Errorf("默认排序命中时应保留 hottest，实际 %q", payload.Data.CommentSortOrder)
	}
}

func TestGetCommentsLikeFields(t *testing.T) {
	resetState(t)

	root := seedComment(t, &model.Comment{PostSlug: "/p", Author: "root", Email: "r@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})
	reply := seedComment(t, &model.Comment{PostSlug: "/p", Author: "reply", Email: "c@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 2000, ParentID: &root.ID})

	t.Run("功能关闭时完全不下发 likeCount / liked", func(t *testing.T) {
		w := callJSON(t, "GET", "/api/comments?post_slug=/p", "")
		requireStatus(t, w, 200)

		var payload commentsPayload
		decodeInto(t, w, &payload)
		if len(payload.Data.Comments) != 1 {
			t.Fatalf("期望 1 条根评论，实际 %d 条", len(payload.Data.Comments))
		}
		if payload.Data.Comments[0].LikeCount != nil || payload.Data.Comments[0].Liked != nil {
			t.Errorf("关闭时不应下发点赞字段: %+v", payload.Data.Comments[0])
		}
		if len(payload.Data.Comments[0].Replies) != 1 {
			t.Fatalf("期望 1 条回复，实际 %d 条", len(payload.Data.Comments[0].Replies))
		}
		if payload.Data.Comments[0].Replies[0].LikeCount != nil || payload.Data.Comments[0].Replies[0].Liked != nil {
			t.Errorf("关闭时回复也不应下发点赞字段: %+v", payload.Data.Comments[0].Replies[0])
		}
		// 原始响应里连键名都不能出现（旧前端零影响）
		for _, key := range []string{`"likeCount"`, `"liked"`} {
			if body := w.Body.String(); strings.Contains(body, key) {
				t.Errorf("关闭时响应不应包含 %s: %s", key, body)
			}
		}
	})

	t.Run("开启后按本次请求者下发 likeCount 与 liked", func(t *testing.T) {
		setSetting(t, "comment_likes_enabled", "true")
		ip := nextIP()
		addr := ip + ":1234"
		visitorHash := commentVisitorHash(ip)

		// root：本人 + 另一个访客各赞一次；reply：仅另一个访客赞
		if err := testRepo.AddLike(t.Context(), root.ID, visitorHash); err != nil {
			t.Fatalf("写入点赞失败: %v", err)
		}
		if err := testRepo.AddLike(t.Context(), root.ID, "another-visitor"); err != nil {
			t.Fatalf("写入点赞失败: %v", err)
		}
		if err := testRepo.AddLike(t.Context(), reply.ID, "another-visitor"); err != nil {
			t.Fatalf("写入点赞失败: %v", err)
		}

		w := callFromIP(t, "GET", "/api/comments?post_slug=/p", "", addr)
		requireStatus(t, w, 200)
		var payload commentsPayload
		decodeInto(t, w, &payload)
		gotRoot := payload.Data.Comments[0]
		if gotRoot.LikeCount == nil || *gotRoot.LikeCount != 2 {
			t.Errorf("root.likeCount 期望 2，实际 %v", gotRoot.LikeCount)
		}
		if gotRoot.Liked == nil || !*gotRoot.Liked {
			t.Errorf("root.liked 期望 true，实际 %v", gotRoot.Liked)
		}
		gotReply := gotRoot.Replies[0]
		if gotReply.LikeCount == nil || *gotReply.LikeCount != 1 {
			t.Errorf("reply.likeCount 期望 1，实际 %v", gotReply.LikeCount)
		}
		if gotReply.Liked == nil || *gotReply.Liked {
			t.Errorf("reply.liked 期望 false，实际 %v", gotReply.Liked)
		}

		// 换一个 IP：计数不变，但 liked 全为 false
		w = callFromIP(t, "GET", "/api/comments?post_slug=/p", "", nextIP()+":1234")
		payload = commentsPayload{}
		decodeInto(t, w, &payload)
		otherRoot := payload.Data.Comments[0]
		if otherRoot.LikeCount == nil || *otherRoot.LikeCount != 2 {
			t.Errorf("其他访客看到的 root.likeCount 期望 2，实际 %v", otherRoot.LikeCount)
		}
		if otherRoot.Liked == nil || *otherRoot.Liked {
			t.Errorf("其他访客的 root.liked 期望 false，实际 %v", otherRoot.Liked)
		}
	})

	t.Run("无点赞的评论下发 likeCount=0 / liked=false", func(t *testing.T) {
		resetState(t)
		setSetting(t, "comment_likes_enabled", "true")
		seedComment(t, &model.Comment{PostSlug: "/p", Author: "a", Email: "a@x.com", ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000})

		w := callJSON(t, "GET", "/api/comments?post_slug=/p", "")
		var payload commentsPayload
		decodeInto(t, w, &payload)
		c := payload.Data.Comments[0]
		if c.LikeCount == nil || *c.LikeCount != 0 {
			t.Errorf("无点赞时 likeCount 期望 0，实际 %v", c.LikeCount)
		}
		if c.Liked == nil || *c.Liked {
			t.Errorf("未赞时 liked 期望 false，实际 %v", c.Liked)
		}
	})
}

func TestGetCommentsBloggerLikedCountAndHottest(t *testing.T) {
	resetState(t)
	setSetting(t, "comment_likes_enabled", "true")
	setSetting(t, "blogger_like_enabled", "true")
	setSetting(t, "comment_sort_options", "oldest,hottest")
	setSetting(t, "comment_sort_order", "hottest")

	bloggerLiked := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "liked", Email: "l@x.com", ContentText: "t", ContentHTML: "<p>t</p>",
		Status: "approved", PubDate: 1000, BloggerLiked: 1,
	})
	seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "plain", Email: "p@x.com", ContentText: "t", ContentHTML: "<p>t</p>",
		Status: "approved", PubDate: 2000,
	})

	w := callJSON(t, "GET", "/api/comments?post_slug=/p&nested=false&sort=hottest", "")
	requireStatus(t, w, 200)
	var payload commentsPayload
	decodeInto(t, w, &payload)
	if len(payload.Data.Comments) != 2 {
		t.Fatalf("应返回 2 条评论，实际 %d 条", len(payload.Data.Comments))
	}
	first := payload.Data.Comments[0]
	if first.ID != bloggerLiked.ID {
		t.Errorf("最热门排序应把博主赞过的评论排第一（id=%d），实际 %d", bloggerLiked.ID, first.ID)
	}
	if first.LikeCount == nil || *first.LikeCount != 1 {
		t.Errorf("博主赞过评论 likeCount 期望 1，实际 %v", first.LikeCount)
	}
	if second := payload.Data.Comments[1]; second.LikeCount == nil || *second.LikeCount != 0 {
		t.Errorf("无点赞评论 likeCount 期望 0，实际 %v", second.LikeCount)
	}
}
