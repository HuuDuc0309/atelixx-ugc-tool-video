import { randomUUID } from 'node:crypto';

/** UUID v4 document id. */
export function newId(): string {
  return randomUUID();
}

/** E11000 duplicate key (MongoServerError / bulk write error). */
export function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export function clampLimit(limit: number | undefined, def: number, max: number): number {
  if (limit === undefined || !Number.isFinite(limit)) return def;
  return Math.min(Math.max(Math.trunc(limit), 1), max);
}

/** Cursor page by `createdAt` desc: fetch limit+1 docs, return items + nextCursor. */
export function pageByCreatedAt<T extends { createdAt: Date }>(
  docs: T[],
  limit: number,
): { items: T[]; nextCursor: Date | null } {
  const items = docs.slice(0, limit);
  const last = items[items.length - 1];
  return { items, nextCursor: docs.length > limit && last ? last.createdAt : null };
}
