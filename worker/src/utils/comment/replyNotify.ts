import { Bindings } from '../../bindings';
import { getSetting, setSetting } from '../settings/settings';
import { normalizeEmail } from '../settings/adminEmails';

const OPT_OUT_KEY = 'reply_notify_opt_out';
const SECRET_KEY = 'reply_unsubscribe_secret';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

function base64UrlEncode(value: string): string {
  const bytes = encoder.encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): string {
  let base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) base64 += '=';
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return decoder.decode(bytes);
}

async function getOptOutList(env: Bindings): Promise<string[]> {
  const raw = await getSetting(env, OPT_OUT_KEY);
  try {
    const parsed = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.map((e) => normalizeEmail(String(e))).filter(Boolean)));
  } catch {
    return [];
  }
}

export async function isReplyNotifyOptedOut(env: Bindings, email: string): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return (await getOptOutList(env)).includes(normalized);
}

export async function setReplyNotifyOptOut(env: Bindings, email: string, optOut: boolean): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const list = new Set(await getOptOutList(env));
  if (optOut) list.add(normalized);
  else list.delete(normalized);
  await setSetting(env, OPT_OUT_KEY, JSON.stringify(Array.from(list).sort()));
}

async function getUnsubscribeSecret(env: Bindings): Promise<string> {
  const existing = await getSetting(env, SECRET_KEY);
  if (existing) return existing;
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const created = bytesToHex(bytes);
  await setSetting(env, SECRET_KEY, created);
  return created;
}

export async function createReplyUnsubscribeToken(env: Bindings, email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  const secret = await getUnsubscribeSecret(env);
  return `${base64UrlEncode(normalized)}.${await hmacHex(secret, normalized)}`;
}

export async function verifyReplyUnsubscribeToken(env: Bindings, token: string): Promise<string | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  let email = '';
  try {
    email = normalizeEmail(base64UrlDecode(parts[0]));
  } catch {
    return null;
  }
  if (!email) return null;
  const secret = await getUnsubscribeSecret(env);
  const expected = await hmacHex(secret, email);
  if (expected !== parts[1]) return null;
  return email;
}

export async function buildReplyUnsubscribeUrl(env: Bindings, baseUrl: string, email: string): Promise<string> {
  const token = await createReplyUnsubscribeToken(env, email);
  return `${String(baseUrl || '').replace(/\/+$/, '')}/api/comments/unsubscribe?token=${encodeURIComponent(token)}`;
}
