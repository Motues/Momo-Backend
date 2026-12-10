package comment

import (
	"reflect"
	"testing"
)

/*
评论点赞 / 排序 / 管理员 token 有效期五个设置键的归一化与校验
（见 doc/comment_features.md 第 1、6 节）。

错误文案必须与 Node / Worker 逐字一致，因此这里逐字断言。
*/

func TestValidateCommentSwitch(t *testing.T) {
	for _, tc := range []struct {
		name    string
		key     string
		raw     string
		wantMsg string
	}{
		{"空串允许（表示用默认值）", CommentLikesEnabledKey, "", ""},
		{"true", CommentLikesEnabledKey, "true", ""},
		{"false", CommentLikesEnabledKey, "false", ""},
		{"大小写与空白归一化后允许", CommentLikesEnabledKey, "  TRUE  ", ""},
		{"排序切换开关同样接受 false", CommentSortSwitchableKey, " FALSE ", ""},
		{"yes 非法", CommentLikesEnabledKey, "yes", "comment_likes_enabled 只能是 true 或 false"},
		{"1 非法", CommentLikesEnabledKey, "1", "comment_likes_enabled 只能是 true 或 false"},
		{"on 非法", CommentLikesEnabledKey, "on", "comment_likes_enabled 只能是 true 或 false"},
		{"另一个键的文案带自己的键名", CommentSortSwitchableKey, "maybe", "comment_sort_switchable 只能是 true 或 false"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidateCommentSwitch(tc.key, tc.raw); got != tc.wantMsg {
				t.Errorf("ValidateCommentSwitch(%q, %q) 期望 %q，实际 %q", tc.key, tc.raw, tc.wantMsg, got)
			}
		})
	}
}

func TestResolveCommentLikesEnabled(t *testing.T) {
	// fail-closed：只有归一化后等于 "true" 才开启
	for _, tc := range []struct {
		stored string
		want   bool
	}{
		{"", false},
		{"   ", false},
		{"true", true},
		{" TRUE ", true},
		{"True", true},
		{"false", false},
		{"1", false},
		{"yes", false},
		{"garbage", false},
	} {
		if got := ResolveCommentLikesEnabled(tc.stored); got != tc.want {
			t.Errorf("ResolveCommentLikesEnabled(%q) 期望 %v，实际 %v", tc.stored, tc.want, got)
		}
	}
}

func TestResolveCommentSortSwitchable(t *testing.T) {
	// fail-open：只有明确 "false" 才关闭
	for _, tc := range []struct {
		stored string
		want   bool
	}{
		{"", true},
		{"   ", true},
		{"true", true},
		{"false", false},
		{" FALSE ", false},
		{"False", false},
		{"0", true},
		{"no", true},
		{"garbage", true},
	} {
		if got := ResolveCommentSortSwitchable(tc.stored); got != tc.want {
			t.Errorf("ResolveCommentSortSwitchable(%q) 期望 %v，实际 %v", tc.stored, tc.want, got)
		}
	}
}

func TestValidateCommentSortOrder(t *testing.T) {
	for _, tc := range []struct {
		raw     string
		wantMsg string
	}{
		{"", ""},
		{"oldest", ""},
		{"newest", ""},
		{"hottest", ""},
		{"  HOTTEST  ", ""},
		{"  NEWEST  ", ""},
		{"Oldest", ""},
		{"new", "comment_sort_order 只能是 newest、oldest 或 hottest"},
		{"asc", "comment_sort_order 只能是 newest、oldest 或 hottest"},
		{"true", "comment_sort_order 只能是 newest、oldest 或 hottest"},
	} {
		if got := ValidateCommentSortOrder(tc.raw); got != tc.wantMsg {
			t.Errorf("ValidateCommentSortOrder(%q) 期望 %q，实际 %q", tc.raw, tc.wantMsg, got)
		}
	}
}

func TestNormalizeAndResolveCommentSortOrder(t *testing.T) {
	for _, tc := range []struct {
		raw         string
		wantNorm    string
		wantResolve string
	}{
		{"", "", CommentSortOldest},
		{"  OLDEST  ", CommentSortOldest, CommentSortOldest},
		{"newest", CommentSortNewest, CommentSortNewest},
		{"  Newest  ", CommentSortNewest, CommentSortNewest},
		{"hottest", CommentSortHottest, CommentSortHottest},
		{"  HOTTEST  ", CommentSortHottest, CommentSortHottest},
		// 未知值：写入校验会拒绝；读取路径一律回落 oldest
		{"weird", "weird", CommentSortOldest},
		{"asc", "asc", CommentSortOldest},
	} {
		if got := NormalizeCommentSortOrder(tc.raw); got != tc.wantNorm {
			t.Errorf("NormalizeCommentSortOrder(%q) 期望 %q，实际 %q", tc.raw, tc.wantNorm, got)
		}
		if got := ResolveCommentSortOrder(tc.raw); got != tc.wantResolve {
			t.Errorf("ResolveCommentSortOrder(%q) 期望 %q，实际 %q", tc.raw, tc.wantResolve, got)
		}
	}
}

func TestValidateAndNormalizeCommentSortOptions(t *testing.T) {
	const wantMsg = "comment_sort_options 只能是 newest、oldest 或 hottest 的组合"

	for _, raw := range []string{"", "newest", "newest,oldest", " hottest , NEWEST ", "oldest,,newest,"} {
		if got := ValidateCommentSortOptions(raw); got != "" {
			t.Errorf("ValidateCommentSortOptions(%q) 期望合法，实际 %q", raw, got)
		}
	}
	for _, raw := range []string{"new", "newest,foo", "hottest;oldest"} {
		if got := ValidateCommentSortOptions(raw); got != wantMsg {
			t.Errorf("ValidateCommentSortOptions(%q) 期望 %q，实际 %q", raw, wantMsg, got)
		}
	}

	if got := NormalizeCommentSortOptions(" oldest, NEWEST "); got != "newest,oldest" {
		t.Errorf("归一化应固定显示顺序，实际 %q", got)
	}
	if got := NormalizeCommentSortOptions("hottest, hottest, newest"); got != "newest,hottest" {
		t.Errorf("归一化应去重，实际 %q", got)
	}
	if got := NormalizeCommentSortOptions(""); got != "" {
		t.Errorf("空串应保持空串，实际 %q", got)
	}
}

func TestResolveCommentSortOptionsAndEffectiveOrder(t *testing.T) {
	if got := ResolveCommentSortOptions("", true); !reflect.DeepEqual(got, []string{"newest", "oldest"}) {
		t.Errorf("缺省选项错误: %v", got)
	}
	if got := ResolveCommentSortOptions("oldest,hottest", true); !reflect.DeepEqual(got, []string{"oldest", "hottest"}) {
		t.Errorf("选项顺序错误: %v", got)
	}
	// 点赞关闭：移除 hottest；只剩 hottest 时回落 oldest
	if got := ResolveCommentSortOptions("newest,hottest", false); !reflect.DeepEqual(got, []string{"newest"}) {
		t.Errorf("点赞关闭应移除 hottest: %v", got)
	}
	if got := ResolveCommentSortOptions("hottest", false); !reflect.DeepEqual(got, []string{"oldest"}) {
		t.Errorf("过滤后为空应回落 oldest: %v", got)
	}

	if got := ResolveEffectiveCommentSortOrder("newest", []string{"newest", "oldest"}); got != "newest" {
		t.Errorf("命中选项应保留，实际 %q", got)
	}
	if got := ResolveEffectiveCommentSortOrder("hottest", []string{"newest", "oldest"}); got != "newest" {
		t.Errorf("不命中应回落第一项，实际 %q", got)
	}
}

func TestValidateAdminTokenTTLMinutes(t *testing.T) {
	const wantMsg = "admin_token_ttl_minutes 必须是 1-43200 之间的整数"

	for _, tc := range []struct {
		name    string
		raw     string
		wantMsg string
	}{
		{"下限 1", "1", ""},
		{"默认 60", "60", ""},
		{"带前导零", "060", ""},
		{"带空白", "  60  ", ""},
		{"上限 43200", "43200", ""},
		{"0 越下界", "0", wantMsg},
		{"负数", "-5", wantMsg},
		{"带正号", "+5", wantMsg},
		{"小数", "1.5", wantMsg},
		{"科学计数法", "1e3", wantMsg},
		{"带单位", "60m", wantMsg},
		{"空串", "", wantMsg},
		{"非数字", "abc", wantMsg},
		{"超过上限", "43201", wantMsg},
		{"极大数字", "99999999999999999999", wantMsg},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidateAdminTokenTTLMinutes(tc.raw); got != tc.wantMsg {
				t.Errorf("ValidateAdminTokenTTLMinutes(%q) 期望 %q，实际 %q", tc.raw, tc.wantMsg, got)
			}
		})
	}
}

func TestNormalizeAdminTokenTTLMinutes(t *testing.T) {
	// 写入路径存 String(Number(...))："060" → "60"（与 JS 一致）
	for _, tc := range []struct {
		raw  string
		want string
	}{
		{"60", "60"},
		{"060", "60"},
		{"  0060  ", "60"},
		{"1", "1"},
		{"43200", "43200"},
	} {
		if got := NormalizeAdminTokenTTLMinutes(tc.raw); got != tc.want {
			t.Errorf("NormalizeAdminTokenTTLMinutes(%q) 期望 %q，实际 %q", tc.raw, tc.want, got)
		}
	}
}

func TestResolveAdminTokenTTLMinutes(t *testing.T) {
	for _, tc := range []struct {
		name   string
		stored string
		want   int
	}{
		{"空值回落默认 60", "", 60},
		{"纯空白回落默认 60", "   ", 60},
		{"正常值", "5", 5},
		{"带前导零", "060", 60},
		{"带空白", " 90 ", 90},
		{"上限原样", "43200", 43200},
		{"下限原样", "1", 1},
		// 脏值回落 60
		{"非数字", "abc", 60},
		{"小数", "1.5", 60},
		{"带正号", "+5", 60},
		{"只有负号", "-", 60},
		// 越界整数夹取（负数按 ^-?\d+$ 视为越界整数）
		{"0 夹到下限 1", "0", 1},
		{"负数夹到下限 1", "-5", 1},
		{"负的极大数字夹到下限 1", "-99999999999999999999", 1},
		{"超过上限夹到 43200", "99999", 43200},
		{"极大数字夹到 43200", "99999999999999999999", 43200},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ResolveAdminTokenTTLMinutes(tc.stored); got != tc.want {
				t.Errorf("ResolveAdminTokenTTLMinutes(%q) 期望 %d，实际 %d", tc.stored, tc.want, got)
			}
		})
	}
}
