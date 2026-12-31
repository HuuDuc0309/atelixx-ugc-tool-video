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

/** T-928: how a `pending` clip ends (written atomically by `settle`). `modelId` = the model really used. */
export type SettleVoiceClipInput = {
  status: 'succeeded' | 'failed';
  key: string | null;
  mime?: string;
  durationSec: number | null;
  characters?: number;
  costUsd: number;
  modelId?: string;
  error?: ErrorInfo | null;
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
        ...(input.tempo !== undefined ? { tempo: input.tempo } : {}),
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

    /**
     * T-928: `pending → succeeded | failed`, only while the clip is still `pending` (the worker, the join
     * and the watchdog race for it; exactly one wins). Returns the updated clip, or null when it was
     * already settled (or unknown).
     */
    async settle(id: string, input: SettleVoiceClipInput): Promise<VoiceClip | null> {
      const patch: Partial<VoiceClip> = {
        status: input.status,
        key: input.key,
        durationSec: input.durationSec,
        costUsd: input.costUsd,
        error: input.error ?? null,
        ...(input.mime !== undefined ? { mime: input.mime } : {}),
        ...(input.characters !== undefined ? { characters: input.characters } : {}),
        ...(input.modelId !== undefined ? { modelId: input.modelId } : {}),
      };
      const updated = await col.findOneAndUpdate(
        { _id: id, status: 'pending' },
        { $set: patch },
        { returnDocument: 'after' },
      );
      return updated ? VoiceClipSchema.parse(updated) : null;
    },

    /** T-928: clips still `pending` that were enqueued before `before` (watchdog). */
    listPendingBefore(before: Date): Promise<VoiceClip[]> {
      return col.find({ status: 'pending', createdAt: { $lt: before } }).toArray();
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
