/**
 * 评论 / 用户页面的功能开关，来自 `GET /admin/settings` 的字符串值。
 *
 * 这些开关在后端都是 fail-closed：只有严格等于 "true" 才视为开启，缺省、空串或脏值
 * 都按关闭处理。DEFAULT_FEATURE_FLAGS 用于设置尚未加载或读取失败时保持界面完整，
 * 避免临时网络错误把审核按钮、列藏掉；读取成功后才会按真实设置隐藏。
 */
export const DEFAULT_FEATURE_FLAGS = Object.freeze({
  commentLikesEnabled: true,
  commentPinEnabled: true,
  commentFeaturedEnabled: true,
  bloggerLikeEnabled: true,
  emailVerifyEnabled: true,
  linkSecurityEnabled: true,
});

export const readFeatureFlags = (settings = {}) => ({
  commentLikesEnabled: settings.comment_likes_enabled === 'true',
  commentPinEnabled: settings.comment_pin_enabled === 'true',
  commentFeaturedEnabled: settings.comment_featured_enabled === 'true',
  bloggerLikeEnabled: settings.blogger_like_enabled === 'true',
  emailVerifyEnabled: settings.email_verify_enabled === 'true',
  linkSecurityEnabled: settings.link_security_enabled === 'true',
});
