import { Context } from 'hono'
import { Bindings } from '../../bindings'
import {
  AVATAR_CUSTOM_URL_KEY,
  AVATAR_ENABLED_KEY,
  AVATAR_SOURCE_KEY,
  isAvatarEnabled,
  resolveAvatarConfig,
  resolveAvatarUrl,
} from '../../utils/comment/avatar'
import { getAllSettings } from '../../utils/settings/settings'
import { getPublicVerifyConfig } from '../../utils/verify/verify'
import {
  resolveEmojiSettings,
  EMOJI_CDN_URLS_KEY,
  EMOJI_CDN_URL_KEY,
  EMOJI_ENABLED_KEY,
} from '../../utils/settings/emoji'
import { getAdminConfig, adminEmailHashes, isAdminMember, sha256Hex } from '../../utils/settings/adminEmails'
import { resolveLinkSecurityConfig, getLastCommentTimes, getActiveTrustsByEmail, isUrlDormant } from '../../utils/comment/linkSecurity'
import { DormantNoticeCandidate, sweepDormantNotices } from '../../utils/mail/dormantNotice'
import { resolveWaitUntil } from '../../utils/verify/verifyRecord'
import { resolveBaseUrl } from './postComment'
import { toIsoString } from '../../utils/core/time'
import { allowRequest } from '../../utils/security/rateLimit'
import {
  COMMENT_LIST_RATE_LIMIT_KEY,
  COMMENT_LIST_RATE_WINDOW_SECONDS_KEY,
  resolveCommentListRateLimit,
  resolveCommentListRateWindowSeconds,
} from '../../utils/security/rateLimitConfig'
import {
  CommentSortOrder,
  COMMENT_PIN_ENABLED_KEY,
  COMMENT_FEATURED_ENABLED_KEY,
  BLOGGER_LIKE_ENABLED_KEY,
  normalizeCommentSwitch,
  parseCommentSortParam,
  resolveCommentFeatureConfig,
} from '../../utils/comment/commentFeatures'
import {
  getCommentLikeCounts,
  getLikedCommentIds,
  hashVisitorIp,
} from '../../utils/comment/commentLike'
import { getPublicCommentsPage } from '../../utils/comment/publicCommentsPage'
import { isPostClosed } from '../../utils/comment/commentClose'

export const getComments = async (c: Context<{ Bindings: Bindings }>) => {
    const post_slug = c.req.query('post_slug')
  // 分页参数 clamp：page 1–100000，limit 1–50（默认 20；非法/非正数回落默认值，与 Node/Go 一致）
  const rawPage = parseInt(c.req.query('page') || '1', 10)
  const rawLimit = parseInt(c.req.query('limit') || '20', 10)
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(100000, rawPage) : 1
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(50, rawLimit) : 20
  const nested = c.req.query('nested') !== 'false'

  if (!post_slug) return c.json({ code: 400, message: "post_slug is required" }, 400)

  const ip = c.req.header('cf-connecting-ip') || '127.0.0.1'

  // 设置快照：原本逐键查询约 21 次（D1 每次都是一次往返），改成一次 SELECT 后在内存解析。
  // 缺键与读库失败保持原来的 fail-open 语义（按 null/默认值处理）。
  const settings = await getAllSettings(c.env)
  const setting = (key: string): string | null => settings[key] ?? null
  // 公开评论列表限流（设置项可调；0 次表示关闭）
  const rateLimit = resolveCommentListRateLimit(setting(COMMENT_LIST_RATE_LIMIT_KEY))
  const rateWindowMs = resolveCommentListRateWindowSeconds(setting(COMMENT_LIST_RATE_WINDOW_SECONDS_KEY)) * 1000
  if (rateLimit > 0 && !allowRequest(`comments:get:${ip}`, rateLimit, rateWindowMs)) {
    return c.json({ code: 429, message: "Too many requests. Please slow down." }, 429)
  }

  // 管理员列表（宽容解析：admin_emails 为空时回落旧键 admin_email；notify_email 命中不了则回落第一个）
  const adminConfig = await getAdminConfig(c.env, settings)
  const badgeEnabled = setting("blogger_badge_enabled") || "false"
  const badgeText = setting("blogger_badge_text") || ""
  const placeholderName = setting("placeholder_name") || ""
  const placeholderEmail = setting("placeholder_email") || ""
  const placeholderContent = setting("placeholder_content") || ""
  const placeholderUrl = setting("placeholder_url") || ""
  const adminCommentKey = setting("admin_comment_key") || ""
  const adminCommentKeyEnabled = setting("admin_comment_key_enabled") || "false"
  // 邮箱哈希仅供前端判断「是否需要显示管理员密钥输入框」。
  // 只有在博主密钥功能开启时才下发，避免被用于离线枚举管理员邮箱（口径见 doc/admin_emails.md 第 5 节）。
  const keyEnabled = adminCommentKeyEnabled === "true"
  // 旧字段：通知邮箱（notify_email）的哈希，兼容只认单个哈希的旧前端
  const adminEmailHash = keyEnabled && adminConfig.notify
    ? await sha256Hex(adminConfig.notify)
    : ""
  // 新字段：每个归一化管理员邮箱的哈希数组（同样只在密钥功能开启时下发）
  const adminEmailHashList = keyEnabled ? await adminEmailHashes(adminConfig.admins) : []
  // 无感验证公开配置（开关 + 按文章派生的蜜罐字段名）：保留内部读取，
  // 关闭时只有 1 次查询，且 getSecret 在缺密钥时需要落库，不适合走快照。
  const verifyConfig = await getPublicVerifyConfig(c.env, post_slug)
  // 表情设置（契约 v3）：开关 + OwO 格式的来源地址**数组**，前端据此显示按钮并直接拉取 owo.json。
  // 数组为空回落旧键、旧键也为空回落默认源；开关只有显式 "false" 才关闭，关闭时地址照常下发。
  const emoji = resolveEmojiSettings(
    setting(EMOJI_CDN_URLS_KEY),
    setting(EMOJI_CDN_URL_KEY),
    setting(EMOJI_ENABLED_KEY)
  )
  // 头像来源：整页评论复用一份解析后的配置（口径见 doc/avatar.md）
  const avatarConfig = resolveAvatarConfig(
    setting(AVATAR_SOURCE_KEY),
    setting(AVATAR_CUSTOM_URL_KEY)
  )
  // 头像开关：关闭时整页统一下发内置默认头像（不修改已保存的来源配置）
  const avatarEnabled = isAvatarEnabled(setting(AVATAR_ENABLED_KEY))
  // 链接安全（休眠链接）：fail-closed；功能关闭时一律 urlDormant = false 且不做任何查询
  const linkSecurity = await resolveLinkSecurityConfig(c.env, settings)

  // 评论功能设置（点赞开关 / 默认排序 / 是否允许访客切换排序，见 utils/comment/commentFeatures.ts）
  // meta 里的 comment_sort_order 是**设置默认值**，不是本次请求的 sort 参数。
  const commentFeatures = resolveCommentFeatureConfig(settings)
  // sort 参数：只认 oldest / newest / hottest（trim + 小写，与 Node/Go 一致）；
  // 缺省或非法值静默回落到生效默认排序（comment_sort_options 只控前台展示，不限制这里）
  const requestedSort = parseCommentSortParam(c.req.query('sort'))
  const sortOrder: CommentSortOrder = requestedSort ?? commentFeatures.sortOrder
  const pinEnabled = normalizeCommentSwitch(settings[COMMENT_PIN_ENABLED_KEY]) === 'true'
  const featuredEnabled = normalizeCommentSwitch(settings[COMMENT_FEATURED_ENABLED_KEY]) === 'true'
  const bloggerLikeEnabled = normalizeCommentSwitch(settings[BLOGGER_LIKE_ENABLED_KEY]) === 'true'

  try {
    // 1. SQL 分页查询审核通过的评论：只取当前页根评论/评论及其子孙回复
    // 注意：email 仅用于在服务端计算头像、博主标识与休眠判定，绝不进入响应体。
    // 排序：当前页数据按 `pub_date ASC, id ASC` 返回，再按所选规则在页内重排
    // （根评论 oldest/newest、回复恒 ASC、flat 整表）；分页总数来自 SQL 的 total。
    const pageData = await getPublicCommentsPage(c.env, post_slug, {
      nested,
      sort: sortOrder,
      pinEnabled,
      likesEnabled: commentFeatures.likesEnabled,
      page,
      limit,
    })
    const results = pageData.rows
    const sliceLimit = Math.max(1, nested ? pageData.rootCount : pageData.rows.length)

    // 2. 休眠链接：对本页涉及「有个人网址」的邮箱集合做**一次**分组查询拿最后评论时间
    //    （跨文章统计，status NOT IN ('rejected','deleted')；功能关闭时完全跳过），
    //    同时一次取回这些邮箱名下未过期的人工确认（TrustedLink，避免 N+1）
    const lastCommentTimes = new Map<string, number>()
    const activeTrusts = new Map<string, Map<string, { expiresAt: string; source: string }>>()
    const now = Date.now()
    if (linkSecurity.securityEnabled) {
      const emailsWithUrl = (results || [])
        .filter((row: any) => typeof row.url === 'string' && row.url.trim() !== '')
        .map((row: any) => String(row.email ?? ''))
        .filter((email: string) => email.trim() !== '')
      if (emailsWithUrl.length > 0) {
        const [grouped, trusts] = await Promise.all([
          getLastCommentTimes(c.env, emailsWithUrl),
          getActiveTrustsByEmail(c.env, emailsWithUrl, now),
        ])
        for (const [email, last] of grouped) lastCommentTimes.set(email, last)
        for (const [email, byUrl] of trusts) activeTrusts.set(email, byUrl)
      }
    }

    // 3. 批量处理头像并格式化，同时标记博主（显式挑字段，防止 email 等隐私字段回归）
    //    顺带收集本页被判为休眠的评论，供第 4 步的惰性提醒检测使用（email 不进入响应体）
    const dormantCandidates: DormantNoticeCandidate[] = []
    // 头像按邮箱记忆化：同一邮箱在同一页里重复出现（楼中楼很常见）时复用同一次 WebCrypto MD5。
    // 模板含 {author} 时昵称也参与生成，key 必须带上昵称，否则会错用别人的头像。
    const avatarCache = new Map<string, Promise<string>>()
    const avatarOf = (email: string, author: string): Promise<string> => {
      if (!avatarEnabled) {
        return Promise.resolve(resolveAvatarUrl(false, avatarConfig, email, author))
      }
      const key = avatarConfig.template.includes('{author}')
        ? `${email.trim().toLowerCase()}\u0000${author.trim()}`
        : email.trim().toLowerCase()
      let job = avatarCache.get(key)
      if (!job) {
        job = resolveAvatarUrl(true, avatarConfig, email, author).catch(() => '')
        avatarCache.set(key, job)
      }
      return job
    }
    const allComments = await Promise.all((results || []).map(async (row: any) => {
      const hasUrl = typeof row.url === 'string' && row.url.trim() !== ''
      const emailKey = String(row.email ?? '').trim().toLowerCase()
      // 人工确认按「归一化邮箱 + 逐字相等的 url」匹配（写入端已过 sanitizeUrl，这里是同一个值）
      const commentUrl = hasUrl ? String(row.url).trim() : ''
      const trusted = commentUrl !== '' && (activeTrusts.get(emailKey)?.get(commentUrl) ?? null) !== null
      const isBlogger = isAdminMember(adminConfig.admins, row.email)
      const avatar = await avatarOf(String(row.email ?? ''), String(row.author ?? ''))
      // 休眠链接：功能关闭、无网址、最后评论时间未知（fail-open）时恒为 false；
      // 有效人工确认（TrustedLink）直接豁免休眠
      const lastCommentAt = hasUrl ? lastCommentTimes.get(emailKey) ?? null : null
      const urlDormant = isUrlDormant({
        enabled: linkSecurity.securityEnabled ? 'true' : 'false',
        hasUrl,
        dormantDays: linkSecurity.dormantDays,
        lastCommentAt,
        trusted,
        now,
      })
      if (urlDormant && commentUrl !== '' && lastCommentAt !== null) {
        dormantCandidates.push({
          email: emailKey,
          url: commentUrl,
          author: String(row.author ?? ''),
          lastCommentAt,
        })
      }
      return {
        id: row.id,
        author: row.author,
        url: row.url || undefined,
        contentText: row.contentText,
        contentHtml: row.contentHtml,
        // pub_date 在库里是毫秒整数，响应契约统一为 ISO 字符串（与 Node/Go 一致）
        pubDate: toIsoString(row.pubDate),
        parentId: row.parentId,
        avatar,
        replies: [] as any[],
        isBlogger,
        isPinned: pinEnabled && Number(row.isPinned) === 1,
        isFeatured: featuredEnabled && Number(row.isFeatured) === 1,
        bloggerLiked: bloggerLikeEnabled && Number(row.bloggerLiked) === 1,
        urlDormant
      }
    }))

    // 3.4 最热门排序：排序发生在分页之前，需要**全量**评论的点赞计数（一次批量聚合查询）。
    //     点赞关闭时 hottest 没有计数可用，按全 0 处理（等价于 newest）。
    //     同一份计数在下面的 attachLikes 里复用，避免对当页再查一次。
    let allLikeCounts: Map<number, number> | null = null
    if (sortOrder === 'hottest' && commentFeatures.likesEnabled) {
      allLikeCounts = await getCommentLikeCounts(
        c.env,
        allComments.map((comment: any) => Number(comment.id))
      )
    }
    /** 最热门比较器：点赞数 DESC → pubDate DESC → id DESC（同赞新在前） */
    const compareHot = (a: any, b: any): number => {
      const ca = allLikeCounts?.get(a.id) ?? 0
      const cb = allLikeCounts?.get(b.id) ?? 0
      if (ca !== cb) return cb - ca
      const at = Date.parse(a.pubDate)
      const bt = Date.parse(b.pubDate)
      if (at !== bt) return bt - at
      return b.id - a.id
    }

    // 3.5 休眠提醒的惰性检测（任务规范 §8.1，本仓库三端都没有定时任务）：
    //     只在功能开启时执行；同一 (email, url) 只处理一次；「发提醒邮件 → 成功才落记录」
    //     全部异步（waitUntil），任何异常都不影响评论列表响应。
    if (linkSecurity.securityEnabled && dormantCandidates.length > 0) {
      try {
        await sweepDormantNotices(
          c.env,
          dormantCandidates,
          { baseUrl: await resolveBaseUrl(c), dormantDays: linkSecurity.dormantDays },
          resolveWaitUntil(c)
        )
      } catch (error) {
        console.error('[dormant] 惰性检测调用失败（已忽略）:', error)
      }
    }

    // 4. 排序 + 分页 + 点赞字段
    //
    // 排序口径（三端完全一致）：
    //  - 根评论：oldest → pub_date ASC, id ASC；newest → pub_date DESC, id DESC；
    //  - 回复（nested）：**永远** pub_date ASC, id ASC（对话顺序），逐层递归，不受根排序影响；
    //  - 扁平模式（nested=false）：整个列表按所选排序；
    //  - 分页作用于**已排序**结果的根评论（nested）/ 整表（flat）。
    // SQL 已按 `pub_date ASC, id ASC` 取出，故 newest 只需反转根列表 / 整表（反转即 DESC, id DESC）。
    //
    // 点赞字段（仅 comment_likes_enabled = "true" 时下发）：
    // 对本次响应实际返回的评论 id 集合做**一次聚合** + **一次本人已赞**查询（禁止 N+1）；
    // nested 模式在分页切片之后收集 id（连同其全部子孙回复）。
    const idsOfPage: number[] = []
    const collectIds = (nodes: any[]): void => {
      for (const node of nodes) {
        idsOfPage.push(node.id)
        if (node.replies.length > 0) collectIds(node.replies)
      }
    }
    const attachLikes = async (nodes: any[]): Promise<void> => {
      if (!commentFeatures.likesEnabled) return
      collectIds(nodes)
      if (idsOfPage.length === 0) return
      const visitorHash = await hashVisitorIp(ip)
      const [counts, likedIds] = await Promise.all([
        allLikeCounts ?? getCommentLikeCounts(c.env, idsOfPage),
        getLikedCommentIds(c.env, idsOfPage, visitorHash),
      ])
      const decorate = (items: any[]): void => {
        for (const item of items) {
          item.likeCount = counts.get(item.id) ?? 0
          item.liked = likedIds.has(item.id)
          if (item.replies.length > 0) decorate(item.replies)
        }
      }
      decorate(nodes)
    }

    // 两种模式共用的下发字段
    const commentsClosed = await isPostClosed(c.env, post_slug)
    const sharedData = {
      blogger_badge_enabled: badgeEnabled,
      blogger_badge_text: badgeText,
      placeholder_name: placeholderName,
      placeholder_email: placeholderEmail,
      placeholder_content: placeholderContent,
      placeholder_url: placeholderUrl,
      admin_comment_key_configured: adminCommentKey && adminCommentKeyEnabled === "true" ? "true" : "false",
      admin_email_hash: adminEmailHash,
      admin_email_hashes: adminEmailHashList,
      verify_enabled: verifyConfig.verify_enabled,
      verify_honeypot: verifyConfig.verify_honeypot,
      verify_version: verifyConfig.verify_version,
      emoji_enabled: emoji.enabled,
      emoji_cdn_urls: emoji.urls,
      emoji_cdn_url: emoji.url,
      // 评论功能 meta（始终存在）：排序是生效默认值，不是本次请求的 sort；
      // comment_sort_options 是前台显示的排序方式（点赞关闭时不包含 hottest）
      comment_likes_enabled: commentFeatures.likesEnabled ? 'true' : 'false',
      comment_sort_order: commentFeatures.sortOrder,
      comment_sort_switchable: commentFeatures.sortSwitchable ? 'true' : 'false',
      comment_sort_options: commentFeatures.sortOptions,
      comments_closed: commentsClosed,
    }

    if (nested) {
      const commentMap = new Map()
      const rootComments: any[] = []

      allComments.forEach(comment => commentMap.set(comment.id, comment))
      // 升序遍历 allComments 追加回复 → 每个 replies 数组天然 ASC（递归逐层同理）
      allComments.forEach(comment => {
        if (comment.parentId && commentMap.has(comment.parentId)) {
          commentMap.get(comment.parentId).replies.push(comment)
        } else {
          // parentId 为空或父评论不在当前结果集中（被删除/待审核/孤儿数据）都按顶层展示
          rootComments.push(comment)
        }
      })

      // 根评论排序：oldest 保持升序；newest 反转升序根列表（只反转根，回复保持 ASC）；
      // hottest 按全量点赞计数重排根评论（回复顺序同样保持 ASC）
      if (sortOrder === 'newest') rootComments.reverse()
      else if (sortOrder === 'hottest') rootComments.sort(compareHot)
      if (pinEnabled) {
        const pinned = rootComments.filter((c: any) => c.isPinned)
        const rest = rootComments.filter((c: any) => !c.isPinned)
        rootComments.splice(0, rootComments.length, ...pinned, ...rest)
      }

      // 对根评论进行分页
      const paginatedData = rootComments.slice(0, sliceLimit)
      await attachLikes(paginatedData)
      // 嵌套模式用 replies 表达父子关系，不下发 parentId（与 Node / Go 一致）
      stripParentIdDeep(paginatedData)
      return c.json({
        code: 200,
        message: 'Comments fetched successfully',
        data: {
          comments: paginatedData,
          pagination: {
            page,
            limit,
            totalPage: Math.max(1, Math.ceil(pageData.total / limit)),
          },
          ...sharedData,
        }
      })
    } else {
      // 扁平模式：整表按所选排序后分页（allComments 已是 ASC；newest 反转，hottest 按计数重排）
      let orderedData =
        sortOrder === 'newest'
          ? allComments.slice().reverse()
          : sortOrder === 'hottest'
            ? allComments.slice().sort(compareHot)
            : allComments
      if (pinEnabled) {
        const pinned = orderedData.filter((c: any) => c.isPinned)
        const rest = orderedData.filter((c: any) => !c.isPinned)
        orderedData = [...pinned, ...rest]
      }
      const paginatedData = orderedData.slice(0, sliceLimit)
      await attachLikes(paginatedData)
      // 扁平模式不下发 replies（与 Node / Go 一致）
      const flatComments = paginatedData.map(({ replies, ...rest }: any) => rest)
      return c.json({
        code: 200,
        message: 'Comments fetched successfully',
        data: {
          comments: flatComments,
          pagination: {
            page,
            limit,
            totalPage: Math.max(1, Math.ceil(pageData.total / limit)),
          },
          ...sharedData,
        }
      })
    }
  } catch (e: any) {
    console.error('getComments error:', e)
    return c.json({ code: 500, message: 'Internal server error' }, 500)
  }
}

function stripParentIdDeep(nodes: any[]): void {
  for (const node of nodes) {
    delete node.parentId
    if (Array.isArray(node.replies) && node.replies.length > 0) stripParentIdDeep(node.replies)
  }
}
