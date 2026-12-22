import { describe, expect, it, vi } from 'vitest';
import { createCreditService } from './credit.js';

describe('CreditService', () => {
  it('delegates reserve and finalize to the repo unchanged', async () => {
    const repo = { reserve: vi.fn(), deduct: vi.fn(), refund: vi.fn() };
    const service = createCreditService(repo);
    await service.reserve(100, { generationId: 'g' });
    await service.finalize(100, 80, { generationId: 'g' });
    expect(repo.reserve).toHaveBeenCalledWith(100, { generationId: 'g' });
    expect(repo.deduct).toHaveBeenCalledWith(100, 80, { generationId: 'g' });
  });

  it('skips refund(0), which the repo rejects', async () => {
    const repo = { reserve: vi.fn(), deduct: vi.fn(), refund: vi.fn() };
    const service = createCreditService(repo);
    await expect(service.refund(0, { generationId: 'g' })).resolves.toBeNull();
    expect(repo.refund).not.toHaveBeenCalled();
    await service.refund(5, { generationId: 'g' });
    expect(repo.refund).toHaveBeenCalledWith(5, { generationId: 'g' });
  });

  describe('charge (T-927: voice credit on top of the reservation)', () => {
    const ref = { accountId: 'acct', runId: 'r', generationId: 'g', note: 'voice-over' };

    it('debits through the guarded adjust (negative amount) once per (generationId, note)', async () => {
      const ledger: { type: string; amount: number; note: string }[] = [];
      const adjust = vi.fn(async (amount: number, r: { note: string }) => {
        ledger.push({ type: 'deduct', amount, note: r.note });
        return { balance: 1 } as never;
      });
      const repo = {
        reserve: vi.fn(), deduct: vi.fn(), refund: vi.fn(), adjust,
        listLedgerByGeneration: vi.fn(async () => ledger as never),
      };
      const service = createCreditService(repo as never);
      expect(await service.charge(22, ref)).toBe(true);
      expect(adjust).toHaveBeenCalledWith(-22, ref);
      // retry / rescue after a crash: same generation + note → no second debit
      expect(await service.charge(22, ref)).toBe(false);
      expect(adjust).toHaveBeenCalledTimes(1);
      // another purpose on the same generation is a different charge
      expect(await service.charge(5, { ...ref, note: 'other' })).toBe(true);
    });

    it('ignores a zero/invalid amount and propagates INSUFFICIENT_CREDIT', async () => {
      const adjust = vi.fn(async () => {
        throw new Error('INSUFFICIENT_CREDIT');
      });
      const service = createCreditService({ reserve: vi.fn(), deduct: vi.fn(), refund: vi.fn(), adjust, listLedgerByGeneration: vi.fn(async () => []) } as never);
      expect(await service.charge(0, ref)).toBe(false);
      expect(await service.charge(Number.NaN, ref)).toBe(false);
      expect(adjust).not.toHaveBeenCalled();
      await expect(service.charge(10, ref)).rejects.toThrow('INSUFFICIENT_CREDIT');
    });

    it('a repo without adjust cannot charge (wiring error is loud)', async () => {
      const service = createCreditService({ reserve: vi.fn(), deduct: vi.fn(), refund: vi.fn() });
      await expect(service.charge(10, ref)).rejects.toThrow(/adjust/);
    });
  });
});
