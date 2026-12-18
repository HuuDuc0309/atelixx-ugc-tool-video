// Customer-facing text helpers: no technical words, Vietnamese only (contracts/13).
import { describe, expect, it } from 'vitest';
import { formatClock, formatCredit, formatDate, formatDuration, projectStatusLabel } from './format';

describe('format', () => {
  it('credit is a friendly sentence', () => {
    expect(formatCredit(12)).toBe('Còn 12 lượt');
    expect(formatCredit(0)).toBe('Còn 0 lượt');
    expect(formatCredit(-3)).toBe('Còn 0 lượt');
  });

  it('status labels never leak technical states', () => {
    for (const label of [
      projectStatusLabel('draft'),
      projectStatusLabel('running'),
      projectStatusLabel('completed'),
      projectStatusLabel('failed'),
    ]) {
      expect(label).not.toMatch(/draft|running|completed|failed|error/i);
    }
  });

  it('dates: today, yesterday, older', () => {
    const now = new Date('2026-12-17T10:00:00.000Z').getTime();
    expect(formatDate('2026-12-17T09:00:00.000Z', now)).toBe('Hôm nay');
    expect(formatDate('2026-12-16T09:00:00.000Z', now)).toBe('Hôm qua');
    expect(formatDate('2026-12-01T09:00:00.000Z', now)).toMatch(/^0?1\/12\/2026$/);
    expect(formatDate('not-a-date', now)).toBe('');
  });

  it('clock text for the sample-video badge', () => {
    expect(formatClock(8)).toBe('0:08');
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(null)).toBeNull();
    expect(formatClock(Number.NaN)).toBeNull();
  });

  it('duration badge', () => {
    expect(formatDuration(8)).toBe('8 giây');
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(0)).toBeNull();
  });
});
