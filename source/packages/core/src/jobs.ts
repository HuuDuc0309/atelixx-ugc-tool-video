// BullMQ job payloads (contracts/07-queue-jobs.md). Queue names/options: constants.ts.
import { z } from 'zod';
import { IdSchema } from './common.js';
import { PROJECT_DEBUG_NOTE } from './constants.js';

/** Queue `agent.run` — BullMQ jobId = runId. */
export const AgentRunJobSchema = z.object({
  runId: IdSchema,
  projectId: IdSchema,
  trigger: z.literal('create'),
});
export type AgentRunJob = z.infer<typeof AgentRunJobSchema>;

/** Queue `media.video` — BullMQ jobId = generationId. */
export const MediaVideoJobSchema = z.object({
  generationId: IdSchema,
  /**
   * T-911: true = run the fake provider and skip credit entirely. Informational only: the
   * worker decides from the stored `generation.stub`, so a stale/forged job cannot make a
   * paid generation free.
   */
  stub: z.boolean().optional(),
});
export type MediaVideoJob = z.infer<typeof MediaVideoJobSchema>;
