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
});
