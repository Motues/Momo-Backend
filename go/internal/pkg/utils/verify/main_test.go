package verify

import (
	"testing"

	"momo-backend-go/internal/pkg/utils/internal/testutil"
	"momo-backend-go/internal/pkg/utils/settings"
)

func TestMain(m *testing.M) {
	testutil.Main(m, settings.InitSettingsDB)
}

// resetSettings 在通用隔离之外，额外清空进程级防重放表。
func resetSettings(t *testing.T) {
	t.Helper()
	testutil.ResetSettings(t)
	clearUsedChallenges()
	t.Cleanup(clearUsedChallenges)
}

func setSetting(t *testing.T, key, value string) {
	t.Helper()
	testutil.SetSetting(t, key, value)
}

func requireSetting(t *testing.T, key, want string) {
	t.Helper()
	testutil.RequireSetting(t, key, want)
}

// clearUsedChallenges 清空进程级防重放表。
//
// usedChallenges 是内存状态，不会被 ResetSettings 重置；用例重复运行
// （-count=2）或同一进程内复用固定 challenge id 时，若不清理就会看到上一个
// 用例留下的「挑战已使用」，让断言变成假失败。
func clearUsedChallenges() {
	usedChallengesMu.Lock()
	usedChallenges = make(map[string]int64)
	usedChallengesMu.Unlock()
}
