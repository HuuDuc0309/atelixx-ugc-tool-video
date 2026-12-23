import { describe, expect, it } from 'vitest';
import {
  AUTH_LOGIN_ERROR_MESSAGES,
  AuthGoogleQuerySchema,
  AuthMeResSchema,
  SESSION_COOKIE_NAME,
  UserSchema,
  SessionSchema,
  authLoginErrorMessage,
  isAdminEmail,
  normalizeEmail,
  parseAdminEmails,
  safeReturnTo,
  userCreditAccountId,
} from './index.js';

describe('safeReturnTo (open-redirect guard)', () => {
  it('keeps plain in-site paths, with query and hash', () => {
    expect(safeReturnTo('/')).toBe('/');
    expect(safeReturnTo('/project/abc-123')).toBe('/project/abc-123');
    expect(safeReturnTo('/videos?x=1#top')).toBe('/videos?x=1#top');
    expect(safeReturnTo('/?mau=counter-promo')).toBe('/?mau=counter-promo');
  });

  it.each([
    ['//evil.com'],
    ['///evil.com'],
    ['https://evil.com'],
    ['http://evil.com/x'],
    ['evil.com'],
    ['javascript:alert(1)'],
    ['/\\evil.com'],
    ['\\\\evil.com'],
    ['/%2F/evil.com'],
    ['/%5Cevil.com'],
    ['/a/../../b'],
    ['/%2e%2e/etc'],
    ['/path with space'],
    ['/a\nb'],
    ['/a\u0000b'],
    ['/%00'],
    ['/%E0%A4%A'],
    [''],
  ])('rejects %j', (raw) => {
    expect(safeReturnTo(raw)).toBe('/');
  });

  it('rejects too long values and non-strings', () => {
    expect(safeReturnTo(`/${'a'.repeat(600)}`)).toBe('/');
    expect(safeReturnTo(undefined)).toBe('/');
    expect(safeReturnTo(null)).toBe('/');
  });
});

describe('admin allow-list', () => {
  it('parses comma / semicolon / space separated lists, lower-cased and unique', () => {
    expect(parseAdminEmails(' Thien@Example.com, duc@example.com;THIEN@example.com  lead@example.com ')).toEqual([
      'thien@example.com',
      'duc@example.com',
      'lead@example.com',
    ]);
    expect(parseAdminEmails('')).toEqual([]);
    expect(parseAdminEmails(undefined)).toEqual([]);
  });

  it('matches case-insensitively and exactly (no suffix / domain tricks)', () => {
    const list = parseAdminEmails('thien@example.com');
    expect(isAdminEmail('THIEN@Example.COM', list)).toBe(true);
    expect(isAdminEmail(' thien@example.com ', list)).toBe(true);
    expect(isAdminEmail('x.thien@example.com', list)).toBe(false);
    expect(isAdminEmail('thien@example.com.evil.io', list)).toBe(false);
    expect(isAdminEmail('', list)).toBe(false);
    expect(isAdminEmail('thien@example.com', [])).toBe(false);
    expect(normalizeEmail(' A@B.C ')).toBe('a@b.c');
  });
});

describe('auth schemas', () => {
  it('only web|admin are accepted as app (default web)', () => {
    expect(AuthGoogleQuerySchema.parse({}).app).toBe('web');
    expect(AuthGoogleQuerySchema.parse({ app: 'admin', returnTo: '/x' })).toEqual({ app: 'admin', returnTo: '/x' });
    expect(AuthGoogleQuerySchema.safeParse({ app: 'internal' }).success).toBe(false);
    expect(AuthGoogleQuerySchema.safeParse({ app: '' }).success).toBe(false);
  });

  it('web and admin use different session cookie names', () => {
    expect(SESSION_COOKIE_NAME.web).not.toBe(SESSION_COOKIE_NAME.admin);
  });

  it('AuthMeRes allows a null wallet', () => {
    const ok = AuthMeResSchema.safeParse({
      user: { id: 'u1', email: 'a@b.c', name: 'A', picture: null, role: 'user' },
      credit: null,
    });
    expect(ok.success).toBe(true);
    expect(
      AuthMeResSchema.safeParse({ user: { id: 'u1', email: 'a@b.c', name: 'A', picture: null, role: 'root' }, credit: null })
        .success,
    ).toBe(false);
  });

  it('User and Session documents validate; a project owner id is the user id', () => {
    const now = new Date();
    expect(
      UserSchema.safeParse({
        _id: 'u1',
        googleSub: '123',
        email: 'A@b.c',
        emailLower: 'a@b.c',
        name: 'A',
        picture: null,
        creditAccountId: userCreditAccountId('u1'),
        createdAt: now,
        lastLoginAt: now,
      }).success,
    ).toBe(true);
    expect(userCreditAccountId('u1')).toBe('user:u1');
    expect(SessionSchema.safeParse({ _id: 'h', userId: 'u1', app: 'web', createdAt: now, expiresAt: now }).success).toBe(
      true,
    );
    expect(SessionSchema.safeParse({ _id: 'h', userId: 'u1', app: 'other', createdAt: now, expiresAt: now }).success).toBe(
      false,
    );
  });

  it('login error text is generic Vietnamese; unknown codes fall back', () => {
    expect(authLoginErrorMessage(null)).toBeNull();
    expect(authLoginErrorMessage('forbidden')).toBe(AUTH_LOGIN_ERROR_MESSAGES.forbidden);
    expect(authLoginErrorMessage('<script>')).toBe(AUTH_LOGIN_ERROR_MESSAGES.failed);
  });
});
