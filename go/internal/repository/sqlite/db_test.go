package sqlite

import (
	"context"
	"database/sql"
	"fmt"
	"path/filepath"
	"sync"
	"testing"
)

func TestOpenDBAppliesPragmasToEveryConnection(t *testing.T) {
	db, err := OpenDB(filepath.Join(t.TempDir(), "pragma.db"))
	if err != nil {
		t.Fatalf("OpenDB 失败: %v", err)
	}
	defer db.Close()

	ctx := context.Background()
	conns := make([]*sql.Conn, 4)
	for i := range conns {
		conn, err := db.Conn(ctx)
		if err != nil {
			t.Fatalf("获取连接 %d 失败: %v", i, err)
		}
		conns[i] = conn
	}
	defer func() {
		for _, conn := range conns {
			_ = conn.Close()
		}
	}()

	for i, conn := range conns {
		var journal string
		if err := conn.QueryRowContext(ctx, "PRAGMA journal_mode").Scan(&journal); err != nil {
			t.Fatalf("连接 %d 查询 journal_mode 失败: %v", i, err)
		}
		if journal != "wal" {
			t.Errorf("连接 %d journal_mode 期望 wal，实际 %q", i, journal)
		}
		var foreignKeys int
		if err := conn.QueryRowContext(ctx, "PRAGMA foreign_keys").Scan(&foreignKeys); err != nil {
			t.Fatalf("连接 %d 查询 foreign_keys 失败: %v", i, err)
		}
		if foreignKeys != 1 {
			t.Errorf("连接 %d foreign_keys 期望 1，实际 %d", i, foreignKeys)
		}
		var synchronous int
		if err := conn.QueryRowContext(ctx, "PRAGMA synchronous").Scan(&synchronous); err != nil {
			t.Fatalf("连接 %d 查询 synchronous 失败: %v", i, err)
		}
		if synchronous != 1 { // NORMAL = 1
			t.Errorf("连接 %d synchronous 期望 1 (NORMAL)，实际 %d", i, synchronous)
		}
		var busyTimeout int
		if err := conn.QueryRowContext(ctx, "PRAGMA busy_timeout").Scan(&busyTimeout); err != nil {
			t.Fatalf("连接 %d 查询 busy_timeout 失败: %v", i, err)
		}
		if busyTimeout != BusyTimeoutMs {
			t.Errorf("连接 %d busy_timeout 期望 %d，实际 %d", i, BusyTimeoutMs, busyTimeout)
		}
	}
}

func TestOpenDBConcurrentWrites(t *testing.T) {
	db, err := OpenDB(filepath.Join(t.TempDir(), "concurrent.db"))
	if err != nil {
		t.Fatalf("OpenDB 失败: %v", err)
	}
	defer db.Close()
	if err := InitSchema(db); err != nil {
		t.Fatalf("InitSchema 失败: %v", err)
	}

	var wg sync.WaitGroup
	errCh := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			for j := 0; j < 5; j++ {
				key := fmt.Sprintf("concurrent_%d_%d", idx, j)
				if _, err := db.Exec(
					`INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
					 ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
					key, "v",
				); err != nil {
					errCh <- err
					return
				}
			}
		}(i)
	}
	wg.Wait()
	close(errCh)
	for err := range errCh {
		t.Errorf("并发写入失败: %v", err)
	}
	var count int
	if err := db.Get(&count, "SELECT COUNT(*) FROM Settings"); err != nil {
		t.Fatalf("统计 Settings 失败: %v", err)
	}
	if count != 40 {
		t.Errorf("并发写入后 Settings 行数期望 40，实际 %d", count)
	}
}

func TestInitSchemaCreatesPublicListIndexesAndMigration(t *testing.T) {
	db, err := OpenDB(filepath.Join(t.TempDir(), "indexes.db"))
	if err != nil {
		t.Fatalf("OpenDB 失败: %v", err)
	}
	defer db.Close()
	if err := InitSchema(db); err != nil {
		t.Fatalf("InitSchema 失败: %v", err)
	}
	want := []string{
		"idx_comment_post_status_date",
		"idx_comment_parent",
		"idx_vr_slug_created",
		"idx_vr_ip_created",
	}
	for _, name := range want {
		var n int
		if err := db.Get(&n, "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = ?", name); err != nil {
			t.Fatalf("查询索引 %s 失败: %v", name, err)
		}
		if n != 1 {
			t.Errorf("索引 %s 应存在，实际命中 %d", name, n)
		}
	}
	var applied int
	if err := db.Get(&applied, "SELECT COUNT(*) FROM SchemaMigration WHERE id = ?", "0011_public_list_indexes"); err != nil {
		t.Fatalf("查询迁移记录失败: %v", err)
	}
	if applied != 1 {
		t.Errorf("迁移 0011_public_list_indexes 应记录一次，实际 %d", applied)
	}
}
