import { Hono } from "hono";
import {
  getCommentBySlug,
  getCommentCount,
  unsubscribeReply,
  postComment,
  verifyEmail,
  verifyChallenge,
  verifySolution,
  linkSyncConfirm,
  linkDormantNoticePage,
  linkDormantNoticeConfirm,
  linkDormantNoticeUpdate,
  likeComment,
  unlikeComment,
} from "../api/index"; // public
import {
  getAllComments,
  changeCommentStatus,
  updateComment,
  migrateComments,
  postReply,
  login,
  getStatsOverview,
  getUserList,
  getUserComments,
  addUserToBlacklist,
  removeUserFromBlacklist,
  addLinkTrust,
  removeLinkTrust,
  getSettings,
  updateSettings,
  changePassword,
  logout,
  testEmail,
  testWebhook,
  listClosedPostList,
  closePostHandler,
  reopenPostHandler,
  importComments,
  importSettings,
  exportSettings,
  exportComments,
  verifyOverview,
  verifyRecords,
  mailList,
  webhookLogs,
  getSecuritySessions,
  revokeAllSessions,
  health,
} from "../api/index"; // admin
import type { Context } from "hono";
import { checkKey, extractToken } from "../utils/security/security";

const router = new Hono();

// 健康检查（容器 HEALTHCHECK / 编排探针）：公开、无认证。
// 必须注册在静态文件与 SPA fallback 之前，否则会被 index.html 兜底。
router.get("/health", health);

// Public API
router.get("/api/comments", getCommentBySlug);
router.get("/api/comments/count", getCommentCount);
router.get("/api/comments/unsubscribe", unsubscribeReply);
router.post("/api/comments", postComment);
// 评论点赞（公开、无鉴权、仅限流；不做 allow_origin 来源校验）
router.post("/api/comments/:id/like", likeComment);
router.delete("/api/comments/:id/like", unlikeComment);
router.get("/api/verify-email/verify", verifyEmail);

// 链接安全审查：历史链接批量更新的确认链接（邮件里点开的纯链接）
router.get("/api/link-sync/confirm", linkSyncConfirm);

// 链接安全审查：休眠链接提醒页（邮件里点开的纯链接；确认仍在用 / 提交新链接）
router.get("/api/link-dormant/notice", linkDormantNoticePage);
router.post("/api/link-dormant/confirm", linkDormantNoticeConfirm);
router.post("/api/link-dormant/update", linkDormantNoticeUpdate);

// 无感验证（Turnstile 风格）
router.post("/api/verify/challenge", verifyChallenge);
router.post("/api/verify/solution", verifySolution);

// Admin settings
router.get("/admin/settings", getSettings);
router.put("/admin/settings", updateSettings);
router.post("/admin/settings/test-email", testEmail);
router.post("/admin/settings/test-webhook", testWebhook);
router.put("/admin/password", changePassword);
router.post("/admin/logout", logout);
router.get("/admin/security/sessions", getSecuritySessions);
router.post("/admin/security/sessions/revoke-all", revokeAllSessions);

// Admin comments
router.get("/admin/comments/list", getAllComments);
router.put("/admin/comments/status", changeCommentStatus);
router.put("/admin/comments/edit", updateComment);
router.put("/admin/comments/post-slug", migrateComments);
router.post("/admin/comments/reply", postReply);
router.get("/admin/posts/closed", listClosedPostList);
router.post("/admin/posts/close", closePostHandler);
router.delete("/admin/posts/close", reopenPostHandler);
router.post("/admin/login", login);

// Admin stats
router.get("/admin/stats/overview", getStatsOverview);
router.get("/admin/stats/users", getUserList);
router.get("/admin/stats/users/comments", getUserComments);

// Admin verify records（认证记录：无感验证的签发/通过/失败统计与明细）
router.get("/admin/verify/overview", verifyOverview);
router.get("/admin/verify/records", verifyRecords);

// Admin 邮件管理（外发邮件日志，默认保留 30 天）
router.get("/admin/mails", mailList);
router.get("/admin/webhook/logs", webhookLogs);

// Admin user blacklist
router.post("/admin/users/blacklist", addUserToBlacklist);
router.delete("/admin/users/blacklist", removeUserFromBlacklist);

// Admin 休眠链接的人工确认（有效期 = 确认时的 link_dormant_days 天）
router.post("/admin/links/trust", addLinkTrust);
router.delete("/admin/links/trust", removeLinkTrust);

// Admin data import/export
router.post("/admin/data/import/comments", importComments);
router.post("/admin/data/import/settings", importSettings);
router.get("/admin/data/export/settings", exportSettings);
router.get("/admin/data/export/comments", exportComments);

// 未匹配的 /api/*、/admin/* 统一返回 JSON 404（不再落进 SPA fallback）
const notFound = (c: Context): Response =>
  c.json({ code: 404, message: "Not found" }, 404);

// 管理端未知路径不能绕过鉴权层：先做与已注册管理端点相同的 Bearer token 校验
const adminNotFound = (c: Context): Response => {
  const token = extractToken(c.req.header("Authorization") || "");
  if (!token || !checkKey(token)) {
    return c.json({ code: 401, message: "Invalid token" }, 401);
  }
  return notFound(c);
};

router.all("/api", notFound);
router.all("/api/*", notFound);
router.all("/admin", adminNotFound);
router.all("/admin/*", adminNotFound);

export default router;
