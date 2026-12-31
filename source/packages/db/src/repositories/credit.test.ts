// T-954: admin top-up of one wallet — only that wallet moves, with a ledger row, and a failed ledger
// write takes the credit back. In-memory collections, no Mongo.
import type { CreditAccount, LedgerEntry } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import type { DbCollections } from '../collections.js';
import { createCreditRepo } from './credit.js';

function fake(opts: { ledgerDown?: boolean } = {}) {
  const accounts: CreditAccount[] = ['default', 'user:u1', 'user:u2'].map((_id) => ({
    _id,
    name: _id,
    balance: 100,
    updatedAt: new Date(),
  }));
  const ledger: LedgerEntry[] = [];
  const collections = {
    creditAccounts: {
      async findOneAndUpdate(q: { _id: string; balance?: { $gte: number } }, u: { $inc: { balance: number } }) {
        const doc = accounts.find((a) => a._id === q._id && a.balance >= (q.balance?.$gte ?? -Infinity));
        if (!doc) return null;
        doc.balance += u.$inc.balance;
        return { ...doc };
      },
      async countDocuments(q: { _id: string }) {
        return accounts.filter((a) => a._id === q._id).length;
      },
    },
    creditLedger: {
      async insertOne(doc: LedgerEntry) {
        if (opts.ledgerDown) throw new Error('ledger down');
        ledger.push(doc);
      },
    },
  } as unknown as DbCollections;
  const balances = () => Object.fromEntries(accounts.map((a) => [a._id, a.balance]));
  return { repo: createCreditRepo(collections), balances, ledger };
}

describe('credit.adjust top-up (T-954)', () => {
  it('adds to the given wallet only and writes one ledger row', async () => {
    const { repo, balances, ledger } = fake();
    await expect(repo.adjust(25, { accountId: 'user:u1', note: 'gift' })).resolves.toMatchObject({ balance: 125 });
    expect(balances()).toEqual({ default: 100, 'user:u1': 125, 'user:u2': 100 });
    expect(ledger).toMatchObject([{ accountId: 'user:u1', type: 'refund', amount: 25, balanceAfter: 125 }]);
  });

  it('takes the credit back when the ledger write fails', async () => {
    const { repo, balances } = fake({ ledgerDown: true });
    await expect(repo.adjust(25, { accountId: 'user:u1', note: 'gift' })).rejects.toThrow('ledger down');
    expect(balances()).toEqual({ default: 100, 'user:u1': 100, 'user:u2': 100 });
  });
});
