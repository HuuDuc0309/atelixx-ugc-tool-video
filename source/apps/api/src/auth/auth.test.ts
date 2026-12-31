// Google sign-in tests (T-933). Google is fully faked (RSA-signed id_tokens, a fake token endpoint); the real
// Fastify server, guards, CORS, Origin check and the real users/sessions repos (over in-memory collections) run.
import { AUTH_LOGIN_ERROR_MESSAGES } from '@ugc/core';
import { afterEach, describe, expect, it } from 'vitest';
import { clearCookie, parseCookies, serializeCookie } from './cookies.js';
import { resolveAuthSettings } from './settings.js';
import {
  ADMIN,
  CALLBACK_URL,
  CLIENT_ID,
  CLIENT_SECRET,
  SESSION_SECRET,
  TEMPLATE,
  WEB,
  cookieHeader,
  createHarness,
  setCookies,
  sha256Base64Url,
  signIn,
  startLogin,
  type Harness,
  type SetCookie,
} from './auth-harness.test-util.js';

const open: Harness[] = [];
async function harness(...args: Parameters<typeof createHarness>): Promise<Harness> {
  const h = await createHarness(...args);
  open.push(h);
  return h;
}
afterEach(async () => {
  await Promise.all(open.splice(0).map((h) => h.close()));
});

const sessionOf = (cookies: SetCookie[], name = 'ugc_sid'): SetCookie | undefined => cookies.find((c) => c.name === name);

describe('GET /api/auth/google (start)', () => {
  it('redirects to Google with state, nonce and a PKCE S256 challenge, and binds them to this browser', async () => {
    const h = await harness();
    const started = await startLogin(h, '?app=web&returnTo=/project/abc');
    const url = started.location;
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(CALLBACK_URL);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(started.state.length).toBeGreaterThanOrEqual(40);
    expect(started.nonce.length).toBeGreaterThanOrEqual(40);
    expect(started.challenge.length).toBeGreaterThanOrEqual(40);
    // The secret is never in the URL.
    expect(url.toString()).not.toContain(CLIENT_SECRET);
    const cookie = started.oauthCookie;
    expect(cookie.attrs).toEqual(expect.arrayContaining(['HttpOnly', 'SameSite=Lax', 'Path=/api/auth', 'Max-Age=600']));
    expect(cookie.attrs).not.toContain('Secure');
  });

  it('two starts never share state / nonce / verifier', async () => {
    const h = await harness();
    const a = await startLogin(h, '?app=web');
    const b = await startLogin(h, '?app=web');
    expect(a.state).not.toBe(b.state);
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.challenge).not.toBe(b.challenge);
  });

  it('accepts only app=web|admin (default web)', async () => {
    const h = await harness();
    for (const bad of ['?app=evil', '?app=', '?app=WEB', '?app=internal', '?app=web&app=admin']) {
      const res = await h.app.inject({ method: 'GET', url: `/api/auth/google${bad}` });
      expect(res.statusCode, bad).toBe(400);
      expect(res.json().error.code).toBe('INVALID_PARAMS');
    }
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/google' })).statusCode).toBe(302);
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/google?app=admin' })).statusCode).toBe(302);
  });

  it('answers ?error=unavailable when Google credentials are not configured', async () => {
    const h = await harness({ google: 'missing' });
    const res = await h.app.inject({ method: 'GET', url: '/api/auth/google?app=web' });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`${WEB}/login?error=unavailable`);
  });

  it('rate limits per IP: the 21st start inside a minute lands on ?error=busy', async () => {
    const h = await harness();
    let last = '';
    for (let i = 0; i < 21; i += 1) {
      const res = await h.app.inject({ method: 'GET', url: '/api/auth/google?app=web' });
      last = String(res.headers.location);
    }
    expect(last).toBe(`${WEB}/login?error=busy`);
  });
});

describe('GET /api/auth/google/callback', () => {
  it('signs a new person in: user + own wallet (NEW_USER_CREDIT) + httpOnly session cookie + redirect to returnTo', async () => {
    const h = await harness();
    const r = await signIn(h, { returnTo: '/project/abc?x=1' });
    expect(r.status).toBe(302);
    expect(r.location).toBe(`${WEB}/project/abc?x=1`);

    const session = sessionOf(r.cookies)!;
    expect(session).toBeDefined();
    expect(session.attrs).toEqual(expect.arrayContaining(['HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${14 * 86400}`]));
    expect(session.attrs.some((a) => a.startsWith('Domain'))).toBe(false);
    expect(session.value.length).toBeGreaterThanOrEqual(40);
    // The state cookie is consumed.
    expect(setCookies({ headers: { 'set-cookie': r.cookies.map((c) => c.raw) } }).find((c) => c.name === 'ugc_oauth')!.attrs).toContain('Max-Age=0');

    expect(h.db.users).toHaveLength(1);
    expect(h.db.users[0]).toMatchObject({ googleSub: 'google-sub-1', emailLower: 'mai@example.com' });
    expect(h.db.accounts).toHaveLength(1);
    expect(h.db.accounts[0]).toMatchObject({ _id: h.db.users[0]!.creditAccountId, balance: 5000 });
    // Only the hash of the token is stored.
    expect(h.db.sessions).toHaveLength(1);
    expect(h.db.sessions[0]!._id).not.toBe(session.value);
    expect(JSON.stringify(h.db.sessions)).not.toContain(session.value);
    expect(h.db.sessions[0]).toMatchObject({ app: 'web', userId: h.db.users[0]!._id });

    // The token request carried the PKCE verifier matching the challenge, plus our secret (server-side only).
    const call = h.google.tokenCalls.at(-1)!;
    expect(call.body.get('grant_type')).toBe('authorization_code');
    expect(call.body.get('redirect_uri')).toBe(CALLBACK_URL);
    expect(call.body.get('code')).toBe('auth-code-123');
    expect(sha256Base64Url(call.body.get('code_verifier')!)).toBe(r.started.challenge);
  });

  it('GET /api/auth/me returns the user and their own credit; 401 without / with a bad cookie', async () => {
    const h = await harness();
    const r = await signIn(h);
    const cookie = cookieHeader(sessionOf(r.cookies)!);
    const me = await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.headers['cache-control']).toBe('no-store');
    expect(me.json()).toEqual({
      user: { id: h.db.users[0]!._id, email: 'mai@example.com', name: 'Mai Nguyen', picture: 'https://lh3.googleusercontent.com/a/photo', role: 'user' },
      credit: { accountId: h.db.users[0]!.creditAccountId, balance: 5000 },
    });
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web' })).statusCode).toBe(401);
    const forged = await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web', headers: { cookie: 'ugc_sid=' + 'a'.repeat(43) } });
    expect(forged.statusCode).toBe(401);
    expect(forged.json().error.code).toBe('UNAUTHORIZED');
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me?app=evil', headers: { cookie } })).statusCode).toBe(400);
  });

  it('an existing user signing in again keeps one wallet and gets no extra credit', async () => {
    const h = await harness();
    await signIn(h);
    h.db.accounts[0]!.balance = 1234;
    const second = await signIn(h, { id: { name: 'Mai N.' } });
    expect(second.location).toBe(`${WEB}/`);
    expect(h.db.users).toHaveLength(1);
    expect(h.db.users[0]!.name).toBe('Mai N.');
    expect(h.db.accounts).toHaveLength(1);
    expect(h.db.accounts[0]!.balance).toBe(1234);
    expect(h.db.ledger).toHaveLength(1);
    expect(h.db.sessions).toHaveLength(2);
  });

  it('two callbacks of the same new account at once: one user, one wallet, credited once', async () => {
    const h = await harness();
    const [a, b] = await Promise.all([signIn(h), signIn(h)]);
    expect(a.status).toBe(302);
    expect(b.status).toBe(302);
    expect(sessionOf(a.cookies)).toBeDefined();
    expect(sessionOf(b.cookies)).toBeDefined();
    expect(h.db.users).toHaveLength(1);
    expect(h.db.accounts).toHaveLength(1);
    expect(h.db.accounts[0]!.balance).toBe(5000);
    expect(h.db.ledger).toHaveLength(1);
  });

  it('two different people get two different wallets', async () => {
    const h = await harness();
    await signIn(h);
    await signIn(h, { id: { sub: 'google-sub-2', email: 'lan@example.com', name: 'Lan' } });
    expect(h.db.users).toHaveLength(2);
    expect(new Set(h.db.users.map((u) => u.creditAccountId)).size).toBe(2);
    expect(h.db.accounts.map((a) => a.balance)).toEqual([5000, 5000]);
  });

  describe('is refused (back to /login?error=failed, no user, no session)', () => {
    async function expectFailed(h: Harness, r: Awaited<ReturnType<typeof signIn>>, code = 'failed') {
      expect(r.status).toBe(302);
      expect(r.location).toBe(`${WEB}/login?error=${code}`);
      expect(sessionOf(r.cookies)).toBeUndefined();
      expect(h.db.users).toHaveLength(0);
      expect(h.db.sessions).toHaveLength(0);
      expect(h.db.accounts).toHaveLength(0);
    }

    it('with a wrong state', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { callbackQuery: () => '?code=c&state=not-the-state' }));
    });

    it('with no state, or no code', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { callbackQuery: () => '?code=c' }));
      await expectFailed(h, await signIn(h, { callbackQuery: (s) => `?state=${s.state}` }));
    });

    it('without the browser\'s state cookie (login CSRF: a callback URL planted by an attacker)', async () => {
      const h = await harness();
      const attacker = await startLogin(h, '?app=web');
      h.google.respondWith({ idToken: await h.google.idToken({ nonce: attacker.nonce }) });
      const res = await h.app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=stolen&state=${attacker.state}`,
      });
      expect(res.headers.location).toBe(`${WEB}/login?error=failed`);
      expect(h.db.sessions).toHaveLength(0);
      expect(h.google.tokenCalls).toHaveLength(0);
    });

    it('with the state cookie of ANOTHER flow', async () => {
      const h = await harness();
      const mine = await startLogin(h, '?app=web');
      const other = await startLogin(h, '?app=web');
      h.google.respondWith({ idToken: await h.google.idToken({ nonce: other.nonce }) });
      const res = await h.app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c&state=${other.state}`,
        headers: { cookie: cookieHeader(mine.oauthCookie) },
      });
      expect(res.headers.location).toBe(`${WEB}/login?error=failed`);
      expect(h.db.sessions).toHaveLength(0);
    });

    it('with a tampered state cookie', async () => {
      const h = await harness();
      const started = await startLogin(h, '?app=web');
      const [body, sig] = started.oauthCookie.value.split('.');
      const forgedBody = Buffer.from(
        JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), a: 'admin', r: '/' }),
      ).toString('base64url');
      for (const value of [`${forgedBody}.${sig}`, `${body}.AAAA`, body!, 'garbage']) {
        const res = await h.app.inject({
          method: 'GET',
          url: `/api/auth/google/callback?code=c&state=${started.state}`,
          headers: { cookie: `ugc_oauth=${value}` },
        });
        expect(res.headers.location).toBe(`${WEB}/login?error=failed`);
      }
      expect(h.db.sessions).toHaveLength(0);
    });

    it('when the state cookie is older than 10 minutes', async () => {
      const h = await harness();
      const started = await startLogin(h, '?app=web');
      h.google.respondWith({ idToken: await h.google.idToken({ nonce: started.nonce }) });
      h.clock.now = new Date(h.clock.now.getTime() + 11 * 60_000);
      const res = await h.app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c&state=${started.state}`,
        headers: { cookie: cookieHeader(started.oauthCookie) },
      });
      expect(res.headers.location).toBe(`${WEB}/login?error=failed`);
      expect(h.db.sessions).toHaveLength(0);
    });

    it('when the id_token has the wrong audience', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { id: { audience: 'some-other-app.apps.googleusercontent.com' } }));
    });

    it('when the id_token has the wrong issuer', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { id: { issuer: 'https://evil.example.com' } }));
    });

    it('when the id_token is expired', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { id: { expiresInSec: -600 } }));
    });

    it('when the id_token nonce is not ours (replayed token)', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { id: { nonce: 'a-nonce-from-another-login' } }));
    });

    it('when the e-mail is not verified', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { id: { emailVerified: false } }));
      await expectFailed(h, await signIn(h, { id: { emailVerified: 'false' } }));
    });

    it('when the id_token is not signed by Google\'s key', async () => {
      const h = await harness();
      await expectFailed(h, await signIn(h, { id: { key: h.google.foreignKey } }));
    });

    it('when the id_token is unsigned (alg=none) or uses another algorithm', async () => {
      const h = await harness();
      const started = await startLogin(h, '?app=web');
      const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const claims = {
        iss: 'https://accounts.google.com',
        aud: CLIENT_ID,
        sub: 'x',
        email: 'x@example.com',
        email_verified: true,
        nonce: started.nonce,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 600,
      };
      for (const header of [{ alg: 'none' }, { alg: 'HS256' }]) {
        h.google.respondWith({ idToken: `${b64(header)}.${b64(claims)}.${header.alg === 'none' ? '' : 'c2ln'}` });
        const res = await h.app.inject({
          method: 'GET',
          url: `/api/auth/google/callback?code=c&state=${started.state}`,
          headers: { cookie: cookieHeader(started.oauthCookie) },
        });
        expect(res.headers.location).toBe(`${WEB}/login?error=failed`);
      }
      expect(h.db.sessions).toHaveLength(0);
      expect(h.db.users).toHaveLength(0);
    });

    it('when Google\'s token endpoint rejects the code', async () => {
      const h = await harness();
      const started = await startLogin(h, '?app=web');
      h.google.respondWith({ status: 400, error: 'invalid_grant' });
      const res = await h.app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=used-twice&state=${started.state}`,
        headers: { cookie: cookieHeader(started.oauthCookie) },
      });
      expect(res.headers.location).toBe(`${WEB}/login?error=failed`);
      expect(h.db.sessions).toHaveLength(0);
    });
  });

  it('a person who cancels on Google\'s screen lands on ?error=denied', async () => {
    const h = await harness();
    const r = await signIn(h, { callbackQuery: (s) => `?error=access_denied&state=${s.state}` });
    expect(r.location).toBe(`${WEB}/login?error=denied`);
    expect(sessionOf(r.cookies)).toBeUndefined();
    expect(h.db.users).toHaveLength(0);
  });

  it('returnTo can only be an in-site path (open redirect)', async () => {
    const h = await harness();
    for (const evil of ['//evil.com', 'https://evil.com', '/\\evil.com', '/%2F/evil.com', 'javascript:alert(1)']) {
      const r = await signIn(h, { returnTo: evil });
      expect(r.location, evil).toBe(`${WEB}/`);
    }
    expect((await signIn(h, { returnTo: '/videos' })).location).toBe(`${WEB}/videos`);
  });

  it('error redirects carry only a short code, never tokens, codes or secrets; logs stay clean', async () => {
    const h = await harness();
    const started = await startLogin(h, '?app=web');
    const token = await h.google.idToken({ nonce: started.nonce, audience: 'other' });
    h.google.respondWith({ idToken: token });
    const res = await h.app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?code=SECRET-AUTH-CODE&state=${started.state}`,
      headers: { cookie: cookieHeader(started.oauthCookie) },
    });
    expect(String(res.headers.location)).toBe(`${WEB}/login?error=failed`);
    const everything = JSON.stringify(h.logs) + res.body + JSON.stringify(res.headers);
    for (const secret of [token, 'SECRET-AUTH-CODE', CLIENT_SECRET, SESSION_SECRET, started.state, started.nonce, started.oauthCookie.value]) {
      expect(everything).not.toContain(secret);
    }
    expect(AUTH_LOGIN_ERROR_MESSAGES.failed).toBe('Không đăng nhập được, vui lòng thử lại.');
  });
});

describe('admin sign-in (ADMIN_EMAILS allow-list)', () => {
  it('lets an allow-listed address in, case-insensitively, with the admin cookie (not the web one)', async () => {
    const h = await harness({ adminEmails: ['boss@example.com'] });
    h.db.accounts.push({ _id: 'default', name: 'Default', balance: 100, updatedAt: new Date() });
    const r = await signIn(h, { app: 'admin', returnTo: '/templates', id: { email: 'BOSS@Example.COM', sub: 'boss-sub' } });
    expect(r.location).toBe(`${ADMIN}/templates`);
    expect(sessionOf(r.cookies, 'ugc_admin_sid')).toBeDefined();
    expect(sessionOf(r.cookies, 'ugc_sid')).toBeUndefined();
    expect(h.db.sessions[0]).toMatchObject({ app: 'admin' });
    const cookie = cookieHeader(sessionOf(r.cookies, 'ugc_admin_sid')!);
    const me = await h.app.inject({ method: 'GET', url: '/api/auth/me?app=admin', headers: { cookie } });
    expect(me.json().user.role).toBe('admin');
    const credit = await h.app.inject({ method: 'GET', url: '/api/admin/credit', headers: { cookie } });
    expect(credit.statusCode).toBe(200);
  });

  it('sends anybody else to "no permission" and creates no user, wallet or session', async () => {
    const h = await harness({ adminEmails: ['boss@example.com'] });
    for (const email of ['mai@example.com', 'xboss@example.com', 'boss@example.com.evil.io']) {
      const r = await signIn(h, { app: 'admin', id: { email } });
      expect(r.location, email).toBe(`${ADMIN}/login?error=forbidden`);
      expect(sessionOf(r.cookies, 'ugc_admin_sid')).toBeUndefined();
    }
    expect(h.db.users).toHaveLength(0);
    expect(h.db.sessions).toHaveLength(0);
    expect(h.db.accounts).toHaveLength(0);
  });

  it('with an empty allow-list nobody is an admin', async () => {
    const h = await harness({ adminEmails: [] });
    const r = await signIn(h, { app: 'admin' });
    expect(r.location).toBe(`${ADMIN}/login?error=forbidden`);
  });

  it('every /api/admin route is closed: 401 without a session, 401 with only a customer session, 403 once the address leaves the list', async () => {
    const h = await harness({ adminEmails: ['boss@example.com'] });
    h.db.accounts.push({ _id: 'default', name: 'Default', balance: 100, updatedAt: new Date() });
    const urls = ['/api/admin/credit', '/api/admin/credit/users', '/api/admin/templates', '/api/admin/video-models', '/api/admin/files/tree'];
    for (const url of urls) {
      const res = await h.app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(401);
    }
    const post = await h.app.inject({ method: 'POST', url: '/api/admin/credit/adjust', payload: { accountId: 'default', amount: 5, note: 'x' } });
    expect(post.statusCode).toBe(401);
    const add = await h.app.inject({ method: 'POST', url: '/api/admin/credit/add', payload: { userId: 'u1', amount: 5 } });
    expect(add.statusCode).toBe(401);

    // A customer session (even of an admin's address) is not an admin session: different cookie name + `app`.
    const web = await signIn(h, { id: { email: 'boss@example.com', sub: 'boss-sub' } });
    const webCookie = cookieHeader(sessionOf(web.cookies)!);
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/credit', headers: { cookie: webCookie } })).statusCode).toBe(401);
    // Renaming the web cookie to the admin name does not help: the stored session says app=web.
    const renamed = `ugc_admin_sid=${sessionOf(web.cookies)!.value}`;
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/credit', headers: { cookie: renamed } })).statusCode).toBe(401);

    const admin = await signIn(h, { app: 'admin', id: { email: 'boss@example.com', sub: 'boss-sub' } });
    const adminCookie = cookieHeader(sessionOf(admin.cookies, 'ugc_admin_sid')!);
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/credit', headers: { cookie: adminCookie } })).statusCode).toBe(200);
    // …and the admin cookie is no customer session either.
    expect((await h.app.inject({ method: 'GET', url: '/api/credit', headers: { cookie: adminCookie } })).statusCode).toBe(401);

    // Role is re-checked on every request: drop the address from ADMIN_EMAILS → 403 immediately.
    h.settings.adminEmails.length = 0;
    const revoked = await h.app.inject({ method: 'GET', url: '/api/admin/credit', headers: { cookie: adminCookie } });
    expect(revoked.statusCode).toBe(403);
    expect(revoked.json().error.code).toBe('FORBIDDEN');
    const me = await h.app.inject({ method: 'GET', url: '/api/auth/me?app=admin', headers: { cookie: adminCookie } });
    expect(me.json().user.role).toBe('user');
  });
});

describe('logout and sessions', () => {
  it('POST /api/auth/logout deletes the session for real and clears the cookie', async () => {
    const h = await harness();
    const r = await signIn(h);
    const cookie = cookieHeader(sessionOf(r.cookies)!);
    const out = await h.app.inject({ method: 'POST', url: '/api/auth/logout?app=web', headers: { cookie, origin: WEB } });
    expect(out.statusCode).toBe(200);
    expect(out.json()).toEqual({ ok: true });
    const cleared = setCookies(out).find((c) => c.name === 'ugc_sid')!;
    expect(cleared.value).toBe('');
    expect(cleared.attrs).toContain('Max-Age=0');
    expect(h.db.sessions).toHaveLength(0);
    // The old cookie is useless even if somebody kept a copy.
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web', headers: { cookie } })).statusCode).toBe(401);
    expect((await h.app.inject({ method: 'GET', url: '/api/credit', headers: { cookie } })).statusCode).toBe(401);
  });

  it('logout without a session still answers ok; logging out of web does not end the admin session', async () => {
    const h = await harness({ adminEmails: ['boss@example.com'] });
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout?app=web' })).statusCode).toBe(200);
    const web = await signIn(h, { id: { email: 'boss@example.com', sub: 'b' } });
    const admin = await signIn(h, { app: 'admin', id: { email: 'boss@example.com', sub: 'b' } });
    const both = cookieHeader(sessionOf(web.cookies)!, sessionOf(admin.cookies, 'ugc_admin_sid')!);
    await h.app.inject({ method: 'POST', url: '/api/auth/logout?app=web', headers: { cookie: both } });
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web', headers: { cookie: both } })).statusCode).toBe(401);
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me?app=admin', headers: { cookie: both } })).statusCode).toBe(200);
  });

  it('a session stops working after SESSION_TTL_DAYS', async () => {
    const h = await harness();
    const r = await signIn(h);
    const cookie = cookieHeader(sessionOf(r.cookies)!);
    h.clock.now = new Date(h.clock.now.getTime() + 13 * 86_400_000);
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web', headers: { cookie } })).statusCode).toBe(200);
    h.clock.now = new Date(h.clock.now.getTime() + 2 * 86_400_000);
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web', headers: { cookie } })).statusCode).toBe(401);
  });

  it('COOKIE_SECURE adds Secure and the __Host- prefix (and the state cookie turns Secure)', async () => {
    const h = await harness({ cookieSecure: true });
    const r = await signIn(h);
    const session = r.cookies.find((c) => c.name === '__Host-ugc_sid')!;
    expect(session).toBeDefined();
    expect(session.attrs).toEqual(expect.arrayContaining(['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/']));
    expect(r.started.oauthCookie.attrs).toContain('Secure');
    const me = await h.app.inject({ method: 'GET', url: '/api/auth/me?app=web', headers: { cookie: cookieHeader(session) } });
    expect(me.statusCode).toBe(200);
  });
});

describe('customer routes: login required, data scoped to the owner', () => {
  async function twoUsers(h: Harness) {
    const a = await signIn(h, { id: { sub: 'sub-a', email: 'a@example.com', name: 'A' } });
    const b = await signIn(h, { id: { sub: 'sub-b', email: 'b@example.com', name: 'B' } });
    return { a: cookieHeader(sessionOf(a.cookies)!), b: cookieHeader(sessionOf(b.cookies)!) };
  }

  it('everything except the template gallery answers 401 without a session', async () => {
    const h = await harness();
    expect((await h.app.inject({ method: 'GET', url: '/api/templates' })).statusCode).toBe(200);
    for (const [method, url] of [
      ['POST', '/api/projects'],
      ['GET', '/api/projects'],
      ['GET', '/api/projects/some-id'],
      ['POST', '/api/projects/some-id/submit'],
      ['GET', '/api/projects/some-id/video'],
      ['GET', '/api/projects/some-id/images/img'],
      ['GET', '/api/projects/some-id/events'],
      ['GET', '/api/credit'],
    ] as const) {
      const res = await h.app.inject({ method, url, payload: method === 'POST' ? {} : undefined });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHORIZED');
    }
  });

  it('a project belongs to its creator: others get 404 (not 403) on read, submit, media and events; lists are separate', async () => {
    const h = await harness();
    const { a, b } = await twoUsers(h);
    const created = await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie: a, origin: WEB }, payload: { templateSlug: TEMPLATE.slug } });
    expect(created.statusCode).toBe(201);
    const id = created.json().project.id as string;
    const owner = h.db.users.find((u) => u.googleSub === 'sub-a')!;
    expect(h.db.projects[0]).toMatchObject({ userId: owner._id, creditAccountId: owner.creditAccountId });

    expect((await h.app.inject({ method: 'GET', url: `/api/projects/${id}`, headers: { cookie: a } })).statusCode).toBe(200);
    const list = await h.app.inject({ method: 'GET', url: '/api/projects', headers: { cookie: a } });
    expect(list.json().projects.map((p: { id: string }) => p.id)).toEqual([id]);

    const probes: [string, string, unknown?][] = [
      ['GET', `/api/projects/${id}`],
      ['POST', `/api/projects/${id}/submit`],
      ['GET', `/api/projects/${id}/video`],
      ['GET', `/api/projects/${id}/images/x`],
      ['GET', `/api/projects/${id}/events`],
    ];
    for (const [method, url] of probes) {
      const res = await h.app.inject({ method: method as 'GET' | 'POST', url, headers: { cookie: b, origin: WEB } });
      expect(res.statusCode, `${method} ${url}`).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    }
    const other = await h.app.inject({ method: 'GET', url: '/api/projects', headers: { cookie: b } });
    expect(other.json().projects).toEqual([]);
    // The same id answers exactly like an id that never existed (no hint that it exists).
    const missing = await h.app.inject({ method: 'GET', url: '/api/projects/does-not-exist', headers: { cookie: b } });
    expect(missing.json()).toEqual((await h.app.inject({ method: 'GET', url: `/api/projects/${id}`, headers: { cookie: b } })).json());
  });

  it('legacy projects (no owner) are invisible to every customer', async () => {
    const h = await harness();
    const { a } = await twoUsers(h);
    const legacy = await (h.app as unknown as { ready(): Promise<void> }).ready().then(() =>
      // created like before login existed: no userId, shared wallet
      (h.db.projects.push({
        _id: 'legacy-1',
        title: 'Cũ',
        templateSlug: TEMPLATE.slug,
        templateVersion: null,
        status: 'completed',
        inputValues: {},
        note: '',
        referenceImages: [],
        creditAccountId: 'default',
        activeRunId: null,
        debug: false,
        stub: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        completedAt: new Date(),
      }), 'legacy-1'),
    );
    expect((await h.app.inject({ method: 'GET', url: `/api/projects/${legacy}`, headers: { cookie: a } })).statusCode).toBe(404);
    const list = await h.app.inject({ method: 'GET', url: '/api/projects', headers: { cookie: a } });
    expect(list.json().projects).toEqual([]);
  });

  it('GET /api/credit is the caller\'s own wallet', async () => {
    const h = await harness();
    const { a, b } = await twoUsers(h);
    h.db.accounts.find((x) => x._id === h.db.users.find((u) => u.googleSub === 'sub-b')!.creditAccountId)!.balance = 77;
    const ra = await h.app.inject({ method: 'GET', url: '/api/credit', headers: { cookie: a } });
    const rb = await h.app.inject({ method: 'GET', url: '/api/credit', headers: { cookie: b } });
    expect(ra.json().balance).toBe(5000);
    expect(rb.json().balance).toBe(77);
    expect(ra.json().accountId).not.toBe(rb.json().accountId);
  });
});

describe('CSRF (Origin check) and CORS', () => {
  it('refuses unsafe requests from another origin even with a valid session; allows the front-ends and non-browser callers', async () => {
    const h = await harness();
    const r = await signIn(h);
    const cookie = cookieHeader(sessionOf(r.cookies)!);
    const payload = { templateSlug: TEMPLATE.slug };
    const evil = await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie, origin: 'http://evil.example' }, payload });
    expect(evil.statusCode).toBe(403);
    expect(evil.json().error.code).toBe('FORBIDDEN');
    expect(h.db.projects).toHaveLength(0);
    expect((await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie, origin: 'null' }, payload })).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie, referer: 'http://evil.example/page' }, payload })).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie, 'sec-fetch-site': 'cross-site' }, payload })).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie, origin: WEB }, payload })).statusCode).toBe(201);
    expect((await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie, origin: `${WEB}/` }, payload })).statusCode).toBe(201);
    expect((await h.app.inject({ method: 'POST', url: '/api/projects', headers: { cookie }, payload })).statusCode).toBe(201);
    // Logout is protected too.
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout?app=web', headers: { cookie, origin: 'http://evil.example' } })).statusCode).toBe(403);
    expect(h.db.sessions).toHaveLength(1);
  });

  it('CORS allows credentials only for the two front-ends (never *)', async () => {
    const h = await harness();
    for (const origin of [WEB, ADMIN]) {
      const pre = await h.app.inject({
        method: 'OPTIONS',
        url: '/api/projects',
        headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
      });
      expect(pre.statusCode).toBe(204);
      expect(pre.headers['access-control-allow-origin']).toBe(origin);
      expect(pre.headers['access-control-allow-credentials']).toBe('true');
      const get = await h.app.inject({ method: 'GET', url: '/api/templates', headers: { origin } });
      expect(get.headers['access-control-allow-origin']).toBe(origin);
      expect(get.headers['access-control-allow-credentials']).toBe('true');
    }
    const evil = await h.app.inject({ method: 'GET', url: '/api/templates', headers: { origin: 'http://evil.example' } });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('/internal is not affected by sessions', () => {
  it('still needs the service token; a user cookie does not replace it, and the token does not need a cookie', async () => {
    const h = await harness();
    const r = await signIn(h);
    const cookie = cookieHeader(sessionOf(r.cookies)!);
    const noToken = await h.app.inject({ method: 'GET', url: '/internal/projects/x/context', headers: { cookie } });
    expect(noToken.statusCode).toBe(401);
    const withToken = await h.app.inject({ method: 'GET', url: '/internal/projects/x/context', headers: { 'x-service-token': 'internal-token' } });
    expect([401, 403]).not.toContain(withToken.statusCode);
  });
});

describe('AUTH_REQUIRED=false (internal testing escape hatch)', () => {
  it('lets requests through as the legacy owner and says so in the log', async () => {
    const h = await harness({ config: { AUTH_REQUIRED: false } });
    expect((await h.app.inject({ method: 'GET', url: '/api/projects' })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/templates' })).statusCode).not.toBe(401);
    expect(JSON.stringify(h.logs)).toContain('AUTH_REQUIRED=false');
  });
});

describe('settings, cookies', () => {
  it('generates a random SESSION_SECRET per run when missing, with a warning', () => {
    const warnings: unknown[][] = [];
    const logger = { warn: (...args: unknown[]) => warnings.push(args) };
    const a = resolveAuthSettings({ NODE_ENV: 'development', WEB_ORIGIN: WEB } as never, logger as never);
    const b = resolveAuthSettings({ NODE_ENV: 'development', WEB_ORIGIN: WEB } as never, logger as never);
    expect(a.sessionSecret.length).toBeGreaterThanOrEqual(32);
    expect(a.sessionSecret).not.toBe(b.sessionSecret);
    expect(JSON.stringify(warnings)).toContain('SESSION_SECRET');
    expect(a.frontendUrl).toEqual({ web: WEB, admin: ADMIN });
    expect(a.cookieSecure).toBe(false);
    expect(a.required).toBe(true);
  });

  it('uses the configured secret and front-end URLs (trailing slash stripped; defaults to the CORS origins)', () => {
    const s = resolveAuthSettings(
      {
        NODE_ENV: 'development',
        WEB_ORIGIN: 'http://w',
        ADMIN_ORIGIN: 'http://a',
        FRONTEND_URL: 'https://app.example.com/',
        SESSION_SECRET: SESSION_SECRET,
        SESSION_TTL_DAYS: 3,
        NEW_USER_CREDIT: 10,
        ADMIN_EMAILS: ['x@y.zz'],
        COOKIE_SECURE: true,
      } as never,
      { warn: () => {} } as never,
    );
    expect(s).toMatchObject({
      sessionSecret: SESSION_SECRET,
      sessionTtlMs: 3 * 86_400_000,
      newUserCredit: 10,
      adminEmails: ['x@y.zz'],
      cookieSecure: true,
      frontendUrl: { web: 'https://app.example.com', admin: 'http://a' },
    });
  });

  it('cookie helpers: strict value charset, HttpOnly + SameSite=Lax always, parse tolerates junk', () => {
    expect(serializeCookie('ugc_sid', 'abc-DEF_123', { maxAgeSec: 60, secure: false })).toBe(
      'ugc_sid=abc-DEF_123; Path=/; Max-Age=60; HttpOnly; SameSite=Lax',
    );
    expect(() => serializeCookie('ugc_sid', 'a;b', { maxAgeSec: 1, secure: false })).toThrow();
    expect(() => serializeCookie('ugc sid', 'a', { maxAgeSec: 1, secure: false })).toThrow();
    expect(clearCookie('ugc_sid', { secure: true })).toContain('Max-Age=0');
    expect(parseCookies('a=1; b=2; =x; junk; a=3; c="q"')).toEqual({ a: '1', b: '2', c: 'q' });
    expect(parseCookies(undefined)).toEqual({});
  });
});
