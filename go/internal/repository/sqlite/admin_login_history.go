package sqlite

import (
	"context"
	"momo-backend-go/internal/model"
)

// RecordAdminLoginHistory 写入一条管理员登录/失败/封禁历史。
func (r *commentRepo) RecordAdminLoginHistory(ctx context.Context, entry *model.AdminLoginHistory) error {
	if len(entry.Username) > 100 {
		entry.Username = entry.Username[:100]
	}
	if len(entry.IP) > 100 {
		entry.IP = entry.IP[:100]
	}
	if len(entry.UserAgent) > 500 {
		entry.UserAgent = entry.UserAgent[:500]
	}
	if len(entry.Reason) > 100 {
		entry.Reason = entry.Reason[:100]
	}
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO AdminLoginHistory (created_at, username, ip, user_agent, success, reason)
		VALUES (?, ?, ?, ?, ?, ?)`,
		entry.CreatedAt, entry.Username, entry.IP, entry.UserAgent, entry.Success, entry.Reason)
	return err
}

// ListAdminLoginHistory 读取最近的登录历史（按时间倒序）。
func (r *commentRepo) ListAdminLoginHistory(ctx context.Context, limit int) ([]*model.AdminLoginHistory, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	var rows []*model.AdminLoginHistory
	err := r.db.SelectContext(ctx, &rows,
		"SELECT * FROM AdminLoginHistory ORDER BY created_at DESC, id DESC LIMIT ?", limit)
	return rows, err
}
