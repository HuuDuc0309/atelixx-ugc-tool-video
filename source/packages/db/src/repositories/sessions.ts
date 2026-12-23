// Login sessions (T-933). `_id` is the keyed hash of the cookie token (computed by the api), never the token.
import { SessionSchema, type AuthApp, type Session } from '@ugc/core';
import type { DbCollections } from '../collections.js';

export type CreateSessionInput = {
  /** HMAC of the cookie token. */
  id: string;
  userId: string;
  app: AuthApp;
  ttlMs: number;
  now?: Date;
};

export function createSessionsRepo(c: DbCollections) {
  const sessions = c.sessions;
  return {
    async create(input: CreateSessionInput): Promise<Session> {
      const now = input.now ?? new Date();
      const doc = SessionSchema.parse({
        _id: input.id,
        userId: input.userId,
        app: input.app,
        createdAt: now,
        expiresAt: new Date(now.getTime() + input.ttlMs),
      } satisfies Session);
      await sessions.insertOne(doc);
      return doc;
    },

    /** The session if it exists, belongs to `app` and has not expired (the TTL index lags up to ~60 s). */
    async findValid(id: string, app: AuthApp, now: Date = new Date()): Promise<Session | null> {
      return sessions.findOne({ _id: id, app, expiresAt: { $gt: now } });
    },

    /** Logout. Returns true when a session was removed. */
    async delete(id: string): Promise<boolean> {
      const res = await sessions.deleteOne({ _id: id });
      return res.deletedCount > 0;
    },

    /** "Log out everywhere" (not wired to a route yet). */
    async deleteAllForUser(userId: string): Promise<number> {
      const res = await sessions.deleteMany({ userId });
      return res.deletedCount;
    },
  };
}

export type SessionsRepo = ReturnType<typeof createSessionsRepo>;
