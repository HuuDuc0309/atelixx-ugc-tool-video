// Minimal, strict cookie helpers (T-933). No dependency: the api only ever sets its own
// httpOnly cookies and reads two names from the `Cookie` header.

export type CookieOptions = {
  maxAgeSec: number;
  secure: boolean;
  /** Narrow the cookie to a path prefix (default `/`). */
  path?: string;
};

const NAME_RE = /^[A-Za-z0-9_-]+$/;
// base64url, hex and dots only: nothing that needs quoting/escaping.
const VALUE_RE = /^[A-Za-z0-9_.~-]*$/;

/** `Cookie` request header → name/value map (first occurrence wins; malformed pairs are skipped). */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) value = value.slice(1, -1);
    if (name === '' || name in out) continue;
    out[name] = value;
  }
  return out;
}

/** `Set-Cookie` value: HttpOnly, SameSite=Lax, Path (default `/`), optional Secure, never a Domain. */
export function serializeCookie(name: string, value: string, options: CookieOptions): string {
  if (!NAME_RE.test(name.replace(/^__Host-/, ''))) throw new Error('invalid cookie name');
  if (!VALUE_RE.test(value)) throw new Error('invalid cookie value');
  const parts = [`${name}=${value}`, `Path=${options.path ?? '/'}`, `Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`];
  parts.push('HttpOnly', 'SameSite=Lax');
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

/** Expire a cookie in the browser (same name + path + flags as when it was set). */
export function clearCookie(name: string, options: Pick<CookieOptions, 'secure' | 'path'>): string {
  return serializeCookie(name, '', { ...options, maxAgeSec: 0 });
}
