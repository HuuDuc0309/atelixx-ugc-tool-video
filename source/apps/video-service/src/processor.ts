// One `video.compose` job: validate -> download -> probe -> fitAudio -> compose -> upload -> result.
// Pure orchestration over injected deps (storage, ffmpeg tools, fitAudio) so it is testable without
// Redis/MinIO. Every outcome that is certain (bad input, ffmpeg error, timeout) becomes a `failed`
// RESULT, never a throw; only transient I/O (MinIO) throws so that BullMQ retries (attempts <= 2).
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  VideoComposeJobSchema,
  VideoComposeResultSchema,
  formatZodIssues,
  type VideoComposeJob,
  type VideoComposeResult,
} from '@ugc/core';
import { composeVideo } from './ffmpeg/compose.js';
import { ComposeFailure, TransientComposeError, isComposeFailure } from './ffmpeg/errors.js';
import { fitAudio as defaultFitAudio, type FitAudio } from './ffmpeg/fit-audio.js';
import { probe } from './ffmpeg/probe.js';
import { createDeadline, type FfmpegTools } from './ffmpeg/run.js';
import type { ComposeStorage } from './storage.js';

export type ProcessorLogger = {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
};

export type ProcessorDeps = {
  storage: ComposeStorage;
  tools: FfmpegTools;
  timeoutMs: number;
  logger: ProcessorLogger;
  /** Replaceable fit strategy (default: silence trimming + tempo + trim). */
  fitAudio?: FitAudio;
  /** Parent of the per-job temp directories (default: the OS temp dir). */
  workRoot?: string;
};

export type ProcessContext = {
  /** True while BullMQ can still retry this job: transient errors are rethrown instead of reported. */
  canRetry: boolean;
};

/** Outcome when the payload itself cannot be understood (no ids to report against). */
export type ProcessOutcome = { result: VideoComposeResult } | { result: null; reason: string };

function failed(job: Pick<VideoComposeJob, 'generationId' | 'runId'>, err: ComposeFailure): VideoComposeResult {
  return {
    generationId: job.generationId,
    runId: job.runId,
    status: 'failed',
    error: { code: err.code, message: err.message.slice(0, 500) },
  };
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * Run one job. Returns the result to publish (or `null` when the payload has no usable ids).
 * Throws `TransientComposeError` only when `ctx.canRetry`; the temp dir is always removed.
 */
export async function processComposeJob(
  rawData: unknown,
  deps: ProcessorDeps,
  ctx: ProcessContext = { canRetry: false },
): Promise<ProcessOutcome> {
  const parsed = VideoComposeJobSchema.safeParse(rawData);
  if (!parsed.success) {
    const message = `invalid compose job: ${formatZodIssues(parsed.error).join('; ')}`.slice(0, 500);
    deps.logger.error({}, message);
    // Tell the api only when the ids are usable (the result schema checks them); otherwise nobody to tell.
    const d = (rawData ?? {}) as { generationId?: unknown; runId?: unknown };
    const result = VideoComposeResultSchema.safeParse({
      generationId: d.generationId,
      runId: d.runId,
      status: 'failed',
      error: { code: 'COMPOSE_INPUT_INVALID', message },
    });
    return result.success ? { result: result.data } : { result: null, reason: message };
  }

  const job = parsed.data;
  const log = {
    info: (m: string, f: Record<string, unknown> = {}) =>
      deps.logger.info({ generationId: job.generationId, runId: job.runId, ...f }, m),
    warn: (m: string, f: Record<string, unknown> = {}) =>
      deps.logger.warn({ generationId: job.generationId, runId: job.runId, ...f }, m),
  };
  const fit = deps.fitAudio ?? defaultFitAudio;
  const startedAt = Date.now();
  const workDir = await mkdtemp(path.join(deps.workRoot ?? os.tmpdir(), 'compose-'));

  try {
    const videoFile = path.join(workDir, 'video.mp4');
    const voiceFile = path.join(workDir, 'voice.mp3');
    await deps.storage.download(job.videoKey, videoFile);
    await deps.storage.download(job.voiceKey, voiceFile);

    // Everything below is ffmpeg work: one shared time budget.
    const deadline = createDeadline(deps.timeoutMs);
    const video = await probe(videoFile, deps.tools, deadline);
    if (!video.hasVideo || video.durationSec <= 0) {
      throw new ComposeFailure('COMPOSE_INPUT_INVALID', 'video has no playable video stream');
    }
    const voice = await probe(voiceFile, deps.tools, deadline);
    if (!voice.hasAudio || voice.durationSec <= 0) {
      throw new ComposeFailure('COMPOSE_INPUT_INVALID', 'voice file has no audio');
    }

    // Never let the voice outlast the real video (the api's measure and ours may differ by a frame).
    const videoDurationSec = video.durationSec;
    const maxDurationSec = Math.min(job.fit.maxDurationSec, videoDurationSec);
    const fitted = await fit({
      voiceFile,
      maxDurationSec,
      ...(job.voiceTempo !== undefined ? { tempo: job.voiceTempo } : {}),
      workDir,
      tools: deps.tools,
      deadline,
    });

    const outputFile = path.join(workDir, 'composed.mp4');
    await composeVideo({
      videoFile,
      voiceFile: fitted.file,
      voiceDurationSec: fitted.durationSec,
      videoDurationSec,
      videoHasAudio: video.hasAudio,
      outputFile,
      mix: job.mix,
      tools: deps.tools,
      deadline,
    });

    const composed = await probe(outputFile, deps.tools, deadline);
    if (!composed.hasVideo || !composed.hasAudio) {
      throw new ComposeFailure('COMPOSE_FAILED', 'composed file is missing a video or audio stream');
    }

    await deps.storage.upload(job.outputKey, outputFile, 'video/mp4');

    const fitApplied: NonNullable<Extract<VideoComposeResult, { status: 'succeeded' }>['fitApplied']> = {
      removedSec: round3(fitted.removedSec),
      gaps: fitted.gaps,
      ...(fitted.tempoApplied !== undefined ? { tempoApplied: fitted.tempoApplied } : {}),
      ...(fitted.hardTrimmedSec !== undefined ? { hardTrimmedSec: fitted.hardTrimmedSec } : {}),
      ...(fitted.voiceTempo !== undefined ? { voiceTempo: fitted.voiceTempo } : {}),
    };
    log.info('compose succeeded', { ms: Date.now() - startedAt, fitApplied, durationSec: composed.durationSec });
    return {
      result: {
        generationId: job.generationId,
        runId: job.runId,
        status: 'succeeded',
        outputKey: job.outputKey,
        durationSec: round3(composed.durationSec),
        fitApplied,
      },
    };
  } catch (err) {
    if (isComposeFailure(err)) {
      log.warn('compose failed', { code: err.code, message: err.message, ms: Date.now() - startedAt });
      return { result: failed(job, err) };
    }
    if (err instanceof TransientComposeError && ctx.canRetry) {
      log.warn('compose hit a transient error, will retry', { message: err.message });
      throw err;
    }
    // Last attempt of a transient error, or something unexpected: report it, the api falls back.
    const message = err instanceof Error ? err.message : String(err);
    log.warn('compose failed (unexpected)', { message });
    return { result: failed(job, new ComposeFailure('COMPOSE_FAILED', message.slice(0, 300))) };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
