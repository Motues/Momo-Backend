import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import {
  ADMIN_TOKEN_TTL_MINUTES_KEY,
  COMMENT_FEATURE_ERRORS,
  COMMENT_LIKES_ENABLED_KEY,
  COMMENT_LIKE_RATE_LIMIT,
  COMMENT_LIKE_RATE_LIMIT_KEY_PREFIX,
  COMMENT_LIKE_RATE_WINDOW_MS,
  COMMENT_SORT_ORDER_KEY,
  COMMENT_SORT_SWITCHABLE_KEY,
  DEFAULT_ADMIN_TOKEN_TTL_MINUTES,
  DEFAULT_ADMIN_TOKEN_TTL_MS,
  DEFAULT_COMMENT_LIKES_ENABLED,
  DEFAULT_COMMENT_SORT_ORDER,
  DEFAULT_COMMENT_SORT_SWITCHABLE,
  hashVisitor,
  normalizeCommentFeatureSetting,
  normalizeCommentSortOrder,
  normalizeCommentSwitch,
  parseCommentSortParam,
  resolveAdminTokenTtlMinutes,
  resolveCommentLikesEnabled,
  resolveCommentSortOrder,
  resolveCommentSortSwitchable,
  validateAdminTokenTtlMinutes,
  validateCommentFeatureSettings,
  validateCommentSortOrder,
  validateCommentSwitch,
} from "../src/utils/comment/commentFeatures";

/**
 * 评论区功能设置的纯函数口径（契约见 `doc/comment_features.md`）。
 * 错误文案必须与 Go / Worker 逐字一致，这里直接钉死完整字符串。
 */

describe("utils/commentFeatures — 常量与默认值", () => {
  it("键名逐字一致", () => {
    expect(ADMIN_TOKEN_TTL_MINUTES_KEY).toBe("admin_token_ttl_minutes");
    expect(COMMENT_LIKES_ENABLED_KEY).toBe("comment_likes_enabled");
    expect(COMMENT_SORT_ORDER_KEY).toBe("comment_sort_order");
    expect(COMMENT_SORT_SWITCHABLE_KEY).toBe("comment_sort_switchable");
  });

  it("默认值：点赞关闭 / 最早在前 / 允许切换 / 登录 60 分钟", () => {
    expect(DEFAULT_COMMENT_LIKES_ENABLED).toBe("false");
    expect(DEFAULT_COMMENT_SORT_ORDER).toBe("oldest");
    expect(DEFAULT_COMMENT_SORT_SWITCHABLE).toBe("true");
    expect(DEFAULT_ADMIN_TOKEN_TTL_MINUTES).toBe(60);
    expect(DEFAULT_ADMIN_TOKEN_TTL_MS).toBe(60 * 60 * 1000);
  });

  it("点赞限流参数：30 次 / 60 秒，key 前缀 comments:like", () => {
    expect(COMMENT_LIKE_RATE_LIMIT).toBe(30);
    expect(COMMENT_LIKE_RATE_WINDOW_MS).toBe(60 * 1000);
    expect(COMMENT_LIKE_RATE_LIMIT_KEY_PREFIX).toBe("comments:like");
  });
});

describe("utils/commentFeatures — 写入校验（错误文案逐字一致）", () => {
  it("开关：只允许 \"\" / true / false（归一化后）", () => {
    for (const value of ["", "true", "false", " TRUE ", "False", " \n true \t", undefined, null]) {
      expect(validateCommentSwitch(value, COMMENT_LIKES_ENABLED_KEY), JSON.stringify(value)).toBeNull();
    }
    for (const value of ["yes", "1", "0", "on", "off"]) {
      expect(validateCommentSwitch(value, COMMENT_LIKES_ENABLED_KEY)).toBe(
        COMMENT_FEATURE_ERRORS.likesEnabled
      );
    }
    expect(
      validateCommentSwitch("yes", COMMENT_SORT_SWITCHABLE_KEY)
    ).toBe(COMMENT_FEATURE_ERRORS.sortSwitchable);
  });

  it("排序：只允许 \"\" / oldest / newest", () => {
    for (const value of ["", "oldest", "newest", " OLDEST ", "Newest", undefined]) {
      expect(validateCommentSortOrder(value), JSON.stringify(value)).toBeNull();
    }
    for (const value of ["new", "old", "asc", "0"]) {
      expect(validateCommentSortOrder(value)).toBe(
        "comment_sort_order 只能是 oldest 或 newest"
      );
    }
  });

  it("登录有效期：1–43200 的十进制整数", () => {
    for (const value of ["1", "60", "060", " 43200 ", "43200", undefined, null]) {
      expect(validateAdminTokenTtlMinutes(value), JSON.stringify(value)).toBeNull();
    }
    for (const value of ["", "0", "-1", "43201", "1.5", "abc", "60m", "  "]) {
      expect(validateAdminTokenTtlMinutes(value), JSON.stringify(value)).toBe(
        "admin_token_ttl_minutes 必须是 1-43200 之间的整数"
      );
    }
  });

  it("validateCommentFeatureSettings 返回首个错误，全部合法返回 null", () => {
    expect(validateCommentFeatureSettings({})).toBeNull();
    expect(
      validateCommentFeatureSettings({
        comment_likes_enabled: "true",
        comment_sort_order: "newest",
        comment_sort_switchable: "false",
        admin_token_ttl_minutes: "30",
      })
    ).toBeNull();
    expect(
      validateCommentFeatureSettings({
        comment_likes_enabled: "true",
        comment_sort_order: "bad",
        admin_token_ttl_minutes: "0",
      })
    ).toBe("comment_sort_order 只能是 oldest 或 newest");
    expect(
      validateCommentFeatureSettings({ admin_token_ttl_minutes: "0" })
    ).toBe("admin_token_ttl_minutes 必须是 1-43200 之间的整数");
    // 不在本模块负责范围内的键不参与校验
    expect(validateCommentFeatureSettings({ site_name: "x" })).toBeNull();
  });
});

describe("utils/commentFeatures — 读取归一化（宽容）", () => {
  it("点赞开关 fail-closed：只有 true 为开", () => {
    for (const value of ["true", " TRUE ", "True"]) {
      expect(resolveCommentLikesEnabled(value)).toBe("true");
    }
    for (const value of ["false", "", "yes", "1", undefined, null]) {
      expect(resolveCommentLikesEnabled(value)).toBe("false");
    }
  });

  it("排序开关 fail-open：只有 false 为关", () => {
    for (const value of ["false", " FALSE ", "False"]) {
      expect(resolveCommentSortSwitchable(value)).toBe("false");
    }
    for (const value of ["true", "", "no", undefined, null]) {
      expect(resolveCommentSortSwitchable(value)).toBe("true");
    }
  });

  it("默认排序：未知值回落 oldest", () => {
    expect(resolveCommentSortOrder("oldest")).toBe("oldest");
    expect(resolveCommentSortOrder(" NEWEST ")).toBe("newest");
    for (const value of ["", "new", "abc", undefined, null]) {
      expect(resolveCommentSortOrder(value)).toBe("oldest");
    }
  });

  it("登录有效期：脏值回落 60、越界夹取 1–43200", () => {
    expect(resolveAdminTokenTtlMinutes(undefined)).toBe(60);
    expect(resolveAdminTokenTtlMinutes("")).toBe(60);
    expect(resolveAdminTokenTtlMinutes("abc")).toBe(60);
    expect(resolveAdminTokenTtlMinutes("1.5")).toBe(60);
    expect(resolveAdminTokenTtlMinutes("060")).toBe(60);
    expect(resolveAdminTokenTtlMinutes("1")).toBe(1);
    expect(resolveAdminTokenTtlMinutes("43200")).toBe(43200);
    expect(resolveAdminTokenTtlMinutes("0")).toBe(1);
    expect(resolveAdminTokenTtlMinutes("-5")).toBe(1);
    expect(resolveAdminTokenTtlMinutes("999999")).toBe(43200);
    // 超出安全整数范围的大数同样按「超上限」夹取（与 Go / Worker 对齐）
    expect(resolveAdminTokenTtlMinutes("9".repeat(30))).toBe(43200);
  });

  it("请求 sort 参数：非法/缺省返回 null（由调用方回落设置默认值）", () => {
    expect(parseCommentSortParam("oldest")).toBe("oldest");
    expect(parseCommentSortParam(" NEWEST ")).toBe("newest");
    for (const value of ["", "new", "random", undefined]) {
      expect(parseCommentSortParam(value)).toBeNull();
    }
  });
});

describe("utils/commentFeatures — 写入归一化", () => {
  it("开关与排序存 trim+lower，TTL 存 String(Number(...))", () => {
    expect(normalizeCommentSwitch(" TRUE ")).toBe("true");
    expect(normalizeCommentSortOrder(" NEWEST ")).toBe("newest");
    expect(normalizeCommentFeatureSetting(COMMENT_LIKES_ENABLED_KEY, " FALSE ")).toBe("false");
    expect(normalizeCommentFeatureSetting(COMMENT_SORT_SWITCHABLE_KEY, " TRUE ")).toBe("true");
    expect(normalizeCommentFeatureSetting(COMMENT_SORT_ORDER_KEY, " Newest ")).toBe("newest");
    expect(normalizeCommentFeatureSetting(ADMIN_TOKEN_TTL_MINUTES_KEY, " 060 ")).toBe("60");
    // 不属于本模块的键返回 null（调用方继续走通用写入逻辑）
    expect(normalizeCommentFeatureSetting("site_name", "x")).toBeNull();
  });
});

describe("utils/commentFeatures — hashVisitor", () => {
  it("visitor_hash = sha256_hex(原始 IP 字符串)", () => {
    const ip = "203.0.113.7";
    expect(hashVisitor(ip)).toBe(crypto.createHash("sha256").update(ip).digest("hex"));
    expect(hashVisitor(ip)).toHaveLength(64);
    expect(hashVisitor(ip)).not.toBe(hashVisitor("203.0.113.8"));
    // 不做 trim / 归一化：调用方传入的就是 getClientIP 的原始值
    expect(hashVisitor(" 203.0.113.7 ")).not.toBe(hashVisitor(ip));
    expect(hashVisitor(undefined)).toBe(crypto.createHash("sha256").update("").digest("hex"));
  });
});
