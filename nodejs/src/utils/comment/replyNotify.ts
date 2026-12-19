import crypto from "crypto";
import { getSetting, setSetting } from "../settings/settings";
import { normalizeEmail } from "../settings/adminEmails";

const OPT_OUT_KEY = "reply_notify_opt_out";
const SECRET_KEY = "reply_unsubscribe_secret";

async function getOptOutList(): Promise<string[]> {
  const raw = await getSetting(OPT_OUT_KEY);
  try {
    const parsed = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.map((e) => normalizeEmail(String(e))).filter(Boolean)));
  } catch {
    return [];
  }
}

export async function isReplyNotifyOptedOut(email: string): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return (await getOptOutList()).includes(normalized);
}

export async function setReplyNotifyOptOut(email: string, optOut: boolean): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const list = new Set(await getOptOutList());
  if (optOut) list.add(normalized);
  else list.delete(normalized);
  await setSetting(OPT_OUT_KEY, JSON.stringify(Array.from(list).sort()));
}

async function getUnsubscribeSecret(): Promise<string> {
  const existing = await getSetting(SECRET_KEY);
  if (existing) return existing;
  const created = crypto.randomBytes(32).toString("hex");
  await setSetting(SECRET_KEY, created);
  return created;
}

function signEmail(secret: string, normalizedEmail: string): string {
  return crypto.createHmac("sha256", secret).update(normalizedEmail).digest("hex");
}

export async function createReplyUnsubscribeToken(email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  const secret = await getUnsubscribeSecret();
  const encoded = Buffer.from(normalized, "utf8").toString("base64url");
  return `${encoded}.${signEmail(secret, normalized)}`;
}

export async function verifyReplyUnsubscribeToken(token: string): Promise<string | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  let email = "";
  try {
    email = normalizeEmail(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!email) return null;
  const secret = await getUnsubscribeSecret();
  const expected = signEmail(secret, email);
  const provided = parts[1];
  if (expected.length !== provided.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided))) return null;
  return email;
}

export async function buildReplyUnsubscribeUrl(baseUrl: string, email: string): Promise<string> {
  const token = await createReplyUnsubscribeToken(email);
  return `${String(baseUrl || "").replace(/\/+$/, "")}/api/comments/unsubscribe?token=${encodeURIComponent(token)}`;
}
