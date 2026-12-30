// Package utils 是三端共享语义的 Go 侧工具入口。
//
// 实现按领域拆到子包：core（跨领域最小工具）、security（净化 / 来源 / 限流 /
// 管理员会话）、settings（设置键、导出、管理员邮箱、表情源）、comment（评论
// 功能设置、头像、链接安全、垃圾规则、客户端分布）、mail（SMTP 发信与邮件
// 日志）、verify（无感验证与 HashWX / Instrumentation）。
//
// 本文件只做**兼容再导出**：handler / repository 等外部包继续用 utils.Xxx，
// 免去一次性改动大量调用点。新增对外符号时，在这里补一行即可；内部实现请
// 写到对应子包，不要再往这个文件里堆逻辑。
package utils

import (
	"momo-backend-go/internal/pkg/utils/comment"
	"momo-backend-go/internal/pkg/utils/core"
	"momo-backend-go/internal/pkg/utils/mail"
	"momo-backend-go/internal/pkg/utils/security"
	"momo-backend-go/internal/pkg/utils/settings"
	"momo-backend-go/internal/pkg/utils/verify"
)

// ---- core：函数（以变量形式转发，签名与子包一致） ----
var (
	CountRunes       = core.CountRunes
	HtmlEscape       = core.HtmlEscape
	ParseDecimalDays = core.ParseDecimalDays
	Sha256Hex        = core.Sha256Hex
	TruncateRunes    = core.TruncateRunes
)

// ---- security：类型别名 ----
type (
	AdminSession       = security.AdminSession
	AllowedOriginEntry = security.AllowedOriginEntry
	AllowedOriginList  = security.AllowedOriginList
	DomainLockResult   = security.DomainLockResult
	LoginLimiter       = security.LoginLimiter
	ParsedOrigin       = security.ParsedOrigin
	RequestSourceInput = security.RequestSourceInput
)

// ---- security：常量 ----
const (
	CommentCooldownSecondsKey           = security.CommentCooldownSecondsKey
	CommentLikeRateLimitKey             = security.CommentLikeRateLimitKey
	CommentLikeRateWindowSecondsKey     = security.CommentLikeRateWindowSecondsKey
	CommentListRateLimitKey             = security.CommentListRateLimitKey
	CommentListRateWindowSecondsKey     = security.CommentListRateWindowSecondsKey
	VerifyChallengeRateLimitKey         = security.VerifyChallengeRateLimitKey
	VerifyChallengeRateWindowSecondsKey = security.VerifyChallengeRateWindowSecondsKey
	VerifySolutionRateLimitKey          = security.VerifySolutionRateLimitKey
	VerifySolutionRateWindowSecondsKey  = security.VerifySolutionRateWindowSecondsKey
	DefaultAdminTokenTTL                = security.DefaultAdminTokenTTL
	DomainLockDecisionDenyNoWhitelist   = security.DomainLockDecisionDenyNoWhitelist
	DomainLockDecisionDisabled          = security.DomainLockDecisionDisabled
	OriginDecisionAllow                 = security.OriginDecisionAllow
	OriginDecisionDenyInvalidSource     = security.OriginDecisionDenyInvalidSource
	OriginDecisionDenyNoSource          = security.OriginDecisionDenyNoSource
	OriginDecisionDenyNotAllowed        = security.OriginDecisionDenyNotAllowed
	OriginDecisionSkip                  = security.OriginDecisionSkip
	LoginAttemptLimitKey                = security.LoginAttemptLimitKey
	LoginAttemptWindowMinutesKey        = security.LoginAttemptWindowMinutesKey
	LoginLockoutMinutesKey              = security.LoginLockoutMinutesKey
)

// ---- security：变量 ----
var (
	Limiter    = security.Limiter
	TokenStore = security.TokenStore
)

// ---- security：函数（以变量形式转发，签名与子包一致） ----
var (
	AllowRequest                            = security.AllowRequest
	AllowPublicTokenRequest                 = security.AllowPublicTokenRequest
	DefaultLoginRateLimitPolicy             = security.DefaultLoginRateLimitPolicy
	CheckContent                            = security.CheckContent
	CheckDomainLock                         = security.CheckDomainLock
	CheckRequestSource                      = security.CheckRequestSource
	CleanupExpiredTokens                    = security.CleanupExpiredTokens
	ClearAllTokens                          = security.ClearAllTokens
	GenerateTempKey                         = security.GenerateTempKey
	GenerateTempKeyWithMeta                 = security.GenerateTempKeyWithMeta
	ListAdminSessions                       = security.ListAdminSessions
	GetClientIP                             = security.GetClientIP
	IsSourceDenied                          = security.IsSourceDenied
	IsTokenValid                            = security.IsTokenValid
	MatchesAllowedOrigin                    = security.MatchesAllowedOrigin
	ParseAllowedOrigins                     = security.ParseAllowedOrigins
	ParseMarkdown                           = security.ParseMarkdown
	ParseOriginLike                         = security.ParseOriginLike
	PickBoundOrigin                         = security.PickBoundOrigin
	RevokeToken                             = security.RevokeToken
	ResolveCommentCooldownSeconds           = security.ResolveCommentCooldownSeconds
	ResolveCommentLikeRateLimit             = security.ResolveCommentLikeRateLimit
	ResolveCommentLikeRateWindowSeconds     = security.ResolveCommentLikeRateWindowSeconds
	ResolveCommentListRateLimit             = security.ResolveCommentListRateLimit
	ResolveCommentListRateWindowSeconds     = security.ResolveCommentListRateWindowSeconds
	ResolveVerifyChallengeRateLimit         = security.ResolveVerifyChallengeRateLimit
	ResolveVerifyChallengeRateWindowSeconds = security.ResolveVerifyChallengeRateWindowSeconds
	ResolveVerifySolutionRateLimit          = security.ResolveVerifySolutionRateLimit
	ResolveVerifySolutionRateWindowSeconds  = security.ResolveVerifySolutionRateWindowSeconds
	ResolveLoginRateLimitPolicy             = security.ResolveLoginRateLimitPolicy
	ValidateRateLimitSettings               = security.ValidateRateLimitSettings
	NormalizeRateLimitSetting               = security.NormalizeRateLimitSetting
	SanitizeHtml                            = security.SanitizeHtml
	SanitizeUrl                             = security.SanitizeUrl
	SetTrustProxyOverride                   = security.SetTrustProxyOverride
	StartTokenJanitor                       = security.StartTokenJanitor
	TrustProxyEnabled                       = security.TrustProxyEnabled
	TrustProxyOverrideSource                = security.TrustProxyOverrideSource
)

// ---- settings：常量 ----
const (
	AdminEmailKey        = settings.AdminEmailKey
	AdminEmailsKey       = settings.AdminEmailsKey
	DefaultAdminName     = settings.DefaultAdminName
	DefaultAdminPassword = settings.DefaultAdminPassword
	DefaultEmojiCDN      = settings.DefaultEmojiCDN
	DefaultEmojiEnabled  = settings.DefaultEmojiEnabled
	EmojiCdnURLKey       = settings.EmojiCdnURLKey
	EmojiCdnURLsKey      = settings.EmojiCdnURLsKey
	EmojiEnabledKey      = settings.EmojiEnabledKey
	MaxAdminEmailLength  = settings.MaxAdminEmailLength
	MaxAdminEmails       = settings.MaxAdminEmails
	MaxEmojiCDNURLLength = settings.MaxEmojiCDNURLLength
	MaxEmojiCDNURLs      = settings.MaxEmojiCDNURLs
	NotifyEmailKey       = settings.NotifyEmailKey
)

// ---- settings：变量 ----
var (
	SettingsExportSensitiveKeys = settings.SettingsExportSensitiveKeys
)

// ---- settings：函数（以变量形式转发，签名与子包一致） ----
var (
	AdminEmailHashes               = settings.AdminEmailHashes
	AllowedSettingKeys             = settings.AllowedSettingKeys
	BuildExportedSettings          = settings.BuildExportedSettings
	ChangeAdminName                = settings.ChangeAdminName
	ChangeAdminPassword            = settings.ChangeAdminPassword
	CheckAdminCredentials          = settings.CheckAdminCredentials
	CheckEmailBlacklist            = settings.CheckEmailBlacklist
	CheckIPBlacklist               = settings.CheckIPBlacklist
	EmailHash                      = settings.EmailHash
	GetAllSettings                 = settings.GetAllSettings
	GetCommentStatus               = settings.GetCommentStatus
	GetSetting                     = settings.GetSetting
	GetTemplate                    = settings.GetTemplate
	InitSettingsDB                 = settings.InitSettingsDB
	IsAdminEmail                   = settings.IsAdminEmail
	IsAllowedSetting               = settings.IsAllowedSetting
	IsDefaultAdmin                 = settings.IsDefaultAdmin
	IsEmailEnabled                 = settings.IsEmailEnabled
	IsValidCommentStatus           = settings.IsValidCommentStatus
	IsValidEmail                   = settings.IsValidEmail
	IsValidIpOrCidr                = settings.IsValidIpOrCidr
	NormalizeEmail                 = settings.NormalizeEmail
	NormalizeEmojiEnabled          = settings.NormalizeEmojiEnabled
	ParseAdminEmails               = settings.ParseAdminEmails
	ParseEmojiCdnURLs              = settings.ParseEmojiCdnURLs
	ResolveAdminEmails             = settings.ResolveAdminEmails
	ResolveAdminEmailsFromMap      = settings.ResolveAdminEmailsFromMap
	ResolveAdminEmailsFromSettings = settings.ResolveAdminEmailsFromSettings
	ResolveEmojiConfig             = settings.ResolveEmojiConfig
	ResolveNotifyEmail             = settings.ResolveNotifyEmail
	ResolveNotifyEmailFromMap      = settings.ResolveNotifyEmailFromMap
	ResolveNotifyEmailFromSettings = settings.ResolveNotifyEmailFromSettings
	SetSetting                     = settings.SetSetting
	SettingsDB                     = settings.SettingsDB
	SettingsExportDefaults         = settings.SettingsExportDefaults
	ValidateAdminEmails            = settings.ValidateAdminEmails
	ValidateEmojiCdnURL            = settings.ValidateEmojiCdnURL
	ValidateEmojiCdnURLs           = settings.ValidateEmojiCdnURLs
	ValidateEmojiEnabled           = settings.ValidateEmojiEnabled
	ValidateIPBlacklistJSON        = settings.ValidateIPBlacklistJSON
	ValidateNotifyEmail            = settings.ValidateNotifyEmail
)

// ---- comment：类型别名 ----
type (
	AvatarConfig        = comment.AvatarConfig
	AvatarSettingsInput = comment.AvatarSettingsInput
	NameCount           = comment.NameCount
	RawCount            = comment.RawCount
)

// ---- comment：常量 ----
const (
	AdminTokenTTLMinutesKey       = comment.AdminTokenTTLMinutesKey
	AvatarCustomURLKey            = comment.AvatarCustomURLKey
	AvatarEnabledKey              = comment.AvatarEnabledKey
	AvatarErrBadEnabled           = comment.AvatarErrBadEnabled
	AvatarErrBadPlaceholder       = comment.AvatarErrBadPlaceholder
	AvatarErrBadScheme            = comment.AvatarErrBadScheme
	AvatarErrBadSource            = comment.AvatarErrBadSource
	AvatarErrControlChar          = comment.AvatarErrControlChar
	AvatarErrEmptyCustom          = comment.AvatarErrEmptyCustom
	AvatarErrNotString            = comment.AvatarErrNotString
	AvatarErrTooLong              = comment.AvatarErrTooLong
	AvatarSourceKey               = comment.AvatarSourceKey
	AvatarURLMaxLength            = comment.AvatarURLMaxLength
	CommentLikesEnabledKey        = comment.CommentLikesEnabledKey
	CommentPinEnabledKey          = comment.CommentPinEnabledKey
	CommentFeaturedEnabledKey     = comment.CommentFeaturedEnabledKey
	BloggerLikeEnabledKey         = comment.BloggerLikeEnabledKey
	CommentSortHottest            = comment.CommentSortHottest
	CommentSortNewest             = comment.CommentSortNewest
	CommentSortOldest             = comment.CommentSortOldest
	CommentSortOptionsKey         = comment.CommentSortOptionsKey
	CommentSortOrderKey           = comment.CommentSortOrderKey
	CommentSortSwitchableKey      = comment.CommentSortSwitchableKey
	DefaultCommentSortOptions     = comment.DefaultCommentSortOptions
	DayMillis                     = comment.DayMillis
	DefaultAdminTokenTTLMinutes   = comment.DefaultAdminTokenTTLMinutes
	DefaultAvatarCustomURL        = comment.DefaultAvatarCustomURL
	DefaultAvatarEnabled          = comment.DefaultAvatarEnabled
	DefaultAvatarSource           = comment.DefaultAvatarSource
	DefaultAvatarURL              = comment.DefaultAvatarURL
	DefaultLinkDormantDays        = comment.DefaultLinkDormantDays
	LinkDormantDaysKey            = comment.LinkDormantDaysKey
	CommentCloseAfterDaysKey      = comment.CommentCloseAfterDaysKey
	DefaultCommentCloseAfterDays  = comment.DefaultCommentCloseAfterDays
	MaxCommentCloseAfterDays      = comment.MaxCommentCloseAfterDays
	LinkDormantNoticeEnabledKey   = comment.LinkDormantNoticeEnabledKey
	LinkSecurityEnabledKey        = comment.LinkSecurityEnabledKey
	LinkSyncEnabledKey            = comment.LinkSyncEnabledKey
	MaxAdminTokenTTLMinutes       = comment.MaxAdminTokenTTLMinutes
	MaxLinkDormantDays            = comment.MaxLinkDormantDays
	MinAdminTokenTTLMinutes       = comment.MinAdminTokenTTLMinutes
	MinLinkDormantDays            = comment.MinLinkDormantDays
	SpamDefaultDuplicateWindow    = comment.SpamDefaultDuplicateWindow
	SpamDefaultMaxLinks           = comment.SpamDefaultMaxLinks
	SpamDefaultMinLength          = comment.SpamDefaultMinLength
	SpamMaxDuplicateWindowMinutes = comment.SpamMaxDuplicateWindowMinutes
	SpamMaxKeywordLength          = comment.SpamMaxKeywordLength
	SpamMaxKeywords               = comment.SpamMaxKeywords
	SpamMaxLinks                  = comment.SpamMaxLinks
	SpamMaxMinLength              = comment.SpamMaxMinLength
	TrustTimeLayout               = comment.TrustTimeLayout
)

// ---- comment：变量 ----
var (
	AvatarPlaceholders = comment.AvatarPlaceholders
	AvatarSources      = comment.AvatarSources
	AvatarTemplates    = comment.AvatarTemplates
)

// ---- comment：函数（以变量形式转发，签名与子包一致） ----
var (
	AvatarPercentEncode              = comment.AvatarPercentEncode
	BuildAvatarURL                   = comment.BuildAvatarURL
	CountLinks                       = comment.CountLinks
	EvaluateSpamRules                = comment.EvaluateSpamRules
	FormatTrustTime                  = comment.FormatTrustTime
	GetCommentSpamSettings           = comment.GetCommentSpamSettings
	GetCravatar                      = comment.GetCravatar
	IsAvatarEnabled                  = comment.IsAvatarEnabled
	IsAvatarSource                   = comment.IsAvatarSource
	IsCommentSortValue               = comment.IsCommentSortValue
	IsSpamSettingKey                 = comment.IsSpamSettingKey
	IsTrustActive                    = comment.IsTrustActive
	IsUrlDormant                     = comment.IsUrlDormant
	IsValidSpamKeywordsJSON          = comment.IsValidSpamKeywordsJSON
	MergeDistribution                = comment.MergeDistribution
	NeedDormantNotice                = comment.NeedDormantNotice
	NormalizeAdminTokenTTLMinutes    = comment.NormalizeAdminTokenTTLMinutes
	NormalizeAvatarCustomURL         = comment.NormalizeAvatarCustomURL
	NormalizeAvatarEnabled           = comment.NormalizeAvatarEnabled
	NormalizeAvatarSource            = comment.NormalizeAvatarSource
	NormalizeBrowserFamily           = comment.NormalizeBrowserFamily
	NormalizeCommentSortOptions      = comment.NormalizeCommentSortOptions
	NormalizeCommentSortOrder        = comment.NormalizeCommentSortOrder
	NormalizeCommentSwitch           = comment.NormalizeCommentSwitch
	NormalizeDeviceType              = comment.NormalizeDeviceType
	NormalizeLinkSwitch              = comment.NormalizeLinkSwitch
	NormalizeOSFamily                = comment.NormalizeOSFamily
	ParseSpamKeywords                = comment.ParseSpamKeywords
	ParseSpamNumber                  = comment.ParseSpamNumber
	ResolveAdminTokenTTLMinutes      = comment.ResolveAdminTokenTTLMinutes
	ResolveAvatarConfig              = comment.ResolveAvatarConfig
	ResolveAvatarURL                 = comment.ResolveAvatarURL
	ResolveCommentLikesEnabled       = comment.ResolveCommentLikesEnabled
	ResolveCommentSortOptions        = comment.ResolveCommentSortOptions
	ResolveCommentSortOrder          = comment.ResolveCommentSortOrder
	ResolveCommentSortSwitchable     = comment.ResolveCommentSortSwitchable
	ResolveEffectiveCommentSortOrder = comment.ResolveEffectiveCommentSortOrder
	ResolveLinkDormantDays           = comment.ResolveLinkDormantDays
	ResolveCommentCloseAfterDays     = comment.ResolveCommentCloseAfterDays
	ResolveLinkSecurityEnabled       = comment.ResolveLinkSecurityEnabled
	ShouldSendDormantNotice          = comment.ShouldSendDormantNotice
	TrustedLinkKey                   = comment.TrustedLinkKey
	ValidateAdminTokenTTLMinutes     = comment.ValidateAdminTokenTTLMinutes
	ValidateAvatarCustomURL          = comment.ValidateAvatarCustomURL
	ValidateAvatarEnabled            = comment.ValidateAvatarEnabled
	ValidateAvatarSettings           = comment.ValidateAvatarSettings
	ValidateAvatarSource             = comment.ValidateAvatarSource
	ValidateCommentSortOptions       = comment.ValidateCommentSortOptions
	ValidateCommentSortOrder         = comment.ValidateCommentSortOrder
	ValidateCommentSwitch            = comment.ValidateCommentSwitch
	ValidateLinkDormantDays          = comment.ValidateLinkDormantDays
	ValidateCommentCloseAfterDays    = comment.ValidateCommentCloseAfterDays
	IsPostClosed                     = comment.IsPostClosed
	ValidateLinkSwitch               = comment.ValidateLinkSwitch
	ValidateSpamSetting              = comment.ValidateSpamSetting
	IsReplyNotifyOptedOut            = comment.IsReplyNotifyOptedOut
	SetReplyNotifyOptOut             = comment.SetReplyNotifyOptOut
	CreateReplyUnsubscribeToken      = comment.CreateReplyUnsubscribeToken
	VerifyReplyUnsubscribeToken      = comment.VerifyReplyUnsubscribeToken
	BuildReplyUnsubscribeURL         = comment.BuildReplyUnsubscribeURL
)

// ---- mail：类型别名 ----
type (
	EmailService          = mail.EmailService
	WebhookDeliveryResult = mail.WebhookDeliveryResult
)

// ---- mail：常量 ----
const (
	EmojiMaxRemoteURLLength    = mail.EmojiMaxRemoteURLLength
	MailLogRetentionDays       = mail.MailLogRetentionDays
	MailLogRetentionKey        = mail.MailLogRetentionKey
	MailStatusFailed           = mail.MailStatusFailed
	MailStatusSent             = mail.MailStatusSent
	MailTypeCommentNotify      = mail.MailTypeCommentNotify
	MailTypeDormantNotice      = mail.MailTypeDormantNotice
	MailTypeLinkSync           = mail.MailTypeLinkSync
	MailTypeReplyNotify        = mail.MailTypeReplyNotify
	MailTypeTest               = mail.MailTypeTest
	MailTypeVerify             = mail.MailTypeVerify
	MaxMailLogRetentionDays    = mail.MaxMailLogRetentionDays
	EmailNotifyNewCommentKey   = mail.EmailNotifyNewCommentKey
	EmailNotifyReplyKey        = mail.EmailNotifyReplyKey
	WebhookURLKey              = mail.WebhookURLKey
	WebhookTypeKey             = mail.WebhookTypeKey
	WebhookEventsKey           = mail.WebhookEventsKey
	WebhookLogRetentionKey     = mail.WebhookLogRetentionKey
	WebhookLogRetentionDays    = mail.WebhookLogRetentionDays
	MaxWebhookLogRetentionDays = mail.MaxWebhookLogRetentionDays
	WebhookStatusSent          = mail.WebhookStatusSent
	WebhookStatusFailed        = mail.WebhookStatusFailed
)

// ---- mail：函数（以变量形式转发，签名与子包一致） ----
var (
	BuildEmailEmojiMap                  = mail.BuildEmailEmojiMap
	EmojiHashShortcode                  = mail.EmojiHashShortcode
	EmojiShortcodeFor                   = mail.EmojiShortcodeFor
	EmojiShortcodeFromText              = mail.EmojiShortcodeFromText
	GetService                          = mail.GetService
	HydrateEmailEmoji                   = mail.HydrateEmailEmoji
	IsSafeEmojiImageURL                 = mail.IsSafeEmojiImageURL
	MailLogCutoff                       = mail.MailLogCutoff
	MailLogRetentionDaysFromSettings    = mail.MailLogRetentionDaysFromSettings
	MailLogTypeAllowed                  = mail.MailLogTypeAllowed
	RecordMailLog                       = mail.RecordMailLog
	ResolveMailLogRetentionDays         = mail.ResolveMailLogRetentionDays
	SetNowMillisForMailLogForTest       = mail.SetNowMillisForMailLogForTest
	SetSendMailHookForTest              = mail.SetSendMailHookForTest
	ValidateMailLogRetentionDays        = mail.ValidateMailLogRetentionDays
	NotificationSettings                = mail.NotificationSettings
	ValidateNotificationSettings        = mail.ValidateNotificationSettings
	NormalizeNotificationSetting        = mail.NormalizeNotificationSetting
	IsEmailEventEnabled                 = mail.IsEmailEventEnabled
	BuildWebhookPayload                 = mail.BuildWebhookPayload
	SendWebhookEvent                    = mail.SendWebhookEvent
	SendWebhookTest                     = mail.SendWebhookTest
	WebhookEventAllowed                 = mail.WebhookEventAllowed
	WebhookLogEventAllowed              = mail.WebhookLogEventAllowed
	RecordWebhookLog                    = mail.RecordWebhookLog
	ResolveWebhookLogRetentionDays      = mail.ResolveWebhookLogRetentionDays
	ValidateWebhookLogRetentionDays     = mail.ValidateWebhookLogRetentionDays
	WebhookLogRetentionDaysFromSettings = mail.WebhookLogRetentionDaysFromSettings
	WebhookLogCutoff                    = mail.WebhookLogCutoff
	ProcessMailRetryQueue               = mail.ProcessMailRetryQueue
)

// ---- verify：类型别名 ----
type (
	DomainCheckResult        = verify.DomainCheckResult
	EnvVector                = verify.EnvVector
	EnvVerdict               = verify.EnvVerdict
	HashwxCheck              = verify.HashwxCheck
	HashwxMintOptions        = verify.HashwxMintOptions
	HashwxSpec               = verify.HashwxSpec
	InstrumentationChallenge = verify.InstrumentationChallenge
	InstrumentationProgram   = verify.InstrumentationProgram
	InstrumentationResult    = verify.InstrumentationResult
	ProviderConfig           = verify.ProviderConfig
	ProviderHTTPHook         = verify.ProviderHTTPHook
	VerifyChallenge          = verify.VerifyChallenge
	VerifyPowSpec            = verify.VerifyPowSpec
	VerifySolutionInput      = verify.VerifySolutionInput
)

// ---- verify：常量 ----
const (
	DormantNoticeNeedsBaseURLError = verify.DormantNoticeNeedsBaseURLError
	CapInstanceURLKey              = verify.CapInstanceURLKey
	CapInstanceURLError            = verify.CapInstanceURLError
	CapInstanceURLTooLongError     = verify.CapInstanceURLTooLongError
	CapNeedsConfigError            = verify.CapNeedsConfigError
	CapSecretKey                   = verify.CapSecretKey
	CapSiteKey                     = verify.CapSiteKey
	CapWidgetURLError              = verify.CapWidgetURLError
	CapWidgetURLKey                = verify.CapWidgetURLKey
	CapWidgetURLTooLongError       = verify.CapWidgetURLTooLongError
	DefaultCapWidgetURL            = verify.DefaultCapWidgetURL
	EmailVerifyEnabledError        = verify.EmailVerifyEnabledError
	EmailVerifyEnabledKey          = verify.EmailVerifyEnabledKey
	EmailVerifyNeedsBaseURLError   = verify.EmailVerifyNeedsBaseURLError
	HCaptchaNeedsKeysError         = verify.HCaptchaNeedsKeysError
	HCaptchaSecretKey              = verify.HCaptchaSecretKey
	HCaptchaSiteKey                = verify.HCaptchaSiteKey
	HashwxChallengeSize            = verify.HashwxChallengeSize
	HashwxDefaultChallengeCount    = verify.HashwxDefaultChallengeCount
	HashwxDefaultDifficulty        = verify.HashwxDefaultDifficulty
	HashwxDefaultNoncesPerHash     = verify.HashwxDefaultNoncesPerHash
	HashwxMaxChallengeCount        = verify.HashwxMaxChallengeCount
	HashwxMaxDifficulty            = verify.HashwxMaxDifficulty
	HashwxMaxNoncesPerHash         = verify.HashwxMaxNoncesPerHash
	HashwxSeedSize                 = verify.HashwxSeedSize
	InstrAttr                      = verify.InstrAttr
	InstrMaxOpcode                 = verify.InstrMaxOpcode
	InstrMaxOps                    = verify.InstrMaxOps
	InstrOpStride                  = verify.InstrOpStride
	InstrProbeText                 = verify.InstrProbeText
	InstrRegCount                  = verify.InstrRegCount
	LinkSyncNeedsBaseURLError      = verify.LinkSyncNeedsBaseURLError
	MaxVerifyBaseURLLength         = verify.MaxVerifyBaseURLLength
	OpAdd                          = verify.OpAdd
	OpAnd                          = verify.OpAnd
	OpConst                        = verify.OpConst
	OpDomAppend                    = verify.OpDomAppend
	OpDomCreate                    = verify.OpDomCreate
	OpDomReadAttr                  = verify.OpDomReadAttr
	OpDomReadText                  = verify.OpDomReadText
	OpDomRemove                    = verify.OpDomRemove
	OpDomSetAttr                   = verify.OpDomSetAttr
	OpDomSetText                   = verify.OpDomSetText
	OpDomWalkUp                    = verify.OpDomWalkUp
	OpMov                          = verify.OpMov
	OpMul                          = verify.OpMul
	OpNand                         = verify.OpNand
	OpNot                          = verify.OpNot
	OpOr                           = verify.OpOr
	OpProtoCharcode                = verify.OpProtoCharcode
	OpProtoJoin                    = verify.OpProtoJoin
	OpRotl                         = verify.OpRotl
	OpRotr                         = verify.OpRotr
	OpShl                          = verify.OpShl
	OpShr                          = verify.OpShr
	OpSub                          = verify.OpSub
	OpXor                          = verify.OpXor
	TicketTTLSeconds               = verify.TicketTTLSeconds
	TurnstileAction                = verify.TurnstileAction
	TurnstileNeedsKeysError        = verify.TurnstileNeedsKeysError
	TurnstileSecretKey             = verify.TurnstileSecretKey
	TurnstileSiteKey               = verify.TurnstileSiteKey
	VerifyBaseURLError             = verify.VerifyBaseURLError
	VerifyBaseURLKey               = verify.VerifyBaseURLKey
	VerifyBaseURLTooLongError      = verify.VerifyBaseURLTooLongError
	VerifyEnabledKey               = verify.VerifyEnabledKey
	VerifyProtocolVersion          = verify.VerifyProtocolVersion
	VerifyProviderError            = verify.VerifyProviderError
	VerifyProviderKey              = verify.VerifyProviderKey
)

// ---- verify：变量 ----
var (
	InstrFontStacks = verify.InstrFontStacks
	InstrTags       = verify.InstrTags
)

// ---- verify：函数（以变量形式转发，签名与子包一致） ----
var (
	CheckVerifyDomain                = verify.CheckVerifyDomain
	CapAPIEndpoint                   = verify.CapAPIEndpoint
	CreateProviderChallengeID        = verify.CreateProviderChallengeID
	CreateInstrumentationChallenge   = verify.CreateInstrumentationChallenge
	CreateVerifyChallenge            = verify.CreateVerifyChallenge
	CreateVerifyTicket               = verify.CreateVerifyTicket
	EvaluateEnvVector                = verify.EvaluateEnvVector
	GenerateProgram                  = verify.GenerateProgram
	GetExpectedProviderHost          = verify.GetExpectedProviderHost
	GetProviderConfig                = verify.GetProviderConfig
	GetPublicVerifyConfig            = verify.GetPublicVerifyConfig
	GetVerifyDifficulty              = verify.GetVerifyDifficulty
	HasApiURLDependencyKey           = verify.HasApiURLDependencyKey
	HasVerifyProviderDependencyKey   = verify.HasVerifyProviderDependencyKey
	HashwxBlockSeed                  = verify.HashwxBlockSeed
	HashwxHash                       = verify.HashwxHash
	HashwxTarget                     = verify.HashwxTarget
	InstrProgramSeed                 = verify.InstrProgramSeed
	InterpretProgram                 = verify.InterpretProgram
	IsDomainLockEnabled              = verify.IsDomainLockEnabled
	IsInstrumentationEnabled         = verify.IsInstrumentationEnabled
	IsVerifyEnabled                  = verify.IsVerifyEnabled
	MintHashwxSpec                   = verify.MintHashwxSpec
	NormalizeEmailVerifyEnabled      = verify.NormalizeEmailVerifyEnabled
	NormalizeEnvVector               = verify.NormalizeEnvVector
	NormalizeVerifyBaseURL           = verify.NormalizeVerifyBaseURL
	NormalizeVerifyProvider          = verify.NormalizeVerifyProvider
	NormalizeVerifyProviderKey       = verify.NormalizeVerifyProviderKey
	ParseHashwxChallenge             = verify.ParseHashwxChallenge
	ParseHashwxNonce                 = verify.ParseHashwxNonce
	ShouldBlockAutomated             = verify.ShouldBlockAutomated
	SetVerifyProviderHTTPHookForTest = verify.SetVerifyProviderHTTPHookForTest
	ValidateApiURLDependents         = verify.ValidateApiURLDependents
	ValidateCapInstanceURL           = verify.ValidateCapInstanceURL
	ValidateCapWidgetURL             = verify.ValidateCapWidgetURL
	ValidateEmailVerifyEnabled       = verify.ValidateEmailVerifyEnabled
	ValidateVerifyBaseURL            = verify.ValidateVerifyBaseURL
	ValidateVerifyProvider           = verify.ValidateVerifyProvider
	ValidateVerifyProviderDependents = verify.ValidateVerifyProviderDependents
	VerifyHashwxSolutions            = verify.VerifyHashwxSolutions
	VerifyInstrumentation            = verify.VerifyInstrumentation
	VerifyProviderToken              = verify.VerifyProviderToken
	VerifySolution                   = verify.VerifySolution
	VerifyTicket                     = verify.VerifyTicket
)
