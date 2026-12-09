package comment

import (
	"math"
	"strconv"
	"strings"
)

/*
评论点赞 / 默认排序 / 管理员 token 有效期（见 doc/comment_features.md 第 1、6 节）。

四个设置键与 Node / Worker 逐字一致：

	comment_likes_enabled    点赞总开关，**fail-closed**：仅归一化后 "true" 开启；默认关闭
	comment_sort_order       默认排序：oldest | newest；未知值回落 oldest
	comment_sort_switchable  访客能否自行切换排序，**fail-open**：仅明确 "false" 关闭；默认开启
	admin_token_ttl_minutes  管理员登录 token 有效期（分钟），整数 1–43200，默认 60

写入校验的错误文案三端逐字一致（本文件是 Go 端的唯一来源）。
*/

const (
	// CommentLikesEnabledKey 评论点赞总开关
	CommentLikesEnabledKey = "comment_likes_enabled"
	// CommentSortOrderKey 评论默认排序（oldest | newest）
	CommentSortOrderKey = "comment_sort_order"
	// CommentSortSwitchableKey 访客能否自行切换排序
	CommentSortSwitchableKey = "comment_sort_switchable"
	// AdminTokenTTLMinutesKey 管理员登录 token 有效期（分钟）
	AdminTokenTTLMinutesKey = "admin_token_ttl_minutes"

	// CommentSortOldest / CommentSortNewest comment_sort_order 的两个合法取值（三端逐字一致）
	CommentSortOldest = "oldest"
	CommentSortNewest = "newest"

	// DefaultAdminTokenTTLMinutes 管理员 token 有效期的默认值（也是脏值回退值）
	DefaultAdminTokenTTLMinutes = 60
	// MinAdminTokenTTLMinutes / MaxAdminTokenTTLMinutes token 有效期的取值区间
	MinAdminTokenTTLMinutes = 1
	MaxAdminTokenTTLMinutes = 43200
)

// NormalizeCommentSwitch 归一化开关类设置的**写入值**：trim + 转小写。
//
// 空串保持空串（与既有开关的写入口径一致：写入时存的就是归一化后的值本身）；
// 读取路径的 fail-closed / fail-open 判定分别在 ResolveCommentLikesEnabled /
// ResolveCommentSortSwitchable，不在这里兜底。
func NormalizeCommentSwitch(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

// ResolveCommentLikesEnabled 读取路径的点赞开关判定（fail-closed）：
// 只有归一化后等于 "true" 才算开启，空值 / 脏值 / 大小写变体一律按关闭处理。
func ResolveCommentLikesEnabled(stored string) bool {
	return NormalizeCommentSwitch(stored) == "true"
}

// ResolveCommentSortSwitchable 读取路径的「允许访客切换排序」判定（fail-open）：
// 只有明确等于 "false" 才关闭，空值 / 脏值一律按开启处理（不破坏旧行为）。
func ResolveCommentSortSwitchable(stored string) bool {
	return NormalizeCommentSwitch(stored) != "false"
}

// ValidateCommentSwitch 写入路径校验：归一化后只能是 "" / "true" / "false"。
//
// key 用于拼接错误文案（`<key> 只能是 true 或 false`），保证评论点赞开关与
// 「允许访客切换排序」两个键共用同一套文案且三端逐字一致。
// 通过校验返回空串，否则返回错误信息。
func ValidateCommentSwitch(key, raw string) string {
	switch NormalizeCommentSwitch(raw) {
	case "", "true", "false":
		return ""
	}
	return key + " 只能是 true 或 false"
}

// NormalizeCommentSortOrder 归一化排序设置的**写入值**：trim + 转小写。
func NormalizeCommentSortOrder(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

// ResolveCommentSortOrder 读取路径的排序归一化（宽容）：
// 只有 "newest" 生效，其余（空、脏值、大小写变体）一律回落 "oldest"。
func ResolveCommentSortOrder(stored string) string {
	if NormalizeCommentSortOrder(stored) == CommentSortNewest {
		return CommentSortNewest
	}
	return CommentSortOldest
}

// ValidateCommentSortOrder 写入路径校验：归一化后只能是 "" / "oldest" / "newest"。
// 通过校验返回空串，否则返回三端逐字一致的错误信息。
func ValidateCommentSortOrder(raw string) string {
	switch NormalizeCommentSortOrder(raw) {
	case "", CommentSortOldest, CommentSortNewest:
		return ""
	}
	return CommentSortOrderKey + " 只能是 oldest 或 newest"
}

// ValidateAdminTokenTTLMinutes 写入路径校验：十进制整数 1–43200。
//
// 通过时返回**规范化后的十进制字符串**（"060" → "60"，与 JS 的 String(Number(...)) 一致）；
// 空串 / 非数字 / 越界都非法。通过校验时第二个返回值为空串。
func ValidateAdminTokenTTLMinutes(raw string) string {
	const message = "admin_token_ttl_minutes 必须是 1-43200 之间的整数"

	minutes, ok := parseDecimalMinutes(strings.TrimSpace(raw))
	if !ok || minutes < MinAdminTokenTTLMinutes || minutes > MaxAdminTokenTTLMinutes {
		return message
	}
	return ""
}

// NormalizeAdminTokenTTLMinutes 归一化写入值：把校验通过的原始值收敛成规范十进制字符串。
func NormalizeAdminTokenTTLMinutes(raw string) string {
	minutes, ok := parseDecimalMinutes(strings.TrimSpace(raw))
	if !ok {
		return strconv.Itoa(DefaultAdminTokenTTLMinutes)
	}
	return strconv.FormatInt(minutes, 10)
}

// ResolveAdminTokenTTLMinutes 读取路径归一化（宽容）：
// 非整数脏值（空、非数字、小数、`+5` 等）回落 60；整数越界夹取到 1–43200
// （负数按 `^-?\d+$` 视为越界整数，夹到下限 1，而不是回落默认值）。
func ResolveAdminTokenTTLMinutes(stored string) int {
	minutes, ok := parseDecimalMinutes(strings.TrimSpace(stored))
	if !ok {
		return DefaultAdminTokenTTLMinutes
	}
	if minutes < MinAdminTokenTTLMinutes {
		return MinAdminTokenTTLMinutes
	}
	if minutes > MaxAdminTokenTTLMinutes {
		return MaxAdminTokenTTLMinutes
	}
	return int(minutes)
}

// parseDecimalMinutes 解析 `^-?\d+$` 形式的整数（与 Node / Worker 的 /^-?\d+$/ 逐字一致）：
// 允许一个可选负号 + 纯十进制数字；`+5` / `1e3` / `1.5` / `60m` / 单个 `-` 一律不认。
//
// 负数视为**越界整数**（不是脏值），由 ResolveAdminTokenTTLMinutes 夹取到下限 1；
// 全是数字但超出 int64 范围时返回哨兵值（正数 → 大于上限、负数 → 小于下限），
// 与 JS 侧 Number(...) 得到 1e20 / -1e20 后同样落在夹取分支。
func parseDecimalMinutes(text string) (int64, bool) {
	if text == "" {
		return 0, false
	}
	start := 0
	if text[0] == '-' {
		start = 1
		if len(text) == 1 {
			return 0, false // 只有负号：脏值
		}
	}
	for i := start; i < len(text); i++ {
		if text[i] < '0' || text[i] > '9' {
			return 0, false
		}
	}
	minutes, err := strconv.ParseInt(text, 10, 64)
	if err != nil {
		if start == 1 {
			return math.MinInt64, true
		}
		return math.MaxInt64, true
	}
	return minutes, true
}
