package comment

import (
	"math"
	"strconv"
	"strings"
)

/*
评论点赞 / 默认排序 / 管理员 token 有效期（见 doc/comment_features.md 第 1、6 节）。

五个设置键与 Node / Worker 逐字一致：

	comment_likes_enabled    点赞总开关，**fail-closed**：仅归一化后 "true" 开启；默认关闭
	comment_sort_order       默认排序：oldest | newest | hottest；未知值回落 oldest
	comment_sort_switchable  访客能否自行切换排序，**fail-open**：仅明确 "false" 关闭；默认开启
	comment_sort_options     前台显示哪些排序方式（逗号分隔、按显示顺序）
	admin_token_ttl_minutes  管理员登录 token 有效期（分钟），整数 1–43200，默认 60

写入校验的错误文案三端逐字一致（本文件是 Go 端的唯一来源）。
*/

const (
	// CommentLikesEnabledKey 评论点赞总开关
	CommentLikesEnabledKey = "comment_likes_enabled"
	// CommentSortOrderKey 评论默认排序（oldest | newest | hottest）
	CommentSortOrderKey = "comment_sort_order"
	// CommentSortSwitchableKey 访客能否自行切换排序
	CommentSortSwitchableKey = "comment_sort_switchable"
	// CommentSortOptionsKey 前台显示哪些排序方式
	CommentSortOptionsKey = "comment_sort_options"
	// AdminTokenTTLMinutesKey 管理员登录 token 有效期（分钟）
	AdminTokenTTLMinutesKey = "admin_token_ttl_minutes"
	// 评论置顶 / 精选 / 博主赞功能开关（fail-closed）
	CommentPinEnabledKey      = "comment_pin_enabled"
	CommentFeaturedEnabledKey = "comment_featured_enabled"
	BloggerLikeEnabledKey     = "blogger_like_enabled"

	// CommentSortOldest / CommentSortNewest / CommentSortHottest 三种合法排序（三端逐字一致）
	CommentSortOldest  = "oldest"
	CommentSortNewest  = "newest"
	CommentSortHottest = "hottest"

	// DefaultCommentSortOptions 前台默认显示「最新 | 最早」，与历史 UI 顺序一致
	DefaultCommentSortOptions = "newest,oldest"

	// DefaultAdminTokenTTLMinutes 管理员 token 有效期的默认值（也是脏值回退值）
	DefaultAdminTokenTTLMinutes = 60
	// MinAdminTokenTTLMinutes / MaxAdminTokenTTLMinutes token 有效期的取值区间
	MinAdminTokenTTLMinutes = 1
	MaxAdminTokenTTLMinutes = 43200
)

// commentSortDisplayOrder 生效排序选项的固定显示顺序：最新 | 最早 | 最热门。
var commentSortDisplayOrder = []string{CommentSortNewest, CommentSortOldest, CommentSortHottest}

// IsCommentSortValue 判断某个值是否为合法排序（oldest / newest / hottest）。
func IsCommentSortValue(value string) bool {
	switch value {
	case CommentSortOldest, CommentSortNewest, CommentSortHottest:
		return true
	}
	return false
}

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
// 只有 "newest" / "hottest" 生效，其余（空、脏值、大小写变体）一律回落 "oldest"。
// `hottest` 是否真正可用由 ResolveCommentSortOptions 结合点赞开关决定。
func ResolveCommentSortOrder(stored string) string {
	value := NormalizeCommentSortOrder(stored)
	if value == CommentSortNewest || value == CommentSortHottest {
		return value
	}
	return CommentSortOldest
}

// ValidateCommentSortOrder 写入路径校验：归一化后只能是 "" / "oldest" / "newest" / "hottest"。
// 通过校验返回空串，否则返回三端逐字一致的错误信息。
func ValidateCommentSortOrder(raw string) string {
	value := NormalizeCommentSortOrder(raw)
	if value == "" || IsCommentSortValue(value) {
		return ""
	}
	return CommentSortOrderKey + " 只能是 newest、oldest 或 hottest"
}

// splitCommentSortOptions 把逗号分隔的选项拆成去空 token（保持原顺序、小写）。
func splitCommentSortOptions(raw string) []string {
	parts := strings.Split(strings.ToLower(strings.TrimSpace(raw)), ",")
	tokens := make([]string, 0, len(parts))
	for _, part := range parts {
		if token := strings.TrimSpace(part); token != "" {
			tokens = append(tokens, token)
		}
	}
	return tokens
}

// NormalizeCommentSortOptions 排序选项归一化：只保留合法值、去重，并按固定显示顺序重排。
// 空串保持空串（读取路径再回落默认值），未知 token 在写入路径由校验拦截，读取路径静默丢弃。
func NormalizeCommentSortOptions(raw string) string {
	seen := make(map[string]bool, len(commentSortDisplayOrder))
	for _, token := range splitCommentSortOptions(raw) {
		if IsCommentSortValue(token) {
			seen[token] = true
		}
	}
	values := make([]string, 0, len(commentSortDisplayOrder))
	for _, value := range commentSortDisplayOrder {
		if seen[value] {
			values = append(values, value)
		}
	}
	return strings.Join(values, ",")
}

// ValidateCommentSortOptions 写入路径校验：逗号分隔的组合，token 只能是
// newest / oldest / hottest（忽略大小写与空 token）。空串允许；通过返回空串。
func ValidateCommentSortOptions(raw string) string {
	for _, token := range splitCommentSortOptions(raw) {
		if !IsCommentSortValue(token) {
			return CommentSortOptionsKey + " 只能是 newest、oldest 或 hottest 的组合"
		}
	}
	return ""
}

// ResolveCommentSortOptions 读取前台生效的排序选项列表（按固定显示顺序）：
//   - 未配置 / 清空 → 默认 newest,oldest；
//   - 脏值 / 未知 token 静默丢弃；
//   - 点赞关闭时始终移除 hottest；
//   - 过滤后为空 → 回落 oldest，保证至少有一个可用的排序方式。
func ResolveCommentSortOptions(stored string, likesEnabled bool) []string {
	normalized := NormalizeCommentSortOptions(stored)
	if normalized == "" {
		normalized = DefaultCommentSortOptions
	}
	options := make([]string, 0, len(commentSortDisplayOrder))
	for _, token := range strings.Split(normalized, ",") {
		if !likesEnabled && token == CommentSortHottest {
			continue
		}
		if IsCommentSortValue(token) {
			options = append(options, token)
		}
	}
	if len(options) == 0 {
		return []string{CommentSortOldest}
	}
	return options
}

// ResolveEffectiveCommentSortOrder 解析生效默认排序：设置值必须命中前台选项，
// 否则回落第一个选项。只影响 meta 下发的 comment_sort_order，设置值本身不修改。
func ResolveEffectiveCommentSortOrder(stored string, options []string) string {
	if len(options) == 0 {
		return CommentSortOldest
	}
	configured := ResolveCommentSortOrder(stored)
	for _, option := range options {
		if option == configured {
			return configured
		}
	}
	return options[0]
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
