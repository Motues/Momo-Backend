import type { Context } from "hono";
import CommentService from "../../orm/commentService";
import { getQueryClampedNumber, getQueryBoolean, getQueryString } from "../../utils/core/url";
import { getResponseComment } from "../../utils/comment/content";
import { hashVisitor } from "../../utils/comment/commentFeatures";
import { getClientIP } from "../../utils/security/ip";
import { allowRequest } from "../../utils/security/rateLimit";
import { resolveBaseUrl } from "../../utils/core/baseUrl";

// 公开评论列表限流：缓解批量遍历 post_slug 采集博主邮箱哈希等爬取行为
const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60 * 1000;

export default async (c: Context): Promise<Response> => {
  const ip = getClientIP(c);
  if (!allowRequest(`comments:get:${ip}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return c.json({ code: 429, message: "Too many requests. Please slow down." }, 429);
  }

  const postSlug = getQueryString(c.req.query("post_slug"), "");
  // 分页参数 clamp（C14）：page >= 1，1 <= limit <= 50，与 Go/Worker 一致
  const page = getQueryClampedNumber(c.req.query("page"), 1, 1, Number.MAX_SAFE_INTEGER);
  const limit = getQueryClampedNumber(c.req.query("limit"), 20, 1, 50);
  const nested = getQueryBoolean(c.req.query("nested"), true);
  // 排序参数：缺省 / 非法值不报错，由 content.ts 回落到设置里的默认排序
  const sort = getQueryString(c.req.query("sort"), "");

  if (postSlug === "") {
    // 错误响应形状与 Go/Worker 对齐（C8）：必须带 code
    return c.json({ code: 400, message: "post_slug is required" }, 400);
  }

  const comments = await CommentService.getCommentBySlug(postSlug);
  // 站点基址用于「休眠链接提醒」邮件里的提醒页地址（邮件发送本身是异步的，不阻塞响应）
  const noticeBaseUrl = await resolveBaseUrl({
    origin: c.req.header("Origin"),
    host: c.req.header("Host"),
  });
  return c.json(
    await getResponseComment(comments, page, limit, nested, postSlug, noticeBaseUrl, {
      sort,
      // 点赞开启时用于返回 liked：身份与点赞接口完全同口径（sha256(客户端 IP)）
      visitorHash: hashVisitor(ip),
    })
  );
};
