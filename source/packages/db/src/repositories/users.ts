// Users (T-933): Google accounts. Identity = `googleSub`; each user owns one credit account that is
// created together with the user. Race-safe without transactions: the unique `googleSub` index lets
// exactly one concurrent first login create the user (and, only then, the wallet).
import {
  AppError,
  CreditAccountSchema,
  LedgerEntrySchema,
  UserSchema,
  normalizeEmail,
  userCreditAccountId,
  type User,
} from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { isDuplicateKeyError, newId } from '../util.js';

export type GoogleProfile = {
  /** Stable Google subject id (the identity). */
  googleSub: string;
  email: string;
  name: string;
  picture: string | null;
};

export type UpsertGoogleUserInput = {
  profile: GoogleProfile;
  /** Balance of the wallet of a NEW user (env `NEW_USER_CREDIT`). Never applied to an existing user. */
  newUserCredit: number;
  now?: Date;
};

export type UpsertGoogleUserResult = { user: User; created: boolean };

export const WELCOME_CREDIT_NOTE = 'Tặng credit khi đăng ký';

export function createUsersRepo(c: DbCollections) {
  const users = c.users;

  /**
   * Create the wallet if it does not exist. `$setOnInsert` means a second call (a retry after a crash
   * between "user inserted" and "wallet created", or any later login) never adds credit again; the
   * welcome ledger row is written only by the call that really created the wallet.
   */
  async function ensureWallet(user: User, initialBalance: number, now: Date): Promise<boolean> {
    const doc = CreditAccountSchema.parse({
      _id: user.creditAccountId,
      name: user.email,
      balance: initialBalance,
      updatedAt: now,
    });
    const { _id, ...rest } = doc;
    let created: boolean;
    try {
      const res = await c.creditAccounts.updateOne({ _id }, { $setOnInsert: rest }, { upsert: true });
      created = res.upsertedCount > 0;
    } catch (err) {
      // Two concurrent upserts of the same _id: the other one created it (and wrote the ledger row).
      if (isDuplicateKeyError(err)) return false;
      throw err;
    }
    if (created && initialBalance > 0) {
      await c.creditLedger.insertOne(
        LedgerEntrySchema.parse({
          _id: newId(),
          accountId: user.creditAccountId,
          runId: null,
          generationId: null,
          type: 'refund',
          amount: initialBalance,
          balanceAfter: initialBalance,
          note: WELCOME_CREDIT_NOTE,
          createdAt: now,
        }),
      );
    }
    return created;
  }

  return {
    getById(id: string): Promise<User | null> {
      return users.findOne({ _id: id });
    },

    getByGoogleSub(googleSub: string): Promise<User | null> {
      return users.findOne({ googleSub });
    },

    getByEmail(email: string): Promise<User | null> {
      return users.findOne({ emailLower: normalizeEmail(email) });
    },

    /** Admin-only user directory; callers must map documents to a safe DTO before returning them. */
    list(): Promise<User[]> {
      return users.find({}).sort({ createdAt: -1, _id: -1 }).toArray();
    },

    /**
     * Sign-in: find the user by `googleSub` (refresh name/picture/email/lastLoginAt) or create it with
     * its own wallet. Idempotent and safe when two callbacks of a brand-new account run at once.
     */
    async upsertFromGoogle(input: UpsertGoogleUserInput): Promise<UpsertGoogleUserResult> {
      const now = input.now ?? new Date();
      const { profile } = input;
      const emailLower = normalizeEmail(profile.email);

      const existing = await users.findOne({ googleSub: profile.googleSub });
      if (existing) {
        const user = await refresh(existing, profile, emailLower, now);
        // Heals a user whose wallet was never created (crash after the insert): no-op otherwise.
        await ensureWallet(user, input.newUserCredit, now);
        return { user, created: false };
      }

      const id = newId();
      const doc = UserSchema.parse({
        _id: id,
        googleSub: profile.googleSub,
        email: profile.email,
        emailLower,
        name: profile.name,
        picture: profile.picture,
        creditAccountId: userCreditAccountId(id),
        createdAt: now,
        lastLoginAt: now,
      } satisfies User);
      try {
        await users.insertOne(doc);
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err;
        // Lost the race for the same googleSub: the winner creates the wallet, we just sign in.
        const winner = await users.findOne({ googleSub: profile.googleSub });
        if (winner) {
          return { user: await refresh(winner, profile, emailLower, now), created: false };
        }
        // Not the same googleSub: another account already owns this email address.
        throw new AppError('INVALID_PARAMS', 'Email này đã được dùng bởi tài khoản khác.');
      }
      await ensureWallet(doc, input.newUserCredit, now);
      return { user: doc, created: true };
    },
  };

  async function refresh(existing: User, profile: GoogleProfile, emailLower: string, now: Date): Promise<User> {
    const base = { name: profile.name, picture: profile.picture, lastLoginAt: now };
    const changed: Partial<User> = { ...base };
    if (existing.emailLower !== emailLower) {
      changed.email = profile.email;
      changed.emailLower = emailLower;
    }
    try {
      await users.updateOne({ _id: existing._id }, { $set: changed });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      // The new email already belongs to someone else: keep the stored email, only refresh the rest.
      await users.updateOne({ _id: existing._id }, { $set: base });
      return { ...existing, ...base };
    }
    return { ...existing, ...changed };
  }
}

export type UsersRepo = ReturnType<typeof createUsersRepo>;
