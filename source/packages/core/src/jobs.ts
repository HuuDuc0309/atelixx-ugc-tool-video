// BullMQ job payloads (contracts/07-queue-jobs.md). Queue names/options: constants.ts.
import { z } from 'zod';
import { IdSchema } from './common.js';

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
});
export type MediaVideoJob = z.infer<typeof MediaVideoJobSchema>;
