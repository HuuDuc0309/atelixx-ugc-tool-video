// In-memory double for the voice_clips repo (T-922): no Mongo needed.
import { randomUUID } from 'node:crypto';
import { AppError, type VoiceClip } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import type { DbCollections } from '../collections.js';
import { createVoiceClipsRepo, type InsertVoiceClipInput } from './voice-clips.js';

function collections() {
  const docs: VoiceClip[] = [];
  const c = {
    voiceClips: {
      async insertOne(doc: VoiceClip) {
        if (docs.some((d) => d.runId === doc.runId || d._id === doc._id)) {
          throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
        }
        docs.push(doc);
      },
      async findOne(query: Partial<VoiceClip>) {
        return docs.find((d) => (query._id ? d._id === query._id : d.runId === query.runId)) ?? null;
      },
    },
  };
  return { docs, c: c as unknown as DbCollections };
}

const input = (over: Partial<InsertVoiceClipInput> = {}): InsertVoiceClipInput => ({
  projectId: randomUUID(),
  runId: randomUUID(),
  key: 'projects/p/voice/a.mp3',
  mime: 'audio/mpeg',
  durationSec: 12.5,
  characters: 240,
  costUsd: 0.0528,
  voiceId: 'EXAVITQu4vr4xnSDxMaL',
  modelId: 'eleven_multilingual_v2',
  segments: [{ text: 'Xin chào', pauseAfterSec: 0.4 }],
  status: 'succeeded',
  ...over,
});

describe('voiceClips repo (in-memory)', () => {
  it('insert validates, defaults error/stub, sets createdAt; get/getByRunId read it back', async () => {
    const { c } = collections();
    const repo = createVoiceClipsRepo(c);
    const clip = await repo.insert(input());
    expect(clip.error).toBeNull();
    expect(clip.stub).toBe(false);
    expect(clip.createdAt).toBeInstanceOf(Date);
    expect(typeof clip._id).toBe('string');
    expect((await repo.get(clip._id))?.runId).toBe(clip.runId);
    expect((await repo.getByRunId(clip.runId))?._id).toBe(clip._id);
    expect(await repo.get('missing')).toBeNull();
    expect(await repo.getByRunId('missing')).toBeNull();
  });

  it('keeps a caller-chosen audioId (needed to build the MinIO key first)', async () => {
    const { c } = collections();
    const repo = createVoiceClipsRepo(c);
    const id = randomUUID();
    expect((await repo.insert(input({ _id: id })))._id).toBe(id);
  });

  it('stores a failed clip for audit', async () => {
    const { c } = collections();
    const repo = createVoiceClipsRepo(c);
    const clip = await repo.insert(
      input({ status: 'failed', key: null, durationSec: null, costUsd: 0, error: { code: 'PROVIDER_ERROR', message: '503' } }),
    );
    expect(clip.status).toBe('failed');
    expect(clip.error?.code).toBe('PROVIDER_ERROR');
  });

  it('a second clip for the same run -> GENERATION_EXISTS', async () => {
    const { c } = collections();
    const repo = createVoiceClipsRepo(c);
    const first = await repo.insert(input());
    const err = await repo.insert(input({ runId: first.runId })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('GENERATION_EXISTS');
  });

  it('rejects invalid documents before writing', async () => {
    const { c, docs } = collections();
    const repo = createVoiceClipsRepo(c);
    await expect(repo.insert(input({ characters: -1 }))).rejects.toThrow();
    await expect(repo.insert(input({ segments: [{ text: '' }] }))).rejects.toThrow();
    expect(docs).toHaveLength(0);
  });
});
