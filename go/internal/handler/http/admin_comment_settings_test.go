package http

import (
	"testing"

	"momo-backend-go/internal/pkg/utils"
)

/*
4 个新设置键（见 doc/comment_features.md 第 1 节）：写入校验 / 归一化 / 分组 / 导入白名单。

错误文案三端逐字一致，这里逐字断言；并且校验失败时整批不落库。
*/

func TestUpdateSettingsRejectsInvalidCommentFeatureKeys(t *testing.T) {
	for _, tc := range []struct {
		name string
		body string
		want string
	}{
		{"点赞开关只接受 true/false", `{"site_name":"不应写入","comment_likes_enabled":"yes"}`,
			"comment_likes_enabled 只能是 true 或 false"},
		{"点赞开关数字非法", `{"site_name":"不应写入","comment_likes_enabled":"1"}`,
			"comment_likes_enabled 只能是 true 或 false"},
		{"排序切换开关只接受 true/false", `{"site_name":"不应写入","comment_sort_switchable":"maybe"}`,
			"comment_sort_switchable 只能是 true 或 false"},
		{"默认排序只接受 oldest/newest/hottest", `{"site_name":"不应写入","comment_sort_order":"asc"}`,
			"comment_sort_order 只能是 newest、oldest 或 hottest"},
		{"排序选项只接受合法组合", `{"site_name":"不应写入","comment_sort_options":"newest,sideways"}`,
			"comment_sort_options 只能是 newest、oldest 或 hottest 的组合"},
		{"TTL 为空串非法", `{"site_name":"不应写入","admin_token_ttl_minutes":""}`,
			"admin_token_ttl_minutes 必须是 1-43200 之间的整数"},
		{"TTL 为 0 非法", `{"site_name":"不应写入","admin_token_ttl_minutes":"0"}`,
			"admin_token_ttl_minutes 必须是 1-43200 之间的整数"},
		{"TTL 超上限非法", `{"site_name":"不应写入","admin_token_ttl_minutes":"43201"}`,
			"admin_token_ttl_minutes 必须是 1-43200 之间的整数"},
		{"TTL 非数字非法", `{"site_name":"不应写入","admin_token_ttl_minutes":"abc"}`,
			"admin_token_ttl_minutes 必须是 1-43200 之间的整数"},
		{"TTL 小数非法", `{"site_name":"不应写入","admin_token_ttl_minutes":"1.5"}`,
			"admin_token_ttl_minutes 必须是 1-43200 之间的整数"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resetState(t)
			token := adminToken(t)

			w := callWithToken(t, "PUT", "/admin/settings", tc.body, token)
			requireStatus(t, w, 400)
			requireBodyCode(t, w, 400)

			m := decodeJSON(t, w)
			if got, _ := m["message"].(string); got != tc.want {
				t.Errorf("错误信息期望 %q，实际 %q", tc.want, got)
			}
			// 校验发生在写入之前：同一批里的其它键也不落库
			if got := utils.GetSetting("site_name"); got != "" {
				t.Errorf("校验失败时不应写入任何设置，site_name 实际 %q", got)
			}
		})
	}
}

func TestUpdateSettingsNormalizesCommentFeatureKeys(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	body := `{"comment_likes_enabled":" TRUE ","comment_sort_order":" Newest ",` +
		`"comment_sort_switchable":" FALSE ","comment_sort_options":" Hottest, NEWEST ",` +
		`"admin_token_ttl_minutes":"060"}`
	w := callWithToken(t, "PUT", "/admin/settings", body, token)
	requireStatus(t, w, 200)

	for key, want := range map[string]string{
		"comment_likes_enabled":   "true",
		"comment_sort_order":      "newest",
		"comment_sort_switchable": "false",
		"comment_sort_options":    "newest,hottest",
		"admin_token_ttl_minutes": "60", // String(Number("060"))
	} {
		if got := utils.GetSetting(key); got != want {
			t.Errorf("设置 %s 期望归一化为 %q，实际 %q", key, want, got)
		}
	}

	// 开关与排序允许空串（表示用生效默认值）；TTL 不允许空串
	w = callWithToken(t, "PUT", "/admin/settings",
		`{"comment_likes_enabled":"","comment_sort_order":"","comment_sort_switchable":"","comment_sort_options":""}`, token)
	requireStatus(t, w, 200)
	for _, key := range []string{"comment_likes_enabled", "comment_sort_order", "comment_sort_switchable", "comment_sort_options"} {
		if got := utils.GetSetting(key); got != "" {
			t.Errorf("设置 %s 应允许写入空串，实际 %q", key, got)
		}
	}
}

func TestGetSettingsCommentFeatureGroups(t *testing.T) {
	resetState(t)
	for key, value := range map[string]string{
		"comment_likes_enabled":   "true",
		"comment_sort_order":      "newest",
		"comment_sort_switchable": "false",
		"comment_sort_options":    "newest,hottest",
		"admin_token_ttl_minutes": "120",
		"admin_name":              "boss",
	} {
		setSetting(t, key, value)
	}

	token := adminToken(t)

	var basic settingsPayload
	decodeInto(t, callWithToken(t, "GET", "/admin/settings?type=basic", "", token), &basic)
	for _, key := range []string{"comment_likes_enabled", "comment_sort_order", "comment_sort_switchable", "comment_sort_options"} {
		if _, ok := basic.Data[key]; !ok {
			t.Errorf("basic 分组应包含 %s，实际 %v", key, keysOf(basic.Data))
		}
	}
	if _, ok := basic.Data["admin_token_ttl_minutes"]; ok {
		t.Errorf("basic 分组不应包含 admin_token_ttl_minutes")
	}

	var account settingsPayload
	decodeInto(t, callWithToken(t, "GET", "/admin/settings?type=account", "", token), &account)
	if got := account.Data["admin_token_ttl_minutes"]; got != "120" {
		t.Errorf("account 分组应返回 admin_token_ttl_minutes=120，实际 %q", got)
	}
	if got := account.Data["admin_name"]; got != "boss" {
		t.Errorf("account 分组应仍返回 admin_name，实际 %q", got)
	}
	for _, key := range []string{"comment_likes_enabled", "comment_sort_order", "comment_sort_switchable", "comment_sort_options"} {
		if _, ok := account.Data[key]; ok {
			t.Errorf("account 分组不应包含 %s", key)
		}
	}
}

func TestImportSettingsCommentFeatureKeys(t *testing.T) {
	resetState(t)
	token := adminToken(t)

	// 非法值：走与 PUT 完全相同的校验，整批拒绝
	bad := `{"site_name":"不应写入","comment_sort_order":"asc"}`
	w := callWithToken(t, "POST", "/admin/data/import/settings", bad, token)
	requireStatus(t, w, 400)
	m := decodeJSON(t, w)
	if got, _ := m["message"].(string); got != "comment_sort_order 只能是 newest、oldest 或 hottest" {
		t.Errorf("导入校验错误信息不正确: %q", got)
	}
	if got := utils.GetSetting("site_name"); got != "" {
		t.Errorf("导入校验失败时不应写入任何设置，site_name 实际 %q", got)
	}

	// 合法值：白名单内的 5 个键都能导入并归一化
	good := `{"comment_likes_enabled":" TRUE ","comment_sort_order":" NEWEST ",` +
		`"comment_sort_switchable":" false ","comment_sort_options":" hottest, newest ",` +
		`"admin_token_ttl_minutes":"0120"}`
	w = callWithToken(t, "POST", "/admin/data/import/settings", good, token)
	requireStatus(t, w, 200)

	for key, want := range map[string]string{
		"comment_likes_enabled":   "true",
		"comment_sort_order":      "newest",
		"comment_sort_switchable": "false",
		"comment_sort_options":    "newest,hottest",
		"admin_token_ttl_minutes": "120",
	} {
		if got := utils.GetSetting(key); got != want {
			t.Errorf("导入后设置 %s 期望 %q，实际 %q", key, want, got)
		}
	}
}
