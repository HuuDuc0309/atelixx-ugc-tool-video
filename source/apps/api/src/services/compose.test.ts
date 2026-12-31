import {
  COMPOSE_STALE_MS,
  RUN_COMPLETED_MESSAGE,
  VOICE_GENERATE_TIMEOUT_MS,
  VOICE_WAIT_AFTER_VIDEO_MS,
  VideoComposeJobSchema,
} from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { createWorld } from './compose-harness.test-util.js';

const okResult = (w: ReturnType<typeof createWorld>, extra: Record<string, unknown> = {}) => ({
  generationId: w.generation._id,
  runId: w.run._id,
  status: 'succeeded' as const,
  outputKey: w.composedKey,
  durationSec: 8,
  fitApplied: { removedSec: 0.4, gaps: 2 },
  ...extra,
});
const failedResult = (w: ReturnType<typeof createWorld>, code = 'COMPOSE_FAILED') => ({
  generationId: w.generation._id,
  runId: w.run._id,
  status: 'failed' as const,
  error: { code, message: 'ffmpeg exited with code 1' },
});

describe('join: voice + video in any order → compose → close the run (T-927)', () => {
  it('video first, voice later: waits (run stays open, nothing sent), then the clip triggers compose', async () => {
    const w = createWorld();
    const svc = w.service();
    await svc.onVideoSucceeded(w.videoSucceeded());

    // waiting: nothing decided, nothing told to the customer, run not closed
    expect(w.generation.compose).toBeUndefined();
    expect(w.jobs).toHaveLength(0);
    expect(w.events).toHaveLength(0);
    expect(w.finalized).toHaveLength(0);
    expect(w.names()).toEqual(['compose_waiting_voice']);

    w.voiceClip();
    await svc.onVoiceSettled(w.run._id);

    expect(w.generation.compose).toMatchObject({ status: 'pending' });
    expect(w.jobs).toHaveLength(1);
    expect(w.finalized).toHaveLength(0); // NOT closed before the compose result
    expect(w.events).toHaveLength(0);
    const job = w.jobs[0]!;
    expect(VideoComposeJobSchema.parse(job)).toEqual(job); // valid for the video-service
    expect(job).toEqual({
      generationId: w.generation._id,
      runId: w.run._id,
      projectId: w.project._id,
      videoKey: w.rawOutput.key,
      voiceKey: w.clip!.key,
      outputKey: w.composedKey,
      mix: { videoVolume: 1, duckedVideoVolume: 0.3, voiceVolume: 1 },
      fit: { mode: 'trim-silence', maxDurationSec: 8 },
    });
    expect(w.names()).toEqual(['compose_waiting_voice', 'compose_started']);
  });

  it('voice first, video later: the video completes the join at once', async () => {
    const w = createWorld();
    const svc = w.service();
    w.voiceClip();
    await svc.onVoiceSettled(w.run._id); // video not ready → nothing
    expect(w.jobs).toHaveLength(0);
    expect(w.generation.compose).toBeUndefined();

    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(w.jobs).toHaveLength(1);
    expect(w.generation.compose?.status).toBe('pending');
    expect(w.finalized).toHaveLength(0);
  });

  it('fit.maxDurationSec is the REAL video length (not the requested duration)', async () => {
    const w = createWorld({ videoDurationSec: 7.4 });
    w.voiceClip();
    await w.service().onVideoSucceeded(w.videoSucceeded());
    expect(w.jobs[0]!.fit.maxDurationSec).toBe(7.4);
  });

  it('sends the voice tempo stored on the clip to video-service (T-939)', async () => {
    const w = createWorld();
    w.voiceClip({ tempo: 1.3 });
    await w.service().onVideoSucceeded(w.videoSucceeded());
    expect(w.jobs[0]!.voiceTempo).toBe(1.3);
    expect(VideoComposeJobSchema.parse(w.jobs[0])).toEqual(w.jobs[0]);
    expect(w.debug.find((d) => d.name === 'compose_started')?.output).toMatchObject({ voiceTempo: 1.3 });
  });

  it('both sides arriving at the same time enqueue exactly ONE compose job', async () => {
    const w = createWorld();
    const svc = w.service();
    w.voiceClip();
    const video = w.videoSucceeded();
    await Promise.all([
      svc.onVideoSucceeded(video),
      svc.onVoiceSettled(w.run._id),
      svc.onVoiceSettled(w.run._id),
      svc.onAgentHandedOff(w.run._id),
    ]);
    expect(w.jobs).toHaveLength(1);
  });

  it('a template without voice is never joined (old flow untouched)', async () => {
    const w = createWorld({ templateHasVoice: false });
    const svc = w.service();
    expect(await svc.isVoiceTemplate(w.generation)).toBe(false);
    await svc.onVideoSucceeded(w.videoSucceeded());
    await svc.onAgentHandedOff(w.run._id);
    expect(w.generation.compose).toBeUndefined();
    expect(w.jobs).toHaveLength(0);
    expect(w.finalized).toHaveLength(0);
    expect(await svc.rescueRun(w.run)).toBe(false);
  });

  it('a template that cannot be read counts as "no voice" (never throws)', async () => {
    const w = createWorld();
    w.deps.templateHasVoice = async () => {
      throw new Error('ENOENT');
    };
    expect(await w.service().isVoiceTemplate(w.generation)).toBe(false);
  });
});

describe('voice failed / missing → raw video with VOICE_FAILED, run closed at once', () => {
  it('a failed clip: skipped compose, warning, costs without voice, customer gets the video', async () => {
    const w = createWorld();
    w.failedVoiceClip();
    await w.service().onVideoSucceeded(w.videoSucceeded());

    expect(w.generation.compose).toMatchObject({ status: 'skipped' });
    expect(w.generation.warnings).toEqual([{ code: 'VOICE_FAILED', message: expect.stringContaining('voice clip failed') }]);
    expect(w.jobs).toHaveLength(0);
    expect(w.generation.output).toEqual(w.rawOutput);
    expect(w.generation.costs).toEqual({ videoUsd: 0.2, voiceUsd: 0, totalUsd: 0.2 });
    // customer tail, in order
    expect(w.order.filter((o) => !o.startsWith('enqueue'))).toEqual([
      'insert:status', 'publish:status', 'insert:artifact.created', 'publish:artifact.created', 'run.completed',
    ]);
    expect(w.published[0]).toMatchObject({ type: 'status', payload: { step: 'video', state: 'done' } });
    expect(w.published[1]).toMatchObject({
      type: 'artifact.created',
      payload: { generationId: w.generation._id, videoUrl: `/api/projects/${w.project._id}/video`, durationSec: 8 },
    });
    expect(w.finalized).toEqual([{ runId: w.run._id, status: 'completed', error: null, assistantMessage: RUN_COMPLETED_MESSAGE }]);
    expect(w.charges).toHaveLength(0);
    // the failed clip already logged its own voice_failed step: no duplicate
    expect(w.names()).toEqual(['compose_fallback', 'run_finished']);
  });

  it('no clip and the agent already handed off (it never called generate_voice): immediate fallback', async () => {
    const w = createWorld({ runAgentFinished: true });
    await w.service().onVideoSucceeded(w.videoSucceeded());
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings?.[0]).toMatchObject({ code: 'VOICE_FAILED', message: expect.stringContaining('without calling generate_voice') });
    expect(w.finalized).toHaveLength(1);
    expect(w.names()).toEqual(['voice_failed', 'compose_fallback', 'run_finished']);
    expect(w.debug[0]!.output).toMatchObject({ error: { code: 'VOICE_MISSING' } });
  });

  it('video done and the agent hands off later without a clip: the hand-off ends the wait', async () => {
    const w = createWorld();
    const svc = w.service();
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(w.finalized).toHaveLength(0);
    w.run.agentFinishedAt = new Date(w.now.t);
    await svc.onAgentHandedOff(w.run._id);
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.finalized).toHaveLength(1);
  });

  it('video done, agent still running, clip never comes: the watchdog sweep gives up after VOICE_WAIT_AFTER_VIDEO_MS', async () => {
    const w = createWorld();
    const svc = w.service();
    await svc.onVideoSucceeded(w.videoSucceeded());

    w.now.t += VOICE_WAIT_AFTER_VIDEO_MS - 1_000;
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 0 });
    expect(w.generation.compose).toBeUndefined();

    w.now.t += 2_000;
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 0, voiceTimedOut: 1, voiceClipsExpired: 0 });
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings?.[0]?.message).toContain('no voice clip');
    expect(w.finalized).toHaveLength(1);
    // a second sweep does nothing
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 0 });
    expect(w.finalized).toHaveLength(1);
  });

  it('a clip that arrives after the fallback is ignored (the story is decided once)', async () => {
    const w = createWorld({ runAgentFinished: true });
    const svc = w.service();
    await svc.onVideoSucceeded(w.videoSucceeded());
    w.voiceClip();
    await svc.onVoiceSettled(w.run._id);
    expect(w.jobs).toHaveLength(0);
    expect(w.finalized).toHaveLength(1);
  });
});

describe('compose result → close the run (idempotent)', () => {
  async function composePending(opts: Parameters<typeof createWorld>[0] = {}) {
    const w = createWorld(opts);
    const svc = w.service();
    w.voiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(w.generation.compose?.status).toBe('pending');
    return { w, svc };
  }

  it('succeeded: output = composed video, rawOutput = original, then status done → artifact → run.completed → costs and voice credit', async () => {
    const { w, svc } = await composePending();
    w.objects.set(w.composedKey, 4321);

    expect(await svc.handleResult(okResult(w))).toEqual({ handled: 'succeeded' });

    expect(w.generation.output).toEqual({ key: w.composedKey, mime: 'video/mp4', durationSec: 8, sizeBytes: 4321 });
    expect(w.generation.rawOutput).toEqual(w.rawOutput);
    expect(w.generation.compose).toMatchObject({ status: 'succeeded', outputKey: w.composedKey, fitApplied: { removedSec: 0.4, gaps: 2 } });
    expect(w.generation.warnings).toBeUndefined();
    expect(w.order.filter((o) => o !== 'enqueue')).toEqual([
      'insert:status', 'publish:status', 'insert:artifact.created', 'publish:artifact.created', 'run.completed',
    ]);
    expect(w.published[1]).toMatchObject({ payload: { videoUrl: `/api/projects/${w.project._id}/video`, durationSec: 8 } });
    expect(w.finalized).toEqual([{ runId: w.run._id, status: 'completed', error: null, assistantMessage: RUN_COMPLETED_MESSAGE }]);
    // USD costs + credit: video 0.2 USD + voice 0.022 USD; the voice is charged on top (0.022 x 1000 credit)
    expect(w.generation.costs).toEqual({ videoUsd: 0.2, voiceUsd: 0.022, totalUsd: 0.222 });
    expect(w.charges).toEqual([{ amount: 22, note: 'voice-over' }]);
    expect(w.names()).toEqual(['compose_started', 'compose_succeeded', 'voice_charged', 'run_finished']);
    expect(w.debug[1]!.output).toMatchObject({ fitApplied: { removedSec: 0.4, gaps: 2 }, outputKey: w.composedKey });
  });

  it('keeps the raw duration when the result carries none', async () => {
    const { w, svc } = await composePending();
    w.objects.set(w.composedKey, 10);
    await svc.handleResult(okResult(w, { durationSec: undefined }));
    expect(w.generation.output?.durationSec).toBe(8);
  });

  it('a duplicate result changes nothing (no second event, close or charge)', async () => {
    const { w, svc } = await composePending();
    w.objects.set(w.composedKey, 10);
    await svc.handleResult(okResult(w));
    const events = w.events.length;
    expect(await svc.handleResult(okResult(w))).toEqual({ handled: 'ignored', reason: 'compose is succeeded' });
    expect(await svc.handleResult(failedResult(w))).toMatchObject({ handled: 'ignored' });
    expect(w.events).toHaveLength(events);
    expect(w.finalized).toHaveLength(1);
    expect(w.charges).toHaveLength(1);
    expect(w.generation.output?.key).toBe(w.composedKey);
  });

  it('failed: falls back to the ORIGINAL video, compose failed, COMPOSE_FAILED warning, customer still succeeds, voice not charged', async () => {
    const { w, svc } = await composePending();

    expect(await svc.handleResult(failedResult(w))).toEqual({ handled: 'failed' });

    expect(w.generation.output).toEqual(w.rawOutput);
    expect(w.generation.rawOutput).toBeUndefined();
    expect(w.generation.compose).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_FAILED', message: 'ffmpeg exited with code 1' } });
    expect(w.generation.warnings).toEqual([{ code: 'COMPOSE_FAILED', message: expect.stringContaining('COMPOSE_FAILED') }]);
    expect(w.finalized).toEqual([{ runId: w.run._id, status: 'completed', error: null, assistantMessage: RUN_COMPLETED_MESSAGE }]);
    expect(w.published.map((e) => e.type)).toEqual(['status', 'artifact.created']);
    // the voice was really spent (recorded) but never reached the customer's video (not charged)
    expect(w.generation.costs).toEqual({ videoUsd: 0.2, voiceUsd: 0.022, totalUsd: 0.222 });
    expect(w.charges).toHaveLength(0);
    expect(w.names()).toEqual(['compose_started', 'compose_failed', 'compose_fallback', 'run_finished']);
    expect(w.debug[1]!.output).toEqual({ error: { code: 'COMPOSE_FAILED', message: 'ffmpeg exited with code 1' } });
  });

  it('an outputKey that is not this generation\'s composed key is refused (fallback, nothing trusted)', async () => {
    const { w, svc } = await composePending();
    w.objects.set('projects/other/x.mp4', 10);
    expect(await svc.handleResult(okResult(w, { outputKey: 'projects/other/x.mp4' }))).toEqual({ handled: 'failed' });
    expect(w.generation.output).toEqual(w.rawOutput);
    expect(w.generation.compose?.status).toBe('failed');
  });

  it('a transient problem reading the composed file throws (BullMQ retries) and leaves compose pending', async () => {
    const { w, svc } = await composePending();
    await expect(svc.handleResult(okResult(w))).rejects.toThrow(/missing/);
    expect(w.generation.compose?.status).toBe('pending');
    expect(w.finalized).toHaveLength(0);
    w.objects.set(w.composedKey, 99);
    expect(await svc.handleResult(okResult(w))).toEqual({ handled: 'succeeded' });
  });

  it('ignores a result for an unknown generation or another run', async () => {
    const { w, svc } = await composePending();
    expect(await svc.handleResult({ ...failedResult(w), generationId: '11111111-1111-4111-8111-111111111111' })).toMatchObject({ handled: 'ignored' });
    expect(await svc.handleResult({ ...failedResult(w), runId: '11111111-1111-4111-8111-111111111111' })).toMatchObject({ handled: 'ignored' });
    expect(w.generation.compose?.status).toBe('pending');
  });

  it('the run was already closed (watchdog): the result still settles the generation but emits and charges nothing', async () => {
    const { w, svc } = await composePending();
    w.run.status = 'failed';
    w.objects.set(w.composedKey, 10);
    await svc.handleResult(okResult(w));
    expect(w.generation.compose?.status).toBe('succeeded');
    expect(w.events).toHaveLength(0);
    expect(w.charges).toHaveLength(0);
    expect(w.debug.at(-1)).toMatchObject({ name: 'run_finished', output: { closedByWorker: false } });
  });

  it('no voice charge for a stub run (free), costs stay 0', async () => {
    const { w, svc } = await composePending({ stub: true });
    w.objects.set(w.composedKey, 10);
    w.clip!.costUsd = 0;
    await svc.handleResult(okResult(w));
    expect(w.charges).toHaveLength(0);
    expect(w.generation.costs).toEqual({ videoUsd: 0, voiceUsd: 0, totalUsd: 0 });
  });

  it('a customer who cannot cover the voice credit still gets the video (logged, never fails delivery)', async () => {
    const { w, svc } = await composePending();
    w.objects.set(w.composedKey, 10);
    w.chargeError = new Error('INSUFFICIENT_CREDIT');
    await svc.handleResult(okResult(w));
    expect(w.finalized).toHaveLength(1);
    expect(w.generation.compose?.status).toBe('succeeded');
    expect(w.debug.find((d) => d.name === 'voice_charged')?.output).toMatchObject({ charged: false });
  });

  it('video cost falls back to the credit estimate in USD when the provider reported no cost', async () => {
    const { w, svc } = await composePending({ providerCostUsd: null });
    w.objects.set(w.composedKey, 10);
    await svc.handleResult(okResult(w));
    // actualCost 200 credit / 1000 credit-per-USD = 0.2 USD
    expect(w.generation.costs).toEqual({ videoUsd: 0.2, voiceUsd: 0.022, totalUsd: 0.222 });
  });
});

describe('compose could not even start', () => {
  it('enqueue fails → COMPOSE_FAILED fallback, run completed with the raw video', async () => {
    const w = createWorld();
    w.voiceClip();
    w.enqueueError = new Error('redis down');
    await w.service().onVideoSucceeded(w.videoSucceeded());
    expect(w.generation.compose).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_FAILED' } });
    expect(w.generation.warnings?.[0]?.code).toBe('COMPOSE_FAILED');
    expect(w.finalized).toHaveLength(1);
    expect(w.generation.output).toEqual(w.rawOutput);
  });

  it('a STUB run without a running video-service finishes at once with compose: skipped (no warning)', async () => {
    const w = createWorld({ stub: true });
    w.voiceClip({ costUsd: 0 });
    w.hasWorker = false;
    await w.service().onVideoSucceeded(w.videoSucceeded());
    expect(w.jobs).toHaveLength(0);
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings).toBeUndefined();
    expect(w.finalized).toHaveLength(1);
    expect(w.names()).toEqual(['compose_fallback', 'run_finished']);
  });

  it('a STUB run WITH a video-service enqueues like a real one; a real run never asks whether the service is up', async () => {
    const stub = createWorld({ stub: true });
    stub.voiceClip({ costUsd: 0 });
    await stub.service().onVideoSucceeded(stub.videoSucceeded());
    expect(stub.jobs).toHaveLength(1);

    const real = createWorld();
    real.hasWorker = false;
    real.voiceClip();
    await real.service().onVideoSucceeded(real.videoSucceeded());
    expect(real.jobs).toHaveLength(1); // enqueued even though nobody consumes yet (service restarting)
  });
});

describe('watchdog: compose deadline and races', () => {
  it('compose pending past COMPOSE_STALE_MS → COMPOSE_TIMEOUT fallback with the raw video, run completed', async () => {
    const w = createWorld();
    const svc = w.service();
    w.voiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());

    w.now.t += COMPOSE_STALE_MS - 1_000;
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 0 });
    w.now.t += 2_000;
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 1, voiceTimedOut: 0, voiceClipsExpired: 0 });

    expect(w.generation.compose).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_TIMEOUT' } });
    expect(w.generation.warnings?.[0]?.code).toBe('COMPOSE_FAILED');
    expect(w.generation.output).toEqual(w.rawOutput);
    expect(w.finalized).toHaveLength(1);
    expect(w.charges).toHaveLength(0);
  });

  it('a late succeeded result after the watchdog fallback is ignored (no flip back, no second close)', async () => {
    const w = createWorld();
    const svc = w.service();
    w.voiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());
    w.now.t += COMPOSE_STALE_MS + 1_000;
    await svc.reconcile();
    w.objects.set(w.composedKey, 10);
    expect(await svc.handleResult(okResult(w))).toMatchObject({ handled: 'ignored' });
    expect(w.generation.output).toEqual(w.rawOutput);
    expect(w.finalized).toHaveLength(1);
  });

  it('result and watchdog racing: exactly one settles, whatever the order', async () => {
    for (const first of ['result', 'watchdog'] as const) {
      const w = createWorld();
      const svc = w.service();
      w.voiceClip();
      await svc.onVideoSucceeded(w.videoSucceeded());
      w.objects.set(w.composedKey, 10);
      w.now.t += COMPOSE_STALE_MS + 1_000;
      const result = () => svc.handleResult(okResult(w));
      const sweep = () => svc.reconcile();
      await Promise.all(first === 'result' ? [result(), sweep()] : [sweep(), result()]);
      expect(w.finalized).toHaveLength(1);
      expect(w.published.filter((e) => e.type === 'artifact.created')).toHaveLength(1);
      expect(w.charges.length).toBeLessThanOrEqual(1);
      expect(['succeeded', 'failed']).toContain(w.generation.compose?.status);
      // the generation and the charge agree: the voice is charged only when it is in the delivered video
      expect(w.charges).toHaveLength(w.generation.compose?.status === 'succeeded' ? 1 : 0);
    }
  });

  it('rescueRun: a stale run with compose pending is delivered (raw video) instead of failed', async () => {
    const w = createWorld();
    const svc = w.service();
    w.voiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(await svc.rescueRun(w.run)).toBe(true);
    expect(w.generation.compose).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_TIMEOUT' } });
    expect(w.finalized).toMatchObject([{ status: 'completed' }]);
  });

  it('rescueRun: a stale run still waiting for a voice is delivered with the raw video', async () => {
    const w = createWorld();
    const svc = w.service();
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(await svc.rescueRun(w.run)).toBe(true);
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.finalized).toMatchObject([{ status: 'completed' }]);
  });

  it('rescueRun: decided compose but the run was never closed (crash in the tail) → delivered once', async () => {
    const w = createWorld();
    const svc = w.service();
    w.voiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());
    w.objects.set(w.composedKey, 10);
    // markComposed won but the process died before delivering
    await w.generations.markComposed(w.generation._id, {
      output: { key: w.composedKey, mime: 'video/mp4', durationSec: 8, sizeBytes: 10 },
    });
    expect(w.finalized).toHaveLength(0);
    expect(await svc.rescueRun(w.run)).toBe(true);
    expect(w.finalized).toHaveLength(1);
    expect(w.charges).toHaveLength(1); // voice really is in the delivered video
    expect(await svc.rescueRun(w.run)).toBe(true); // run closed now: nothing more is emitted
    expect(w.finalized).toHaveLength(1);
    expect(w.charges).toHaveLength(1);
  });

  it('rescueRun: a clip exists but the join never ran (lost trigger) → raw video delivered, COMPOSE_TIMEOUT recorded', async () => {
    const w = createWorld();
    w.voiceClip();
    w.videoSucceeded(); // nobody told the compose service
    expect(await w.service().rescueRun(w.run)).toBe(true);
    expect(w.jobs).toHaveLength(0);
    expect(w.generation.compose).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_TIMEOUT' } });
    expect(w.finalized).toHaveLength(1);
    expect(w.charges).toHaveLength(0);
  });

  it('reconcile also starts a compose whose trigger was lost (clip + video exist, nothing decided)', async () => {
    const w = createWorld();
    w.voiceClip();
    w.videoSucceeded();
    await w.service().reconcile();
    expect(w.jobs).toHaveLength(1);
    expect(w.generation.compose?.status).toBe('pending');
  });

  it('rescueRun: no video yet (still running) → false, the watchdog fails the run as before', async () => {
    const w = createWorld();
    expect(await w.service().rescueRun(w.run)).toBe(false);
  });
});

describe('video failed after the voice was paid for', () => {
  it('records voiceUsd in costs (videoUsd 0), notes it for the admin, moves no credit', async () => {
    const w = createWorld();
    const svc = w.service();
    w.voiceClip();
    await svc.onVideoFailed(w.videoFailed());
    expect(w.generation.costs).toEqual({ videoUsd: 0, voiceUsd: 0.022, totalUsd: 0.022 });
    expect(w.names()).toEqual(['voice_unused']);
    expect(w.debug[0]!.output).toMatchObject({ costUsd: 0.022 });
    expect(w.charges).toHaveLength(0);
    expect(w.jobs).toHaveLength(0);
  });

  it('a clip that arrives after the video failed is recorded too (and nothing is composed)', async () => {
    const w = createWorld();
    const svc = w.service();
    await svc.onVideoFailed(w.videoFailed());
    expect(w.generation.costs).toBeUndefined();
    w.voiceClip();
    await svc.onVoiceSettled(w.run._id);
    expect(w.generation.costs).toEqual({ videoUsd: 0, voiceUsd: 0.022, totalUsd: 0.022 });
    expect(w.jobs).toHaveLength(0);
  });

  it('a failed or free (stub) clip records nothing', async () => {
    const w = createWorld();
    w.failedVoiceClip();
    await w.service().onVideoFailed(w.videoFailed());
    expect(w.generation.costs).toBeUndefined();
  });
});

describe('debug timeline', () => {
  it('writes nothing for a customer (non-debug) project', async () => {
    const w = createWorld({ debug: false });
    w.voiceClip();
    const svc = w.service();
    await svc.onVideoSucceeded(w.videoSucceeded());
    w.objects.set(w.composedKey, 10);
    await svc.handleResult(okResult(w));
    expect(w.debug).toEqual([]);
    expect(w.finalized).toHaveLength(1); // the customer flow itself is unaffected
  });
});

// --- T-928: the voice is generated asynchronously; a `pending` clip is waited for --------------------

describe('pending voice clip (voice.generate worker still running) - T-928', () => {
  /** What the voice worker does when it finishes: pending -> succeeded/failed (conditional), then wake the join. */
  async function workerFinishes(w: ReturnType<typeof createWorld>, outcome: 'succeeded' | 'failed') {
    const settled = await w.repos.voiceClips.settle(
      w.clip!._id,
      outcome === 'succeeded'
        ? { status: 'succeeded', key: `projects/${w.project._id}/voice/${w.clip!._id}.mp3`, durationSec: 6.5, costUsd: 0.022, modelId: 'eleven_v4' }
        : { status: 'failed', key: null, durationSec: null, costUsd: 0, error: { code: 'PROVIDER_ERROR', message: 'ElevenLabs lỗi' } },
    );
    return settled;
  }

  it('video done while the clip is pending: waits (even if the agent already handed off), then the worker completes the join', async () => {
    const w = createWorld({ runAgentFinished: true }); // the agent is gone: it only accepted the voice
    const svc = w.service();
    w.pendingVoiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());

    expect(w.generation.compose).toBeUndefined();
    expect(w.jobs).toHaveLength(0);
    expect(w.events).toHaveLength(0);
    expect(w.finalized).toHaveLength(0);
    expect(w.names()).toEqual(['compose_waiting_voice']);
    expect(w.debug[0]!.output).toMatchObject({ audioId: w.clip!._id, maxWaitMs: VOICE_GENERATE_TIMEOUT_MS });
    await svc.onAgentHandedOff(w.run._id); // a hand-off does not end the wait for a pending clip
    expect(w.finalized).toHaveLength(0);

    expect(await workerFinishes(w, 'succeeded')).not.toBeNull();
    await svc.onVoiceSettled(w.run._id);
    expect(w.generation.compose?.status).toBe('pending');
    expect(w.jobs).toHaveLength(1);
    expect(w.jobs[0]!.voiceKey).toBe(`projects/${w.project._id}/voice/${w.clip!._id}.mp3`);
    expect(w.finalized).toHaveLength(0); // the run closes after the compose result
  });

  it('voice accepted before the video: the worker finishing first does nothing yet; the video then joins', async () => {
    const w = createWorld();
    const svc = w.service();
    w.pendingVoiceClip();
    await workerFinishes(w, 'succeeded');
    await svc.onVoiceSettled(w.run._id); // no video yet
    expect(w.jobs).toHaveLength(0);
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(w.jobs).toHaveLength(1);
  });

  it('the worker fails the clip after the video finished: raw video + VOICE_FAILED, no voice credit', async () => {
    const w = createWorld();
    const svc = w.service();
    w.pendingVoiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());
    await workerFinishes(w, 'failed');
    await svc.onVoiceSettled(w.run._id);
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings?.map((x) => x.code)).toEqual(['VOICE_FAILED']);
    expect(w.finalized).toHaveLength(1);
    expect(w.generation.costs).toEqual({ videoUsd: 0.2, voiceUsd: 0, totalUsd: 0.2 });
    expect(w.charges).toHaveLength(0);
  });

  it('video finishes after the clip deadline: the pending clip is failed (TIMEOUT, no cost) and the raw video is delivered', async () => {
    const w = createWorld();
    const svc = w.service();
    w.pendingVoiceClip();
    w.now.t += VOICE_GENERATE_TIMEOUT_MS + 1_000; // the video took longer than the voice deadline
    await svc.onVideoSucceeded(w.videoSucceeded());

    expect(w.clip).toMatchObject({ status: 'failed', key: null, costUsd: 0, error: { code: 'TIMEOUT' } });
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings?.[0]).toMatchObject({ code: 'VOICE_FAILED', message: expect.stringContaining('timed out') });
    expect(w.finalized).toEqual([{ runId: w.run._id, status: 'completed', error: null, assistantMessage: RUN_COMPLETED_MESSAGE }]);
    expect(w.jobs).toHaveLength(0);
    expect(w.generation.output).toEqual(w.rawOutput);
    expect(w.names()).toEqual(['voice_failed', 'compose_fallback', 'run_finished']);
    // the worker answering after that is too late: the conditional settle loses
    expect(await workerFinishes(w, 'succeeded')).toBeNull();
    expect(w.clip!.status).toBe('failed');
  });

  it('just inside the deadline the join still waits; the watchdog sweep fails it once the deadline passes', async () => {
    const w = createWorld();
    const svc = w.service();
    w.pendingVoiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());
    w.now.t += VOICE_GENERATE_TIMEOUT_MS - 1_000;
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 0 });
    expect(w.finalized).toHaveLength(0);
    w.run.agentFinishedAt = new Date(w.now.t);

    w.now.t += 2_000;
    // the clip sweep fails the clip AND joins (raw video delivered), so the voice-wait sweep has nothing left
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 1 });
    expect(w.clip!.status).toBe('failed');
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.finalized).toHaveLength(1);
    // idempotent
    expect(await svc.reconcile()).toEqual({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 0 });
    expect(w.finalized).toHaveLength(1);
  });

  it('the watchdog fails a stuck pending clip even when the video has not finished (no cost recorded)', async () => {
    const w = createWorld();
    const svc = w.service();
    w.pendingVoiceClip();
    w.now.t += VOICE_GENERATE_TIMEOUT_MS + 1_000;
    expect((await svc.reconcile()).voiceClipsExpired).toBe(1);
    expect(w.clip).toMatchObject({ status: 'failed', costUsd: 0 });
    expect(w.names()).toEqual(['voice_failed']);
    // the video arrives later: the clip is already failed -> raw video straight away
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.finalized).toHaveLength(1);
  });

  it('a run past RUN_STALE_MS with a pending clip: the clip is failed and the video delivered (rescueRun)', async () => {
    const w = createWorld();
    const svc = w.service();
    w.pendingVoiceClip();
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(w.finalized).toHaveLength(0);
    expect(await svc.rescueRun({ ...w.run })).toBe(true);
    expect(w.clip!.status).toBe('failed');
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings?.map((x) => x.code)).toEqual(['VOICE_FAILED']);
    expect(w.finalized).toHaveLength(1);
  });

  it('video failed, then the pending clip succeeds: the voice cost is recorded, nothing charged', async () => {
    const w = createWorld();
    const svc = w.service();
    w.pendingVoiceClip();
    await svc.onVideoFailed(w.videoFailed());
    expect(w.generation.costs).toBeUndefined(); // the clip has not produced anything yet
    await workerFinishes(w, 'succeeded');
    await svc.onVoiceSettled(w.run._id);
    expect(w.generation.costs).toEqual({ videoUsd: 0, voiceUsd: 0.022, totalUsd: 0.022 });
    expect(w.names()).toContain('voice_unused');
    expect(w.charges).toHaveLength(0);
  });

  it('a template without voice never looks at clips (old behaviour)', async () => {
    const w = createWorld({ templateHasVoice: false });
    const svc = w.service();
    await svc.onVideoSucceeded(w.videoSucceeded());
    expect(w.generation.compose).toBeUndefined();
    expect(w.names()).toEqual([]);
  });
});
