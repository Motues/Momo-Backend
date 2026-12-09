package http

import (
	"testing"
	"time"

	"momo-backend-go/internal/pkg/utils"
)

/*
管理员登录 token 有效期（见 doc/comment_features.md 第 6 节）：

登录读取设置 admin_token_ttl_minutes，TTL = 该分钟数（脏值回落 60，越界夹取 1–43200）；
不传设置时默认 60 分钟；登录响应不新增字段，也不做滑动续期。
*/

// loginAndExpiry 登录一次并返回 token 的剩余有效期
func loginAndExpiry(t *testing.T) time.Duration {
	t.Helper()
	w := callFromIP(t, "POST", "/admin/login", `{"name":"momo","password":"momo"}`, nextIP()+":1234")
	requireStatus(t, w, 200)

	var payload loginPayload
	decodeInto(t, w, &payload)
	if payload.Token == "" {
		t.Fatalf("登录响应缺少 token: %s", w.Body.String())
	}
	utils.TokenStore.RLock()
	exp, ok := utils.TokenStore.Map[payload.Token]
	utils.TokenStore.RUnlock()
	if !ok {
		t.Fatalf("登录签发的 token 未写入 TokenStore")
	}
	return time.Until(exp)
}

// requireApproxTTL 断言剩余有效期与期望分钟数接近
func requireApproxTTL(t *testing.T, got time.Duration, wantMinutes int) {
	t.Helper()
	want := time.Duration(wantMinutes) * time.Minute
	slack := time.Minute
	if want < slack {
		slack = 30 * time.Second
	}
	if got < want-slack || got > want+slack {
		t.Errorf("token 有效期期望约 %d 分钟，实际剩余 %v", wantMinutes, got)
	}
}

func TestAdminLoginTokenTTLFromSetting(t *testing.T) {
	resetState(t)

	t.Run("未配置时默认 60 分钟", func(t *testing.T) {
		requireApproxTTL(t, loginAndExpiry(t), 60)
	})

	for _, tc := range []struct {
		name  string
		value string
		want  int
	}{
		{"使用设置值 5 分钟", "5", 5},
		{"使用设置值 120 分钟", "120", 120},
		{"前导零归一化后生效", "060", 60},
		{"上限 43200", "43200", 43200},
		{"0 夹到下限 1", "0", 1},
		{"负数按越界整数夹到下限 1", "-5", 1},
		{"超过上限夹到 43200", "999999", 43200},
		{"脏值回落 60", "abc", 60},
		{"小数回落 60", "1.5", 60},
	} {
		t.Run(tc.name, func(t *testing.T) {
			setSetting(t, "admin_token_ttl_minutes", tc.value)
			requireApproxTTL(t, loginAndExpiry(t), tc.want)
		})
	}
}
