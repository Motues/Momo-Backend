import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import { api, json, loginToken, seedComment, resetTables, clearSettings, rawComment } from "./helpers";
import { setSetting, getSetting } from "../src/utils/settings/settings";
import { processMailRetryQueue } from "../src/utils/mail/email";
import { db } from "../src/orm/client";
import { sql } from "drizzle-orm";

const RESET_KEYS = [
  "webhook_url",
  "webhook_type",
  "webhook_events",
  "webhook_log_retention_days",
  "smtp_host",
  "smtp_user",
  "email_user",
  "email_password",
  "email_secure",
  "email_enabled",
  "mail_retry_queue",
];

let server: http.Server | null = null;
let serverUrl = "";
let received: { body: any; raw: string; headers: http.IncomingHttpHeaders }[] = [];
let responseStatus = 204;
let responseDelayMs = 0;

async function startServer(): Promise<void> {
  received = [];
  responseStatus = 204;
  responseDelayMs = 0;
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      let body: any = null;
      try {
        body = JSON.parse(raw);
      } catch {
        body = null;
      }
      received.push({ body, raw, headers: req.headers });
      const send = () => {
        res.statusCode = responseStatus;
        res.setHeader("content-type", "application/json");
        res.end("{}");
      };
      if (responseDelayMs > 0) setTimeout(send, responseDelayMs);
      else send();
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  serverUrl = `http://127.0.0.1:${port}/hook`;
}

async function stopServer(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = null;
}

async function waitForRequests(count: number, timeoutMs = 2000): Promise<void> {
  const started = Date.now();
  while (received.length < count && Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  expect(received.length).toBeGreaterThanOrEqual(count);
}

beforeEach(() => {
  resetTables();
  db.run(sql`DELETE FROM "WebhookLog"`);
});

afterEach(async () => {
  await stopServer();
  clearSettings(RESET_KEYS);
});

describe("Webhook 设置与测试发送", () => {
  it("webhook_events 接受 8 个事件并按固定顺序归一化，非法事件报错", async () => {
    const token = await loginToken();
    const ok = await api("/admin/settings", {
      method: "PUT",
      token,
      body: {
        webhook_events: "mail_retry_exhausted,new_comment,comment_approved,comment_rejected,dormant_notice",
      },
    });
    expect(ok.status).toBe(200);
    expect(await getSetting("webhook_events")).toBe(
      "new_comment,comment_approved,comment_rejected,dormant_notice,mail_retry_exhausted"
    );

    const bad = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { webhook_events: "new_comment,unknown_event" },
    });
    expect(bad.status).toBe(400);
    expect((await json(bad)).message).toBe(
      "webhook_events 只能包含 new_comment / pending_comment / comment_approved / comment_rejected / verify_failed / mail_failed / dormant_notice / mail_retry_exhausted"
    );
  });

  it("webhook_log_retention_days 校验与归一化", async () => {
    const token = await loginToken();
    const ok = await api("/admin/settings", {
      method: "PUT",
      token,
      body: { webhook_log_retention_days: " 045 " },
    });
    expect(ok.status).toBe(200);
    expect(await getSetting("webhook_log_retention_days")).toBe("45");

    for (const value of ["", "-1", "1.5", "3651", "abc"]) {
      const bad = await api("/admin/settings", {
        method: "PUT",
        token,
        body: { webhook_log_retention_days: value, site_name: "不应写入" },
      });
      expect(bad.status, value).toBe(400);
      expect((await json(bad)).message, value).toBe(
        "webhook_log_retention_days 必须是 0-3650 之间的整数"
      );
    }

    const group = await json(await api("/admin/settings?type=email", { token }));
    expect(group.data.webhook_log_retention_days).toBe("45");
  });

  it("未配置 webhook_url 时测试发送返回 400", async () => {
    const token = await loginToken();
    const res = await api("/admin/settings/test-webhook", { method: "POST", token });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toBe("Webhook URL is not configured");
  });

  it("测试发送成功写入 WebhookLog，并可通过 /admin/webhook/logs 查看", async () => {
    await startServer();
    const token = await loginToken();
    await setSetting("webhook_url", serverUrl);
    await setSetting("webhook_type", "auto");

    const res = await api("/admin/settings/test-webhook", { method: "POST", token });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.message).toBe("Webhook test sent successfully");
    expect(body.data).toMatchObject({ status: "sent", statusCode: 204, error: "" });
    expect(typeof body.data.durationMs).toBe("number");
    expect(received).toHaveLength(1);
    expect(received[0].body).toEqual({
      event: "test",
      message: "[Momo] Webhook 测试\n这是一条来自 Momo 管理面板的 Webhook 测试消息。",
    });

    const logs = await json(await api("/admin/webhook/logs?event=test", { token }));
    expect(logs.message).toBe("Webhook logs fetched");
    expect(logs.data.total).toBe(1);
    expect(logs.data.retentionDays).toBe(30);
    expect(logs.data.list[0]).toMatchObject({
      event: "test",
      type: "generic",
      status: "sent",
      statusCode: 204,
      error: "",
    });
    expect(typeof logs.data.list[0].durationMs).toBe("number");
    expect(typeof logs.data.list[0].createdAt).toBe("string");
    // 不保存 webhook URL / 正文
    expect(JSON.stringify(logs.data.list[0])).not.toContain(serverUrl);

    const filtered = await json(await api("/admin/webhook/logs?status=failed", { token }));
    expect(filtered.data.total).toBe(0);
    const searched = await json(await api("/admin/webhook/logs?search=test", { token }));
    expect(searched.data.total).toBe(1);
  });

  it("测试发送失败返回 400 且记录 failed 日志", async () => {
    await startServer();
    responseStatus = 500;
    const token = await loginToken();
    await setSetting("webhook_url", serverUrl);
    await setSetting("webhook_type", "discord");

    const res = await api("/admin/settings/test-webhook", { method: "POST", token });
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.message).toBe("Webhook test failed");
    expect(body.data).toMatchObject({ status: "failed", statusCode: 500, error: "HTTP 500" });
    expect(received[0].body).toEqual({ content: expect.any(String) });

    const logs = await json(await api("/admin/webhook/logs?status=failed", { token }));
    expect(logs.data.total).toBe(1);
    expect(logs.data.list[0]).toMatchObject({
      event: "test",
      type: "discord",
      status: "failed",
      statusCode: 500,
      error: "HTTP 500",
    });
  });

  it("WebhookLog 保留天数生效：列表与写入都会忽略过期记录", async () => {
    const token = await loginToken();
    const old = new Date(Date.now() - 10 * 86400000).toISOString();
    const fresh = new Date(Date.now() - 1000).toISOString();
    db.run(sql`INSERT INTO "WebhookLog" ("event","type","status","status_code","duration_ms","error","created_at") VALUES ('new_comment','generic','sent',204,1,NULL,${old})`);
    db.run(sql`INSERT INTO "WebhookLog" ("event","type","status","status_code","duration_ms","error","created_at") VALUES ('new_comment','generic','sent',204,1,NULL,${fresh})`);
    await setSetting("webhook_log_retention_days", "7");
    const logs = await json(await api("/admin/webhook/logs", { token }));
    expect(logs.data.retentionDays).toBe(7);
    expect(logs.data.total).toBe(1);
    expect(logs.data.list[0].createdAt).toBe(fresh);

    await setSetting("webhook_log_retention_days", "0");
    const all = await json(await api("/admin/webhook/logs", { token }));
    expect(all.data.retentionDays).toBe(0);
    expect(all.data.total).toBe(2);
  });
});

describe("Webhook 事件触发", () => {
  it("评论状态切换触发 comment_approved / comment_rejected，重复设置不重复发送", async () => {
    await startServer();
    const token = await loginToken();
    await setSetting("webhook_url", serverUrl);
    await setSetting("webhook_events", "comment_approved,comment_rejected");
    const id = seedComment({ post_slug: "/posts/hook", author: "Hook", content_text: "hook body", status: "pending" });

    const approve = await api(`/admin/comments/status?id=${id}&status=approved`, { method: "PUT", token });
    expect(approve.status).toBe(200);
    await waitForRequests(1);
    expect(received[0].body.event).toBe("comment_approved");
    expect(received[0].body.message).toContain("文章：/posts/hook");
    expect(received[0].body.message).toContain("作者：Hook");

    // 已经是 approved 再点一次 approved：不重复发事件
    const again = await api(`/admin/comments/status?id=${id}&status=approved`, { method: "PUT", token });
    expect(again.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(received).toHaveLength(1);

    const reject = await api(`/admin/comments/status?id=${id}&status=rejected`, { method: "PUT", token });
    expect(reject.status).toBe(200);
    await waitForRequests(2);
    expect(received[1].body.event).toBe("comment_rejected");
    expect(rawComment(id).status).toBe("rejected");
  });

  it("未订阅的事件不发送也不记录", async () => {
    await startServer();
    await setSetting("webhook_url", serverUrl);
    await setSetting("webhook_events", "new_comment");
    const id = seedComment({ status: "pending" });
    const token = await loginToken();
    await api(`/admin/comments/status?id=${id}&status=approved`, { method: "PUT", token });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(received).toHaveLength(0);
    const logs = await json(await api("/admin/webhook/logs", { token }));
    expect(logs.data.total).toBe(0);
  });

  it("未到期重试项保留在队列中，已用尽项丢弃并触发 mail_retry_exhausted", async () => {
    await startServer();
    await setSetting("webhook_url", serverUrl);
    await setSetting("webhook_events", "mail_retry_exhausted");
    await setSetting("smtp_host", "127.0.0.1");
    await setSetting("email_user", "u@example.com");
    await setSetting("email_password", "x");
    const now = Date.now();
    await setSetting(
      "mail_retry_queue",
      JSON.stringify([
        { type: "test", from: "a@b.c", to: "future@example.com", subject: "future", html: "<p>x</p>", attempts: 1, nextAt: now + 60000 },
        { type: "test", from: "a@b.c", to: "exhausted@example.com", subject: "exhausted", html: "<p>x</p>", attempts: 3, nextAt: 0 },
      ])
    );

    await processMailRetryQueue();
    await waitForRequests(1);
    expect(received[0].body.event).toBe("mail_retry_exhausted");
    expect(received[0].body.message).toContain("exhausted@example.com");
    const queue = JSON.parse((await getSetting("mail_retry_queue")) || "[]");
    expect(queue).toHaveLength(1);
    expect(queue[0].to).toBe("future@example.com");
  });
});
