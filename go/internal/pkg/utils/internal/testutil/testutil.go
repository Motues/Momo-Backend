// Package testutil 提供 utils 各子包测试共用的 sqlite 环境与向量读取工具。
//
// 这里刻意不 import settings / mail：否则 settings 包自己的测试（包内测试）导入
// testutil 时会形成 test-only 导入环。初始化连接由各子包的 TestMain 通过回调注入。
package testutil

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/jmoiron/sqlx"
	_ "modernc.org/sqlite"
)

var replacer = strings.NewReplacer("\n", `\n`, "\t", `\t`)

// SettingsDDL 与 sqlite.InitSchema 里的 Settings 建表语句逐字一致。
const SettingsDDL = `
	CREATE TABLE IF NOT EXISTS Settings (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL,
		updated_at TEXT NOT NULL DEFAULT (datetime('now'))
	);`

// MailLogDDL 与 sqlite.InitSchema 里的 MailLog 建表语句逐字一致。
const MailLogDDL = `
	CREATE TABLE IF NOT EXISTS MailLog (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		type TEXT NOT NULL,
		recipient TEXT NOT NULL,
		subject TEXT NOT NULL,
		status TEXT NOT NULL,
		error TEXT,
		created_at TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_ml_created ON MailLog(created_at);
	CREATE INDEX IF NOT EXISTS idx_ml_status ON MailLog(status);`

var db *sqlx.DB

// Main 建立临时 sqlite（Settings + MailLog 两张表），交给各子包跑测试后清理。
//
// initDB 通常是 settings.InitSettingsDB；InitSettingsDB 内部是 sync.Once，
// 每个测试二进制（每个子包）各初始化一次。
func Main(m *testing.M, initDB func(*sqlx.DB)) {
	dir, err := os.MkdirTemp("", "momo-utils-test")
	if err != nil {
		fmt.Fprintf(os.Stderr, "创建临时目录失败: %v\n", err)
		os.Exit(1)
	}

	// DSN 里带上 busy_timeout：邮件日志用例会在发送路径上写库
	db, err = sqlx.Connect("sqlite", filepath.Join(dir, "test.db")+"?_pragma=busy_timeout(10000)")
	if err != nil {
		fmt.Fprintf(os.Stderr, "连接测试数据库失败: %v\n", err)
		_ = os.RemoveAll(dir)
		os.Exit(1)
	}
	for _, ddl := range []string{SettingsDDL, MailLogDDL} {
		if _, err := db.Exec(ddl); err != nil {
			fmt.Fprintf(os.Stderr, "初始化表结构失败: %v\n", err)
			_ = db.Close()
			_ = os.RemoveAll(dir)
			os.Exit(1)
		}
	}

	if initDB != nil {
		initDB(db)
	}

	code := m.Run()

	_ = db.Close()
	_ = os.RemoveAll(dir)
	os.Exit(code)
}

// DB 返回共享的测试数据库连接。
func DB() *sqlx.DB {
	return db
}

// ResetSettings 清空 Settings 表，并在用例结束后再次清空，保证用例隔离。
func ResetSettings(t *testing.T) {
	t.Helper()
	clearSettings()
	t.Cleanup(clearSettings)
}

func clearSettings() {
	if db == nil {
		return
	}
	_, _ = db.Exec("DELETE FROM Settings")
}

// SetSetting 写入一条设置，失败直接终止用例。
func SetSetting(t *testing.T, key, value string) {
	t.Helper()
	if _, err := db.Exec(
		`INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
		 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
		key, value,
	); err != nil {
		t.Fatalf("写入设置 %s=%q 失败: %v", key, value, err)
	}
}

// RequireSetting 断言数据库中某项设置的值（键不存在时按空串处理，与 GetSetting 一致）。
func RequireSetting(t *testing.T, key, want string) {
	t.Helper()
	var got string
	_ = db.Get(&got, "SELECT value FROM Settings WHERE key = ?", key)
	if got != want {
		t.Errorf("设置 %s 期望 %q，实际 %q", key, want, got)
	}
}

// VectorsPath 返回 doc/vectors 下向量文件的绝对路径。
func VectorsPath(name string) string {
	_, file, _, _ := runtime.Caller(0)
	// file = go/internal/pkg/utils/internal/testutil/testutil.go；向上 6 级到仓库根。
	return filepath.Join(filepath.Dir(file), "..", "..", "..", "..", "..", "..", "doc", "vectors", name)
}

// VectorLabel 把向量输入压成适合子测试名的短标签。
func VectorLabel(value string) string {
	if len(value) > 40 {
		value = value[:40]
	}
	return replacer.Replace(value)
}

// ExpectSlice 把 nil 归一成空切片，便于和 JSON 解出的 [] 比较。
func ExpectSlice(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

// StrPtr 返回字符串指针（设置项的可空入参）。
func StrPtr(s string) *string { return &s }
