import { Comment } from "../../type/prisma";
import { CommentsResponse, NestedCommentsResponse, NestedComment, CommentAdminResponse } from "../../type/api";
import {
  AVATAR_CUSTOM_URL_KEY,
  AVATAR_ENABLED_KEY,
  AVATAR_SOURCE_KEY,
  AvatarConfig,
  buildAvatarUrl,
  isAvatarEnabled,
  resolveAvatarConfig,
  resolveAvatarUrl,
} from "./avatar";
import { getAllSettings } from "../settings/settings";
import { resolveEmojiConfigs } from "../settings/emoji";
import {
  resolveAdminEmails,
  resolveNotifyEmail,
  isAdminEmail,
  normalizeEmail,
} from "../settings/adminEmails";
import {
  LINK_DORMANT_DAYS_KEY,
  LINK_SECURITY_ENABLED_KEY,
  isLinkDormant,
  linkTrustKey,
  resolveLinkSwitch,
} from "./linkSecurity";
import CommentService from "../../orm/commentService";
import {
  COMMENT_LIKES_ENABLED_KEY,
  COMMENT_SORT_OPTIONS_KEY,
  COMMENT_SORT_ORDER_KEY,
  COMMENT_SORT_SWITCHABLE_KEY,
  COMMENT_PIN_ENABLED_KEY,
  COMMENT_FEATURED_ENABLED_KEY,
  BLOGGER_LIKE_ENABLED_KEY,
  CommentSortOrder,
  parseCommentSortParam,
  resolveCommentLikesEnabled,
  resolveCommentSortOptions,
  resolveCommentSortSwitchable,
  resolveEffectiveCommentSortOrder,
  resolveCommentLifecycleSwitch,
} from "./commentFeatures";
import { getPublicVerifyConfig } from "../verify/verify";
import { notifyDormantLinks } from "../mail/dormantNotice";
import LogService from "../core/log";
import crypto from "crypto";
import { isPostClosed } from "../../orm/closedPostService";

/** 公开评论列表的可选参数（排序与访客身份） */
export interface CommentListOptions {
  /** 请求里的 `sort` 参数；缺省 / 非法时回落到设置里的默认排序（不报错） */
  sort?: string | null;
  /** 请求者的访客哈希（sha256(IP)）；点赞开启时用于返回 liked */
  visitorHash?: string;
}

/** 评论的确定性升序：pub_date ASC, id ASC（同毫秒用 id 兜底） */
const compareCommentAsc = (a: Comment, b: Comment): number => {
  const at = a.pub_date.getTime();
  const bt = b.pub_date.getTime();
  if (at !== bt) return at - bt;
  return a.id - b.id;
};

/**
 * 最热门排序的比较器（三端口径一致）：
 * 点赞数 DESC → pub_date DESC → id DESC（同赞时新在前）。
 *
 * `likeCounts` 缺失 / 点赞关闭时所有计数按 0 处理，此时等价于 `newest`。
 */
const compareCommentHot = (
  a: { id: number; pub_date: Date },
  b: { id: number; pub_date: Date },
  likeCounts: Map<number, number> | null
): number => {
  const ca = likeCounts?.get(a.id) ?? 0;
  const cb = likeCounts?.get(b.id) ?? 0;
  if (ca !== cb) return cb - ca;
  const at = a.pub_date.getTime();
  const bt = b.pub_date.getTime();
  if (at !== bt) return bt - at;
  return b.id - a.id;
};

/**
 * 按所选排序重排整张表（扁平模式）：
 * - `oldest` → pub_date ASC, id ASC
 * - `newest` → pub_date DESC, id DESC（升序的完全反转）
 * - `hottest` → 点赞数 DESC, pub_date DESC, id DESC（需要全量点赞计数）
 */
const orderComments = (
  comments: Comment[],
  sort: CommentSortOrder,
  likeCounts: Map<number, number> | null = null
): Comment[] => {
  const ordered = [...comments].sort(compareCommentAsc);
  if (sort === "newest") {
    ordered.reverse();
  } else if (sort === "hottest") {
    ordered.sort((a, b) => compareCommentHot(a, b, likeCounts));
  }
  return ordered;
};

/** 收集嵌套结构里**实际返回**的评论 id（分页切片之后调用，用于一次聚合查询） */
const collectNestedCommentIds = (roots: NestedComment[]): number[] => {
  const ids: number[] = [];
  const walk = (nodes: NestedComment[]): void => {
    for (const node of nodes) {
      ids.push(node.id);
      if (node.replies.length > 0) walk(node.replies);
    }
  };
  walk(roots);
  return ids;
};

/** 把点赞计数与「本人已赞」写回嵌套评论（根与回复、逐层递归） */
const applyNestedLikeFields = (
  roots: NestedComment[],
  counts: Map<number, number>,
  likedIds: Set<number>
): void => {
  const walk = (nodes: NestedComment[]): void => {
    for (const node of nodes) {
      node.likeCount = counts.get(node.id) ?? 0;
      node.liked = likedIds.has(node.id);
      if (node.replies.length > 0) walk(node.replies);
    }
  };
  walk(roots);
};

/*
* 将数据库获取的评论数据，按照指定的格式处理后返回给前端
*/
const getResponseComment =
async (comments: Comment[] | null, page: number, limit: number, nested: boolean, postSlug: string = "", noticeBaseUrl: string = "", options: CommentListOptions = {}): Promise<CommentsResponse | NestedCommentsResponse> => {
  // 设置快照：公开列表原本逐键查询约 20 次（Worker 的 D1 每次都是一次往返），
  // 改成一次 SELECT 后在内存解析。缺键与读库失败保持原来的 fail-open 语义。
  const settings = await getAllSettings();
  const setting = (key: string): string | null => settings[key] ?? null;
  // 管理员列表（多邮箱）：列表里的人都是博主；列表为空时回落旧的单邮箱键
  const storedAdminEmails = setting("admin_emails");
  const storedAdminEmail = setting("admin_email");
  const admins = await resolveAdminEmails(storedAdminEmails, storedAdminEmail);
  // 通知收件人：必须命中管理员列表，否则回落列表第一个（旧前端仍拿它的哈希）
  const notifyEmail = await resolveNotifyEmail(
    setting("notify_email"),
    storedAdminEmails,
    storedAdminEmail
  );
  // 读取博主标识设置
  const badgeEnabled = setting("blogger_badge_enabled") || "false";
  const badgeText = setting("blogger_badge_text") || "";
  const placeholderName = setting("placeholder_name") || "";
  const placeholderEmail = setting("placeholder_email") || "";
  const placeholderContent = setting("placeholder_content") || "";
  const placeholderUrl = setting("placeholder_url") || "";
  const adminCommentKey = setting("admin_comment_key") || "";
  const adminCommentKeyEnabled = setting("admin_comment_key_enabled") || "false";
  const keyEnabled = adminCommentKeyEnabled === "true";
  // 邮箱哈希仅供前端判断「是否需要显示管理员密钥输入框」。
  // 只有在博主密钥功能开启时才下发，避免被用于离线枚举管理员邮箱。
  const hashEmail = (email: string) =>
    crypto.createHash("sha256").update(normalizeEmail(email)).digest("hex");
  const adminEmailHashes = keyEnabled ? admins.map(hashEmail) : [];
  const adminEmailHash = keyEnabled && notifyEmail ? hashEmail(notifyEmail) : "";
  // 无感验证公开配置（开关 + 按文章派生的蜜罐字段名）：保留内部读取，
  // 关闭时只有 1 次查询，且 getSecret 在缺密钥时需要落库，不适合走快照。
  const verifyConfig = await getPublicVerifyConfig(postSlug);
  // 表情配置：是否启用 + OwO 格式的表情来源列表（数组为空时回落旧键/默认源，见 doc/emoji.md）
  const emojiConfig = resolveEmojiConfigs(
    setting("emoji_cdn_urls"),
    setting("emoji_cdn_url"),
    setting("emoji_enabled")
  );
  // 头像来源：整页评论复用一份解析后的配置（口径见 doc/avatar.md）
  const avatarConfig = resolveAvatarConfig(
    setting(AVATAR_SOURCE_KEY),
    setting(AVATAR_CUSTOM_URL_KEY)
  );
  // 头像开关：关闭时整页统一下发内置默认头像（不修改已保存的来源配置）
  const avatarEnabled = isAvatarEnabled(setting(AVATAR_ENABLED_KEY));

  // 评论区功能设置：点赞开关 / 默认排序 / 是否允许访客切换排序 / 前台显示哪些排序
  // （口径见 utils/comment/commentFeatures.ts）
  const likesEnabled = resolveCommentLikesEnabled(setting(COMMENT_LIKES_ENABLED_KEY));
  // 前台生效的排序选项：点赞关闭时自动剔除 hottest；默认排序必须命中选项，否则回落第一项
  const sortOptions = resolveCommentSortOptions(
    setting(COMMENT_SORT_OPTIONS_KEY),
    likesEnabled === "true"
  );
  const defaultSortOrder = resolveEffectiveCommentSortOrder(
    setting(COMMENT_SORT_ORDER_KEY),
    sortOptions
  );
  const sortSwitchable = resolveCommentSortSwitchable(setting(COMMENT_SORT_SWITCHABLE_KEY));
  // 请求里的 sort 缺省 / 非法时回落到生效默认值；meta 里的 comment_sort_order 是「生效默认值」
  const effectiveSortOrder = parseCommentSortParam(options.sort) ?? defaultSortOrder;
  const pinEnabled = resolveCommentLifecycleSwitch(setting(COMMENT_PIN_ENABLED_KEY)) === "true";
  const featuredEnabled = resolveCommentLifecycleSwitch(setting(COMMENT_FEATURED_ENABLED_KEY)) === "true";
  const bloggerLikeEnabled = resolveCommentLifecycleSwitch(setting(BLOGGER_LIKE_ENABLED_KEY)) === "true";
  // 文章是否关闭评论（手动关闭列表 或 首条评论 N 天后自动关闭）
  const commentsClosed = await isPostClosed(postSlug);

  // 链接安全审查：按邮箱实时推导「休眠链接」（不落库、不加定时任务，见 doc/link_security.md 第 2 节）
  const securityEnabled = resolveLinkSwitch(setting(LINK_SECURITY_ENABLED_KEY));
  const dormantDays = setting(LINK_DORMANT_DAYS_KEY);
  let lastCommentTimes = new Map<string, number>();
  let trustedLinks = new Map<string, { expiresAt: string; source: string }>();
  if (securityEnabled === "true" && comments && comments.length > 0) {
    const emails = comments
      .filter((comment) => (comment.url ?? "").trim() !== "")
      .map((comment) => comment.email);
    lastCommentTimes = await CommentService.getLastCommentTimeByEmail(emails);
    // 人工确认（管理员在后台「确认安全」过、或本人从提醒邮件确认，且未过期）→ 该 (邮箱, 网址) 不再休眠
    trustedLinks = await CommentService.getActiveTrustedLinks(emails, Date.now());
  }
  const now = Date.now();
  /**
   * 某条评论的网址是否休眠：
   * 功能开启 && 未被人工确认 && 有网址 && 该邮箱最后一条评论距今严格大于 N 天
   */
  const isDormant = (comment: Comment): boolean => {
    const rawUrl = (comment.url ?? "").trim();
    const hasUrl = rawUrl !== "";
    const last = lastCommentTimes.get(normalizeEmail(comment.email));
    return isLinkDormant({
      enabled: securityEnabled,
      hasUrl,
      days: dormantDays,
      ageMs: last === undefined ? null : now - last,
      trusted: hasUrl && trustedLinks.has(linkTrustKey(comment.email, rawUrl)),
    });
  };

  // 休眠链接的惰性提醒（doc/link_security.md 第 2.7 节）：本页判为休眠的链接 → 异步发提醒邮件。
  // **刻意不 await**：提醒失败绝不能拖慢或影响评论列表的响应；同一个休眠周期只会提醒一次。
  if (securityEnabled === "true" && noticeBaseUrl && comments && comments.length > 0) {
    const dormantCandidates = comments
      .filter((comment) => (comment.url ?? "").trim() !== "" && isDormant(comment))
      .map((comment) => ({
        email: normalizeEmail(comment.email),
        author: comment.author,
        url: (comment.url ?? "").trim(),
        lastCommentAt: lastCommentTimes.get(normalizeEmail(comment.email)) ?? null,
      }));
    if (dormantCandidates.length > 0) {
      notifyDormantLinks(dormantCandidates, noticeBaseUrl).catch((error) =>
        LogService.error("休眠链接提醒处理失败:", error)
      );
    }
  }

  // 三个分支共用的元信息（形状与历史版本一致，只新增 emoji_cdn_urls / admin_email_hashes
  // 与评论区功能的三个字段）
  const meta = {
    blogger_badge_enabled: badgeEnabled,
    blogger_badge_text: badgeText,
    placeholder_name: placeholderName,
    placeholder_email: placeholderEmail,
    placeholder_content: placeholderContent,
    placeholder_url: placeholderUrl,
    admin_comment_key_configured: adminCommentKey && keyEnabled ? "true" : "false",
    admin_email_hash: adminEmailHash,
    admin_email_hashes: adminEmailHashes,
    verify_enabled: verifyConfig.verify_enabled,
    verify_honeypot: verifyConfig.verify_honeypot,
    verify_version: verifyConfig.verify_version,
    emoji_enabled: emojiConfig.enabled,
    emoji_cdn_url: emojiConfig.url,
    emoji_cdn_urls: emojiConfig.urls,
    // 评论区功能：点赞开关 / 生效默认排序（不是本次请求的 sort）/ 是否允许切换 /
    // 前台显示的排序方式（已剔除点赞关闭时的 hottest）
    comment_likes_enabled: likesEnabled,
    comment_sort_order: defaultSortOrder,
    comment_sort_switchable: sortSwitchable,
    comment_sort_options: sortOptions,
    comments_closed: commentsClosed,
  };

  if(comments === null) {
    return {
      code: 200,
      message: "Comments fetched successfully",
      data: {
        comments: [],
        pagination: { page, limit, totalPage: 0 },
        ...meta,
      }
    };
  }
  if (nested) {
    // 构建嵌套结构：先按 pub_date ASC, id ASC 的确定性顺序初始化，保证**回复永远升序**
    // （对话顺序），根评论再按所选排序（oldest/newest/hottest）排列。
    const ascending = [...comments].sort(compareCommentAsc);
    const commentById = new Map(comments.map((comment) => [comment.id, comment]));
    const nestedComments = await buildNestedComments(
      ascending,
      admins,
      isDormant,
      avatarConfig,
      avatarEnabled,
      { pinEnabled, featuredEnabled, bloggerLikeEnabled }
    );
    // 最热门：排序发生在分页之前，必须拿到**全量**评论的点赞数（一次聚合查询）；
    // 点赞关闭时 hottest 没有意义，按全 0 处理（等价于 newest）。
    let allLikeCounts: Map<number, number> | null = null;
    if (effectiveSortOrder === "hottest") {
      if (likesEnabled === "true") {
        allLikeCounts = await CommentService.getLikeCounts(comments.map((comment) => comment.id));
      }
      nestedComments.sort((a, b) => {
        const left = commentById.get(a.id);
        const right = commentById.get(b.id);
        if (!left || !right) return 0;
        return compareCommentHot(left, right, allLikeCounts);
      });
    } else if (effectiveSortOrder === "newest") {
      nestedComments.reverse();
    }
    if (pinEnabled) {
      const pinned = nestedComments.filter((c) => (commentById.get(c.id)?.is_pinned ?? 0) === 1);
      const rest = nestedComments.filter((c) => (commentById.get(c.id)?.is_pinned ?? 0) !== 1);
      nestedComments.splice(0, nestedComments.length, ...pinned, ...rest);
    }
    // 对根评论进行分页（limit 防御性下限：limit=0 时 Math.ceil 会得到 Infinity）
    const safeLimit = Math.max(1, limit);
    const rootTotal = nestedComments.length;
    const start = (page - 1) * safeLimit;
    const paginatedRoots = nestedComments.slice(start, start + safeLimit);
    // 点赞字段：分页切片**之后**才收集 id，一次聚合取计数 + 一次查询取本人已赞（禁止 N+1）；
    // 最热门排序已经拿过全量计数，直接复用同一份结果。
    if (likesEnabled === "true") {
      const ids = collectNestedCommentIds(paginatedRoots);
      const counts = allLikeCounts ?? (await CommentService.getLikeCounts(ids));
      const likedIds = await CommentService.getLikedCommentIds(ids, options.visitorHash ?? "");
      applyNestedLikeFields(paginatedRoots, counts, likedIds);
    }
    return {
      code: 200,
      message: "Comments fetched successfully",
      data: {
        comments: paginatedRoots,
        pagination: {
          page,
          limit,
          totalPage: Math.ceil(rootTotal / safeLimit) || 1,
        },
        ...meta,
      }
    }
  } else {
    // 扁平模式：整个列表按所选排序（oldest / newest / hottest），再按页截取
    // （limit 防御性下限，避免负数页码截到最后一条）
    // 最热门需要在排序前拿到**全量**点赞计数；点赞关闭时按全 0 处理（等价 newest）。
    const allLikeCounts =
      effectiveSortOrder === "hottest" && likesEnabled === "true"
        ? await CommentService.getLikeCounts(comments.map((comment) => comment.id))
        : null;
    let orderedComments = orderComments(comments, effectiveSortOrder, allLikeCounts);
    if (pinEnabled) {
      const pinned = orderedComments.filter((c) => (c.is_pinned ?? 0) === 1);
      const rest = orderedComments.filter((c) => (c.is_pinned ?? 0) !== 1);
      orderedComments = [...pinned, ...rest];
    }
    const safeLimit = Math.max(1, limit);
    const total = orderedComments.length;
    const start = (page - 1) * safeLimit;
    const pageComments = orderedComments.slice(start, start + safeLimit);
    // 点赞字段：只对当页评论 id 做一次聚合 + 一次本人已赞查询（禁止 N+1）；
    // 最热门排序已经拿过全量计数，直接复用同一份结果。
    let likeCounts = new Map<number, number>();
    let likedIds = new Set<number>();
    if (likesEnabled === "true") {
      const ids = pageComments.map((comment) => comment.id);
      likeCounts = allLikeCounts ?? (await CommentService.getLikeCounts(ids));
      likedIds = await CommentService.getLikedCommentIds(ids, options.visitorHash ?? "");
    }
    const plainComments = pageComments.map((comment) => ({
      id: comment.id,
      author: comment.author,
      url: comment.url || undefined,
      avatar: resolveAvatarUrl(avatarEnabled, avatarConfig, comment.email, comment.author),
      contentText: comment.content_text,
      contentHtml: comment.content_html,
      pubDate: comment.pub_date.toISOString(),
      parentId: comment.parent_id,
      isBlogger: isAdminEmail(comment.email, admins),
      isPinned: pinEnabled && (comment.is_pinned ?? 0) === 1,
      isFeatured: featuredEnabled && (comment.is_featured ?? 0) === 1,
      bloggerLiked: bloggerLikeEnabled && (comment.blogger_liked ?? 0) === 1,
      urlDormant: isDormant(comment),
      // 关闭点赞时**完全不下发**这两个字段（旧前端零影响）
      ...(likesEnabled === "true"
        ? { likeCount: likeCounts.get(comment.id) ?? 0, liked: likedIds.has(comment.id) }
        : {}),
    }));

    return {
      code: 200,
      message: "Comments fetched successfully",
      data: {
        comments: plainComments,
        pagination: {
          page,
          limit,
          totalPage: Math.ceil(total / safeLimit) || 1,
        },
        ...meta,
      }
    };
  }
};

// 辅助函数：构建嵌套评论结构
const buildNestedComments = async (
  comments: Comment[],
  admins: string[],
  isDormant: (comment: Comment) => boolean,
  avatarConfig: AvatarConfig,
  avatarEnabled: boolean,
  lifecycle: { pinEnabled: boolean; featuredEnabled: boolean; bloggerLikeEnabled: boolean }
): Promise<NestedComment[]> => {
  // 创建评论映射以便快速查找
  const commentMap = new Map<number, NestedComment>();
  const rootComments: NestedComment[] = [];

  // 初始化所有评论
  const initializedComments = await Promise.all(comments.map(async comment => {
    return {
      id: comment.id,
      author: comment.author,
      avatar: resolveAvatarUrl(avatarEnabled, avatarConfig, comment.email, comment.author),
      url: comment.url || undefined,
      contentText: comment.content_text,
      contentHtml: comment.content_html,
      pubDate: comment.pub_date.toISOString(),
      replies: [] as NestedComment[],
      isBlogger: isAdminEmail(comment.email, admins),
      isPinned: lifecycle.pinEnabled && (comment.is_pinned ?? 0) === 1,
      isFeatured: lifecycle.featuredEnabled && (comment.is_featured ?? 0) === 1,
      bloggerLiked: lifecycle.bloggerLikeEnabled && (comment.blogger_liked ?? 0) === 1,
      urlDormant: isDormant(comment),
    };
  }));
  
  initializedComments.forEach(comment => {
    commentMap.set(comment.id, comment);
  });
  
  // 构建父子关系
  comments.forEach(comment => {
    const commentNode = commentMap.get(comment.id)!;
    if (comment.parent_id === null) {
      // 顶级评论
      rootComments.push(commentNode);
    } else {
      // 子评论
      const parent = commentMap.get(comment.parent_id);
      if (parent) {
        parent.replies.push(commentNode);
      } else {
        // 父评论不在当前结果集中（被删除/待审核/孤儿数据）：按顶层评论展示，
        // 避免评论被静默吞掉（与 Go 端口径一致）。
        rootComments.push(commentNode);
      }
    }
  });
  
  return rootComments;
};

/*
* 将数据库获取的评论数据，按照指定的格式处理后返回给管理员面板
*/
const getResponseCommentAdmin = async (comments: Comment[] | null, page: number): Promise<CommentAdminResponse> => {
  if(comments === null) {
    return { 
      code: 200,
      message: "Comments fetched successfully",
      data: {
        comments: [], 
        pagination: { page: 1, limit: 20, totalPage: 0 } 
      }
    }
  };
  
  const limit = 10;
  const total = comments.length;
  const totalPages = Math.ceil(total / limit);
  
  // 计算当前页的评论数据
  const startIndex = (page - 1) * limit;
  const endIndex = Math.min(startIndex + limit, total);
  const pageComments = comments.slice(startIndex, endIndex);

  // 点赞数：**无论点赞开关是否开启**都下发（无点赞为 0）；
  // 对当页评论只做一次聚合查询，避免 N+1。
  const likeCounts = await CommentService.getLikeCounts(pageComments.map((comment) => comment.id));

  // 后台列表的头像**不受 avatar_enabled 影响**：开关只约束访客可见结果，管理面板用它识别评论者；
  // 关闭头像时也不该把同一段 340 字符的内联 SVG 塞进每一行。来源配置与公开列表同一套。
  const settings = await getAllSettings();
  const avatarConfig = resolveAvatarConfig(
    settings[AVATAR_SOURCE_KEY],
    settings[AVATAR_CUSTOM_URL_KEY]
  );
  
  // 构建管理员界面的评论数据
  const adminComments = await Promise.all(pageComments.map(async comment => ({
    id: comment.id,
    pubDate: comment.pub_date.toISOString(),
    postSlug: comment.post_slug,
    author: comment.author,
    email: comment.email,
    url: comment.url || undefined,
    avatar: buildAvatarUrl(avatarConfig, comment.email, comment.author),
    ipAddress: comment.ip_address || '',
    os: comment.os || '',
    browser: comment.browser || '',
    contentText: comment.content_text,
    contentHtml: comment.content_html,
    status: comment.status,
    // 管理端始终展示点赞数（与点赞总开关无关）
    likeCount: likeCounts.get(comment.id) ?? 0,
    isPinned: (comment.is_pinned ?? 0) === 1,
    isFeatured: (comment.is_featured ?? 0) === 1,
    bloggerLiked: (comment.blogger_liked ?? 0) === 1,
  })));

  return {
    code: 200,
    message: "Comments fetched successfully",
    data: {
      comments: adminComments,
      pagination: {
        page: page,
        limit: limit,
        totalPage: totalPages
      }
    }
  };
};

export { getResponseComment, getResponseCommentAdmin };

/** 只解析 SQL 分页所需的排序 / 点赞 / 置顶开关（与 getResponseComment 同一口径） */
export async function resolvePublicCommentQueryOptions(options: CommentListOptions = {}): Promise<{
  sortOrder: CommentSortOrder;
  pinEnabled: boolean;
  likesEnabled: boolean;
}> {
  const settings = await getAllSettings();
  const setting = (key: string): string | null => settings[key] ?? null;
  const likesEnabled = resolveCommentLikesEnabled(setting(COMMENT_LIKES_ENABLED_KEY)) === "true";
  const sortOptions = resolveCommentSortOptions(setting(COMMENT_SORT_OPTIONS_KEY), likesEnabled);
  const defaultSortOrder = resolveEffectiveCommentSortOrder(setting(COMMENT_SORT_ORDER_KEY), sortOptions);
  const sortOrder = parseCommentSortParam(options.sort) ?? defaultSortOrder;
  const pinEnabled = resolveCommentLifecycleSwitch(setting(COMMENT_PIN_ENABLED_KEY)) === "true";
  return { sortOrder, pinEnabled, likesEnabled };
}

/**
 * 公开评论列表的 SQL 分页入口：SQL 先取出当前页的根评论（嵌套）或评论（扁平）
 * 及其必要子孙/总数，再复用 getResponseComment 完成响应组装（排序、置顶、点赞、
 * 休眠链接与 meta 口径保持不变）。
 */
export async function getResponseCommentPage(
  postSlug: string,
  page: number,
  limit: number,
  nested: boolean,
  noticeBaseUrl: string = "",
  options: CommentListOptions = {}
): Promise<CommentsResponse | NestedCommentsResponse> {
  const safeLimit = Math.max(1, limit);
  const queryOptions = await resolvePublicCommentQueryOptions(options);
  const pageData = await CommentService.getPublicCommentsPage(postSlug, {
    nested,
    sort: queryOptions.sortOrder,
    pinEnabled: queryOptions.pinEnabled,
    likesEnabled: queryOptions.likesEnabled,
    page,
    limit: safeLimit,
  });
  const innerLimit = nested
    ? Math.max(1, pageData.roots.length)
    : Math.max(1, pageData.all.length);
  const response = await getResponseComment(
    pageData.all,
    1,
    innerLimit,
    nested,
    postSlug,
    noticeBaseUrl,
    options
  );
  const totalPage = Math.max(1, Math.ceil(pageData.total / safeLimit));
  (response.data as { pagination: { page: number; limit: number; totalPage: number } }).pagination = {
    page,
    limit,
    totalPage,
  };
  return response;
}
