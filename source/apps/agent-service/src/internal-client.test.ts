import { AppError } from '@ugc/core';
import { describe, expect, it, vi } from 'vitest';
import { createInternalClient } from './internal-client.js';

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
  return fn as unknown as typeof globalThis.fetch & ReturnType<typeof vi.fn>;
}

const opts = (fetch: ReturnType<typeof mockFetch>) => ({
  baseUrl: 'http://api:4000',
  serviceToken: 'tok',
  fetch,
});

const runId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';

describe('createInternalClient', () => {
  it('startRun posts the agentModel body', async () => {
    const fetch = mockFetch(200, { ok: true });
    await createInternalClient(opts(fetch)).startRun(runId, 'chang-chanh');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`http://api:4000/internal/runs/${runId}/start`);
    expect(JSON.parse(init.body as string)).toEqual({ agentModel: 'chang-chanh' });
  });

  it('finishRun validates and posts status/error/assistantMessage', async () => {
    const fetch = mockFetch(200, { ok: true });
    await createInternalClient(opts(fetch)).finishRun(runId, {
      status: 'failed',
      error: { code: 'TIMEOUT', message: 'quá lâu' },
      assistantMessage: 'Xin lỗi',
    });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      status: 'failed',
      error: { code: 'TIMEOUT', message: 'quá lâu' },
      assistantMessage: 'Xin lỗi',
    });
  });

  it('handoffRun posts the accepted generationId to /handoff and rejects a malformed id (T-920)', async () => {
    const fetch = mockFetch(200, { ok: true });
    const client = createInternalClient(opts(fetch));
    await client.handoffRun(runId, { generationId: projectId });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`http://api:4000/internal/runs/${runId}/handoff`);
    expect(JSON.parse(init.body as string)).toEqual({ generationId: projectId });
    await client.handoffRun(runId);
    expect(JSON.parse((fetch.mock.calls[1] as unknown as [string, RequestInit])[1].body as string)).toEqual({});
    await expect(client.handoffRun(runId, { generationId: 'nope' })).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('emitEvent validates the status payload', async () => {
    const fetch = mockFetch(204, undefined);
    await createInternalClient(opts(fetch)).emitEvent({
      projectId,
      runId,
      type: 'status',
      payload: { step: 'prompt', state: 'running', message: 'Đang viết…' },
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api:4000/internal/events');
    expect(JSON.parse(init.body as string).type).toBe('status');
  });

  it('createMediaJob returns the validated 202 body', async () => {
    const fetch = mockFetch(202, { jobId: 'gen1', estimatedCost: 800 });
    const res = await createInternalClient(opts(fetch)).createMediaJob({
      runId,
      projectId,
      kind: 'video',
      params: { prompt: 'a master prompt', referenceImageIds: ['img1'] },
    });
    expect(res).toEqual({ jobId: 'gen1', estimatedCost: 800 });
  });

  it('getMediaJob parses a succeeded result', async () => {
    const fetch = mockFetch(200, {
      jobId: 'gen1',
      status: 'succeeded',
      result: { videoUrl: '/api/projects/p1/video', durationSec: 8 },
      error: null,
    });
    const res = await createInternalClient(opts(fetch)).getMediaJob('gen1');
    expect(res.status).toBe('succeeded');
    expect(res.result?.videoUrl).toBe('/api/projects/p1/video');
  });

  it('generateVoice posts the segments to /internal/voice and validates the clip facts (T-927)', async () => {
    const fetch = mockFetch(200, { audioId: 'a1', durationSec: 6.5, characters: 30, costUsd: 0.0066 });
    const client = createInternalClient(opts(fetch));
    const res = await client.generateVoice({ runId, projectId, segments: [{ text: 'Xin chào' }] });
    expect(res).toEqual({ audioId: 'a1', durationSec: 6.5, characters: 30, costUsd: 0.0066 });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api:4000/internal/voice');
    expect(JSON.parse(init.body as string)).toEqual({ runId, projectId, segments: [{ text: 'Xin chào' }] });
    // a malformed request never leaves the process
    await expect(client.generateVoice({ runId, projectId, segments: [] })).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('surfaces an api error body as AppError', async () => {
    const fetch = mockFetch(409, { error: { code: 'RUN_NOT_ACTIVE', message: 'không hoạt động' } });
    const err = await createInternalClient(opts(fetch)).startRun(runId, 'm').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('RUN_NOT_ACTIVE');
  });
});
