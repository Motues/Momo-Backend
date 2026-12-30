package settings

import (
	"encoding/json"
	"fmt"
	"log"
	"net"
	"sort"
	"strings"
	"sync"

	"github.com/jmoiron/sqlx"
	"golang.org/x/crypto/bcrypt"
	_ "modernc.org/sqlite"
)

const (
	DefaultAdminName     = "momo"
	DefaultAdminPassword = "momo"
)

var (
	settingsDB   *sqlx.DB
	settingsOnce sync.Once
)

// allowedSettings 是后台可读写设置键的**唯一数据源**（与 Node、Worker 三端一致）。
//
// 历史上 handler 层的 GetSettings/UpdateSettings 各自维护了一份副本，
// 本文件还留了一份过期副本（缺 placeholder_*、admin_comment_key(_enabled)、
// email_verify_enabled、verify_base_url、comment_verify_(enabled|difficulty)、trust_proxy），
// 三处容易互相漂移。现在统一收敛到这里，handler 只通过
// IsAllowedSetting / AllowedSettingKeys 访问。
//
// 新增设置项时只改这一处。
var allowedSettings = map[string]bool{
	"site_name":             true,
	"admin_email":           true,
	"admin_emails":          true,
	"notify_email":          true,
	"admin_name":            true,
	"smtp_host":             true,
	"smtp_port":             true,
	"email_user":            true,
	"email_password":        true,
	"email_secure":          true,
	"allow_origin":          true,
	"email_enabled":         true,
	"reply_template":        true,
	"notification_template": true,
	"comment_auto_approve":  true,
	// 审核自动化（垃圾规则）：与 comment_auto_approve 合并为一个开关
	"comment_spam_keywords":         true,
	"comment_spam_max_links":        true,
	"comment_spam_min_length":       true,
	"comment_spam_duplicate_window": true,
	"ip_blacklist":                  true,
	"email_blacklist":               true,
	"blogger_badge_enabled":         true,
	"blogger_badge_text":            true,
	"placeholder_name":              true,
	"placeholder_email":             true,
	"placeholder_content":           true,
	"placeholder_url":               true,
	"admin_comment_key":             true,
	"admin_comment_key_enabled":     true,
	"email_verify_enabled":          true,
	"verify_base_url":               true,
	// 外发邮件日志（面板「邮件管理」）的保留天数：0 = 永久保留
	"mail_log_retention_days":        true,
	"comment_verify_enabled":         true,
	"comment_verify_difficulty":      true,
	"comment_verify_instr_enabled":   true,
	"comment_verify_block_automated": true,
	// 可选第三方人机验证（Turnstile / hCaptcha）：provider + 站点 key / 敏感 secret
	"comment_verify_provider":             true,
	"comment_verify_turnstile_site_key":   true,
	"comment_verify_turnstile_secret_key": true,
	"comment_verify_hcaptcha_site_key":    true,
	"comment_verify_hcaptcha_secret_key":  true,
	// 自部署 Cap：实例地址 + Site Key / 敏感 Secret Key + 可选的组件脚本地址
	"comment_verify_cap_instance_url": true,
	"comment_verify_cap_site_key":     true,
	"comment_verify_cap_secret_key":   true,
	"comment_verify_cap_widget_url":   true,
	// 来源域名绑定：复用 allow_origin 白名单，白名单不可用时 fail-closed
	"comment_verify_domain_enabled": true,
	// 认证记录（无感验证落库）：保留天数与「是否记录签发事件」
	"comment_verify_retention_days": true,
	"comment_verify_log_challenge":  true,
	"trust_proxy":                   true,
	// 表情（OwO 来源，见 doc/emoji.md）：是否启用 + 表情来源地址数组（+ 兼容用的旧单地址键）
	"emoji_enabled":  true,
	"emoji_cdn_urls": true,
	"emoji_cdn_url":  true,
	// 评论区头像来源：开关 + 预设 / 自定义 URL 模板（见 doc/avatar.md）
	"avatar_enabled":    true,
	"avatar_source":     true,
	"avatar_custom_url": true,
	// 链接安全审查（休眠链接 + 历史链接批量更新 + 休眠提醒邮件，见 doc/link_security.md）
	"link_security_enabled":       true,
	"link_dormant_days":           true,
	"link_sync_enabled":           true,
	"link_dormant_notice_enabled": true,
	// 评论区：点赞开关 / 默认排序 / 是否允许访客切换排序 / 前台显示哪些排序方式
	// （见 doc/comment_features.md 第 1 节）
	"comment_likes_enabled":   true,
	"comment_sort_order":      true,
	"comment_sort_switchable": true,
	"comment_sort_options":    true,
	// 管理员登录 token 有效期（分钟，1–43200，默认 60）
	"admin_token_ttl_minutes":  true,
	"comment_pin_enabled":      true,
	"comment_featured_enabled": true,
	"blogger_like_enabled":     true,
	// 评论自动关闭天数（0 = 关闭；按文章首条评论时间起算）
	"comment_close_after_days": true,
	// 可配置限流与登录保护策略
	"comment_cooldown_seconds":             true,
	"comment_list_rate_limit":              true,
	"comment_list_rate_window_seconds":     true,
	"comment_like_rate_limit":              true,
	"comment_like_rate_window_seconds":     true,
	"verify_challenge_rate_limit":          true,
	"verify_challenge_rate_window_seconds": true,
	"verify_solution_rate_limit":           true,
	"verify_solution_rate_window_seconds":  true,
	"login_attempt_limit":                  true,
	"login_lockout_minutes":                true,
	"login_attempt_window_minutes":         true,
	// 邮件事件通知开关与 Webhook
	"email_notify_new_comment": true,
	"email_notify_reply":       true,
	"webhook_url":              true,
	"webhook_type":             true,
	"webhook_events":           true,
	// Webhook 投递日志保留天数（0 = 永久保留）
	"webhook_log_retention_days": true,
}

// IsAllowedSetting 判断某个设置键是否允许通过后台接口读写。
func IsAllowedSetting(key string) bool {
	return allowedSettings[key]
}

// AllowedSettingKeys 返回全部允许的设置键。
// 返回值已排序，保证接口输出稳定（不依赖 map 迭代顺序）。
func AllowedSettingKeys() []string {
	keys := make([]string, 0, len(allowedSettings))
	for k := range allowedSettings {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func InitSettingsDB(db *sqlx.DB) {
	settingsOnce.Do(func() {
		settingsDB = db
	})
}

// SettingsDB 返回 Settings 库连接（未初始化时为 nil）。
//
// 仅给同属 utils 的 mail 包写 MailLog 用：邮件日志与设置共用同一个 sqlite 连接，
// 但读写逻辑分属两个子包，这里暴露同一个连接，避免各自再开一份。
func SettingsDB() *sqlx.DB {
	return settingsDB
}

func GetSetting(key string) string {
	if settingsDB == nil {
		return ""
	}
	var value string
	err := settingsDB.Get(&value, "SELECT value FROM Settings WHERE key = ?", key)
	if err != nil {
		return ""
	}
	return value
}

func SetSetting(key, value string) error {
	if settingsDB == nil {
		return fmt.Errorf("settings DB not initialized")
	}
	_, err := settingsDB.Exec(
		`INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
		 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
		key, value,
	)
	return err
}

func GetAllSettings() map[string]string {
	result := make(map[string]string)
	if settingsDB == nil {
		return result
	}

	type row struct {
		Key   string `db:"key"`
		Value string `db:"value"`
	}

	var rows []row
	if err := settingsDB.Select(&rows, "SELECT key, value FROM Settings"); err != nil {
		return result
	}

	for _, r := range rows {
		result[r.Key] = r.Value
	}
	return result
}

func IsDefaultAdmin() bool {
	return GetSetting("password_changed") != "true"
}

func CheckAdminCredentials(name, password string) bool {
	dbName := GetSetting("admin_name")
	dbPass := GetSetting("admin_password")

	if dbName != "" && dbPass != "" {
		// bcrypt hash 检测（三端统一为 $2 前缀，避免明文以 $ 开头时被永久拒绝登录）
		if strings.HasPrefix(dbPass, "$2") {
			// 哈希分支同样必须校验用户名：否则同一密码可用任意用户名登录，
			// 并产生多个并存的会话
			if name != dbName {
				return false
			}
			err := bcrypt.CompareHashAndPassword([]byte(dbPass), []byte(password))
			return err == nil
		}
		// 明文兼容 + 自动升级为 hash
		if name == dbName && password == dbPass {
			hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
			if err == nil {
				SetSetting("admin_password", string(hashed))
			}
			return true
		}
		return false
	}

	cfgName := DefaultAdminName
	cfgPass := DefaultAdminPassword

	return name == cfgName && password == cfgPass
}

func ChangeAdminPassword(name, password string) error {
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("failed to hash password: %w", err)
	}
	if err := SetSetting("admin_name", name); err != nil {
		return err
	}
	if err := SetSetting("admin_password", string(hashed)); err != nil {
		return err
	}
	if err := SetSetting("password_changed", "true"); err != nil {
		return err
	}
	return nil
}

// ChangeAdminName 仅修改管理员用户名，保留现有密码与 password_changed 状态。
// 若当前仍使用默认密码（admin_password 未落库），把已校验通过的 currentPassword 以哈希写入，
// 否则修改用户名后默认凭据会继续按旧用户名判定，导致新用户名无法登录。
func ChangeAdminName(name, currentPassword string) error {
	if GetSetting("admin_password") == "" && currentPassword != "" {
		hashed, err := bcrypt.GenerateFromPassword([]byte(currentPassword), bcrypt.DefaultCost)
		if err != nil {
			return fmt.Errorf("failed to hash password: %w", err)
		}
		if err := SetSetting("admin_password", string(hashed)); err != nil {
			return err
		}
	}
	return SetSetting("admin_name", name)
}

func IsEmailEnabled() bool {
	enabled := GetSetting("email_enabled")
	return enabled != "false"
}

func GetTemplate(key, fallback string) string {
	t := GetSetting(key)
	if t == "" {
		return fallback
	}
	return t
}

// CheckIPBlacklist 检查 IP 是否在黑名单中（支持 CIDR）
func CheckIPBlacklist(ip string) bool {
	raw := GetSetting("ip_blacklist")
	if raw == "" {
		return false
	}
	var list []string
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		// 配置损坏：保持放行（避免因一条坏配置导致全站无法评论），但必须留下告警
		log.Printf("[WARN] ip_blacklist 不是合法 JSON，黑名单检查已被跳过，请在后台修复该配置: %v", err)
		return false
	}
	for _, entry := range list {
		if entry == ip {
			return true
		}
		if _, cidr, err := net.ParseCIDR(entry); err == nil {
			if cidr.Contains(net.ParseIP(ip)) {
				return true
			}
		}
	}
	return false
}

// IsValidIpOrCidr 校验单条黑名单条目是否为合法 IP 或 CIDR
func IsValidIpOrCidr(entry string) bool {
	value := strings.TrimSpace(entry)
	if value == "" {
		return false
	}
	if !strings.Contains(value, "/") {
		return net.ParseIP(value) != nil
	}
	_, _, err := net.ParseCIDR(value)
	return err == nil
}

// ValidateIPBlacklistJSON 校验黑名单 JSON 字符串（必须是数组且每项为合法 IP/CIDR）
func ValidateIPBlacklistJSON(raw string) bool {
	if raw == "" {
		return true
	}
	var list []string
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		return false
	}
	for _, entry := range list {
		if !IsValidIpOrCidr(entry) {
			return false
		}
	}
	return true
}

// IsValidCommentStatus 评论状态枚举白名单
func IsValidCommentStatus(status string) bool {
	switch status {
	case "pending", "approved", "rejected", "deleted":
		return true
	default:
		return false
	}
}

// CheckEmailBlacklist 检查邮箱是否在黑名单中（不区分大小写）
func CheckEmailBlacklist(email string) bool {
	raw := GetSetting("email_blacklist")
	if raw == "" {
		return false
	}
	var list []string
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		log.Printf("[WARN] email_blacklist 不是合法 JSON，黑名单检查已被跳过，请在后台修复该配置: %v", err)
		return false
	}
	for _, entry := range list {
		if strings.EqualFold(entry, email) {
			return true
		}
	}
	return false
}

// GetCommentStatus 根据设置返回评论状态（pending/approved）
//
// 只反映 comment_auto_approve 开关本身；审核自动化（垃圾规则）的判定在
// handler 层叠加，见 utils.EvaluateSpamRules。
func GetCommentStatus() string {
	val := GetSetting("comment_auto_approve")
	if val == "false" {
		return "pending"
	}
	return "approved"
}
