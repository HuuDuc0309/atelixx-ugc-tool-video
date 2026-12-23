// In-memory doubles for the users / sessions repos (T-933): no Mongo needed. The fake enforces the same unique
// indexes as ensureIndexes (googleSub, emailLower) and yields between operations so concurrent calls interleave.
import type { CreditAccount, LedgerEntry, Session, User } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import type { DbCollections } from '../collections.js';
import { createSessionsRepo } from './sessions.js';
import { createUsersRepo, WELCOME_CREDIT_NOTE } from './users.js';

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const dup = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 });

function match<T extends object>(doc: T, query: Record<string, unknown>): boolean {
  return Object.entries(query).every(([key, cond]) => {
    const value = (doc as Record<string, unknown>)[key];
    if (cond && typeof cond === 'object' && '$gt' in (cond as object)) {
      return (value as Date) > (cond as { $gt: Date }).$gt;
    }
    return value === cond;
  });
}

function fake() {
  const users: User[] = [];
  const accounts: CreditAccount[] = [];
  const ledger: LedgerEntry[] = [];
  const sessions: Session[] = [];
  const c = {
    users: {
      async findOne(q: Record<string, unknown>) {
        await tick();
        return users.find((u) => match(u, q)) ?? null;
      },
      async insertOne(doc: User) {
        await tick();
        if (users.some((u) => u.googleSub === doc.googleSub || u.emailLower === doc.emailLower)) throw dup();
        users.push(doc);
      },
      async updateOne(q: Record<string, unknown>, u: { $set: Partial<User> }) {
        await tick();
        const doc = users.find((d) => match(d, q));
        if (!doc) return { matchedCount: 0 };
        const next = { ...doc, ...u.$set };
        if (users.some((o) => o !== doc && o.emailLower === next.emailLower)) throw dup();
        Object.assign(doc, u.$set);
        return { matchedCount: 1 };
      },
    },
    creditAccounts: {
      async updateOne(q: { _id: string }, u: { $setOnInsert: Omit<CreditAccount, '_id'> }) {
        await tick();
        if (accounts.some((a) => a._id === q._id)) return { upsertedCount: 0 };
        accounts.push({ _id: q._id, ...u.$setOnInsert });
        return { upsertedCount: 1 };
      },
    },
    creditLedger: {
      async insertOne(doc: LedgerEntry) {
        await tick();
        ledger.push(doc);
      },
    },
    sessions: {
      async insertOne(doc: Session) {
        sessions.push(doc);
      },
      async findOne(q: Record<string, unknown>) {
        return sessions.find((s) => match(s, q)) ?? null;
      },
      async deleteOne(q: { _id: string }) {
        const i = sessions.findIndex((s) => s._id === q._id);
        if (i >= 0) sessions.splice(i, 1);
        return { deletedCount: i >= 0 ? 1 : 0 };
      },
      async deleteMany(q: { userId: string }) {
        const before = sessions.length;
        for (let i = sessions.length - 1; i >= 0; i -= 1) if (sessions[i]!.userId === q.userId) sessions.splice(i, 1);
        return { deletedCount: before - sessions.length };
      },
    },
  };
  return { users, accounts, ledger, sessions, c: c as unknown as DbCollections };
}

const profile = (over: Partial<{ googleSub: string; email: string; name: string }> = {}) => ({
  googleSub: '1001',
  email: 'Mai@Example.com',
  name: 'Mai',
  picture: 'https://example.com/a.png',
  ...over,
});

describe('users repo: upsertFromGoogle', () => {
  it('first login creates the user + its own wallet with the starting credit and one ledger row', async () => {
    const f = fake();
    const repo = createUsersRepo(f.c);
    const { user, created } = await repo.upsertFromGoogle({ profile: profile(), newUserCredit: 5000 });
    expect(created).toBe(true);
    expect(user.emailLower).toBe('mai@example.com');
    expect(user.creditAccountId).toBe(`user:${user._id}`);
    expect(f.accounts).toHaveLength(1);
    expect(f.accounts[0]).toMatchObject({ _id: user.creditAccountId, balance: 5000 });
    expect(f.ledger).toHaveLength(1);
    expect(f.ledger[0]).toMatchObject({ accountId: user.creditAccountId, amount: 5000, note: WELCOME_CREDIT_NOTE });
  });

  it('a returning user gets no new wallet and no extra credit, profile + lastLoginAt refresh', async () => {
    const f = fake();
    const repo = createUsersRepo(f.c);
    const first = await repo.upsertFromGoogle({ profile: profile(), newUserCredit: 5000, now: new Date('2026-01-01') });
    f.accounts[0]!.balance = 120; // spent
    const again = await repo.upsertFromGoogle({
      profile: profile({ name: 'Mai Nguyen' }),
      newUserCredit: 5000,
      now: new Date('2026-02-01'),
    });
    expect(again.created).toBe(false);
    expect(again.user._id).toBe(first.user._id);
    expect(again.user.name).toBe('Mai Nguyen');
    expect(again.user.lastLoginAt).toEqual(new Date('2026-02-01'));
    expect(f.users).toHaveLength(1);
    expect(f.accounts).toHaveLength(1);
    expect(f.accounts[0]!.balance).toBe(120);
    expect(f.ledger).toHaveLength(1);
  });

  it('two simultaneous first logins create ONE user, ONE wallet and credit ONCE', async () => {
    const f = fake();
    const repo = createUsersRepo(f.c);
    const results = await Promise.all([
      repo.upsertFromGoogle({ profile: profile(), newUserCredit: 5000 }),
      repo.upsertFromGoogle({ profile: profile(), newUserCredit: 5000 }),
      repo.upsertFromGoogle({ profile: profile(), newUserCredit: 5000 }),
    ]);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(new Set(results.map((r) => r.user._id)).size).toBe(1);
    expect(f.users).toHaveLength(1);
    expect(f.accounts).toHaveLength(1);
    expect(f.accounts[0]!.balance).toBe(5000);
    expect(f.ledger).toHaveLength(1);
  });

  it('identity is googleSub: an email change updates the same user, a new sub with the same email is refused', async () => {
    const f = fake();
    const repo = createUsersRepo(f.c);
    const first = await repo.upsertFromGoogle({ profile: profile(), newUserCredit: 10 });
    const renamed = await repo.upsertFromGoogle({ profile: profile({ email: 'mai.new@example.com' }), newUserCredit: 10 });
    expect(renamed.user._id).toBe(first.user._id);
    expect(renamed.user.emailLower).toBe('mai.new@example.com');
    await expect(
      repo.upsertFromGoogle({ profile: profile({ googleSub: '2002', email: 'MAI.NEW@example.com' }), newUserCredit: 10 }),
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS' });
    expect(f.users).toHaveLength(1);
  });

  it('keeps the stored email when the new one belongs to another account', async () => {
    const f = fake();
    const repo = createUsersRepo(f.c);
    await repo.upsertFromGoogle({ profile: profile({ googleSub: '1', email: 'a@example.com' }), newUserCredit: 0 });
    const b = await repo.upsertFromGoogle({ profile: profile({ googleSub: '2', email: 'b@example.com' }), newUserCredit: 0 });
    const res = await repo.upsertFromGoogle({
      profile: profile({ googleSub: '2', email: 'a@example.com', name: 'B2' }),
      newUserCredit: 0,
    });
    expect(res.user._id).toBe(b.user._id);
    expect(res.user.email).toBe('b@example.com');
    expect(res.user.name).toBe('B2');
  });

  it('a zero starting credit creates the wallet without a ledger row; a crash before the wallet is healed on next login', async () => {
    const f = fake();
    const repo = createUsersRepo(f.c);
    await repo.upsertFromGoogle({ profile: profile(), newUserCredit: 0 });
    expect(f.accounts).toHaveLength(1);
    expect(f.ledger).toHaveLength(0);

    const g = fake();
    const repo2 = createUsersRepo(g.c);
    const { user } = await repo2.upsertFromGoogle({ profile: profile(), newUserCredit: 700 });
    g.accounts.length = 0; // simulate "user inserted, wallet never created"
    g.ledger.length = 0;
    await repo2.upsertFromGoogle({ profile: profile(), newUserCredit: 700 });
    expect(g.accounts).toHaveLength(1);
    expect(g.accounts[0]).toMatchObject({ _id: user.creditAccountId, balance: 700 });
  });
});

describe('sessions repo', () => {
  it('creates, finds only for the right app and before expiry, and deletes', async () => {
    const f = fake();
    const repo = createSessionsRepo(f.c);
    const now = new Date('2026-01-01T00:00:00Z');
    await repo.create({ id: 'h1', userId: 'u1', app: 'web', ttlMs: 60_000, now });
    expect(await repo.findValid('h1', 'web', new Date(now.getTime() + 1_000))).toMatchObject({ userId: 'u1' });
    expect(await repo.findValid('h1', 'admin', new Date(now.getTime() + 1_000))).toBeNull();
    expect(await repo.findValid('h1', 'web', new Date(now.getTime() + 61_000))).toBeNull();
    expect(await repo.findValid('nope', 'web', now)).toBeNull();
    expect(await repo.delete('h1')).toBe(true);
    expect(await repo.delete('h1')).toBe(false);
    expect(await repo.findValid('h1', 'web', now)).toBeNull();
  });

  it('deleteAllForUser removes every session of that user only', async () => {
    const f = fake();
    const repo = createSessionsRepo(f.c);
    await repo.create({ id: 'a', userId: 'u1', app: 'web', ttlMs: 1000 });
    await repo.create({ id: 'b', userId: 'u1', app: 'admin', ttlMs: 1000 });
    await repo.create({ id: 'c', userId: 'u2', app: 'web', ttlMs: 1000 });
    expect(await repo.deleteAllForUser('u1')).toBe(2);
    expect(f.sessions.map((s) => s._id)).toEqual(['c']);
  });
});
