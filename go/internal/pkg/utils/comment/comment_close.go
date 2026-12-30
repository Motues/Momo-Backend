package comment

import (
	"encoding/json"
	"momo-backend-go/internal/pkg/utils/core"
	"strconv"
	"strings"
)

/*
按文章关闭 / 自动关闭评论（见 doc/api/public-comments.md 与 doc/api/admin-comments.md）。

- 手动关闭列表：ClosedPost 表；
- 自动关闭：comment_close_after_days > 0 且该文章已有首条评论（任何状态）时，
  首条评论 pub_date + N 天 <= 现在 即视为关闭；没有评论时不算关闭。
*/

const (
	// CommentCloseAfterDaysKey 评论自动关闭天数的设置键
	CommentCloseAfterDaysKey = "comment_close_after_days"
	// DefaultCommentCloseAfterDays 默认值（0 = 关闭自动关闭）
	DefaultCommentCloseAfterDays = 0
	// MaxCommentCloseAfterDays 上限
	MaxCommentCloseAfterDays = 3650
)

const commentCloseAfterDaysMessage = "comment_close_after_days 必须是 0-3650 之间的整数"

// ValidateCommentCloseAfterDays 写入路径校验：0–3650 的十进制整数（空串 / 负数 / 小数不接受）。
func ValidateCommentCloseAfterDays(value interface{}) (string, string) {
	var text string
	switch v := value.(type) {
	case nil:
		return "", commentCloseAfterDaysMessage
	case string:
		text = strings.TrimSpace(v)
	case json.Number:
		text = v.String()
	case float64:
		text = strconv.FormatFloat(v, 'f', -1, 64)
	case int:
		text = strconv.Itoa(v)
	case int64:
		text = strconv.FormatInt(v, 10)
	default:
		return "", commentCloseAfterDaysMessage
	}
	days, ok := core.ParseDecimalDays(text)
	if !ok || days > MaxCommentCloseAfterDays {
		return "", commentCloseAfterDaysMessage
	}
	return strconv.Itoa(days), ""
}

// ResolveCommentCloseAfterDays 读取路径的宽容归一化：空/非法/<=0 → 0；超过上限夹取 3650。
func ResolveCommentCloseAfterDays(stored string) int {
	text := strings.TrimSpace(stored)
	if text == "" {
		return DefaultCommentCloseAfterDays
	}
	negative := strings.HasPrefix(text, "-")
	if negative {
		text = strings.TrimPrefix(text, "-")
	}
	days, ok := core.ParseDecimalDays(text)
	if !ok {
		return DefaultCommentCloseAfterDays
	}
	if negative || days <= 0 {
		return 0
	}
	if days > MaxCommentCloseAfterDays {
		return MaxCommentCloseAfterDays
	}
	return days
}

// IsPostClosed 判定文章是否关闭评论（手动关闭 或 自动关闭到期）。
func IsPostClosed(manualClosed bool, firstCommentAt int64, hasFirstComment bool, closeAfterDays int, nowMs int64) bool {
	if manualClosed {
		return true
	}
	if closeAfterDays <= 0 || !hasFirstComment {
		return false
	}
	return nowMs >= firstCommentAt+int64(closeAfterDays)*DayMillis
}
