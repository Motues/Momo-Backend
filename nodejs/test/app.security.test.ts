import { describe, it, expect, beforeAll, afterAll } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/appFactory";
import { RESULT_PAGE_CSP } from "../src/middleware/securityHeaders";
import { loginToken } from "./helpers";

const INLINE_SCRIPT = "window.__theme = 'dark';";
const INDEX_HTML = `<!doctype html><html lang="zh-CN"><head><script>${INLINE_SCRIPT}</script></head><body><div id="app"></div></body></html>`;
const EXPECTED_HASH = `'sha256-${crypto.createHash("sha256").update(INLINE_SCRIPT, "utf8").digest("base64")}'`;

describe("app 安全响应头、请求体上限与 404/SPA fallback", () => {
  let tmpDir = "";
  let emptyDir = "";
  let app: ReturnType<typeof createApp>;
  let emptyPanelApp: ReturnType<typeof createApp>;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "momo-public-"));
    emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "momo-empty-"));
    fs.writeFileSync(path.join(tmpDir, "index.html"), INDEX_HTML, "utf-8");
    app = createApp({ publicRoot: tmpDir });
    emptyPanelApp = createApp({ publicRoot: emptyDir });
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(emptyDir, { recursive: true, force: true });
  });

  it("所有 API 响应带统一基础安全头，管理面板 HTML 带带 hash 的 CSP", async () => {
    const apiRes = await app.request("/health");
    expect(apiRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(apiRes.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(apiRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(apiRes.headers.get("Content-Security-Policy")).toBeNull();

    const htmlRes = await app.request("/settings/basic");
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("content-type") ?? "").toContain("text/html");
    const csp = htmlRes.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain(`script-src 'self' ${EXPECTED_HASH}`);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(await htmlRes.text()).toBe(INDEX_HTML);
  });

  it("服务端 HTML 结果页使用更窄的 CSP", async () => {
    const res = await app.request("/api/verify-email/verify");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Security-Policy")).toBe(RESULT_PAGE_CSP);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("未知 /api/* 返回 JSON 404，未知 /admin/* 先鉴权", async () => {
    const api404 = await app.request("/api/unknown");
    expect(api404.status).toBe(404);
    expect(await api404.json()).toEqual({ code: 404, message: "Not found" });

    const noToken = await app.request("/admin/unknown");
    expect(noToken.status).toBe(401);
    expect(await noToken.json()).toEqual({ code: 401, message: "Invalid token" });

    const invalid = await app.request("/admin/unknown", { headers: { Authorization: "Bearer nope" } });
    expect(invalid.status).toBe(401);

    const getLogin = await app.request("/admin/login");
    expect(getLogin.status).toBe(401);

    const token = await loginToken();
    const withToken = await app.request("/admin/unknown", { headers: { Authorization: `Bearer ${token}` } });
    expect(withToken.status).toBe(404);
    expect(await withToken.json()).toEqual({ code: 404, message: "Not found" });
  });

  it("管理面板产物缺失时 SPA 路由返回 503 JSON 而不是抛 500", async () => {
    const res = await emptyPanelApp.request("/settings/basic");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ code: 503, message: "Admin panel is not available" });
  });

  it("请求体超过 1 MiB 返回 413 JSON，导入接口放宽到 16 MiB", async () => {
    const overOneMiB = "x".repeat(1024 * 1024 + 1);
    const tooLarge = await app.request("/api/comments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: overOneMiB,
    });
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toEqual({ code: 413, message: "Request body too large" });

    const importAllowed = await app.request("/admin/data/import/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: overOneMiB,
    });
    expect(importAllowed.status).not.toBe(413);

    const importTooLarge = await app.request("/admin/data/import/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "x".repeat(16 * 1024 * 1024 + 1),
    });
    expect(importTooLarge.status).toBe(413);
  });
});
