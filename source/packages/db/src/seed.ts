// Startup seed (contract 02): idempotent, never overwrites an existing balance.
import { CreditAccountSchema, DEFAULT_CREDIT_ACCOUNT_ID } from '@ugc/core';
import type { Db } from 'mongodb';
import { getCollections } from './collections.js';
import { ensureIndexes } from './indexes.js';

export type SeedOptions = {
  /** env DEFAULT_CREDIT_BALANCE — only used when the account is created. */
  defaultCreditBalance: number;
};

/** Create `credit_accounts.default` if missing. Returns true if it was created. */
export async function seedDefaults(db: Db, opts: SeedOptions): Promise<boolean> {
  const { creditAccounts } = getCollections(db);
  const doc = CreditAccountSchema.parse({
    _id: DEFAULT_CREDIT_ACCOUNT_ID,
    name: 'Default',
    balance: opts.defaultCreditBalance,
    updatedAt: new Date(),
  });
  const { _id, ...rest } = doc;
  const res = await creditAccounts.updateOne({ _id }, { $setOnInsert: rest }, { upsert: true });
  return res.upsertedCount > 0;
}

/** `ensureIndexes` + `seedDefaults` — what api runs at boot. */
export async function seed(db: Db, opts: SeedOptions): Promise<void> {
  await ensureIndexes(db);
  await seedDefaults(db, opts);
}
