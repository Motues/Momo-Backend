package http

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"momo-backend-go/internal/model"
	"momo-backend-go/internal/pkg/utils"
	"momo-backend-go/internal/repository"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

// commentExists 判断评论是否存在。
// 参数错误（如 id 非法）由调用方提前拦截，此处只用于存在性校验。
func (h *CommentHandler) commentExists(c *gin.Context, id int64) (bool, error) {
	_, err := h.Repo.GetByID(c.Request.Context(), id)
	if err == nil {
		return true, nil
	}
	// 记录不存在：sql.ErrNoRows（modernc/sqlite 亦为此 sentinel）
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return false, err
}

// Login 优化后的登录逻辑
func (h *CommentHandler) Login(c *gin.Context) {
	ip := utils.GetClientIP(c)

	// 1. 检查 IP 封禁状态
	utils.Limiter.Configure(utils.ResolveLoginRateLimitPolicy(
		utils.GetSetting(utils.LoginAttemptLimitKey),
		utils.GetSetting(utils.LoginLockoutMinutesKey),
		utils.GetSetting(utils.LoginAttemptWindowMinutesKey),
	))
	if utils.Limiter.IsIPBlocked(ip) {
		log.Printf("[WARN] Blocked IP attempted to login: %s", ip)
		h.recordLoginHistory(c, "", false, "ip_blocked")
		c.JSON(http.StatusForbidden, gin.H{
			"code":    403,
			"message": "IP is blocked due to multiple failed login attempts"})
		return
	}

	var req model.LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "Invalid request body"})
		return
	}

	// 2. 验证凭据
	if !utils.CheckAdminCredentials(req.Name, req.Password) {
		isBlocked := utils.Limiter.RecordAttempt(ip)
		log.Printf("[WARN] Login failed for IP: %s", ip)
		h.recordLoginHistory(c, req.Name, false, "invalid_credentials")

		if isBlocked {
			c.JSON(http.StatusForbidden, gin.H{
				"code":    403,
				"message": "IP is blocked due to multiple failed login attempts"})
		} else {
			c.JSON(http.StatusUnauthorized, gin.H{
				"code":    401,
				"message": "Invalid username or password"})
		}
		return
	}

	// 3. 登录成功处理
	utils.Limiter.ResetAttempt(ip)
	log.Printf("[INFO] Login successful for IP: %s", ip)
	h.recordLoginHistory(c, req.Name, true, "")

	// 生成密钥并按文档格式返回。
	// 有效期取设置 admin_token_ttl_minutes（越界/脏值回落 60，夹取 1–43200；见 doc/comment_features.md 第 6 节）
	ttlMinutes := utils.ResolveAdminTokenTTLMinutes(utils.GetSetting(utils.AdminTokenTTLMinutesKey))
	tempKey := utils.GenerateTempKeyWithMeta(req.Name, time.Duration(ttlMinutes)*time.Minute, ip, c.GetHeader("User-Agent"))
	needChangePassword := utils.IsDefaultAdmin()
	c.JSON(http.StatusOK, gin.H{
		"code":               200,
		"message":            "Login successful",
		"token":              tempKey,
		"needChangePassword": needChangePassword,
	})
}

func (h *CommentHandler) GetSettings(c *gin.Context) {
	all := utils.GetAllSettings()

	sensitiveKeys := map[string]bool{
		"admin_password":                      true,
		"email_password":                      true,
		"admin_comment_key":                   true,
		"comment_verify_turnstile_secret_key": true,
		"comment_verify_hcaptcha_secret_key":  true,
		"comment_verify_cap_secret_key":       true,
	}

	// 白名单的唯一数据源在 utils/settings/settings.go（IsAllowedSetting / AllowedSettingKeys）

	// 按模块分组
	settingsGroups := map[string][]string{
		"basic":    {"site_name", "admin_email", "admin_emails", "notify_email", "verify_base_url", "email_verify_enabled", "comment_auto_approve", "comment_likes_enabled", "comment_sort_order", "comment_sort_switchable", "comment_sort_options", "comment_pin_enabled", "comment_featured_enabled", "blogger_like_enabled", "comment_close_after_days", "comment_spam_keywords", "comment_spam_max_links", "comment_spam_min_length", "comment_spam_duplicate_window", "blogger_badge_enabled", "blogger_badge_text", "placeholder_name", "placeholder_email", "placeholder_content", "placeholder_url"},
		"email":    {"smtp_host", "smtp_port", "email_user", "email_password", "email_secure", "email_enabled", "email_verify_enabled", "verify_base_url", "mail_log_retention_days", "reply_template", "notification_template", "email_notify_new_comment", "email_notify_reply", "webhook_url", "webhook_type", "webhook_events", "webhook_log_retention_days"},
		"security": {"allow_origin", "admin_comment_key", "admin_comment_key_enabled", "ip_blacklist", "email_blacklist", "comment_verify_enabled", "comment_verify_difficulty", "comment_verify_instr_enabled", "comment_verify_block_automated", "comment_verify_provider", "comment_verify_turnstile_site_key", "comment_verify_turnstile_secret_key", "comment_verify_hcaptcha_site_key", "comment_verify_hcaptcha_secret_key", "comment_verify_cap_instance_url", "comment_verify_cap_site_key", "comment_verify_cap_secret_key", "comment_verify_cap_widget_url", "comment_verify_domain_enabled", "comment_verify_retention_days", "comment_verify_log_challenge", "trust_proxy", "comment_cooldown_seconds", "comment_list_rate_limit", "comment_list_rate_window_seconds", "comment_like_rate_limit", "comment_like_rate_window_seconds", "verify_challenge_rate_limit", "verify_challenge_rate_window_seconds", "verify_solution_rate_limit", "verify_solution_rate_window_seconds", "login_attempt_limit", "login_lockout_minutes", "login_attempt_window_minutes"},
		// account 分组：管理员凭据相关（登录有效期也归在这里，见 doc/comment_features.md 第 1 节）
		"account": {"admin_name", "admin_token_ttl_minutes"},
		// 表情设置：是否启用 + OwO 来源地址数组（外加兼容用的旧单地址键，见 doc/emoji.md）
		"emoji": {"emoji_enabled", "emoji_cdn_urls", "emoji_cdn_url"},
		// 头像设置：开关 + 来源 + 自定义 URL 模板（见 doc/avatar.md）
		"avatar": {"avatar_enabled", "avatar_source", "avatar_custom_url"},
		// 链接安全审查：休眠链接 + 历史链接批量更新 + 休眠提醒邮件（见 doc/link_security.md）
		"link": {"link_security_enabled", "link_dormant_days", "link_sync_enabled", "link_dormant_notice_enabled"},
	}

	// 支持按 type 参数过滤
	typeParam := c.Query("type")
	var keys []string
	if typeParam != "" {
		if groupKeys, ok := settingsGroups[typeParam]; ok {
			keys = groupKeys
		} else {
			keys = nil
		}
	}
	if keys == nil {
		keys = utils.AllowedSettingKeys()
	}

	filtered := make(map[string]string)
	for _, key := range keys {
		if val, ok := all[key]; ok {
			if sensitiveKeys[key] {
				filtered[key] = ""
			} else {
				filtered[key] = val
			}
		}
	}
	if _, ok := filtered["email_enabled"]; !ok {
		filtered["email_enabled"] = "true"
	}
	// 告知前端该开关是否被环境变量/配置文件强制指定（页面设置将不生效）
	for _, key := range keys {
		if key == "trust_proxy" {
			if source := utils.TrustProxyOverrideSource(); source != "" {
				filtered["trust_proxy_override"] = source
			}
			break
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Settings fetched",
		"data":    filtered,
	})
}

func (h *CommentHandler) UpdateSettings(c *gin.Context) {
	var body map[string]string
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "Invalid request body",
		})
		return
	}

	for key := range body {
		if !utils.IsAllowedSetting(key) {
			c.JSON(http.StatusBadRequest, gin.H{
				"code":    400,
				"message": "Setting \"" + key + "\" is not allowed",
			})
			return
		}
	}

	// 写入校验与归一化：PUT 与导入接口共用同一套（doc/emoji.md 第 3.1 节、
	// doc/admin_emails.md 第 3 节、doc/link_security.md 第 1.1 节）
	normalized, msg := normalizeSettingsWrite(body)
	if msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": msg})
		return
	}

	smtpChanged := body["smtp_host"] != "" || body["smtp_port"] != "" || body["email_user"] != "" || body["email_password"] != ""

	for key, value := range normalized {
		// Bug fix: 邮箱密码为空时不覆盖已有密码
		if (key == "email_password" ||
			key == utils.TurnstileSecretKey ||
			key == utils.HCaptchaSecretKey) && value == "" {
			continue
		}
		if err := utils.SetSetting(key, value); err != nil {
			log.Printf("[ERROR] Failed to update setting %s: %v", key, err)
		}
	}

	// 只记录键名：settings 中含 SMTP 密码等敏感值，不能整体落盘
	updatedKeys := make([]string, 0, len(body))
	for key := range body {
		updatedKeys = append(updatedKeys, key)
	}
	log.Printf("[INFO] Settings updated by admin: %v", updatedKeys)
	c.JSON(http.StatusOK, gin.H{
		"code":        200,
		"message":     "Settings updated. Some changes may require a restart to take full effect.",
		"smtpChanged": smtpChanged,
	})
}

func (h *CommentHandler) TestEmail(c *gin.Context) {
	// 收件人是解析后的 notify_email（未配置时回落到管理员列表第一个）
	adminEmail := utils.ResolveNotifyEmailFromSettings()
	if adminEmail == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "Admin email is not configured. ",
		})
		return
	}

	svc := utils.GetService()
	if !svc.IsAvailable() {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "SMTP is not configured. ",
		})
		return
	}

	if !utils.IsEmailEnabled() {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "The email notification feature is currently disabled. ",
		})
		return
	}

	htmlContent := "<div style=\"font-family: sans-serif; max-width: 600px; margin: 40px auto; padding: 30px; border: 1px solid #e1e4e8; border-radius: 8px;\">" +
		"<h2 style=\"color: #333; margin-top: 0;\">SMTP 配置测试</h2>" +
		"<p style=\"color: #555; line-height: 1.6;\">这是一封来自 <strong>" + svc.SiteName() + "</strong> 的测试邮件。</p>" +
		"<p style=\"color: #555; line-height: 1.6;\">如果收到此邮件，说明 SMTP 配置正确，邮件通知功能可以正常使用。</p>" +
		"<hr style=\"border: none; border-top: 1px solid #eee; margin: 24px 0;\">" +
		"<p style=\"color: #999; font-size: 12px;\">此邮件由系统自动发送，请勿直接回复。</p></div>"

	if err := svc.SendRaw(utils.MailTypeTest, adminEmail, "SMTP 配置验证", htmlContent); err != nil {
		log.Printf("[ERROR] Test email failed: %v", err)
		// HTTP 状态码与响应体 code 必须一致（C8）
		c.JSON(http.StatusInternalServerError, gin.H{
			"code":    500,
			"message": "邮件发送失败，请检查 SMTP 配置",
		})
		return
	}

	log.Printf("[INFO] Test email sent to: %s", adminEmail)
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "A test email has been sent",
	})
}

func (h *CommentHandler) ChangePassword(c *gin.Context) {
	var req struct {
		OldName     string `json:"old_name"`
		OldPassword string `json:"old_password"`
		NewName     string `json:"new_name"`
		NewPassword string `json:"new_password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "Invalid request body",
		})
		return
	}

	if req.OldName == "" || req.OldPassword == "" || req.NewName == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "old_name, old_password, new_name, new_password are required",
		})
		return
	}

	// new_password 可留空：仅修改用户名时保留原密码（历史短密码不会被误拒）。
	changingPassword := req.NewPassword != ""
	if !changingPassword && req.NewName == req.OldName {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "old_name, old_password, new_name, new_password are required",
		})
		return
	}

	if changingPassword && (req.NewPassword == utils.DefaultAdminPassword || req.NewPassword == req.NewName || req.NewPassword == req.OldName) {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "New password must not be the default password or the username",
		})
		return
	}

	if changingPassword && len(req.NewPassword) < 8 {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "New password must be at least 8 characters",
		})
		return
	}

	if !utils.CheckAdminCredentials(req.OldName, req.OldPassword) {
		// HTTP 状态码与响应体 code 必须一致（C8）
		c.JSON(http.StatusUnauthorized, gin.H{
			"code":    401,
			"message": "Current credentials are incorrect",
		})
		return
	}

	var err error
	if changingPassword {
		err = utils.ChangeAdminPassword(req.NewName, req.NewPassword)
	} else {
		err = utils.ChangeAdminName(req.NewName, req.OldPassword)
	}
	if err != nil {
		log.Printf("[ERROR] Failed to change password: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{
			"code":    500,
			"message": "Failed to update credentials",
		})
		return
	}

	// 吊销全部已签发的会话：改密后旧 token 立即失效
	utils.ClearAllTokens()

	log.Printf("[INFO] Admin credentials changed: %s -> %s", req.OldName, req.NewName)
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Admin credentials updated successfully. Please login again.",
	})
}

// Logout 登出：吊销当前 token
func (h *CommentHandler) Logout(c *gin.Context) {
	token := strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
	if token != "" {
		utils.RevokeToken(token)
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Logged out",
	})
}

func (h *CommentHandler) ListAllComments(c *gin.Context) {
	// 1. 解析分页参数和状态筛选
	pageStr := c.DefaultQuery("page", "1")
	page, err := strconv.Atoi(pageStr)
	if err != nil || page < 1 {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "Invalid query parameters",
		})
		return
	}

	status := c.DefaultQuery("status", "")
	postSlug := strings.TrimSpace(c.DefaultQuery("postSlug", ""))
	keyword := strings.TrimSpace(c.DefaultQuery("keyword", ""))
	// from / to 为 Unix 毫秒；非法值忽略（与 Node/Worker 一致）
	parseOptionalMillis := func(raw string) int64 {
		text := strings.TrimSpace(raw)
		if text == "" {
			return 0
		}
		for i := 0; i < len(text); i++ {
			if text[i] < '0' || text[i] > '9' {
				return 0
			}
		}
		value, err := strconv.ParseInt(text, 10, 64)
		if err != nil || value <= 0 {
			return 0
		}
		return value
	}
	from := parseOptionalMillis(c.Query("from"))
	to := parseOptionalMillis(c.Query("to"))
	sort := strings.ToLower(strings.TrimSpace(c.DefaultQuery("sort", "newest")))
	limit := 10
	offset := (page - 1) * limit

	// 2. 从 Repo 调用获取数据
	comments, total, err := h.Repo.ListFiltered(c.Request.Context(), offset, limit, model.CommentListFilter{
		Status:   status,
		PostSlug: postSlug,
		Keyword:  keyword,
		From:     from,
		To:       to,
		Sort:     sort,
	})
	if err != nil {
		log.Printf("[ERROR] Failed to list comments: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{
			"code":    500,
			"message": "Failed to fetch comments",
		})
		return
	}

	// 3. 计算总页数
	totalPage := int((total + int64(limit) - 1) / int64(limit))
	if total == 0 {
		totalPage = 0
	}

	// 4. 构造响应数据 (处理时间格式及字段映射)
	// 后台列表的头像**不受 avatar_enabled 影响**：开关只约束访客可见结果，管理面板用它识别评论者；
	// 关闭头像时也不该把同一段 340 字符的内联 SVG 塞进每一行。来源配置与公开列表同一套。
	// 点赞数（见 doc/comment_features.md 第 5 节）：对**当页**评论做一次聚合查询，无论点赞开关是否开启都下发。
	settings := utils.GetAllSettings()
	avatarConfig := utils.ResolveAvatarConfig(settings[utils.AvatarSourceKey], settings[utils.AvatarCustomURLKey])
	commentIDs := make([]int64, 0, len(comments))
	for _, comm := range comments {
		commentIDs = append(commentIDs, comm.ID)
	}
	likeCounts, err := h.Repo.GetLikeCounts(c.Request.Context(), commentIDs)
	if err != nil {
		// 点赞数只是展示字段，查询失败按 0 处理，不能让管理端评论列表整体 500
		log.Printf("[WARN] 管理端评论点赞数查询失败，本次一律按 0 处理: %v", err)
		likeCounts = map[int64]int64{}
	}
	respComments := make([]model.AdminCommentResponse, 0)
	for _, comm := range comments {
		respComments = append(respComments, model.AdminCommentResponse{
			ID:           comm.ID,
			PubDate:      time.UnixMilli(comm.PubDate).UTC().Format("2006-01-02T15:04:05.000Z"),
			PostSlug:     comm.PostSlug,
			Author:       comm.Author,
			Email:        comm.Email,
			URL:          comm.URL,
			Avatar:       utils.BuildAvatarURL(avatarConfig, comm.Email, comm.Author),
			IPAddress:    nonNilStringPtr(comm.IPAddress),
			OS:           nonNilStringPtr(comm.OS),
			Browser:      nonNilStringPtr(comm.Browser),
			ContentText:  comm.ContentText,
			ContentHtml:  comm.ContentHTML,
			Status:       comm.Status,
			LikeCount:    likeCounts[comm.ID],
			IsPinned:     comm.IsPinned == 1,
			IsFeatured:   comm.IsFeatured == 1,
			BloggerLiked: comm.BloggerLiked == 1,
		})
	}

	// 5. 返回符合文档要求的 JSON
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Comments fetched successfully",
		"data": gin.H{
			"comments": respComments,
			"pagination": gin.H{
				"page":      page,
				"limit":     limit,
				"totalPage": totalPage,
			},
		},
	})
}

// UpdateCommentStatus 修改评论状态
func (h *CommentHandler) UpdateCommentStatus(c *gin.Context) {
	idStr := c.Query("id")
	status := c.Query("status")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid id"})
		return
	}

	// 状态枚举白名单：拒绝任意字符串写入状态机
	if !utils.IsValidCommentStatus(status) {
		c.JSON(http.StatusBadRequest, gin.H{
			"code":    400,
			"message": "Invalid status. Allowed: pending, approved, rejected, deleted",
		})
		return
	}

	// 存在性校验：与 Node/Worker 统一返回 404，
	// 否则影响 0 行的 UPDATE 会被当成更新成功
	exists, err := h.commentExists(c, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to update comment status"})
		return
	}
	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"code": 404, "message": "Comment not found"})
		return
	}
	existingComment, _ := h.Repo.GetByID(c.Request.Context(), id)

	if err := h.Repo.UpdateStatus(c.Request.Context(), id, status); err != nil {
		// HTTP 状态码与响应体 code 必须一致（C8）
		c.JSON(http.StatusInternalServerError, gin.H{
			"code":    500,
			"message": "Failed to update comment status",
		})
		return
	}

	if existingComment != nil && existingComment.Status != status {
		// 只有真正发生状态切换时才发事件（重复点「通过」不重复通知）
		content := existingComment.ContentText
		if len([]rune(content)) > 500 {
			content = string([]rune(content)[:500])
		}
		if status == "approved" {
			go utils.SendWebhookEvent("comment_approved", "评论已通过审核", "文章："+existingComment.PostSlug+"\n作者："+existingComment.Author+"\n内容："+content)
		} else if status == "rejected" {
			go utils.SendWebhookEvent("comment_rejected", "评论已被拒绝", "文章："+existingComment.PostSlug+"\n作者："+existingComment.Author+"\n内容："+content)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Comment status updated",
	})
}

// UpdateComment 修改评论内容
func (h *CommentHandler) UpdateComment(c *gin.Context) {
	var req struct {
		ID           int64   `json:"id" binding:"required"`
		PostSlug     *string `json:"post_slug"`
		Author       *string `json:"author"`
		Email        *string `json:"email"`
		ContentText  *string `json:"content_text"`
		ContentHtml  *string `json:"content_html"`
		URL          *string `json:"url"`
		IsPinned     *bool   `json:"is_pinned"`
		IsFeatured   *bool   `json:"is_featured"`
		BloggerLiked *bool   `json:"blogger_liked"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid request parameters"})
		return
	}

	fields := make(map[string]interface{})
	if req.PostSlug != nil {
		slug := strings.TrimSpace(*req.PostSlug)
		if slug == "" {
			c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "post_slug is required"})
			return
		}
		fields["post_slug"] = slug
	}
	if req.Author != nil {
		fields["author"] = utils.CheckContent(*req.Author)
	}
	if req.Email != nil {
		fields["email"] = strings.TrimSpace(*req.Email)
	}
	if req.ContentText != nil {
		// 后台写路径必须与前台一致地净化，否则可直接写入 javascript: 链接
		text := utils.CheckContent(*req.ContentText)
		fields["content_text"] = text
		// 只改了 content_text 但没传 content_html 时，自动渲染 markdown
		if req.ContentHtml == nil {
			fields["content_html"] = utils.SanitizeHtml(utils.ParseMarkdown(text))
		}
	}
	if req.ContentHtml != nil {
		fields["content_html"] = utils.SanitizeHtml(*req.ContentHtml)
	}
	if req.URL != nil {
		// url 走协议白名单（只允许 http/https/mailto 与相对路径）
		fields["url"] = utils.SanitizeUrl(*req.URL)
	}
	if req.IsPinned != nil {
		if *req.IsPinned {
			fields["is_pinned"] = 1
		} else {
			fields["is_pinned"] = 0
		}
	}
	if req.IsFeatured != nil {
		if *req.IsFeatured {
			fields["is_featured"] = 1
		} else {
			fields["is_featured"] = 0
		}
	}
	if req.BloggerLiked != nil {
		if *req.BloggerLiked {
			fields["blogger_liked"] = 1
		} else {
			fields["blogger_liked"] = 0
		}
	}
	if len(fields) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "No fields to update"})
		return
	}

	// 字段长度上限校验
	if v, ok := fields["post_slug"].(string); ok && utf8.RuneCountInString(v) > MaxPostSlugLen {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}
	if v, ok := fields["author"].(string); ok && utf8.RuneCountInString(v) > MaxAuthorLen {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}
	if v, ok := fields["email"].(string); ok && len(v) > MaxEmailLen {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}
	if v, ok := fields["content_text"].(string); ok && utf8.RuneCountInString(v) > MaxContentLen {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}
	if v, ok := fields["content_html"].(string); ok && len(v) > MaxContentHTMLLen {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}
	if v, ok := fields["url"].(string); ok && len(v) > MaxURLLen {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}

	// 存在性校验：与 Node/Worker 统一返回 404
	exists, err := h.commentExists(c, req.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Update failed"})
		return
	}
	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"code": 404, "message": "Comment not found"})
		return
	}

	if err := h.Repo.UpdateComment(c.Request.Context(), req.ID, fields); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Update failed"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Comment updated",
	})
}

// UpdateCommentsPostSlug 按旧文章标识批量迁移评论（所有状态一起迁移）。
func (h *CommentHandler) UpdateCommentsPostSlug(c *gin.Context) {
	var req struct {
		FromSlug *string `json:"from_slug"`
		PostSlug *string `json:"post_slug"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.FromSlug == nil || req.PostSlug == nil {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid request parameters"})
		return
	}

	fromSlug := strings.TrimSpace(*req.FromSlug)
	postSlug := strings.TrimSpace(*req.PostSlug)
	if fromSlug == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "from_slug is required"})
		return
	}
	if postSlug == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "post_slug is required"})
		return
	}
	if utf8.RuneCountInString(postSlug) > MaxPostSlugLen {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Field length limit exceeded"})
		return
	}
	if fromSlug == postSlug {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "from_slug and post_slug must be different"})
		return
	}

	updated, err := h.Repo.UpdatePostSlugBySlug(c.Request.Context(), fromSlug, postSlug)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to migrate comments"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Comments migrated successfully",
		"data":    gin.H{"updated": updated},
	})
}

// GetStatsOverview 统计概览
func (h *CommentHandler) GetStatsOverview(c *gin.Context) {
	rangeStr := c.DefaultQuery("range", "7")
	stats, err := h.Repo.GetStatsOverview(c.Request.Context(), rangeStr)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"code":    500,
			"message": "Failed to fetch stats",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Stats fetched successfully",
		"data":    stats,
	})
}

// GetUserList 用户列表（支持按昵称/邮箱搜索、按邮箱验证与「网站链接」状态筛选，标记黑名单状态）。
//
// 链接状态筛选（linkStatus=dormant/trusted/normal/none）**必须发生在分页之前**：链接状态是按
// 归一化邮箱实时推导的，因此这里给「全部匹配用户」算一次状态、过滤，再切片分页 ——
// 每次请求仍然只有一次用户分组查询 + 一次链接状态查询 + 一次人工确认查询（无 N+1）。
func (h *CommentHandler) GetUserList(c *gin.Context) {
	pageStr := c.DefaultQuery("page", "1")
	page, err := strconv.Atoi(pageStr)
	if err != nil || page < 1 {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid query parameters"})
		return
	}

	limitStr := c.DefaultQuery("limit", "20")
	limit, err := strconv.Atoi(limitStr)
	// 分页参数 clamp（C14）：1 <= limit <= 100
	if err != nil || limit < 1 {
		limit = 20
	} else if limit > 100 {
		limit = 100
	}

	search := strings.TrimSpace(c.DefaultQuery("search", ""))

	// 邮箱验证筛选：all（默认）/ true（已验证）/ false（未验证）
	verified := strings.ToLower(strings.TrimSpace(c.DefaultQuery("verified", "all")))
	if verified != "true" && verified != "false" {
		verified = "all"
	}

	// 链接状态筛选：all（默认）/ dormant / trusted / normal / none，无法识别的取值按 all 处理
	// （与 verified 的宽容口径一致）。
	linkStatusFilter := strings.ToLower(strings.TrimSpace(c.DefaultQuery("linkStatus", "all")))
	switch linkStatusFilter {
	case "dormant", "trusted", "normal", "none":
	default:
		linkStatusFilter = "all"
	}

	users, err := h.Repo.GetUserList(c.Request.Context(), search, verified)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to fetch users"})
		return
	}

	// 链接安全审查（doc/link_security.md 第 2 节）：全部用户按**归一化邮箱**取
	// 「最新非空网址 + 最后一条评论时间」，只做一次有序查询再在 Go 里折叠，不逐行查询。
	// 功能关闭时 urlDormant 恒为 false，但 url 仍然下发（后台照样能看到用户留的链接）。
	linkSecurityEnabled := utils.ResolveLinkSecurityEnabled(utils.GetSetting(utils.LinkSecurityEnabledKey))
	linkDormantDays := utils.ResolveLinkDormantDays(utils.GetSetting(utils.LinkDormantDaysKey))

	emails := make([]string, 0, len(users))
	seenEmails := make(map[string]bool, len(users))
	for _, u := range users {
		email := utils.NormalizeEmail(u.Email)
		if email == "" || seenEmails[email] {
			continue
		}
		seenEmails[email] = true
		emails = append(emails, email)
	}

	linkStatus := make(map[string]model.UserLinkStatus, len(emails))
	if len(emails) > 0 {
		result, err := h.Repo.LinkStatusByEmails(c.Request.Context(), emails)
		if err != nil {
			// 查询失败只记日志：链接状态是提示性字段，不能让用户列表整体 500；
			// 与公开评论区一致，本次一律按「查不到」处理（fail-open，不标记休眠）
			log.Printf("[WARN] 用户列表链接状态查询失败，本次一律不标记: %v", err)
		} else {
			linkStatus = result
		}
	}
	nowMillisValue := nowMillis()

	// 人工确认（TrustedLink，见 doc/link_security.md 第 4 节）：同样按「全部邮箱集合」
	// 一次查询取回**未过期**的确认，避免 N+1。查询失败按「没有确认」处理（不豁免休眠）。
	// 无论 link_security_enabled 是否开启都下发 urlTrustedUntil / urlTrustedSource：
	// 功能关着时写入的确认在功能开启后依然生效，面板也该看得到。
	trustedLinks := make(map[string]model.TrustedLinkInfo, len(emails))
	if len(emails) > 0 {
		result, err := h.Repo.TrustedLinksByEmails(c.Request.Context(), emails, nowMillisValue)
		if err != nil {
			log.Printf("[WARN] 用户列表人工确认查询失败，本次一律按未确认处理: %v", err)
		} else {
			trustedLinks = result
		}
	}

	// 标记邮箱黑名单状态（不区分大小写），并计算链接状态（过滤要用）。
	emailBlacklist := getEmailBlacklist()
	filtered := make([]*model.UserStats, 0, len(users))
	for _, u := range users {
		for _, entry := range emailBlacklist {
			if strings.EqualFold(entry, u.Email) {
				u.Blacklisted = true
				break
			}
		}

		// 身份是邮箱本身：共享同一邮箱的多行（不同昵称）下发同一个链接状态
		link, known := linkStatus[utils.NormalizeEmail(u.Email)]
		u.URL = link.LatestURL
		// 人工确认只对「最近一次非空网址」生效：换过网址就不继承（键按逐字相等比对），
		// 未过期的确认原样下发 expires_at / source，否则空字符串（不是 null，形状稳定）
		u.URLTrustedUntil = ""
		u.URLTrustedSource = ""
		if u.URL != "" {
			if info, ok := trustedLinks[utils.TrustedLinkKey(u.Email, u.URL)]; ok {
				u.URLTrustedUntil = info.ExpiresAt
				u.URLTrustedSource = info.Source
			}
		}
		u.URLDormant = utils.IsUrlDormant(
			linkSecurityEnabled, u.URL != "", linkDormantDays, nowMillisValue-link.LastAt, known,
			u.URLTrustedUntil != "")

		if userMatchesLinkStatus(linkStatusFilter, u) {
			filtered = append(filtered, u)
		}
	}

	// 过滤完成后再切片分页：totalPage 反映的是过滤后的集合
	total := int64(len(filtered))
	start, end := slicePagination(int(total), page, limit)
	pageUsers := filtered[start:end]

	totalPage := int64((total + int64(limit) - 1) / int64(limit))
	if total == 0 {
		totalPage = 0
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Users fetched successfully",
		"data": gin.H{
			"users": pageUsers,
			"pagination": gin.H{
				"page":      page,
				"limit":     limit,
				"totalPage": totalPage,
			},
		},
	})
}

// userMatchesLinkStatus 判断某一行用户是否命中 linkStatus 筛选（口径见任务规范第 7 节）：
//
//	none    没有留下过链接；
//	trusted 有链接且存在未过期的人工确认（与 urlTrustedUntil 同一条件，与功能开关无关）；
//	dormant 有链接、未被确认、且按既有口径判为休眠；
//	normal  有链接且既不休眠也未处于人工确认中；
//	all     不筛选。
func userMatchesLinkStatus(filter string, u *model.UserStats) bool {
	switch filter {
	case "none":
		return u.URL == ""
	case "trusted":
		return u.URL != "" && u.URLTrustedUntil != ""
	case "dormant":
		return u.URL != "" && u.URLTrustedUntil == "" && u.URLDormant
	case "normal":
		return u.URL != "" && u.URLTrustedUntil == "" && !u.URLDormant
	default:
		return true
	}
}

// getEmailBlacklist 读取邮箱黑名单（JSON 数组）
func getEmailBlacklist() []string {
	raw := utils.GetSetting("email_blacklist")
	if raw == "" {
		return nil
	}
	var list []string
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		return nil
	}
	return list
}

// AddUserToBlacklist 一键将用户（按邮箱）加入黑名单
func (h *CommentHandler) AddUserToBlacklist(c *gin.Context) {
	var req struct {
		Email string `json:"email"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid request body"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "email is required"})
		return
	}

	list := getEmailBlacklist()
	for _, entry := range list {
		if strings.EqualFold(entry, email) {
			c.JSON(http.StatusOK, gin.H{
				"code":    200,
				"message": "User is already in blacklist",
				"data":    gin.H{"email": email, "blacklisted": true},
			})
			return
		}
	}

	list = append(list, email)
	if err := utils.SetSetting("email_blacklist", mustJSON(list)); err != nil {
		log.Printf("[ERROR] Failed to add user to blacklist: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to update blacklist"})
		return
	}
	log.Printf("[WARN] User added to email blacklist: %s", email)

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "User added to blacklist",
		"data":    gin.H{"email": email, "blacklisted": true},
	})
}

// RemoveUserFromBlacklist 将用户（按邮箱）移出黑名单
func (h *CommentHandler) RemoveUserFromBlacklist(c *gin.Context) {
	email := strings.ToLower(strings.TrimSpace(c.Query("email")))
	if email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "email is required"})
		return
	}

	list := getEmailBlacklist()
	index := -1
	for i, entry := range list {
		if strings.EqualFold(entry, email) {
			index = i
			break
		}
	}
	if index == -1 {
		c.JSON(http.StatusOK, gin.H{
			"code":    200,
			"message": "User is not in blacklist",
			"data":    gin.H{"email": email, "blacklisted": false},
		})
		return
	}

	list = append(list[:index], list[index+1:]...)
	if err := utils.SetSetting("email_blacklist", mustJSON(list)); err != nil {
		log.Printf("[ERROR] Failed to remove user from blacklist: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to update blacklist"})
		return
	}
	log.Printf("[INFO] User removed from email blacklist: %s", email)

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "User removed from blacklist",
		"data":    gin.H{"email": email, "blacklisted": false},
	})
}

// mustJSON 将值序列化为 JSON 字符串（失败时返回空数组）
func mustJSON(v interface{}) string {
	data, err := json.Marshal(v)
	if err != nil {
		return "[]"
	}
	return string(data)
}

// parseImportedPubDate 解析导入数据中的 pub_date（C12 契约）：
// 依次兼容毫秒整数、数字字符串与 ISO 字符串；无法解析时退回当前时间。
func parseImportedPubDate(raw json.RawMessage) int64 {
	text := strings.TrimSpace(string(raw))
	if text == "" || text == "null" {
		return time.Now().UnixMilli()
	}

	// 毫秒整数，或形如 "1712345678901" 的数字字符串
	if n, err := strconv.ParseInt(strings.Trim(text, `"`), 10, 64); err == nil && n > 0 {
		return n
	}

	var s string
	if err := json.Unmarshal(raw, &s); err == nil {
		s = strings.TrimSpace(s)
		for _, layout := range []string{
			time.RFC3339Nano,
			time.RFC3339,
			"2006-01-02T15:04:05.000Z",
			"2006-01-02 15:04:05",
			"2006-01-02",
		} {
			if t, err := time.Parse(layout, s); err == nil {
				return t.UnixMilli()
			}
		}
	}

	return time.Now().UnixMilli()
}

// adminUserCommentResponse 是 GET /admin/stats/users/comments（用户详情）的评论行。
//
// 与 model.AdminCommentResponse 的唯一差别是**不含 likeCount**：Node / Worker 该接口没有这个
// 字段（点赞数只在 /admin/comments/list 下发）。单独定义而不是复用 AdminCommentResponse，
// 避免多序列化一个恒为 0 的字段、保证三端该接口响应一致。
type adminUserCommentResponse struct {
	ID           int64   `json:"id"`
	PubDate      string  `json:"pubDate"`
	PostSlug     string  `json:"postSlug"`
	Author       string  `json:"author"`
	Email        string  `json:"email"`
	URL          *string `json:"url"`
	Avatar       string  `json:"avatar"`
	IPAddress    *string `json:"ipAddress"`
	OS           *string `json:"os"`
	Browser      *string `json:"browser"`
	ContentText  string  `json:"contentText"`
	ContentHtml  string  `json:"contentHtml"`
	Status       string  `json:"status"`
	IsPinned     bool    `json:"isPinned"`
	IsFeatured   bool    `json:"isFeatured"`
	BloggerLiked bool    `json:"bloggerLiked"`
}

// GetUserComments 获取指定用户的评论
func (h *CommentHandler) GetUserComments(c *gin.Context) {
	author := c.Query("author")
	email := c.Query("email")
	if author == "" || email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "author and email are required"})
		return
	}

	pageStr := c.DefaultQuery("page", "1")
	page, err := strconv.Atoi(pageStr)
	if err != nil || page < 1 {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "Invalid query parameters"})
		return
	}

	limit := 10
	offset := (page - 1) * limit

	comments, total, err := h.Repo.GetUserComments(c.Request.Context(), author, email, offset, limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to fetch comments"})
		return
	}

	totalPage := int64((total + int64(limit) - 1) / int64(limit))
	if total == 0 {
		totalPage = 0
	}

	// 后台头像不受 avatar_enabled 影响（开关只约束访客可见结果），来源配置与公开列表同一套；
	// 响应行使用不含 likeCount 的独立结构（该字段只在 /admin/comments/list 下发）
	settings := utils.GetAllSettings()
	avatarConfig := utils.ResolveAvatarConfig(settings[utils.AvatarSourceKey], settings[utils.AvatarCustomURLKey])
	respComments := make([]adminUserCommentResponse, 0, len(comments))
	for _, comm := range comments {
		respComments = append(respComments, adminUserCommentResponse{
			ID:           comm.ID,
			PubDate:      comm.PubDate,
			PostSlug:     comm.PostSlug,
			Author:       comm.Author,
			Email:        comm.Email,
			URL:          comm.URL,
			Avatar:       utils.BuildAvatarURL(avatarConfig, comm.Email, comm.Author),
			IPAddress:    comm.IPAddress,
			OS:           comm.OS,
			Browser:      comm.Browser,
			ContentText:  comm.ContentText,
			ContentHtml:  comm.ContentHtml,
			Status:       comm.Status,
			IsPinned:     comm.IsPinned,
			IsFeatured:   comm.IsFeatured,
			BloggerLiked: comm.BloggerLiked,
		})
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "User comments fetched successfully",
		"data": gin.H{
			"comments": respComments,
			"pagination": gin.H{
				"page":      page,
				"limit":     limit,
				"totalPage": totalPage,
			},
		},
	})
}

// validateSpamSettingsInBody 校验请求体中的审核自动化规则设置。
//
// 返回首个错误信息，全部通过返回空串。与 Node / Worker 同名校验逻辑一致。
func validateSpamSettingsInBody(body map[string]string) string {
	for key, value := range body {
		if !utils.IsSpamSettingKey(key) {
			continue
		}
		if msg := utils.ValidateSpamSetting(key, value); msg != "" {
			return msg
		}
	}
	return ""
}

// normalizeSettingsWrite 对请求体中的设置做**同一套**写入校验与归一化，
// 返回「键 → 归一化后的值」映射；msg 非空表示整批拒绝（不落库）。
//
// PUT /admin/settings 与 POST /admin/data/import/settings 共用：
//   - ip_blacklist / 审核自动化规则：非法条目会让规则静默失效，必须在入口拦下；
//   - emoji_enabled / emoji_cdn_urls / emoji_cdn_url（doc/emoji.md 第 3.1 节）；
//   - admin_emails / notify_email（doc/admin_emails.md 第 3 节）；
//   - link_security_enabled / link_dormant_days / link_sync_enabled（doc/link_security.md 第 1.1 节）；
//   - comment_likes_enabled / comment_sort_order / comment_sort_switchable /
//     admin_token_ttl_minutes（见 doc/comment_features.md 第 1 节）。
//
// 校验顺序固定，保证同一次请求里多个键非法时错误信息稳定（不依赖 map 迭代顺序）。
func normalizeSettingsWrite(body map[string]string) (map[string]string, string) {
	normalized := make(map[string]string, len(body))
	for key, value := range body {
		normalized[key] = value
	}

	// 黑名单格式校验：非法条目会让规则失效甚至误伤全部 IP
	if raw, ok := body["ip_blacklist"]; ok && !utils.ValidateIPBlacklistJSON(raw) {
		return nil, "ip_blacklist must be a JSON array of valid IP or CIDR strings"
	}

	// 审核自动化规则同样必须在入口校验：一个非数字阈值或坏掉的关键词数组
	// 会让规则静默失效，甚至把全站评论都判为垃圾
	if msg := validateSpamSettingsInBody(body); msg != "" {
		return nil, msg
	}

	// 表情：开关只接受 true / false；地址数组必须是 JSON 数组（最多 5 个 http/https 地址）
	if raw, ok := body["emoji_enabled"]; ok {
		if msg := utils.ValidateEmojiEnabled(raw); msg != "" {
			return nil, msg
		}
		normalized["emoji_enabled"] = utils.NormalizeEmojiEnabled(raw)
	}
	if raw, ok := body["emoji_cdn_url"]; ok {
		if msg := utils.ValidateEmojiCdnURL(raw); msg != "" {
			return nil, msg
		}
		normalized["emoji_cdn_url"] = strings.TrimSpace(raw)
	}
	if raw, ok := body["emoji_cdn_urls"]; ok {
		value, msg := utils.ValidateEmojiCdnURLs(raw)
		if msg != "" {
			return nil, msg
		}
		normalized["emoji_cdn_urls"] = value
	}

	// 头像来源（doc/avatar.md 第 6 节）：来源取值 + 模板协议/长度/占位符 +
	// 「custom 必须有模板」跨键约束；三端错误文案一致
	avatarInput := utils.AvatarSettingsInput{}
	if raw, ok := body[utils.AvatarEnabledKey]; ok {
		avatarInput.Enabled = &raw
	}
	if raw, ok := body[utils.AvatarSourceKey]; ok {
		avatarInput.Source = &raw
	}
	if raw, ok := body[utils.AvatarCustomURLKey]; ok {
		avatarInput.CustomURL = &raw
	}
	if avatarInput.Enabled != nil || avatarInput.Source != nil || avatarInput.CustomURL != nil {
		if msg := utils.ValidateAvatarSettings(
			avatarInput,
			utils.GetSetting(utils.AvatarSourceKey),
			utils.GetSetting(utils.AvatarCustomURLKey),
		); msg != "" {
			return nil, msg
		}
	}
	if avatarInput.Enabled != nil {
		normalized[utils.AvatarEnabledKey] = utils.NormalizeAvatarEnabled(*avatarInput.Enabled)
	}
	if avatarInput.Source != nil {
		normalized[utils.AvatarSourceKey] = utils.NormalizeAvatarSource(*avatarInput.Source)
	}
	if avatarInput.CustomURL != nil {
		normalized[utils.AvatarCustomURLKey] = utils.NormalizeAvatarCustomURL(*avatarInput.CustomURL)
	}

	// 管理员邮箱：同一次请求里若同时提交了 admin_emails，notify_email 必须用**新列表**判定
	admins := utils.ResolveAdminEmails(utils.GetSetting(utils.AdminEmailsKey), utils.GetSetting(utils.AdminEmailKey))
	if raw, ok := body[utils.AdminEmailsKey]; ok {
		value, msg := utils.ValidateAdminEmails(raw)
		if msg != "" {
			return nil, msg
		}
		normalized[utils.AdminEmailsKey] = value
		admins = utils.ParseAdminEmails(value)
	}
	if raw, ok := body[utils.NotifyEmailKey]; ok {
		value, msg := utils.ValidateNotifyEmail(raw, admins)
		if msg != "" {
			return nil, msg
		}
		normalized[utils.NotifyEmailKey] = value
	}

	// 链接安全审查：开关归一化后存 true/false（含休眠提醒邮件开关），休眠天数存规范化后的十进制整数
	for _, key := range []string{utils.LinkSecurityEnabledKey, utils.LinkSyncEnabledKey, utils.LinkDormantNoticeEnabledKey} {
		if raw, ok := body[key]; ok {
			if msg := utils.ValidateLinkSwitch(key, raw); msg != "" {
				return nil, msg
			}
			normalized[key] = utils.NormalizeLinkSwitch(raw)
		}
	}
	if raw, ok := body[utils.LinkDormantDaysKey]; ok {
		value, msg := utils.ValidateLinkDormantDays(raw)
		if msg != "" {
			return nil, msg
		}
		normalized[utils.LinkDormantDaysKey] = value
	}

	// API 地址与邮箱验证开关：空串允许；非空 URL 必须是 http(s) 绝对地址。
	// 依赖功能（邮箱验证 / 历史链接同步 / 休眠提醒）开启时，API 地址不得为空。
	if raw, ok := body[utils.VerifyBaseURLKey]; ok {
		if msg := utils.ValidateVerifyBaseURL(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.VerifyBaseURLKey] = utils.NormalizeVerifyBaseURL(raw)
	}
	if raw, ok := body[utils.EmailVerifyEnabledKey]; ok {
		if msg := utils.ValidateEmailVerifyEnabled(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.EmailVerifyEnabledKey] = utils.NormalizeEmailVerifyEnabled(raw)
	}
	if utils.HasApiURLDependencyKey(body) {
		if msg := utils.ValidateApiURLDependents(body); msg != "" {
			return nil, msg
		}
	}

	// 第三方人机验证（Turnstile / hCaptcha）：provider 取值 + 开启时所需的 site/secret key
	if raw, ok := body[utils.VerifyProviderKey]; ok {
		if msg := utils.ValidateVerifyProvider(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.VerifyProviderKey] = utils.NormalizeVerifyProvider(raw)
	}
	if raw, ok := body[utils.CapInstanceURLKey]; ok {
		if msg := utils.ValidateCapInstanceURL(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.CapInstanceURLKey] = utils.NormalizeVerifyBaseURL(raw)
	}
	if raw, ok := body[utils.CapWidgetURLKey]; ok {
		if msg := utils.ValidateCapWidgetURL(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.CapWidgetURLKey] = utils.NormalizeVerifyProviderKey(raw)
	}
	for _, key := range []string{utils.TurnstileSiteKey, utils.HCaptchaSiteKey, utils.CapSiteKey} {
		if raw, ok := body[key]; ok {
			normalized[key] = utils.NormalizeVerifyProviderKey(raw)
		}
	}
	for _, key := range []string{utils.TurnstileSecretKey, utils.HCaptchaSecretKey, utils.CapSecretKey} {
		if raw, ok := body[key]; ok {
			normalized[key] = utils.NormalizeVerifyProviderKey(raw)
		}
	}
	if utils.HasVerifyProviderDependencyKey(body) {
		if msg := utils.ValidateVerifyProviderDependents(body); msg != "" {
			return nil, msg
		}
	}

	// 邮件日志保留天数：0–3650 的整数（0 = 永久保留），存规范化后的十进制
	if raw, ok := body[utils.MailLogRetentionKey]; ok {
		value, msg := utils.ValidateMailLogRetentionDays(raw)
		if msg != "" {
			return nil, msg
		}
		normalized[utils.MailLogRetentionKey] = value
	}

	// Webhook 日志保留天数：0–3650 的整数（0 = 永久保留），存规范化后的十进制
	if raw, ok := body[utils.WebhookLogRetentionKey]; ok {
		value, msg := utils.ValidateWebhookLogRetentionDays(raw)
		if msg != "" {
			return nil, msg
		}
		normalized[utils.WebhookLogRetentionKey] = value
	}

	// 评论区：点赞开关 / 默认排序 / 是否允许访客切换排序（见 doc/comment_features.md 第 1 节）。
	// 开关类归一化后只允许 ""/true/false，排序只允许 ""/oldest/newest，错误文案三端逐字一致。
	for _, key := range []string{utils.CommentLikesEnabledKey, utils.CommentSortSwitchableKey, utils.CommentPinEnabledKey, utils.CommentFeaturedEnabledKey, utils.BloggerLikeEnabledKey} {
		if raw, ok := body[key]; ok {
			if msg := utils.ValidateCommentSwitch(key, raw); msg != "" {
				return nil, msg
			}
			normalized[key] = utils.NormalizeCommentSwitch(raw)
		}
	}
	if raw, ok := body[utils.CommentSortOrderKey]; ok {
		if msg := utils.ValidateCommentSortOrder(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.CommentSortOrderKey] = utils.NormalizeCommentSortOrder(raw)
	}
	if raw, ok := body[utils.CommentSortOptionsKey]; ok {
		if msg := utils.ValidateCommentSortOptions(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.CommentSortOptionsKey] = utils.NormalizeCommentSortOptions(raw)
	}
	// 评论自动关闭天数：0–3650 的整数（0 = 关闭），存规范化后的十进制
	if raw, ok := body[utils.CommentCloseAfterDaysKey]; ok {
		value, msg := utils.ValidateCommentCloseAfterDays(raw)
		if msg != "" {
			return nil, msg
		}
		normalized[utils.CommentCloseAfterDaysKey] = value
	}

	// 管理员登录有效期：十进制整数 1–43200，存 String(Number(...))（"060" → "60"）
	if raw, ok := body[utils.AdminTokenTTLMinutesKey]; ok {
		if msg := utils.ValidateAdminTokenTTLMinutes(raw); msg != "" {
			return nil, msg
		}
		normalized[utils.AdminTokenTTLMinutesKey] = utils.NormalizeAdminTokenTTLMinutes(raw)
	}

	// 可配置限流与登录保护策略：三端同一校验/归一化/错误文案
	if msg := utils.ValidateRateLimitSettings(body); msg != "" {
		return nil, msg
	}
	if msg := utils.ValidateNotificationSettings(body); msg != "" {
		return nil, msg
	}
	for _, key := range utils.NotificationSettings {
		if raw, ok := body[key]; ok {
			if value, ok2 := utils.NormalizeNotificationSetting(key, raw); ok2 {
				normalized[key] = value
			}
		}
	}
	for _, key := range []string{
		utils.CommentCooldownSecondsKey,
		utils.CommentListRateLimitKey,
		utils.CommentListRateWindowSecondsKey,
		utils.CommentLikeRateLimitKey,
		utils.CommentLikeRateWindowSecondsKey,
		utils.VerifyChallengeRateLimitKey,
		utils.VerifyChallengeRateWindowSecondsKey,
		utils.VerifySolutionRateLimitKey,
		utils.VerifySolutionRateWindowSecondsKey,
		utils.LoginAttemptLimitKey,
		utils.LoginLockoutMinutesKey,
		utils.LoginAttemptWindowMinutesKey,
	} {
		if raw, ok := body[key]; ok {
			if value, ok2 := utils.NormalizeRateLimitSetting(key, raw); ok2 {
				normalized[key] = value
			}
		}
	}

	return normalized, ""
}

// ExportSettings 导出系统设置（含 admin_name 与置空后的 email_password/admin_comment_key，不含 admin_password）
//
// 导出的是**完整快照**：全部可写设置键都会出现，库里没有的键按生效默认值补全
// （口径见 utils/settings/settings_export.go 与 doc/vectors/settings-export-v1.json）。
func (h *CommentHandler) ExportSettings(c *gin.Context) {
	// 完整快照：先铺全部键的生效默认值，再用库里的值覆盖，最后置空敏感键
	filtered, sensitiveOmitted := utils.BuildExportedSettings(utils.GetAllSettings())

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Settings exported. Sensitive fields (email_password, admin_comment_key, comment_verify_turnstile_secret_key, comment_verify_hcaptcha_secret_key, comment_verify_cap_secret_key) are blanked; please fill them in manually after importing.",
		"data": gin.H{
			"exportedAt":       time.Now().UTC().Format("2006-01-02T15:04:05.000Z"),
			"type":             "settings",
			"version":          h.Version,
			"sensitiveOmitted": sensitiveOmitted,
			"settings":         filtered,
		},
	})
}

// ExportComments 导出评论数据
func (h *CommentHandler) ExportComments(c *gin.Context) {
	allComments, err := h.Repo.ListAll(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "Failed to export comments"})
		return
	}

	// 导出契约与 Node/Worker 对齐（C12）：必须带上 parentId，
	// 否则「导出 → 导入」会丢失回复关系
	type exportComment struct {
		ID          int64   `json:"id"`
		PubDate     string  `json:"pubDate"`
		PostSlug    string  `json:"postSlug"`
		Author      string  `json:"author"`
		Email       string  `json:"email"`
		URL         *string `json:"url,omitempty"`
		IPAddress   *string `json:"ipAddress"`
		OS          *string `json:"os"`
		Browser     *string `json:"browser"`
		ContentText string  `json:"contentText"`
		ContentHtml string  `json:"contentHtml"`
		ParentID    *int64  `json:"parentId,omitempty"`
		Status      string  `json:"status"`
	}

	resp := make([]exportComment, 0)
	for _, comm := range allComments {
		resp = append(resp, exportComment{
			ID:          comm.ID,
			PubDate:     time.UnixMilli(comm.PubDate).UTC().Format("2006-01-02T15:04:05.000Z"),
			PostSlug:    comm.PostSlug,
			Author:      comm.Author,
			Email:       comm.Email,
			URL:         comm.URL,
			IPAddress:   nonNilStringPtr(comm.IPAddress),
			OS:          nonNilStringPtr(comm.OS),
			Browser:     nonNilStringPtr(comm.Browser),
			ContentText: comm.ContentText,
			ContentHtml: comm.ContentHTML,
			ParentID:    comm.ParentID,
			Status:      comm.Status,
		})
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "Comments exported",
		"data": gin.H{
			"exportedAt": time.Now().UTC().Format("2006-01-02T15:04:05.000Z"),
			"type":       "comments",
			"version":    h.Version,
			"total":      len(resp),
			"comments":   resp,
		},
	})
}

// nonNilStringPtr 可空文本字段在响应里统一回落为空串（Node 的 `|| ”` 口径），
// 避免 Go 的 nil 指针序列化成 JSON null 造成三端字段形状漂移。
func nonNilStringPtr(value *string) *string {
	if value == nil {
		empty := ""
		return &empty
	}
	return value
}

const maxImportKeyLen = 200

// rawJSONAbsent 判断 JSON 字段是否缺失或为 null。
func rawJSONAbsent(raw json.RawMessage) bool {
	trimmed := strings.TrimSpace(string(raw))
	return trimmed == "" || trimmed == "null"
}

// rawJSONTruthy 对齐 Node/Worker 的 truthy 判定（0/空串/false/null 视为未提供）。
func rawJSONTruthy(raw json.RawMessage) bool {
	if rawJSONAbsent(raw) {
		return false
	}
	var v interface{}
	if err := json.Unmarshal(raw, &v); err != nil {
		return true
	}
	switch val := v.(type) {
	case nil:
		return false
	case bool:
		return val
	case float64:
		return val != 0
	case string:
		return val != ""
	default:
		return true
	}
}

// pickPresentRaw 取第一个非缺失/非 null 的字段（clientKey 优先于 client_key）。
func pickPresentRaw(fields ...json.RawMessage) json.RawMessage {
	for _, raw := range fields {
		if !rawJSONAbsent(raw) {
			return raw
		}
	}
	return nil
}

// pickTruthyRaw 取第一个 truthy 字段（parentId 优先于 parent_id，兼容旧行为）。
func pickTruthyRaw(fields ...json.RawMessage) json.RawMessage {
	for _, raw := range fields {
		if rawJSONTruthy(raw) {
			return raw
		}
	}
	return nil
}

// parseImportIDValue 解析源 id / 旧 parentId：正整数（数字或纯数字字符串）。
func parseImportIDValue(value interface{}) (int64, bool) {
	switch v := value.(type) {
	case float64:
		if v > 0 && v <= 9007199254740991 && v == float64(int64(v)) {
			return int64(v), true
		}
	case string:
		text := strings.TrimSpace(v)
		if text == "" {
			return 0, false
		}
		for _, ch := range text {
			if ch < '0' || ch > '9' {
				return 0, false
			}
		}
		parsed, err := strconv.ParseInt(text, 10, 64)
		if err == nil && parsed > 0 {
			return parsed, true
		}
	}
	return 0, false
}

// parseImportKeyRaw 解析临时 key：字符串 trim 后 1–200 Unicode 码点。
func parseImportKeyRaw(raw json.RawMessage) (string, bool) {
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		return "", false
	}
	trimmed := strings.TrimSpace(text)
	length := utf8.RuneCountInString(trimmed)
	if length < 1 || length > maxImportKeyLen {
		return "", false
	}
	return trimmed, true
}

// ImportComments 导入评论数据
func (h *CommentHandler) ImportComments(c *gin.Context) {
	// HTTP 层互斥：保证同一进程内并发导入不串；单请求原子性由事务保证。
	h.importMu.Lock()
	defer h.importMu.Unlock()

	var body struct {
		Comments []struct {
			ID             json.RawMessage `json:"id"`
			PostSlug       string          `json:"postSlug"`
			Author         string          `json:"author"`
			Email          string          `json:"email"`
			URL            *string         `json:"url"`
			IPAddress      *string         `json:"ipAddress"`
			OS             *string         `json:"os"`
			Browser        *string         `json:"browser"`
			ContentText    string          `json:"contentText"`
			ContentHtml    string          `json:"contentHtml"`
			ParentID       json.RawMessage `json:"parentId"`
			ParentIDSnake  json.RawMessage `json:"parent_id"`
			ClientKey      json.RawMessage `json:"clientKey"`
			ClientKeySnake json.RawMessage `json:"client_key"`
			ParentKey      json.RawMessage `json:"parentKey"`
			ParentKeySnake json.RawMessage `json:"parent_key"`
			Status         string          `json:"status"`
			PubDate        json.RawMessage `json:"pubDate"`
		} `json:"comments"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || len(body.Comments) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "请求体须包含 comments 数组"})
		return
	}

	type importCandidate struct {
		itemIndex         int
		comment           *model.Comment
		clientKey         string
		parentKey         string
		parentRef         int64
		parentRefProvided bool
		sourceID          int64
		sourceIDProvided  bool
	}
	type importRowError struct {
		index   int
		message string
	}
	var rowErrors []importRowError
	addError := func(index int, message string) {
		rowErrors = append(rowErrors, importRowError{index: index, message: message})
	}

	candidates := make([]importCandidate, 0, len(body.Comments))
	claimedKeys := map[string]bool{}
	for i, cData := range body.Comments {
		rowNumber := strconv.Itoa(i + 1)
		if cData.PostSlug == "" || cData.Author == "" || cData.Email == "" || cData.ContentText == "" {
			addError(i, "第 "+rowNumber+" 条缺少必填字段")
			continue
		}

		clientKey := ""
		if raw := pickPresentRaw(cData.ClientKey, cData.ClientKeySnake); raw != nil {
			key, ok := parseImportKeyRaw(raw)
			if !ok {
				addError(i, "第 "+rowNumber+" 条导入失败，请检查数据格式")
				continue
			}
			clientKey = key
		}
		parentKey := ""
		if raw := pickPresentRaw(cData.ParentKey, cData.ParentKeySnake); raw != nil {
			key, ok := parseImportKeyRaw(raw)
			if !ok {
				addError(i, "第 "+rowNumber+" 条导入失败，请检查数据格式")
				continue
			}
			parentKey = key
		}
		if clientKey != "" && parentKey != "" && clientKey == parentKey {
			addError(i, "第 "+rowNumber+" 条导入失败，父评论不能指向自身")
			continue
		}

		parentRef := int64(0)
		parentRefProvided := false
		// parentKey 优先：提供 parentKey 时忽略旧 parentId/parent_id
		if parentKey == "" {
			if raw := pickTruthyRaw(cData.ParentID, cData.ParentIDSnake); raw != nil {
				var v interface{}
				if err := json.Unmarshal(raw, &v); err != nil {
					addError(i, "第 "+rowNumber+" 条导入失败，请检查数据格式")
					continue
				}
				id, ok := parseImportIDValue(v)
				if !ok {
					addError(i, "第 "+rowNumber+" 条导入失败，请检查数据格式")
					continue
				}
				parentRef = id
				parentRefProvided = true
			}
		}
		sourceID := int64(0)
		sourceIDProvided := false
		if !rawJSONAbsent(cData.ID) {
			var v interface{}
			if err := json.Unmarshal(cData.ID, &v); err == nil {
				if id, ok := parseImportIDValue(v); ok {
					sourceID = id
					sourceIDProvided = true
				}
			}
		}

		pubDate := parseImportedPubDate(cData.PubDate)

		// 导入路径同样必须净化：数据可能来自不可信文件
		safeAuthor := utils.CheckContent(cData.Author)
		safeText := utils.CheckContent(cData.ContentText)
		if utf8.RuneCountInString(safeText) > MaxContentLen ||
			utf8.RuneCountInString(safeAuthor) > MaxAuthorLen ||
			len(cData.Email) > MaxEmailLen ||
			len(cData.PostSlug) > MaxPostSlugLen {
			addError(i, "第 "+rowNumber+" 条字段超出长度限制")
			continue
		}

		var safeURL *string
		if cData.URL != nil {
			if u := utils.SanitizeUrl(*cData.URL); u != "" {
				safeURL = &u
			}
		}

		comment := &model.Comment{
			PostSlug:    cData.PostSlug,
			Author:      safeAuthor,
			Email:       cData.Email,
			URL:         safeURL,
			IPAddress:   cData.IPAddress,
			OS:          cData.OS,
			Browser:     cData.Browser,
			ContentText: safeText,
			// 不信任导入文件中的 contentHtml：统一由正文重新渲染并净化
			ContentHTML: utils.SanitizeHtml(utils.ParseMarkdown(safeText)),
			ParentID:    nil,
			// 缺省状态与三端表默认值对齐：pending（最安全，C11/C12）
			Status:  "pending",
			PubDate: pubDate,
		}
		if cData.Status != "" {
			comment.Status = cData.Status
		}

		if clientKey != "" {
			if claimedKeys[clientKey] {
				addError(i, "第 "+rowNumber+" 条导入失败，clientKey 重复")
				continue
			}
			claimedKeys[clientKey] = true
		}
		candidates = append(candidates, importCandidate{
			itemIndex:         i,
			comment:           comment,
			clientKey:         clientKey,
			parentKey:         parentKey,
			parentRef:         parentRef,
			parentRefProvided: parentRefProvided,
			sourceID:          sourceID,
			sourceIDProvided:  sourceIDProvided,
		})
	}

	// 按 clientKey 解析 parentKey；父评论不存在或级联失败时该条不导入。
	keyToCandidate := map[string]int{}
	for idx, cand := range candidates {
		if cand.clientKey != "" {
			keyToCandidate[cand.clientKey] = idx
		}
	}
	failed := map[int]bool{}
	markFailed := func(candidateIndex int, message string) {
		if failed[candidateIndex] {
			return
		}
		failed[candidateIndex] = true
		addError(candidates[candidateIndex].itemIndex, message)
	}
	for idx, cand := range candidates {
		if cand.parentKey == "" {
			continue
		}
		if _, ok := keyToCandidate[cand.parentKey]; !ok {
			markFailed(idx, "第 "+strconv.Itoa(cand.itemIndex+1)+" 条导入失败，父评论 clientKey 未找到")
		}
	}
	changed := true
	for changed {
		changed = false
		for idx, cand := range candidates {
			if failed[idx] || cand.parentKey == "" {
				continue
			}
			if parentIdx, ok := keyToCandidate[cand.parentKey]; ok && failed[parentIdx] {
				markFailed(idx, "第 "+strconv.Itoa(cand.itemIndex+1)+" 条导入失败，父评论 clientKey 未找到")
				changed = true
			}
		}
	}

	sort.SliceStable(rowErrors, func(a, b int) bool { return rowErrors[a].index < rowErrors[b].index })
	errorMessages := make([]string, len(rowErrors))
	for idx, e := range rowErrors {
		errorMessages[idx] = e.message
	}

	successIndexByCandidate := map[int]int{}
	successes := make([]importCandidate, 0, len(candidates))
	for idx, cand := range candidates {
		if failed[idx] {
			continue
		}
		successIndexByCandidate[idx] = len(successes)
		successes = append(successes, cand)
	}
	sourceIDToSuccess := map[int64]int{}
	for idx, cand := range successes {
		if cand.sourceIDProvided {
			sourceIDToSuccess[cand.sourceID] = idx
		}
	}

	rows := make([]repository.ImportCommentRow, 0, len(successes))
	for _, cand := range successes {
		row := repository.ImportCommentRow{Comment: cand.comment, ParentIndex: -1}
		if cand.parentKey != "" {
			parentCandidateIdx := keyToCandidate[cand.parentKey]
			parentSuccessIdx, ok := successIndexByCandidate[parentCandidateIdx]
			if !ok {
				log.Printf("[ERROR] Import parent key resolution failed for #%d", cand.itemIndex+1)
				c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "导入失败"})
				return
			}
			row.ParentIndex = parentSuccessIdx
		} else if cand.parentRefProvided {
			if parentSuccessIdx, ok := sourceIDToSuccess[cand.parentRef]; ok {
				row.ParentIndex = parentSuccessIdx
			} else {
				parentRef := cand.parentRef
				row.ExternalParentID = &parentRef
			}
		}
		rows = append(rows, row)
	}

	idMap := map[string]int64{}
	if len(rows) > 0 {
		ids, err := h.Repo.ImportComments(c.Request.Context(), rows)
		if err != nil {
			log.Printf("[ERROR] Import comments batch failed: %v", err)
			c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "导入失败"})
			return
		}
		for idx, cand := range successes {
			newID := ids[idx]
			if cand.clientKey != "" {
				idMap[cand.clientKey] = newID
			}
			if cand.sourceIDProvided {
				idMap[strconv.FormatInt(cand.sourceID, 10)] = newID
			}
		}
	}

	imported := len(rows)
	resp := gin.H{"imported": imported, "idMap": idMap}
	if len(errorMessages) > 0 {
		resp["errors"] = errorMessages
	}
	message := "导入完成，成功 " + strconv.Itoa(imported) + " 条"
	if len(errorMessages) > 0 {
		message += "，失败 " + strconv.Itoa(len(errorMessages)) + " 条"
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": message,
		"data":    resp,
	})
}

// ImportSettings 导入系统设置
func (h *CommentHandler) ImportSettings(c *gin.Context) {
	var body map[string]string
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": "请提供有效的设置数据"})
		return
	}

	allowList := map[string]bool{
		"site_name": true, "admin_email": true, "admin_emails": true, "notify_email": true, "admin_name": true,
		"smtp_host": true, "smtp_port": true, "email_user": true, "email_password": true, "email_secure": true,
		"admin_comment_key":     true,
		"ip_blacklist":          true,
		"email_blacklist":       true,
		"blogger_badge_enabled": true,
		"blogger_badge_text":    true,
		"placeholder_name":      true,
		"placeholder_email":     true,
		"placeholder_content":   true,
		"placeholder_url":       true,
		"email_verify_enabled":  true,
		"verify_base_url":       true,
		// 外发邮件日志保留天数（非敏感）：0 = 永久保留
		"mail_log_retention_days": true,
		// Webhook 投递日志保留天数（非敏感）：0 = 永久保留
		"webhook_log_retention_days":          true,
		"comment_auto_approve":                true,
		"comment_spam_keywords":               true,
		"comment_spam_max_links":              true,
		"comment_spam_min_length":             true,
		"comment_spam_duplicate_window":       true,
		"admin_comment_key_enabled":           true,
		"comment_verify_enabled":              true,
		"comment_verify_difficulty":           true,
		"comment_verify_instr_enabled":        true,
		"comment_verify_block_automated":      true,
		"comment_verify_provider":             true,
		"comment_verify_turnstile_site_key":   true,
		"comment_verify_turnstile_secret_key": true,
		"comment_verify_hcaptcha_site_key":    true,
		"comment_verify_hcaptcha_secret_key":  true,
		"comment_verify_cap_instance_url":     true,
		"comment_verify_cap_site_key":         true,
		"comment_verify_cap_secret_key":       true,
		"comment_verify_cap_widget_url":       true,
		"comment_verify_domain_enabled":       true,
		"comment_verify_retention_days":       true,
		"comment_verify_log_challenge":        true,
		"trust_proxy":                         true,
		"allow_origin":                        true, "email_enabled": true,
		"reply_template": true, "notification_template": true,
		// 表情设置：是否启用 + 来源地址数组（+ 兼容用的旧单地址键），非敏感，正常导入
		"emoji_cdn_urls": true, "emoji_cdn_url": true, "emoji_enabled": true,
		// 评论区头像来源：开关 + 两个非敏感键（见 doc/avatar.md）
		"avatar_enabled": true, "avatar_source": true, "avatar_custom_url": true,
		// 链接安全审查：四个非敏感开关/阈值
		"link_security_enabled": true, "link_dormant_days": true, "link_sync_enabled": true,
		"link_dormant_notice_enabled": true,
		// 评论区与登录有效期（见 doc/comment_features.md 第 1 节）
		"comment_likes_enabled": true, "comment_sort_order": true, "comment_sort_switchable": true,
		"comment_sort_options": true, "admin_token_ttl_minutes": true,
		"comment_pin_enabled": true, "comment_featured_enabled": true, "blogger_like_enabled": true,
		"comment_close_after_days": true,
		// 可配置限流与登录保护策略
		"comment_cooldown_seconds": true, "comment_list_rate_limit": true, "comment_list_rate_window_seconds": true,
		"comment_like_rate_limit": true, "comment_like_rate_window_seconds": true,
		"verify_challenge_rate_limit": true, "verify_challenge_rate_window_seconds": true,
		"verify_solution_rate_limit": true, "verify_solution_rate_window_seconds": true,
		"login_attempt_limit": true, "login_lockout_minutes": true, "login_attempt_window_minutes": true,
		"email_notify_new_comment": true, "email_notify_reply": true,
		"webhook_url": true, "webhook_type": true, "webhook_events": true,
	}

	// 导入文件可能来自不可信来源：先按白名单过滤（未知键静默忽略），
	// 再走与 PUT /admin/settings **完全相同**的写入校验与归一化
	filtered := make(map[string]string, len(body))
	for key, value := range body {
		if allowList[key] {
			filtered[key] = value
		}
	}

	normalized, msg := normalizeSettingsWrite(filtered)
	if msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "message": msg})
		return
	}

	// 契约与 Node/Worker 对齐（C12）：返回已更新的键名数组；空字符串照写（用于清空配置），
	// 仅导出时被置空的敏感字段留空表示「未修改」
	updated := make([]string, 0)
	for key, value := range normalized {
		if (key == "email_password" || key == "admin_comment_key" ||
			key == utils.TurnstileSecretKey || key == utils.HCaptchaSecretKey || key == utils.CapSecretKey) && value == "" {
			continue
		}
		if err := utils.SetSetting(key, value); err == nil {
			updated = append(updated, key)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"code":    200,
		"message": "设置导入完成，已更新 " + strconv.Itoa(len(updated)) + " 项",
		"data":    gin.H{"updated": updated},
	})
}
