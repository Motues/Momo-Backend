package http

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"

	"momo-backend-go/internal/pkg/utils"

	"github.com/gin-gonic/gin"
)

/*
评论点赞接口（见 doc/comment_features.md 第 3 节）。

	POST   /api/comments/:id/like  点赞（幂等）
	DELETE /api/comments/:id/like  取消点赞（幂等）

身份 = visitor_hash = sha256_hex(原始客户端 IP 字符串)，不存明文 IP；
这两个写接口**不做** allow_origin 来源校验，仅按 IP 限流（30 次 / 60 秒，key = comments:like:<ip>）。
*/

const (
	// 评论点赞限流：同一 IP 每 60 秒最多 30 次
	commentLikeRateLimit  = 30
	commentLikeRateWindow = time.Minute

	// maxSafeCommentID 评论 id 的合法上限：与 JS 的 Number.MAX_SAFE_INTEGER 一致。
	// 三端统一按 /^\d+$/ + 安全整数范围解析，超出（含超出 int64）一律 400。
	maxSafeCommentID = int64(9007199254740991)
)

// parseCommentIDParam 解析路由里的评论 id（三端口径逐字一致，见 doc/comment_features.md 第 3 节）：
//
//	/^\d+$/（十进制、无符号、无前导 +/−）且数值 > 0、且不超过 Number.MAX_SAFE_INTEGER
//
// 因此 "01" 合法（= 1，前导零不拒绝），"+1" / "-1" / "1.5" / "0" / "abc" 一律非法。
// 返回 (id, true) 表示合法；否则调用方应回 400 Invalid comment id。
func parseCommentIDParam(raw string) (int64, bool) {
	if raw == "" {
		return 0, false
	}
	// 先做字符校验再 ParseInt：strconv 会接受 "+1" / "-1"，与三端口径不符
	for i := 0; i < len(raw); i++ {
		if raw[i] < '0' || raw[i] > '9' {
			return 0, false
		}
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		// 全是数字但超出 int64：同样超出安全整数范围
		return 0, false
	}
	if id <= 0 || id > maxSafeCommentID {
		return 0, false
	}
	return id, true
}

// commentVisitorHash 计算点赞身份：sha256_hex(原始客户端 IP 字符串)。
//
// 与 Node / Worker 逐字一致（十六进制小写）；IP 已由 utils.GetClientIP 归一化，
// 因此同一访客在代理头 / TCP 对端两种取值下都能稳定去重。
func commentVisitorHash(ip string) string {
	sum := sha256.Sum256([]byte(ip))
	return hex.EncodeToString(sum[:])
}

// LikeComment POST /api/comments/:id/like
func (h *CommentHandler) LikeComment(c *gin.Context) {
	h.toggleCommentLike(c, true)
}

// UnlikeComment DELETE /api/comments/:id/like
func (h *CommentHandler) UnlikeComment(c *gin.Context) {
	h.toggleCommentLike(c, false)
}

// toggleCommentLike 点赞 / 取消点赞的共用逻辑。
//
// 错误顺序与文案（三端逐字一致）：功能关闭 403 → id 非正整数 400 → 限流 429 → 评论不存在/未审核 404。
// **限流排在查询评论之前**：不存在的 id 同样消耗配额，避免被拿来无成本探测评论是否存在；
// 成功的响应始终带最新状态：{commentId, likeCount, liked}。
func (h *CommentHandler) toggleCommentLike(c *gin.Context, like bool) {
	// 1. 功能开关 fail-closed：只有归一化后为 "true" 才算开启
	if !utils.ResolveCommentLikesEnabled(utils.GetSetting(utils.CommentLikesEnabledKey)) {
		c.JSON(http.StatusForbidden, gin.H{
			"code":    403,
			"message": "Comment likes are disabled",
		})
		return
	}

	// 2. id 必须是十进制正整数（路由参数，与既有 Gin 路由写法一致）
	id, ok := parseCommentIDParam(c.Param("id"))
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "Invalid comment id",
		})
		return
	}

	// 3. 限流（复用既有滑动窗口限流；被拒请求不计入，不会自我延长封禁）
	clientIP := utils.GetClientIP(c)
	likeRateLimit := utils.ResolveCommentLikeRateLimit(utils.GetSetting(utils.CommentLikeRateLimitKey))
	likeRateWindow := time.Duration(utils.ResolveCommentLikeRateWindowSeconds(utils.GetSetting(utils.CommentLikeRateWindowSecondsKey))) * time.Second
	if likeRateLimit > 0 && !utils.AllowRequest("comments:like:"+clientIP, likeRateLimit, likeRateWindow) {
		c.JSON(http.StatusTooManyRequests, gin.H{
			"code":    429,
			"message": "Too many requests. Please slow down.",
		})
		return
	}

	// 4. 评论必须存在且已通过审核（删除/拒绝评论等同不存在）
	comment, err := h.Repo.GetByID(c.Request.Context(), id)
	if err != nil || comment.Status != "approved" {
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			log.Printf("[ERROR] 点赞查询评论失败 id=%d: %v", id, err)
		}
		c.JSON(http.StatusNotFound, gin.H{
			"code":    404,
			"message": "Comment not found",
		})
		return
	}

	// 5. 幂等写入 / 删除：(comment_id, visitor_hash) 唯一索引保证同一访客只有一行
	visitorHash := commentVisitorHash(clientIP)
	if like {
		err = h.Repo.AddLike(c.Request.Context(), id, visitorHash)
	} else {
		err = h.Repo.RemoveLike(c.Request.Context(), id, visitorHash)
	}
	if err != nil {
		log.Printf("[ERROR] 评论点赞写入失败 id=%d like=%v: %v", id, like, err)
		c.JSON(http.StatusInternalServerError, gin.H{
			"code":    500,
			"message": "Failed to update comment like",
		})
		return
	}

	// 6. 返回最新状态（重复 like / 重复 unlike 都返回 200 与最新计数）
	likeCount, err := h.Repo.GetLikeCountForComment(c.Request.Context(), id)
	if err != nil {
		log.Printf("[ERROR] 点赞计数查询失败 id=%d: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{
			"code":    500,
			"message": "Failed to update comment like",
		})
		return
	}

	message := "Comment liked"
	if !like {
		message = "Comment unliked"
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": message,
		"data": gin.H{
			"commentId": id,
			"likeCount": likeCount,
			"liked":     like,
		},
	})
}
