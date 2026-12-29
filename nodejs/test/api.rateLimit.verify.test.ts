import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../src/orm/client";
import { getSetting, setSetting } from "../src/utils/settings/settings";
import { api, clearSettings, json, loginToken, resetTables, useTrustProxy } from "./helpers";

const KEYS = [
  "comment_verify_enabled",
  "comment_verify_secret",
  "verify_challenge_rate_limit",
  "verify_challenge_rate_window_seconds",
  "verify_solution_rate_limit",
  "verify_solution_rate_window_seconds",
];

let ipSeq = 0;
function uniqueIp(prefix = "198.51.100"): string {
  ipSeq += 1;
  return `${prefix}.${(ipSeq % 250) + 1}`;
}

function verifyRecordCount(): number {
  const row = db.get(sql`SELECT COUNT(*) AS n FROM "VerifyRecord"`) as { n: number };
  return Number(row.n);
}

beforeAll(() => {
  useTrustProxy();
});

beforeEach(async () => {
  resetTables();
  await setSetting("comment_verify_enabled", "true");
  await setSetting("comment_verify_secret", "feedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedfacefeedface");
});

afterEach(() => {
  clearSettings(KEYS);
});

describe("验证接口限流设置与 429 契约", () => {
  it("验证挑战限流：超过上限返回 429，且不再写 VerifyRecord", async () => {
    await setSetting("verify_challenge_rate_limit", "2");
    await setSetting("verify_challenge_rate_window_seconds", "60");
    const ip = uniqueIp("203.0.113");
    const body = { post_slug: "/posts/rate" };

    const first = await api("/api/verify/challenge", { method: "POST", ip, body });
    expect(first.status).toBe(200);
    const second = await api("/api/verify/challenge", { method: "POST", ip, body });
    expect(second.status).toBe(200);
    const before = verifyRecordCount();

    const third = await api("/api/verify/challenge", { method: "POST", ip, body });
    expect(third.status).toBe(429);
    expect(await json(third)).toEqual({ code: 429, message: "Too many requests. Please slow down." });
    expect(verifyRecordCount()).toBe(before);
  });

  it("验证答案限流：超过上限返回 429", async () => {
    await setSetting("verify_solution_rate_limit", "1");
    await setSetting("verify_solution_rate_window_seconds", "60");
    const ip = uniqueIp("203.0.114");

    const first = await api("/api/verify/solution", { method: "POST", ip, body: {} });
    expect(first.status).not.toBe(429);
    const second = await api("/api/verify/solution", { method: "POST", ip, body: {} });
    expect(second.status).toBe(429);
    expect(await json(second)).toEqual({ code: 429, message: "Too many requests. Please slow down." });
  });

  it("限流设为 0 时关闭", async () => {
    await setSetting("verify_challenge_rate_limit", "0");
    const ip = uniqueIp("203.0.115");
    for (let i = 0; i < 4; i++) {
      const res = await api("/api/verify/challenge", { method: "POST", ip, body: { post_slug: "/p" } });
      expect(res.status).toBe(200);
    }
  });

  it("设置写入校验与归一化（0–100000 / 1–86400）", async () => {
    const token = await loginToken();
    const invalid = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { verify_challenge_rate_limit: "abc" },
    });
    expect(invalid.status).toBe(400);
    expect(await json(invalid)).toEqual({
      code: 400,
      message: "verify_challenge_rate_limit 必须是 0-100000 之间的整数",
    });

    const windowInvalid = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { verify_solution_rate_window_seconds: "0" },
    });
    expect(windowInvalid.status).toBe(400);
    expect(await json(windowInvalid)).toEqual({
      code: 400,
      message: "verify_solution_rate_window_seconds 必须是 1-86400 之间的整数",
    });

    const ok = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { verify_challenge_rate_limit: " 060 " },
    });
    expect(ok.status).toBe(200);
    expect(await getSetting("verify_challenge_rate_limit")).toBe("60");
  });

  it("邮箱验证 / 链接确认 / 休眠提醒共享每 IP 30 次/分钟令牌限流桶", async () => {
    const ip = uniqueIp("203.0.116");
    for (let i = 0; i < 30; i++) {
      const res = await api("/api/verify-email/verify", { ip });
      expect(res.status).toBe(200);
    }
    const limited = await api("/api/verify-email/verify", { ip });
    expect(limited.status).toBe(429);
    expect(await json(limited)).toEqual({ code: 429, message: "Too many requests. Please slow down." });

    const sameBucket = await api("/api/link-sync/confirm", { ip });
    expect(sameBucket.status).toBe(429);
    const otherIp = await api("/api/verify-email/verify", { ip: uniqueIp("203.0.117") });
    expect(otherIp.status).toBe(200);
  });
});
