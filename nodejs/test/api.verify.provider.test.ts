import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../src/orm/client";
import { getSetting, setSetting } from "../src/utils/settings/settings";
import { setVerifyProviderFetchForTest } from "../src/utils/verify/provider";
import { api, json, loginToken, useTrustProxy, resetTables, clearSettings } from "./helpers";

let ipSequence = 0;
function uniqueIp(): string {
  ipSequence += 1;
  return `198.21.${Math.floor(ipSequence / 250)}.${(ipSequence % 250) + 1}`;
}

const RESET_KEYS = [
  "comment_verify_enabled",
  "comment_verify_provider",
  "comment_verify_turnstile_site_key",
  "comment_verify_turnstile_secret_key",
  "comment_verify_hcaptcha_site_key",
  "comment_verify_hcaptcha_secret_key",
  "comment_verify_cap_instance_url",
  "comment_verify_cap_site_key",
  "comment_verify_cap_secret_key",
  "comment_verify_cap_widget_url",
  "comment_verify_log_challenge",
  "email_password",
  "admin_comment_key",
];

const SITE_KEY = "0x4AAAAAAA_test_site";
const SECRET_KEY = "turnstile-test-secret";
const HC_SITE_KEY = "10000000-ffff-ffff-ffff-000000000001";
const HC_SECRET_KEY = "hcaptcha-test-secret";
const CAP_INSTANCE_URL = "https://cap.example.com";
const CAP_SITE_KEY = "cap-site-key";
const CAP_SECRET_KEY = "cap-test-secret";

function mockProviderFetch(payload: any, status = 200): { calls: any[] } {
  const calls: any[] = [];
  setVerifyProviderFetchForTest(async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  return { calls };
}

function recordsOf(challengeId: string): any[] {
  return db.all(
    sql`SELECT * FROM "VerifyRecord" WHERE "challenge_id" = ${challengeId} ORDER BY "id" ASC`
  ) as any[];
}

async function enableProvider(provider: "turnstile" | "hcaptcha" | "cap") {
  await setSetting("comment_verify_enabled", "true");
  await setSetting("comment_verify_provider", provider);
  if (provider === "turnstile") {
    await setSetting("comment_verify_turnstile_site_key", SITE_KEY);
    await setSetting("comment_verify_turnstile_secret_key", SECRET_KEY);
  } else if (provider === "hcaptcha") {
    await setSetting("comment_verify_hcaptcha_site_key", HC_SITE_KEY);
    await setSetting("comment_verify_hcaptcha_secret_key", HC_SECRET_KEY);
  } else {
    await setSetting("comment_verify_cap_instance_url", CAP_INSTANCE_URL);
    await setSetting("comment_verify_cap_site_key", CAP_SITE_KEY);
    await setSetting("comment_verify_cap_secret_key", CAP_SECRET_KEY);
  }
}

async function challenge(provider: "turnstile" | "hcaptcha" | "cap", ip: string, slug = "/posts/provider") {
  await enableProvider(provider);
  const res = await api("/api/verify/challenge", {
    method: "POST",
    ip,
    headers: { origin: "https://blog.example.com" },
    body: { post_slug: slug, post_url: "https://blog.example.com/posts/provider" },
  });
  expect(res.status).toBe(200);
  return (await json(res)).data;
}

beforeEach(() => {
  useTrustProxy();
  resetTables();
});

afterEach(() => {
  setVerifyProviderFetchForTest(null);
  clearSettings(RESET_KEYS);
});

describe("第三方人机验证 — challenge", () => {
  it("pow 模式仍返回原有字段并带 provider=pow", async () => {
    await setSetting("comment_verify_enabled", "true");
    const res = await api("/api/verify/challenge", {
      method: "POST",
      ip: uniqueIp(),
      body: { post_slug: "/posts/pow" },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.provider).toBe("pow");
    expect(body.data.pow).toBeTruthy();
    expect(body.data.prefix).toBeTruthy();
  });

  it("turnstile 模式返回 provider/site_key/challenge_id，且不下发 pow/prefix/sig/instr", async () => {
    const challengeData = await challenge("turnstile", uniqueIp());
    expect(challengeData).toMatchObject({
      enabled: true,
      version: 2,
      provider: "turnstile",
      site_key: SITE_KEY,
      post_slug: "/posts/provider",
    });
    expect(challengeData.challenge_id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    for (const key of ["pow", "prefix", "sig", "instr", "expires_in"]) {
      expect(challengeData[key], key).toBeUndefined();
    }
    const records = recordsOf(challengeData.challenge_id);
    expect(records).toHaveLength(1);
    expect(records[0].event).toBe("challenge");
    expect(records[0].difficulty).toBeNull();
  });

  it("hcaptcha 模式返回自己的 site_key", async () => {
    const challengeData = await challenge("hcaptcha", uniqueIp());
    expect(challengeData.provider).toBe("hcaptcha");
    expect(challengeData.site_key).toBe(HC_SITE_KEY);
    expect(challengeData.pow).toBeUndefined();
  });

  it("cap 模式返回站点端点与组件脚本地址，且不下发 pow/prefix/sig/instr", async () => {
    await setSetting("comment_verify_cap_widget_url", "https://cap.example.com/assets/widget.js");
    const challengeData = await challenge("cap", uniqueIp());
    expect(challengeData).toMatchObject({
      enabled: true,
      version: 2,
      provider: "cap",
      site_key: CAP_SITE_KEY,
      cap_api_endpoint: `${CAP_INSTANCE_URL}/${CAP_SITE_KEY}/`,
      cap_widget_url: "https://cap.example.com/assets/widget.js",
      post_slug: "/posts/provider",
    });
    expect(challengeData.challenge_id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    for (const key of ["pow", "prefix", "sig", "instr", "expires_in"]) {
      expect(challengeData[key], key).toBeUndefined();
    }
  });

  it("cap 组件脚本地址留空时返回默认 CDN 地址", async () => {
    const challengeData = await challenge("cap", uniqueIp());
    expect(challengeData.cap_widget_url).toBe("https://cdn.jsdelivr.net/npm/cap-widget@0.1.69");
  });

  it("已启用第三方但 key 缺失时 fail-closed 返回 500", async () => {
    await setSetting("comment_verify_enabled", "true");
    await setSetting("comment_verify_provider", "turnstile");
    const res = await api("/api/verify/challenge", {
      method: "POST",
      ip: uniqueIp(),
      body: { post_slug: "/posts/misconfigured" },
    });
    expect(res.status).toBe(500);
    expect((await json(res)).message).toBe("Internal server error");
  });
});

describe("第三方人机验证 — solution", () => {
  it("Turnstile 成功兑换票据，并可用于提交评论；记录 pass 且 difficulty=NULL", async () => {
    const ip = uniqueIp();
    const challengeData = await challenge("turnstile", ip);
    const { calls } = mockProviderFetch({ success: true, hostname: "blog.example.com", action: "momo_comment" });
    const res = await api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: {
        post_slug: "/posts/provider",
        post_url: "https://blog.example.com/posts/provider",
        provider_token: " turnstile-token ",
        challenge_id: challengeData.challenge_id,
        elapsed_ms: 1200,
        hp: "",
      },
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data).toMatchObject({ enabled: true, version: 2 });
    expect(typeof body.data.ticket).toBe("string");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get("secret")).toBe(SECRET_KEY);
    expect(form.get("response")).toBe("turnstile-token");
    expect(form.get("action")).toBe("momo_comment");
    expect(form.get("remoteip")).toBe(ip);

    const records = recordsOf(challengeData.challenge_id);
    expect(records.map((r) => r.event)).toEqual(["challenge", "pass"]);
    expect(records.every((r) => r.difficulty === null)).toBe(true);

    const commentRes = await api("/api/comments", {
      method: "POST",
      ip,
      body: {
        post_slug: "/posts/provider",
        author: "测试",
        email: "tester@example.com",
        content: "验证通过的评论",
        verify_ticket: body.data.ticket,
      },
    });
    expect(commentRes.status).toBe(200);
  });

  it("hCaptcha 请求包含 sitekey 并能成功兑换", async () => {
    const ip = uniqueIp();
    const challengeData = await challenge("hcaptcha", ip);
    const { calls } = mockProviderFetch({ success: true, hostname: "blog.example.com" });
    const res = await api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: {
        post_slug: "/posts/provider",
        provider_token: "hcaptcha-token",
        challenge_id: challengeData.challenge_id,
      },
    });
    expect(res.status).toBe(200);
    expect(calls[0].url).toBe("https://api.hcaptcha.com/siteverify");
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get("sitekey")).toBe(HC_SITE_KEY);
    expect(form.get("response")).toBe("hcaptcha-token");
  });

  it("Cap 向自部署实例的 siteverify 发送 JSON secret/response 并成功兑换", async () => {
    const ip = uniqueIp();
    const challengeData = await challenge("cap", ip);
    const { calls } = mockProviderFetch({ success: true });
    const res = await api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: {
        post_slug: "/posts/provider",
        post_url: "https://blog.example.com/posts/provider",
        provider_token: " cap-token ",
        challenge_id: challengeData.challenge_id,
      },
    });
    expect(res.status).toBe(200);
    expect((await json(res)).data.ticket).toEqual(expect.any(String));
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${CAP_INSTANCE_URL}/${CAP_SITE_KEY}/siteverify`);
    expect(calls[0].init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(calls[0].init.body)).toEqual({ secret: CAP_SECRET_KEY, response: "cap-token" });
  });

  it("缺少/畸形 provider_token 返回对应 reason", async () => {
    const ip = uniqueIp();
    await challenge("turnstile", ip);
    mockProviderFetch({ success: true });
    const base = { post_slug: "/posts/provider", post_url: "https://blog.example.com/posts/provider" };

    const missing = await api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: { ...base },
    });
    expect(missing.status).toBe(403);
    expect((await json(missing)).reason).toBe("missing provider token");

    const malformed = await api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: { ...base, provider_token: 123 },
    });
    expect(malformed.status).toBe(403);
    expect((await json(malformed)).reason).toBe("malformed provider token");

    const tooLong = await api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: { ...base, provider_token: "x".repeat(8193) },
    });
    expect(tooLong.status).toBe(403);
    expect((await json(tooLong)).reason).toBe("malformed provider token");
  });

  it("provider 拒绝、hostname mismatch、unavailable 均返回 403 并记录 reason", async () => {
    const ip = uniqueIp();
    const challengeData = await challenge("turnstile", ip);
    const base = {
      post_slug: "/posts/provider",
      post_url: "https://blog.example.com/posts/provider",
      provider_token: "tok",
      challenge_id: challengeData.challenge_id,
    };
    const call = () => api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: base,
    });

    mockProviderFetch({ success: false, "error-codes": ["invalid-input-response"] });
    let res = await call();
    expect(res.status).toBe(403);
    expect((await json(res)).reason).toBe("provider verification failed");

    mockProviderFetch({ success: true, hostname: "evil.example.com", action: "momo_comment" });
    res = await call();
    expect(res.status).toBe(403);
    expect((await json(res)).reason).toBe("provider hostname mismatch");

    setVerifyProviderFetchForTest(async () => { throw new Error("network down"); });
    res = await call();
    expect(res.status).toBe(403);
    expect((await json(res)).reason).toBe("provider unavailable");

    mockProviderFetch({}, 500);
    res = await call();
    expect(res.status).toBe(403);
    expect((await json(res)).reason).toBe("provider unavailable");

    const records = recordsOf(challengeData.challenge_id);
    expect(records.filter((r) => r.event === "fail").map((r) => r.reason)).toEqual([
      "provider verification failed",
      "provider hostname mismatch",
      "provider unavailable",
      "provider unavailable",
    ]);
  });

  it("请求体里的 provider 被忽略，以服务端当前设置为准", async () => {
    const ip = uniqueIp();
    await challenge("turnstile", ip);
    const { calls } = mockProviderFetch({ success: true, hostname: "blog.example.com", action: "momo_comment" });
    const res = await api("/api/verify/solution", {
      method: "POST",
      ip,
      headers: { origin: "https://blog.example.com" },
      body: { post_slug: "/posts/provider", provider: "hcaptcha", provider_token: "tok" },
    });
    expect(res.status).toBe(200);
    expect(calls[0].url).toContain("turnstile");
  });
});

describe("第三方人机验证 — 设置", () => {
  it("provider 非法值返回 400", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_provider: "recaptcha" },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe(
      "comment_verify_provider 只能是 pow、turnstile、hcaptcha 或 cap"
    );
  });

  it("provider 写入 trim + 转小写，空串归一为 pow", async () => {
    const token = await loginToken();
    let res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_provider: "  TURNSTILE  " },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_verify_provider")).toBe("turnstile");

    res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_provider: "" },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_verify_provider")).toBe("pow");
  });

  it("跨键校验：开启 Turnstile / hCaptcha 必须同时有 site key 和 secret", async () => {
    const token = await loginToken();
    let res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_enabled: "true", comment_verify_provider: "turnstile" },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("Turnstile 验证开启时必须填写 Site Key 和 Secret Key");

    res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        comment_verify_enabled: "true",
        comment_verify_provider: "turnstile",
        comment_verify_turnstile_site_key: SITE_KEY,
      },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("Turnstile 验证开启时必须填写 Site Key 和 Secret Key");

    res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        comment_verify_enabled: "true",
        comment_verify_provider: "turnstile",
        comment_verify_turnstile_site_key: SITE_KEY,
        comment_verify_turnstile_secret_key: SECRET_KEY,
      },
    });
    expect(res.status).toBe(200);

    // 读取时 secret 始终为空串，site key 正常返回
    const fetched = await json(await api("/admin/settings?type=security", { token }));
    expect(fetched.data.comment_verify_turnstile_site_key).toBe(SITE_KEY);
    expect(fetched.data.comment_verify_turnstile_secret_key).toBe("");
    expect(fetched.data.comment_verify_provider).toBe("turnstile");

    // 空 secret 表示不修改，跨键校验应回落到库中已有 secret
    res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_turnstile_secret_key: "" },
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_verify_turnstile_secret_key")).toBe(SECRET_KEY);

    // 切到 hCaptcha 而缺少 hCaptcha key 时拒绝
    res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_provider: "hcaptcha" },
    });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("hCaptcha 验证开启时必须填写 Site Key 和 Secret Key");

    // 关闭总开关或切回 pow 不要求 key
    res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_enabled: "false", comment_verify_provider: "hcaptcha" },
    });
    expect(res.status).toBe(200);
    res = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { comment_verify_enabled: "true", comment_verify_provider: "pow" },
    });
    expect(res.status).toBe(200);
  });

  it("导出置空新 secret 并登记 sensitiveOmitted；导入空 secret 不覆盖", async () => {
    const token = await loginToken();
    await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        comment_verify_provider: "turnstile",
        comment_verify_turnstile_site_key: SITE_KEY,
        comment_verify_turnstile_secret_key: SECRET_KEY,
      },
    });
    const exported = await json(await api("/admin/data/export/settings", { token }));
    expect(exported.data.settings.comment_verify_provider).toBe("turnstile");
    expect(exported.data.settings.comment_verify_turnstile_site_key).toBe(SITE_KEY);
    expect(exported.data.settings.comment_verify_turnstile_secret_key).toBe("");
    expect(exported.data.settings.comment_verify_hcaptcha_secret_key).toBe("");
    expect(exported.data.sensitiveOmitted).toContain("comment_verify_turnstile_secret_key");

    const imported = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: {
        comment_verify_provider: "turnstile",
        comment_verify_turnstile_site_key: "new-site",
        comment_verify_turnstile_secret_key: "",
      },
    });
    expect(imported.status).toBe(200);
    expect(await getSetting("comment_verify_turnstile_site_key")).toBe("new-site");
    expect(await getSetting("comment_verify_turnstile_secret_key")).toBe(SECRET_KEY);
  });

  it("Cap 配置校验、跨键必填与敏感 secret 处理", async () => {
    const token = await loginToken();
    const put = (body: Record<string, string>) => api("/admin/settings", { method: "PUT", token, body });

    let res = await put({ comment_verify_cap_instance_url: "ftp://cap.example.com" });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe(
      "comment_verify_cap_instance_url 必须是 http(s) 开头的完整地址"
    );
    res = await put({ comment_verify_cap_widget_url: "not-a-url" });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe(
      "comment_verify_cap_widget_url 必须是 http(s) 开头的完整地址"
    );

    res = await put({ comment_verify_enabled: "true", comment_verify_provider: "cap" });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe(
      "Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key"
    );

    res = await put({
      comment_verify_enabled: "true",
      comment_verify_provider: "cap",
      comment_verify_cap_instance_url: `${CAP_INSTANCE_URL}/`,
      comment_verify_cap_site_key: CAP_SITE_KEY,
      comment_verify_cap_secret_key: CAP_SECRET_KEY,
      comment_verify_cap_widget_url: "https://cap.example.com/assets/widget.js",
    });
    expect(res.status).toBe(200);
    expect(await getSetting("comment_verify_cap_instance_url")).toBe(CAP_INSTANCE_URL);
    expect(await getSetting("comment_verify_cap_secret_key")).toBe(CAP_SECRET_KEY);

    const fetched = await json(await api("/admin/settings?type=security", { token }));
    expect(fetched.data.comment_verify_cap_instance_url).toBe(CAP_INSTANCE_URL);
    expect(fetched.data.comment_verify_cap_site_key).toBe(CAP_SITE_KEY);
    expect(fetched.data.comment_verify_cap_secret_key).toBe("");
    expect(fetched.data.comment_verify_cap_widget_url).toBe("https://cap.example.com/assets/widget.js");

    const exported = await json(await api("/admin/data/export/settings", { token }));
    expect(exported.data.settings.comment_verify_cap_secret_key).toBe("");
    expect(exported.data.sensitiveOmitted).toContain("comment_verify_cap_secret_key");

    const imported = await api("/admin/data/import/settings", {
      method: "POST",
      token,
      body: {
        comment_verify_cap_secret_key: "",
        comment_verify_cap_site_key: "new-cap-site",
      },
    });
    expect(imported.status).toBe(200);
    expect(await getSetting("comment_verify_cap_site_key")).toBe("new-cap-site");
    expect(await getSetting("comment_verify_cap_secret_key")).toBe(CAP_SECRET_KEY);
  });
});
