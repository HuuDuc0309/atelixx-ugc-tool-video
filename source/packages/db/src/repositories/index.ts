import { isAppError, type Generation } from '@ugc/core';
import type { Db } from 'mongodb';
import { getCollections, type DbCollections } from '../collections.js';
import { newId } from '../util.js';
import { createCountersRepo, type CountersRepo } from './counters.js';
import { createCreditRepo, type CreditRepo } from './credit.js';
import { createEventsRepo, type EventsRepo } from './events.js';
import {
  createGenerationsRepo,
  type GenerationsRepo,
  type InsertGenerationInput,
} from './generations.js';
import { createMessagesRepo, type MessagesRepo } from './messages.js';
import { createProjectsRepo, type ProjectsRepo } from './projects.js';
import { createRunsRepo, type RunsRepo } from './runs.js';
import { createSettingsRepo, type SettingsRepo } from './settings.js';
import { createWorkspaceVersionsRepo, type WorkspaceVersionsRepo } from './workspace-versions.js';

export type Repositories = {
  collections: DbCollections;
  projects: ProjectsRepo;
  messages: MessagesRepo;
  runs: RunsRepo;
  generations: GenerationsRepo;
  counters: CountersRepo;
  events: EventsRepo;
  credit: CreditRepo;
  workspaceVersions: WorkspaceVersionsRepo;
  settings: SettingsRepo;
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
    credit,
    workspaceVersions: createWorkspaceVersionsRepo(collections),
    settings: createSettingsRepo(collections),

    async createGenerationWithReserve(input) {
      const { creditAccountId, ...gen } = input;
      const generationId = gen._id ?? newId();
      const ref = {
        ...(creditAccountId !== undefined ? { accountId: creditAccountId } : {}),
        runId: gen.runId,
        generationId,
      };
      const reserved = await credit.reserve(gen.estimatedCost, ref);
      try {
        const generation = await generations.insert({ ...gen, _id: generationId });
        return { generation, balance: reserved.balance };
      } catch (err) {
        if (gen.estimatedCost > 0) {
          const reason =
            isAppError(err) && err.code === 'GENERATION_EXISTS'
              ? 'compensate: generation exists'
              : 'compensate: generation insert failed';
          await credit.refund(gen.estimatedCost, { ...ref, generationId: null, note: reason });
        }
        throw err;
      }
    },
  };
}

export * from './counters.js';
export * from './credit.js';
export * from './events.js';
export * from './generations.js';
export * from './messages.js';
export * from './projects.js';
export * from './runs.js';
export * from './settings.js';
export * from './workspace-versions.js';
