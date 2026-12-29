package security

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// 可配置的限流与登录保护策略设置键（与 Node/Worker 逐字一致）。
const (
	CommentCooldownSecondsKey           = "comment_cooldown_seconds"
	CommentListRateLimitKey             = "comment_list_rate_limit"
	CommentListRateWindowSecondsKey     = "comment_list_rate_window_seconds"
	CommentLikeRateLimitKey             = "comment_like_rate_limit"
	CommentLikeRateWindowSecondsKey     = "comment_like_rate_window_seconds"
	VerifyChallengeRateLimitKey         = "verify_challenge_rate_limit"
	VerifyChallengeRateWindowSecondsKey = "verify_challenge_rate_window_seconds"
	VerifySolutionRateLimitKey          = "verify_solution_rate_limit"
	VerifySolutionRateWindowSecondsKey  = "verify_solution_rate_window_seconds"
	LoginAttemptLimitKey                = "login_attempt_limit"
	LoginLockoutMinutesKey              = "login_lockout_minutes"
	LoginAttemptWindowMinutesKey        = "login_attempt_window_minutes"
)

// RateLimitSettings 是限流设置键列表（写入白名单/分组/导入共用）。
var RateLimitSettings = []string{
	CommentCooldownSecondsKey,
	CommentListRateLimitKey,
	CommentListRateWindowSecondsKey,
	CommentLikeRateLimitKey,
	CommentLikeRateWindowSecondsKey,
	VerifyChallengeRateLimitKey,
	VerifyChallengeRateWindowSecondsKey,
	VerifySolutionRateLimitKey,
	VerifySolutionRateWindowSecondsKey,
	LoginAttemptLimitKey,
	LoginLockoutMinutesKey,
	LoginAttemptWindowMinutesKey,
}

var rateLimitDefaults = map[string]int{
	CommentCooldownSecondsKey:           60,
	CommentListRateLimitKey:             120,
	CommentListRateWindowSecondsKey:     60,
	CommentLikeRateLimitKey:             30,
	CommentLikeRateWindowSecondsKey:     60,
	VerifyChallengeRateLimitKey:         60,
	VerifyChallengeRateWindowSecondsKey: 60,
	VerifySolutionRateLimitKey:          30,
	VerifySolutionRateWindowSecondsKey:  60,
	LoginAttemptLimitKey:                5,
	LoginLockoutMinutesKey:              30,
	LoginAttemptWindowMinutesKey:        10,
}

var rateLimitRanges = map[string][2]int{
	CommentCooldownSecondsKey:           {0, 86400},
	CommentListRateLimitKey:             {0, 100000},
	CommentListRateWindowSecondsKey:     {1, 86400},
	CommentLikeRateLimitKey:             {0, 100000},
	CommentLikeRateWindowSecondsKey:     {1, 86400},
	VerifyChallengeRateLimitKey:         {0, 100000},
	VerifyChallengeRateWindowSecondsKey: {1, 86400},
	VerifySolutionRateLimitKey:          {0, 100000},
	VerifySolutionRateWindowSecondsKey:  {1, 86400},
	LoginAttemptLimitKey:                {1, 100},
	LoginLockoutMinutesKey:              {1, 1440},
	LoginAttemptWindowMinutesKey:        {1, 1440},
}

func allDigits(text string) bool {
	if text == "" {
		return false
	}
	for i := 0; i < len(text); i++ {
		if text[i] < '0' || text[i] > '9' {
			return false
		}
	}
	return true
}

func rateLimitErrorMessage(key string) string {
	r := rateLimitRanges[key]
	return fmt.Sprintf("%s 必须是 %d-%d 之间的整数", key, r[0], r[1])
}

// ValidateRateLimitSettings 校验写入/导入请求中的限流设置；合法返回空串。
func ValidateRateLimitSettings(body map[string]string) string {
	for _, key := range RateLimitSettings {
		raw, ok := body[key]
		if !ok {
			continue
		}
		text := strings.TrimSpace(raw)
		if !allDigits(text) {
			return rateLimitErrorMessage(key)
		}
		value, err := strconv.Atoi(text)
		if err != nil {
			return rateLimitErrorMessage(key)
		}
		r := rateLimitRanges[key]
		if value < r[0] || value > r[1] {
			return rateLimitErrorMessage(key)
		}
	}
	return ""
}

// NormalizeRateLimitSetting 归一化限流设置为规范十进制（"060" → "60"）。
func NormalizeRateLimitSetting(key, value string) (string, bool) {
	if _, ok := rateLimitDefaults[key]; !ok {
		return "", false
	}
	text := strings.TrimSpace(value)
	if !allDigits(text) {
		return "", false
	}
	valueInt, err := strconv.Atoi(text)
	if err != nil {
		return "", false
	}
	return strconv.Itoa(valueInt), true
}

// ResolveRateLimitSetting 读取路径：脏值回落默认值、越界夹取。
func ResolveRateLimitSetting(raw, key string) int {
	fallback := rateLimitDefaults[key]
	text := strings.TrimSpace(raw)
	if !allDigits(text) {
		return fallback
	}
	value, err := strconv.Atoi(text)
	if err != nil {
		return fallback
	}
	r := rateLimitRanges[key]
	if value < r[0] {
		return r[0]
	}
	if value > r[1] {
		return r[1]
	}
	return value
}

func ResolveCommentCooldownSeconds(raw string) int {
	return ResolveRateLimitSetting(raw, CommentCooldownSecondsKey)
}

func ResolveCommentListRateLimit(raw string) int {
	return ResolveRateLimitSetting(raw, CommentListRateLimitKey)
}

func ResolveCommentListRateWindowSeconds(raw string) int {
	return ResolveRateLimitSetting(raw, CommentListRateWindowSecondsKey)
}

func ResolveCommentLikeRateLimit(raw string) int {
	return ResolveRateLimitSetting(raw, CommentLikeRateLimitKey)
}

func ResolveCommentLikeRateWindowSeconds(raw string) int {
	return ResolveRateLimitSetting(raw, CommentLikeRateWindowSecondsKey)
}

func ResolveVerifyChallengeRateLimit(raw string) int {
	return ResolveRateLimitSetting(raw, VerifyChallengeRateLimitKey)
}

func ResolveVerifyChallengeRateWindowSeconds(raw string) int {
	return ResolveRateLimitSetting(raw, VerifyChallengeRateWindowSecondsKey)
}

func ResolveVerifySolutionRateLimit(raw string) int {
	return ResolveRateLimitSetting(raw, VerifySolutionRateLimitKey)
}

func ResolveVerifySolutionRateWindowSeconds(raw string) int {
	return ResolveRateLimitSetting(raw, VerifySolutionRateWindowSecondsKey)
}

// LoginRateLimitPolicy 登录失败封禁策略（可从设置项覆盖）。
type LoginRateLimitPolicy struct {
	MaxAttempts   int
	BlockDuration time.Duration
	AttemptWindow time.Duration
}

func ResolveLoginRateLimitPolicy(attemptLimit, lockoutMinutes, attemptWindowMinutes string) LoginRateLimitPolicy {
	return LoginRateLimitPolicy{
		MaxAttempts:   ResolveRateLimitSetting(attemptLimit, LoginAttemptLimitKey),
		BlockDuration: time.Duration(ResolveRateLimitSetting(lockoutMinutes, LoginLockoutMinutesKey)) * time.Minute,
		AttemptWindow: time.Duration(ResolveRateLimitSetting(attemptWindowMinutes, LoginAttemptWindowMinutesKey)) * time.Minute,
	}
}

func DefaultLoginRateLimitPolicy() LoginRateLimitPolicy {
	return ResolveLoginRateLimitPolicy("", "", "")
}
