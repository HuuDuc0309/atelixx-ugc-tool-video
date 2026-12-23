// Small crypto helpers for sign-in (T-933). Node's crypto only.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** 256-bit random value, base64url (cookie token, OAuth state/nonce, PKCE verifier). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** HMAC-SHA256, base64url. */
export function hmac(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

/** Constant-time string comparison (different lengths → false without leaking where they differ). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** PKCE S256: `BASE64URL(SHA256(verifier))`. */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/** `<base64url(json)>.<hmac>` — integrity only (the OAuth state cookie is httpOnly anyway). */
export function signPayload(secret: string, payload: unknown): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(secret, body)}`;
}

/** Inverse of `signPayload`; null for any tampered / malformed value. */
export function verifyPayload<T>(secret: string, signed: string | undefined): T | null {
  if (!signed) return null;
  const dot = signed.indexOf('.');
  if (dot <= 0) return null;
  const body = signed.slice(0, dot);
  const signature = signed.slice(dot + 1);
  if (!safeEqual(signature, hmac(secret, body))) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}
