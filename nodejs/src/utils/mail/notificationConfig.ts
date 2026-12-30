import { getSetting } from "../settings/settings";
import LogService from "../core/log";
import {
  WEBHOOK_EVENT_VALUES,
  type WebhookEvent,
  type WebhookLogStatus,
  logWebhookDelivery,
} from "./webhookLog";

export { WEBHOOK_EVENT_VALUES };
export type { WebhookEvent };

export const EMAIL_NOTIFY_NEW_COMMENT_KEY = "email_notify_new_comment";
export const EMAIL_NOTIFY_REPLY_KEY = "email_notify_reply";
export const WEBHOOK_URL_KEY = "webhook_url";
export const WEBHOOK_TYPE_KEY = "webhook_type";
export const WEBHOOK_EVENTS_KEY = "webhook_events";

export const NOTIFICATION_SETTINGS = [
  EMAIL_NOTIFY_NEW_COMMENT_KEY,
  EMAIL_NOTIFY_REPLY_KEY,
  WEBHOOK_URL_KEY,
  WEBHOOK_TYPE_KEY,
  WEBHOOK_EVENTS_KEY,
] as const;

export const WEBHOOK_TYPE_VALUES = ["auto", "feishu", "dingtalk", "discord", "telegram"] as const;
export const DEFAULT_WEBHOOK_EVENTS = WEBHOOK_EVENT_VALUES.join(",");

const WEBHOOK_TIMEOUT_MS = 5000;

export function validateNotificationSettings(body: Record<string, unknown>): string | null {
  for (const key of [EMAIL_NOTIFY_NEW_COMMENT_KEY, EMAIL_NOTIFY_REPLY_KEY]) {
    if (key in body && body[key] !== undefined && body[key] !== null) {
      const value = String(body[key]).trim().toLowerCase();
      if (!["", "true", "false"].includes(value)) return `${key} 只能是 true 或 false`;
    }
  }
  if (WEBHOOK_URL_KEY in body && body[WEBHOOK_URL_KEY] !== undefined && body[WEBHOOK_URL_KEY] !== null) {
    const raw = String(body[WEBHOOK_URL_KEY]).trim();
    if (raw !== "") {
      if (raw.length > 500) return "webhook_url 不能超过 500 个字符";
      if (/[\u0000-\u001f\u007f]/.test(raw)) return "webhook_url 不能包含控制字符";
      try {
        const url = new URL(raw);
        if (url.protocol !== "http:" && url.protocol !== "https:") return "webhook_url 只允许 http/https 地址";
      } catch {
        return "webhook_url 只允许 http/https 地址";
      }
    }
  }
  if (WEBHOOK_TYPE_KEY in body && body[WEBHOOK_TYPE_KEY] !== undefined && body[WEBHOOK_TYPE_KEY] !== null) {
    const value = String(body[WEBHOOK_TYPE_KEY]).trim().toLowerCase();
    if (value !== "" && !(WEBHOOK_TYPE_VALUES as readonly string[]).includes(value)) {
      return "webhook_type 只能是 auto / feishu / dingtalk / discord / telegram";
    }
  }
  if (WEBHOOK_EVENTS_KEY in body && body[WEBHOOK_EVENTS_KEY] !== undefined && body[WEBHOOK_EVENTS_KEY] !== null) {
    for (const token of String(body[WEBHOOK_EVENTS_KEY]).split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)) {
      if (!(WEBHOOK_EVENT_VALUES as readonly string[]).includes(token)) {
        return `webhook_events 只能包含 ${WEBHOOK_EVENT_VALUES.join(" / ")}`;
      }
    }
  }
  return null;
}

export function normalizeNotificationSetting(key: string, value: unknown): string | null {
  switch (key) {
    case EMAIL_NOTIFY_NEW_COMMENT_KEY:
    case EMAIL_NOTIFY_REPLY_KEY:
      return String(value ?? "").trim().toLowerCase();
    case WEBHOOK_URL_KEY:
      return String(value ?? "").trim();
    case WEBHOOK_TYPE_KEY: {
      const valueText = String(value ?? "").trim().toLowerCase();
      return valueText || "auto";
    }
    case WEBHOOK_EVENTS_KEY: {
      const set = new Set(String(value ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean));
      return WEBHOOK_EVENT_VALUES.filter((event) => set.has(event)).join(",");
    }
    default:
      return null;
  }
}

export const isEmailEventEnabled = async (key: string): Promise<boolean> => {
  return String((await getSetting(key)) ?? "").trim().toLowerCase() !== "false";
};

export const resolveWebhookType = (configured: string, url: string): string => {
  if (configured && configured !== "auto") return configured;
  const lower = url.toLowerCase();
  if (lower.includes("feishu") || lower.includes("larksuite")) return "feishu";
  if (lower.includes("dingtalk")) return "dingtalk";
  if (lower.includes("discord")) return "discord";
  if (lower.includes("telegram") || lower.includes("api.telegram.org")) return "telegram";
  return "generic";
};

export function buildWebhookPayload(type: string, event: string, message: string, url: string): Record<string, unknown> {
  const kind = resolveWebhookType(type, url);
  if (kind === "feishu") return { msg_type: "text", content: { text: message } };
  if (kind === "dingtalk") return { msgtype: "text", text: { content: message } };
  if (kind === "discord") return { content: message.slice(0, 1900) };
  if (kind === "telegram") {
    let chatId = "";
    try {
      chatId = new URL(url).searchParams.get("chat_id") || "";
    } catch {}
    return { chat_id: chatId, text: message.slice(0, 4000) };
  }
  return { event, message };
}

export interface WebhookDeliveryResult {
  status: WebhookLogStatus;
  statusCode: number | null;
  durationMs: number;
  error: string;
}

async function deliverWebhook(
  url: string,
  typeRaw: string,
  event: string,
  message: string
): Promise<WebhookDeliveryResult> {
  const kind = resolveWebhookType(typeRaw, url);
  const payload = buildWebhookPayload(typeRaw, event, message, url);
  const startedAt = Date.now();
  let statusCode: number | null = null;
  let error = "";
  let status: WebhookLogStatus = "failed";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      statusCode = response.status;
      if (response.ok) {
        status = "sent";
      } else {
        error = `HTTP ${response.status}`;
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err: any) {
    error = err?.name === "AbortError" ? "timeout" : String(err?.message ?? err);
  }
  const durationMs = Math.max(0, Date.now() - startedAt);
  const result: WebhookDeliveryResult = {
    status,
    statusCode,
    durationMs,
    error: status === "failed" ? error : "",
  };
  await logWebhookDelivery({
    event,
    type: kind,
    status,
    statusCode,
    durationMs,
    error: status === "failed" ? error : undefined,
  });
  if (status === "failed") {
    LogService.warn("Webhook 推送失败", { event, statusCode, error });
  }
  return result;
}

export async function sendWebhookEvent(event: WebhookEvent, title: string, message: string): Promise<WebhookDeliveryResult | null> {
  try {
    const [urlRaw, typeRaw, eventsRaw] = await Promise.all([
      getSetting(WEBHOOK_URL_KEY),
      getSetting(WEBHOOK_TYPE_KEY),
      getSetting(WEBHOOK_EVENTS_KEY),
    ]);
    const url = String(urlRaw || "").trim();
    if (!url) return null;
    const events = new Set(
      String(eventsRaw || DEFAULT_WEBHOOK_EVENTS)
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    );
    if (!events.has(event)) return null;
    const type = String(typeRaw || "auto").trim().toLowerCase() || "auto";
    return await deliverWebhook(url, type, event, `[Momo] ${title}\n${message}`);
  } catch (error) {
    LogService.warn("Webhook 推送异常", { event, error: String(error) });
    return null;
  }
}

/**
 * 后台「测试 Webhook」：绕过 webhook_events 事件过滤，同步投递一条测试消息并写日志。
 * webhook_url 为空时返回 null（调用方返回 400）。
 */
export async function sendWebhookTest(): Promise<WebhookDeliveryResult | null> {
  const [urlRaw, typeRaw] = await Promise.all([getSetting(WEBHOOK_URL_KEY), getSetting(WEBHOOK_TYPE_KEY)]);
  const url = String(urlRaw || "").trim();
  if (!url) return null;
  const type = String(typeRaw || "auto").trim().toLowerCase() || "auto";
  return await deliverWebhook(
    url,
    type,
    "test",
    "[Momo] Webhook 测试\n这是一条来自 Momo 管理面板的 Webhook 测试消息。"
  );
}
