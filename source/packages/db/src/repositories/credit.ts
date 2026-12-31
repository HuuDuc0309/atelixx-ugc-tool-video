// Credit with single-document atomic updates + ledger (contract 02, no transactions).
// Invariant: balance never goes below 0 through this repo (all debits are guarded by $gte).
import {
  AppError,
  DEFAULT_CREDIT_ACCOUNT_ID,
  LedgerEntrySchema,
  type CreditAccount,
  type LedgerEntry,
  type LedgerType,
} from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { clampLimit, newId, pageByCreatedAt } from '../util.js';

export type CreditRef = {
  /** default 'default' */
  accountId?: string;
  runId?: string | null;
  generationId?: string | null;
  note?: string;
};

export type CreditResult = { balance: number; ledger: LedgerEntry };

function assertAmount(name: string, v: number, allowZero: boolean): void {
  if (!Number.isFinite(v) || v < 0 || (!allowZero && v === 0)) {
    throw new RangeError(`@ugc/db credit: invalid ${name} ${v}`);
  }
}

/** Attach a failed-compensation error to the original error (no-op for non-objects). */
export function attachCompensationError(err: unknown, compErr: unknown): void {
  if (typeof err === 'object' && err !== null) {
    Object.defineProperty(err, 'compensationError', {
      value: compErr,
      enumerable: false,
      configurable: true,
    });
  }
}

export function createCreditRepo(c: DbCollections) {
  const accounts = c.creditAccounts;
  const ledger = c.creditLedger;

  async function writeLedger(
    type: LedgerType,
    amount: number,
    balanceAfter: number,
    ref: CreditRef,
  ): Promise<LedgerEntry> {
    const doc = LedgerEntrySchema.parse({
      _id: newId(),
      accountId: ref.accountId ?? DEFAULT_CREDIT_ACCOUNT_ID,
      runId: ref.runId ?? null,
      generationId: ref.generationId ?? null,
      type,
      amount,
      balanceAfter,
      note: ref.note ?? '',
      createdAt: new Date(),
    } satisfies LedgerEntry);
    await ledger.insertOne(doc);
    return doc;
  }

  /** `$inc` balance by +amount (unguarded credit). Throws NOT_FOUND if account is missing. */
  async function credit(accountId: string, amount: number): Promise<number> {
    const acc = await accounts.findOneAndUpdate(
      { _id: accountId },
      { $inc: { balance: amount }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!acc) throw new AppError('NOT_FOUND');
    return acc.balance;
  }

  /** Guarded debit: only if balance >= amount. Throws INSUFFICIENT_CREDIT / NOT_FOUND. */
  async function debit(accountId: string, amount: number): Promise<number> {
    const acc = await accounts.findOneAndUpdate(
      { _id: accountId, balance: { $gte: amount } },
      { $inc: { balance: -amount }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (acc) return acc.balance;
    const exists = await accounts.countDocuments({ _id: accountId }, { limit: 1 });
    throw new AppError(exists ? 'INSUFFICIENT_CREDIT' : 'NOT_FOUND');
  }

  async function balanceOf(accountId: string): Promise<number> {
    const acc = await accounts.findOne({ _id: accountId });
    if (!acc) throw new AppError('NOT_FOUND');
    return acc.balance;
  }

  return {
    getAccount(accountId: string = DEFAULT_CREDIT_ACCOUNT_ID): Promise<CreditAccount | null> {
      return accounts.findOne({ _id: accountId });
    },

    /** Current balance; throws NOT_FOUND if the account does not exist. */
    async getBalance(accountId: string = DEFAULT_CREDIT_ACCOUNT_ID): Promise<number> {
      const acc = await accounts.findOne({ _id: accountId });
      if (!acc) throw new AppError('NOT_FOUND');
      return acc.balance;
    },

    /**
     * Reserve `cost` (contract 02): guarded `$inc:-cost` then ledger `reserve` (amount = -cost).
     * Throws `AppError('INSUFFICIENT_CREDIT')` without touching the balance if not enough.
     */
    async reserve(cost: number, ref: CreditRef = {}): Promise<CreditResult> {
      assertAmount('cost', cost, true);
      const accountId = ref.accountId ?? DEFAULT_CREDIT_ACCOUNT_ID;
      const balance = await debit(accountId, cost);
      try {
        return { balance, ledger: await writeLedger('reserve', -cost, balance, ref) };
      } catch (err) {
        // T-904: never keep a debit that has no ledger row. Best-effort give the money back,
        // then surface the original error. If the compensation itself fails (Mongo down),
        // it is attached as `compensationError` so the caller can log it for reconciliation.
        if (cost > 0) {
          try {
            await credit(accountId, cost);
          } catch (compErr) {
            attachCompensationError(err, compErr);
          }
        }
        throw err;
      }
    },

    /**
     * Return `amount` (> 0): ledger `refund` + `$inc:+amount`.
     *
     * Idempotent per generation (T-904): when `ref.generationId` is set, only one `refund`
     * ledger row may exist for it; a repeat call returns the existing row and credits nothing.
     * Order: check existing → insert ledger intent → claim check → `$inc` → fix `balanceAfter`.
     * The intent is removed if the `$inc` fails, so a retry still works.
     * Residual risk (no transaction on standalone Mongo, no unique index): a process crash
     * between the ledger insert and the `$inc` leaves a refund row without the credit
     * (customer under-refunded, never double-refunded) — reconcile from the ledger.
     */
    async refund(amount: number, ref: CreditRef = {}): Promise<CreditResult> {
      assertAmount('amount', amount, false);
      const accountId = ref.accountId ?? DEFAULT_CREDIT_ACCOUNT_ID;
      const generationId = ref.generationId ?? null;

      const firstRefund = () =>
        ledger.findOne({ generationId, type: 'refund' }, { sort: { $natural: 1 } });
      const alreadyRefunded = async (existing: LedgerEntry): Promise<CreditResult> => ({
        balance: await balanceOf(accountId),
        ledger: existing,
      });

      if (generationId === null) {
        // Nothing to key idempotency on (e.g. compensation of a never-inserted generation).
        const balance = await credit(accountId, amount);
        return { balance, ledger: await writeLedger('refund', amount, balance, ref) };
      }

      const prior = await firstRefund();
      if (prior) return alreadyRefunded(prior);

      // Intent row first; balanceAfter is the expected value and is corrected after the `$inc`.
      const intent = await writeLedger('refund', amount, (await balanceOf(accountId)) + amount, ref);
      // Concurrent callers: the earliest inserted row wins, the others withdraw their intent.
      const winner = await firstRefund();
      if (winner && winner._id !== intent._id) {
        await ledger.deleteOne({ _id: intent._id }).catch(() => undefined);
        return alreadyRefunded(winner);
      }

      let balance: number;
      try {
        balance = await credit(accountId, amount);
      } catch (err) {
        await ledger.deleteOne({ _id: intent._id }).catch(() => undefined);
        throw err;
      }
      await ledger.updateOne({ _id: intent._id }, { $set: { balanceAfter: balance } }).catch(() => undefined);
      return { balance, ledger: { ...intent, balanceAfter: balance } };
    },

    /**
     * Settle a reservation when the generation succeeded (contract 02):
     * ledger `deduct` with amount 0 (the reserve already took `estimatedCost`); if
     * `actualCost < estimatedCost` the difference is refunded (`$inc` + ledger `refund`).
     * `actualCost > estimatedCost` is NOT charged extra (balance must never go negative);
     * the deduct note records it.
     */
    async deduct(
      estimatedCost: number,
      actualCost: number,
      ref: CreditRef = {},
    ): Promise<{ balance: number; deduct: LedgerEntry; refund: LedgerEntry | null }> {
      assertAmount('estimatedCost', estimatedCost, true);
      assertAmount('actualCost', actualCost, true);
      const accountId = ref.accountId ?? DEFAULT_CREDIT_ACCOUNT_ID;
      const current = await accounts.findOne({ _id: accountId });
      if (!current) throw new AppError('NOT_FOUND');
      const over = actualCost > estimatedCost;
      const deductNote = [
        ref.note ?? '',
        `estimated=${estimatedCost} actual=${actualCost}${over ? ' (over estimate, not charged)' : ''}`,
      ]
        .filter(Boolean)
        .join(' · ');
      const deduct = await writeLedger('deduct', 0, current.balance, { ...ref, note: deductNote });
      if (actualCost < estimatedCost) {
        const diff = estimatedCost - actualCost;
        const balance = await credit(accountId, diff);
        const refund = await writeLedger('refund', diff, balance, {
          ...ref,
          note: `refund difference estimated-actual`,
        });
        return { balance, deduct, refund };
      }
      return { balance: current.balance, deduct, refund: null };
    },

    /**
     * Admin adjust (contract 05): amount > 0 → `$inc` + ledger `refund`;
     * amount < 0 → guarded debit (INSUFFICIENT_CREDIT if it would go negative) + ledger `deduct`.
     */
    async adjust(amount: number, ref: CreditRef & { note: string }): Promise<CreditResult> {
      if (!Number.isFinite(amount) || amount === 0) {
        throw new AppError('INVALID_PARAMS', 'Số credit điều chỉnh phải khác 0.');
      }
      const accountId = ref.accountId ?? DEFAULT_CREDIT_ACCOUNT_ID;
      if (amount > 0) {
        const balance = await credit(accountId, amount);
        try {
          return { balance, ledger: await writeLedger('refund', amount, balance, ref) };
        } catch (err) {
          // T-954: never keep a top-up that has no ledger row, or the admin's retry after the error
          // would add it twice. The take-back is guarded (balance stays >= 0); if it fails too it is
          // attached as `compensationError` for reconciliation.
          try {
            await debit(accountId, amount);
          } catch (compErr) {
            attachCompensationError(err, compErr);
          }
          throw err;
        }
      }
      const balance = await debit(accountId, -amount);
      return { balance, ledger: await writeLedger('deduct', amount, balance, ref) };
    },

    /** Ledger entries newest first. */
    async listLedger(
      opts: { accountId?: string; limit?: number; cursor?: Date | null } = {},
    ): Promise<{ items: LedgerEntry[]; nextCursor: Date | null }> {
      const limit = clampLimit(opts.limit, 50, 200);
      const docs = await ledger
        .find({
          accountId: opts.accountId ?? DEFAULT_CREDIT_ACCOUNT_ID,
          ...(opts.cursor ? { createdAt: { $lt: opts.cursor } } : {}),
        })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .toArray();
      return pageByCreatedAt(docs, limit);
    },

    listLedgerByGeneration(generationId: string): Promise<LedgerEntry[]> {
      return ledger.find({ generationId }).sort({ createdAt: 1, _id: 1 }).toArray();
    },
  };
}

export type CreditRepo = ReturnType<typeof createCreditRepo>;
