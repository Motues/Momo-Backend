package security

import (
	"testing"

	"momo-backend-go/internal/pkg/utils/internal/testutil"
	"momo-backend-go/internal/pkg/utils/settings"
)

func TestMain(m *testing.M) {
	testutil.Main(m, settings.InitSettingsDB)
}

func resetSettings(t *testing.T) {
	t.Helper()
	testutil.ResetSettings(t)
}

func setSetting(t *testing.T, key, value string) {
	t.Helper()
	testutil.SetSetting(t, key, value)
}

func requireSetting(t *testing.T, key, want string) {
	t.Helper()
	testutil.RequireSetting(t, key, want)
}
