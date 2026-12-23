import { isAppError, type Generation } from '@ugc/core';
import type { Db } from 'mongodb';
import { getCollections, type DbCollections } from '../collections.js';
import { newId } from '../util.js';
import { createCountersRepo, type CountersRepo } from './counters.js';
import { attachCompensationError, createCreditRepo, type CreditRepo } from './credit.js';
import { createDebugEventsRepo, type DebugEventsRepo } from './debug-events.js';
import { createEventsRepo, type EventsRepo } from './events.js';
import {
  createGenerationsRepo,
  type GenerationsRepo,
  type InsertGenerationInput,
} from './generations.js';
import { createMessagesRepo, type MessagesRepo } from './messages.js';
import { createProjectsRepo, type ProjectsRepo } from './projects.js';
import { createRunsRepo, type RunsRepo } from './runs.js';
import { createScriptUsagesRepo, type ScriptUsagesRepo } from './script-usages.js';
import { createSessionsRepo, type SessionsRepo } from './sessions.js';
import { createSettingsRepo, type SettingsRepo } from './settings.js';
import { createUsersRepo, type UsersRepo } from './users.js';
import { createVoiceClipsRepo, type VoiceClipsRepo } from './voice-clips.js';
import { createWorkspaceVersionsRepo, type WorkspaceVersionsRepo } from './workspace-versions.js';

export type Repositories = {
  collections: DbCollections;
  projects: ProjectsRepo;
  messages: MessagesRepo;
  runs: RunsRepo;
  generations: GenerationsRepo;
  counters: CountersRepo;
  events: EventsRepo;
  /** Admin debug timeline (T-911). */
  debugEvents: DebugEventsRepo;
  credit: CreditRepo;
  workspaceVersions: WorkspaceVersionsRepo;
  settings: SettingsRepo;
  /** Voice-over clips (T-922). */
  voiceClips: VoiceClipsRepo;
  /** Google sign-in accounts + their wallets (T-933). */
  users: UsersRepo;
  /** Login sessions (T-933). */
  sessions: SessionsRepo;
  /** Per-customer short-term script memory (T-934). */
  scriptUsages: ScriptUsagesRepo;
  /**
   * Contract 02/06 flow "reserve → insert generation": reserves `estimatedCost`
   * (INSUFFICIENT_CREDIT → nothing written), inserts the generation; on GENERATION_EXISTS
   * (or any insert error) refunds the reservation (`$inc:+cost` + ledger `refund`) and rethrows.
   */
  createGenerationWithReserve(
    input: InsertGenerationInput & { creditAccountId?: string },
  ): Promise<{ generation: Generation; balance: number }>;
};

export function createRepositories(db: Db): Repositories {
  const collections = getCollections(db);
  const counters = createCountersRepo(collections);
  const credit = createCreditRepo(collections);
  const generations = createGenerationsRepo(collections);

  return {
    collections,
    projects: createProjectsRepo(collections),
    messages: createMessagesRepo(collections),
    runs: createRunsRepo(collections),
    generations,
    counters,
    events: createEventsRepo(collections, counters),
    debugEvents: createDebugEventsRepo(collections),
    credit,
    workspaceVersions: createWorkspaceVersionsRepo(collections),
    settings: createSettingsRepo(collections),
    voiceClips: createVoiceClipsRepo(collections),
    users: createUsersRepo(collections),
    sessions: createSessionsRepo(collections),
    scriptUsages: createScriptUsagesRepo(collections),

    async createGenerationWithReserve(input) {
      const { creditAccountId, ...gen } = input;
      const generationId = gen._id ?? newId();
      const ref = {
        ...(creditAccountId !== undefined ? { accountId: creditAccountId } : {}),
        runId: gen.runId,
        generationId,
      };
      let reserved: { balance: number } | null = null;
      try {
        // `reserve` compensates its own debit if the ledger write fails, so a throw here
        // means nothing is held and nothing must be refunded below.
        reserved = await credit.reserve(gen.estimatedCost, ref);
        const generation = await generations.insert({ ...gen, _id: generationId });
        return { generation, balance: reserved.balance };
      } catch (err) {
        if (reserved && gen.estimatedCost > 0) {
          const reason =
            isAppError(err) && err.code === 'GENERATION_EXISTS'
              ? 'compensate: generation exists'
              : 'compensate: generation insert failed';
          try {
            await credit.refund(gen.estimatedCost, { ...ref, generationId: null, note: reason });
          } catch (compErr) {
            // Keep the original error (e.g. GENERATION_EXISTS → 409); expose the failed
            // compensation so the caller can log it for reconciliation.
            attachCompensationError(err, compErr);
          }
        }
        throw err;
      }
    },
  };
}

export * from './counters.js';
export * from './credit.js';
export * from './debug-events.js';
export * from './events.js';
export * from './generations.js';
export * from './messages.js';
export * from './projects.js';
export * from './runs.js';
export * from './script-usages.js';
export * from './sessions.js';
export * from './settings.js';
export * from './users.js';
export * from './voice-clips.js';
export * from './workspace-versions.js';
