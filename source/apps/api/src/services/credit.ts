import type { CreditRef, CreditRepo } from '@ugc/db';

/** Call settlement only after winning the generation's terminal status guard.
 * These repository operations are not independently idempotent/transactional.
 */
export interface CreditService {
  reserve: CreditRepo['reserve'];
  finalize: CreditRepo['deduct'];
  refund(amount: number, ref?: CreditRef): Promise<Awaited<ReturnType<CreditRepo['refund']>> | null>;
  /**
   * T-927: charge `amount` credit ON TOP of the reservation (the voice-over: `finalize` never charges
   * beyond the reservation). Guarded debit (balance never goes negative → `INSUFFICIENT_CREDIT`) +
   * ledger `deduct` with a negative amount. Idempotent per `(generationId, note)`: a second call with
   * the same pair returns `false` without touching the balance (BullMQ retry / rescue after a crash).
   */
  charge(amount: number, ref: CreditRef & { generationId: string; note: string }): Promise<boolean>;
}

type ChargeRepo = Pick<CreditRepo, 'adjust' | 'listLedgerByGeneration'>;

/** T-015 should use createGenerationWithReserve for insert + compensation, not reserve twice. */
export function createCreditService(
  repo: Pick<CreditRepo, 'reserve' | 'deduct' | 'refund'> & Partial<ChargeRepo>,
): CreditService {
  return {
    reserve: (cost, ref) => repo.reserve(cost, ref),
    finalize: (estimatedCost, actualCost, ref) => repo.deduct(estimatedCost, actualCost, ref),
    refund: (amount, ref) => (amount === 0 ? Promise.resolve(null) : repo.refund(amount, ref)),
    async charge(amount, ref) {
      if (!repo.adjust || !repo.listLedgerByGeneration) throw new Error('credit repo cannot charge (adjust missing)');
      if (!Number.isFinite(amount) || amount <= 0) return false;
      const entries = await repo.listLedgerByGeneration(ref.generationId);
      if (entries.some((entry) => entry.type === 'deduct' && entry.amount < 0 && entry.note === ref.note)) return false;
      await repo.adjust(-amount, ref);
      return true;
    },
  };
}
