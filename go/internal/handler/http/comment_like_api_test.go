package http

import (
	"fmt"
	"strings"
	"testing"

	"momo-backend-go/internal/model"
)

/*
评论点赞接口（见 doc/comment_features.md 第 3 节）：

	POST   /api/comments/:id/like
	DELETE /api/comments/:id/like

错误顺序 / 文案三端逐字一致：403 功能关闭 → 400 id 非法 → 429 限流 → 404 评论不存在或未审核
（30 次 / 60 秒 / IP，key = comments:like:<ip>；限流在查询评论之前，不存在的 id 也消耗配额）。
like / unlike 都幂等。id 口径为 /^\d+$/ 且 > 0、在安全整数范围内。
*/

type commentLikePayload struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    struct {
		CommentID int64 `json:"commentId"`
		LikeCount int64 `json:"likeCount"`
		Liked     bool  `json:"liked"`
	} `json:"data"`
}

// enableCommentLikes 打开评论点赞开关
func enableCommentLikes(t *testing.T) {
	t.Helper()
	setSetting(t, "comment_likes_enabled", "true")
}

// seedApprovedForLike 写入一条已审核评论并返回
func seedApprovedForLike(t *testing.T) *model.Comment {
	t.Helper()
	return seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
	})
}

func TestCommentLikeHappyPathAndIdempotency(t *testing.T) {
	resetState(t)
	enableCommentLikes(t)
	comment := seedApprovedForLike(t)

	ipA := nextIP() + ":1234"
	ipB := nextIP() + ":1234"

	// 第一次点赞
	w := callFromIP(t, "POST", fmt.Sprintf("/api/comments/%d/like", comment.ID), "", ipA)
	requireStatus(t, w, 200)
	var payload commentLikePayload
	decodeInto(t, w, &payload)
	if payload.Code != 200 || payload.Message != "Comment liked" {
		t.Errorf("响应头不正确: %+v", payload)
	}
	if payload.Data.CommentID != comment.ID || payload.Data.LikeCount != 1 || !payload.Data.Liked {
		t.Errorf("首次点赞 data 不正确: %+v", payload.Data)
	}

	// 重复点赞（同一 IP）：幂等，计数仍为 1
	w = callFromIP(t, "POST", fmt.Sprintf("/api/comments/%d/like", comment.ID), "", ipA)
	requireStatus(t, w, 200)
	payload = commentLikePayload{}
	decodeInto(t, w, &payload)
	if payload.Data.LikeCount != 1 || !payload.Data.Liked {
		t.Errorf("重复点赞应幂等（count=1, liked=true），实际 %+v", payload.Data)
	}

	// 另一 IP 点赞：计数 +1
	w = callFromIP(t, "POST", fmt.Sprintf("/api/comments/%d/like", comment.ID), "", ipB)
	requireStatus(t, w, 200)
	payload = commentLikePayload{}
	decodeInto(t, w, &payload)
	if payload.Data.LikeCount != 2 || !payload.Data.Liked {
		t.Errorf("第二个访客点赞后 count 应为 2，实际 %+v", payload.Data)
	}

	// 取消点赞：幂等
	w = callFromIP(t, "DELETE", fmt.Sprintf("/api/comments/%d/like", comment.ID), "", ipA)
	requireStatus(t, w, 200)
	payload = commentLikePayload{}
	decodeInto(t, w, &payload)
	if payload.Message != "Comment unliked" || payload.Data.Liked || payload.Data.LikeCount != 1 {
		t.Errorf("取消点赞响应不正确: %+v", payload)
	}
	w = callFromIP(t, "DELETE", fmt.Sprintf("/api/comments/%d/like", comment.ID), "", ipA)
	requireStatus(t, w, 200)
	payload = commentLikePayload{}
	decodeInto(t, w, &payload)
	if payload.Data.LikeCount != 1 || payload.Data.Liked {
		t.Errorf("重复取消应幂等（count=1, liked=false），实际 %+v", payload.Data)
	}

	// 数据库里只剩另一访客的一行；visitor_hash 存的是 sha256(IP) 而不是明文 IP
	var rows int
	if err := testDB.Get(&rows, `SELECT COUNT(*) FROM "CommentLike" WHERE comment_id = ?`, comment.ID); err != nil {
		t.Fatalf("统计点赞行失败: %v", err)
	}
	if rows != 1 {
		t.Errorf("同一 (comment_id, visitor_hash) 应只有一行，实际 %d 行", rows)
	}
	var hash string
	if err := testDB.Get(&hash, `SELECT visitor_hash FROM "CommentLike" WHERE comment_id = ?`, comment.ID); err != nil {
		t.Fatalf("读取 visitor_hash 失败: %v", err)
	}
	if strings.Contains(hash, ".") || strings.Contains(hash, ":") {
		t.Errorf("visitor_hash 不应是明文 IP，实际 %q", hash)
	}
	if len(hash) != 64 {
		t.Errorf("visitor_hash 应为 sha256 十六进制（64 字符），实际 %q（长度 %d）", hash, len(hash))
	}
	if want := commentVisitorHash(strings.TrimSuffix(ipB, ":1234")); hash != want {
		t.Errorf("visitor_hash 应为 sha256(原始 IP)，期望 %q，实际 %q", want, hash)
	}
}

func TestCommentLikeIncludesBloggerLiked(t *testing.T) {
	resetState(t)
	enableCommentLikes(t)
	comment := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "a", Email: "a@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "approved", PubDate: 1000,
		BloggerLiked: 1,
	})
	ip := nextIP() + ":1234"

	w := callFromIP(t, "POST", fmt.Sprintf("/api/comments/%d/like", comment.ID), "", ip)
	requireStatus(t, w, 200)
	var payload commentLikePayload
	decodeInto(t, w, &payload)
	if payload.Data.LikeCount != 2 || !payload.Data.Liked {
		t.Errorf("博主赞过时首次访客点赞 count 应为 2，实际 %+v", payload.Data)
	}

	w = callFromIP(t, "DELETE", fmt.Sprintf("/api/comments/%d/like", comment.ID), "", ip)
	requireStatus(t, w, 200)
	payload = commentLikePayload{}
	decodeInto(t, w, &payload)
	if payload.Data.LikeCount != 1 || payload.Data.Liked {
		t.Errorf("取消访客赞后仍保留博主赞 count=1，实际 %+v", payload.Data)
	}
}

func TestCommentLikeDisabled(t *testing.T) {
	resetState(t)
	comment := seedApprovedForLike(t)

	// 未开启（默认关闭，fail-closed）；脏值 / 空值一律按关闭处理
	for _, value := range []string{"", "false", "1", "yes", "garbage"} {
		setSetting(t, "comment_likes_enabled", value)
		w := callJSON(t, "POST", fmt.Sprintf("/api/comments/%d/like", comment.ID), "")
		requireStatus(t, w, 403)
		m := decodeJSON(t, w)
		if m["code"] != float64(403) || m["message"] != "Comment likes are disabled" {
			t.Errorf("likes_enabled=%q 时应返回 403 Comment likes are disabled，实际 %v", value, m)
		}
		w = callJSON(t, "DELETE", fmt.Sprintf("/api/comments/%d/like", comment.ID), "")
		requireStatus(t, w, 403)
	}

	var rows int
	if err := testDB.Get(&rows, `SELECT COUNT(*) FROM "CommentLike"`); err != nil {
		t.Fatalf("统计点赞行失败: %v", err)
	}
	if rows != 0 {
		t.Errorf("功能关闭时不应写入点赞，实际 %d 行", rows)
	}
}

func TestCommentLikeInvalidID(t *testing.T) {
	resetState(t)
	enableCommentLikes(t)

	// 三端口径 /^\d+$/ 且 > 0、在安全整数范围内：+1 / -1 / 1.5 / 0 / 前导符号 / 超安全整数 都非法
	for _, id := range []string{"abc", "0", "-1", "+1", "1.5", "%20", "9007199254740992", "999999999999999999999999"} {
		t.Run("id="+id, func(t *testing.T) {
			for _, method := range []string{"POST", "DELETE"} {
				w := callFromIP(t, method, "/api/comments/"+id+"/like", "", nextIP()+":1234")
				requireStatus(t, w, 400)
				requireBodyCode(t, w, 400)
				m := decodeJSON(t, w)
				if m["message"] != "Invalid comment id" {
					t.Errorf("%s id=%q message 期望 Invalid comment id，实际 %v", method, id, m["message"])
				}
			}
		})
	}
}

// TestCommentLikeLeadingZeroID 前导零符合 /^\d+$/："01" 解析为 1（与 Node/Worker 一致）。
func TestCommentLikeLeadingZeroID(t *testing.T) {
	resetState(t)
	enableCommentLikes(t)
	comment := seedApprovedForLike(t)
	if comment.ID != 1 {
		t.Fatalf("前置条件：resetState 后第一条评论 id 应为 1，实际 %d", comment.ID)
	}

	w := callFromIP(t, "POST", "/api/comments/01/like", "", nextIP()+":1234")
	requireStatus(t, w, 200)
	var payload commentLikePayload
	decodeInto(t, w, &payload)
	if payload.Data.CommentID != comment.ID || payload.Data.LikeCount != 1 || !payload.Data.Liked {
		t.Errorf("前导零 id 应解析为 %d，实际 %+v", comment.ID, payload.Data)
	}
}

func TestCommentLikeCommentNotFound(t *testing.T) {
	resetState(t)
	enableCommentLikes(t)

	pending := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "p", Email: "p@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "pending", PubDate: 1000,
	})
	rejected := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "r", Email: "r@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "rejected", PubDate: 2000,
	})
	deleted := seedComment(t, &model.Comment{
		PostSlug: "/p", Author: "d", Email: "d@x.com",
		ContentText: "t", ContentHTML: "<p>t</p>", Status: "deleted", PubDate: 3000,
	})

	for _, tc := range []struct {
		name string
		id   int64
	}{
		{"不存在的 id", 999999},
		{"待审核评论", pending.ID},
		{"被拒评论", rejected.ID},
		{"已删除评论", deleted.ID},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, method := range []string{"POST", "DELETE"} {
				w := callFromIP(t, method, fmt.Sprintf("/api/comments/%d/like", tc.id), "", nextIP()+":1234")
				requireStatus(t, w, 404)
				requireBodyCode(t, w, 404)
				m := decodeJSON(t, w)
				if m["message"] != "Comment not found" {
					t.Errorf("%s message 期望 Comment not found，实际 %v", method, m["message"])
				}
			}
		})
	}
}

func TestCommentLikeRateLimit(t *testing.T) {
	resetState(t)
	enableCommentLikes(t)
	comment := seedApprovedForLike(t)
	addr := nextIP() + ":1234"
	target := fmt.Sprintf("/api/comments/%d/like", comment.ID)

	// 同一 IP 30 次/60 秒内允许（重复点赞也计入限流）
	for i := 0; i < 30; i++ {
		w := callFromIP(t, "POST", target, "", addr)
		if w.Code != 200 {
			t.Fatalf("第 %d 次点赞期望 200，实际 %d（body=%s）", i+1, w.Code, w.Body.String())
		}
	}

	// 第 31 次被限流
	w := callFromIP(t, "POST", target, "", addr)
	requireStatus(t, w, 429)
	requireBodyCode(t, w, 429)
	m := decodeJSON(t, w)
	if m["message"] != "Too many requests. Please slow down." {
		t.Errorf("限流文案应与其它公开接口一致，实际 %v", m["message"])
	}

	// 其他 IP 不受影响
	requireStatus(t, callFromIP(t, "POST", target, "", nextIP()+":1234"), 200)
}

// TestCommentLikeRateLimitBeforeNotFound 限流排在查询评论之前：
// 不存在的 id 也消耗配额（防无成本探测）—— 前 30 次 404，第 31 次起 429。
func TestCommentLikeRateLimitBeforeNotFound(t *testing.T) {
	resetState(t)
	enableCommentLikes(t)
	addr := nextIP() + ":1234"
	const target = "/api/comments/999999/like"

	for i := 0; i < 30; i++ {
		w := callFromIP(t, "POST", target, "", addr)
		if w.Code != 404 {
			t.Fatalf("第 %d 次请求期望 404，实际 %d（body=%s）", i+1, w.Code, w.Body.String())
		}
	}

	w := callFromIP(t, "POST", target, "", addr)
	requireStatus(t, w, 429)
	m := decodeJSON(t, w)
	if m["message"] != "Too many requests. Please slow down." {
		t.Errorf("超限后应返回 429（先于 404 判定），实际 %v", m)
	}
}
