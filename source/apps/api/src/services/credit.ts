import type { CreditRef, CreditRepo } from '@ugc/db';

/** Call settlement only after winning the generation's terminal status guard.
 * These repository operations are not independently idempotent/transactional.
 */
export interface CreditService {
  reserve: CreditRepo['reserve'];
  finalize: CreditRepo['deduct'];
  refund(amount: number, ref?: CreditRef): Promise<Awaited<ReturnType<CreditRepo['refund']>> | null>;
}

/** T-015 should use createGenerationWithReserve for insert + compensation, not reserve twice. */
export function createCreditService(repo: Pick<CreditRepo, 'reserve' | 'deduct' | 'refund'>): CreditService {
  return {
    reserve: (cost, ref) => repo.reserve(cost, ref),
    finalize: (estimatedCost, actualCost, ref) => repo.deduct(estimatedCost, actualCost, ref),
    refund: (amount, ref) => (amount === 0 ? Promise.resolve(null) : repo.refund(amount, ref)),
  };
}
