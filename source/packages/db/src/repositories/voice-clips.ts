// voice_clips (T-922, contracts/02 + 14): one voice-over clip per run, a failed attempt included.
import { AppError, VoiceClipSchema, type ErrorInfo, type VoiceClip } from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { isDuplicateKeyError, newId } from '../util.js';

/** What the caller provides; `createdAt` is set here, `error`/`stub` default to null/false. */
export type InsertVoiceClipInput = Omit<VoiceClip, '_id' | 'createdAt' | 'error' | 'stub'> & {
  /** audioId; generate it first when the MinIO key (`voiceClipKey(projectId, audioId)`) needs it. */
  _id?: string;
  error?: ErrorInfo | null;
  stub?: boolean;
};

export function createVoiceClipsRepo(c: DbCollections) {
  const col = c.voiceClips;
  return {
    /**
     * Insert a clip (validated with `VoiceClipSchema`). The unique index on `runId` makes a second
     * clip for the same run throw `AppError('GENERATION_EXISTS')` (a failed clip keeps the slot).
     */
    async insert(input: InsertVoiceClipInput): Promise<VoiceClip> {
      const doc = VoiceClipSchema.parse({
        _id: input._id ?? newId(),
        projectId: input.projectId,
        runId: input.runId,
        key: input.key,
        mime: input.mime,
        durationSec: input.durationSec,
        characters: input.characters,
        costUsd: input.costUsd,
        voiceId: input.voiceId,
        modelId: input.modelId,
        segments: input.segments,
        status: input.status,
        error: input.error ?? null,
        stub: input.stub ?? false,
        createdAt: new Date(),
      } satisfies VoiceClip);
      try {
        await col.insertOne(doc);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new AppError('GENERATION_EXISTS', 'Giọng đọc đã được tạo cho lượt này.', { cause: err });
        }
        throw err;
      }
      return doc;
    },

    get(id: string): Promise<VoiceClip | null> {
      return col.findOne({ _id: id });
    },

    getByRunId(runId: string): Promise<VoiceClip | null> {
      return col.findOne({ runId });
    },
  };
}

export type VoiceClipsRepo = ReturnType<typeof createVoiceClipsRepo>;
