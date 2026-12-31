// FakeVideoProvider: returns a tiny bundled mp4 without calling any paid API.
// Used by tests and for E2E runs without keys (env VIDEO_FAKE=1, see registry.ts).
//
// Failure modes (explicit option > prompt marker > env):
//   success    -> returns assets/sample.mp4 (default)
//   retryable  -> ProviderError PROVIDER_ERROR, retryable: true
//   fatal      -> ProviderError PROVIDER_ERROR, retryable: false (e.g. content blocked)
//   timeout    -> ProviderError TIMEOUT, retryable: true (thrown immediately)
// Env: VIDEO_FAKE_MODE=<mode>, VIDEO_FAKE_FAIL_TIMES=<n> (fail only the first n calls of this
// instance, then succeed; default: always fail), VIDEO_FAKE_DELAY_MS=<ms> (simulated latency).
// Prompt marker: "[fake:retryable]" / "[fake:fatal]" / "[fake:timeout]" anywhere in the prompt.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkVideoParams, type ProviderCost, type VideoProviderId } from '@ugc/core';
import { ProviderError } from './errors.js';
import {
  GEMINI_MODEL_INFO,
  HAPPY_WAN_MODEL_INFO,
  MAGI2_MODEL_INFO,
  RAPIDSTORY_MODEL_INFO,
  WAN_MODEL_INFO,
  cloneModelInfo,
} from './catalog.js';
import type {
  GenerateVideoInput,
  GenerateVideoOutput,
  VideoModelInfo,
  VideoProvider,
} from './types.js';
import { sleep, throwIfAborted } from './util.js';

export const FAKE_MODES = ['success', 'retryable', 'fatal', 'timeout'] as const;
export type FakeMode = (typeof FAKE_MODES)[number];

/** Path of the bundled sample video. Resolved from package root (works from src/ and dist/). */
export const FAKE_SAMPLE_PATH = fileURLToPath(new URL('../assets/sample.mp4', import.meta.url));
/** Real duration of assets/sample.mp4 (2s, 180x320, H.264, no audio). */
export const FAKE_SAMPLE_DURATION_SEC = 2;

/** Default model list per provider when no real adapter is registered (mirrors the catalog). */
export const DEFAULT_FAKE_MODELS: Readonly<Record<VideoProviderId, VideoModelInfo[]>> = {
  gemini: [{ ...cloneModelInfo(GEMINI_MODEL_INFO), label: 'Gemini Omni 1.1 Flash (fake)' }],
  higgsfield: [
    { ...cloneModelInfo(WAN_MODEL_INFO), label: 'Wan 3 reference-to-video (fake)' },
    { ...cloneModelInfo(HAPPY_WAN_MODEL_INFO), label: 'Happy Wan reference-to-video (fake)' },
  ],
  tein: [{ ...cloneModelInfo(MAGI2_MODEL_INFO), label: 'MAGI-2 reference-to-video (fake)' }],
  rapidstory: [{ ...cloneModelInfo(RAPIDSTORY_MODEL_INFO), label: 'RapidStory HappyWan (fake)' }],
};

export type FakeVideoProviderOptions = {
  id?: VideoProviderId;
  /** Model list to expose (default: DEFAULT_FAKE_MODELS[id]). */
  models?: VideoModelInfo[];
  mode?: FakeMode;
  /** Fail only the first N calls, then succeed (default: env or always fail). */
  failTimes?: number;
  delayMs?: number;
  /** Cost reported on success (simulates a provider that returns the real cost). Default: none. */
  providerCost?: ProviderCost | null;
  /** Env source (default process.env, read at each call). */
  env?: NodeJS.ProcessEnv;
};

let sampleCache: Buffer | null = null;
function loadSample(): Buffer {
  sampleCache ??= readFileSync(FAKE_SAMPLE_PATH);
  return sampleCache;
}

function parseMode(v: string | undefined): FakeMode | undefined {
  return (FAKE_MODES as readonly string[]).includes(v ?? '') ? (v as FakeMode) : undefined;
}

function parseNonNegInt(v: string | undefined): number | undefined {
  if (v === undefined || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

export class FakeVideoProvider implements VideoProvider {
  readonly id: VideoProviderId;
  /** Number of generate() calls on this instance (including failed ones). */
  calls = 0;
  private readonly modelList: VideoModelInfo[];
  private readonly opts: FakeVideoProviderOptions;

  constructor(opts: FakeVideoProviderOptions = {}) {
    this.id = opts.id ?? 'gemini';
    this.modelList = (opts.models ?? DEFAULT_FAKE_MODELS[this.id]).map(cloneModelInfo);
    this.opts = opts;
  }

  models(): VideoModelInfo[] {
    return this.modelList.map(cloneModelInfo);
  }

  isConfigured(): boolean {
    return true;
  }

  async generate(input: GenerateVideoInput): Promise<GenerateVideoOutput> {
    this.calls += 1;
    const callNo = this.calls;
    const env = this.opts.env ?? process.env;
    throwIfAborted(input.signal);

    const model = this.modelList.find((m) => m.model === input.model);
    if (!model) {
      throw new ProviderError(`unknown model ${this.id}/${input.model}`, 'INVALID_PARAMS', false);
    }
    // Catalog-only models stay unavailable in fake mode too (listVideoModels reports
    // configured=false), so the api rejects them before this point; only validate params here.
    const problems = checkVideoParams(
      { ...model, available: true, unavailableReason: null },
      {
        durationSec: input.durationSec,
        aspectRatio: input.aspectRatio,
        ...(input.resolution !== undefined ? { resolution: input.resolution } : {}),
        refImageCount: input.referenceImages.length,
      },
    );
    if (input.prompt.trim() === '') problems.push('prompt is empty');
    if (problems.length > 0) {
      throw new ProviderError(problems.join('; '), 'INVALID_PARAMS', false);
    }

    const delayMs = this.opts.delayMs ?? parseNonNegInt(env.VIDEO_FAKE_DELAY_MS) ?? 0;
    if (delayMs > 0) await sleep(delayMs, input.signal);

    const marker = /\[fake:(retryable|fatal|timeout)\]/.exec(input.prompt)?.[1];
    const mode = this.opts.mode ?? parseMode(marker) ?? parseMode(env.VIDEO_FAKE_MODE) ?? 'success';
    const failTimes =
      this.opts.failTimes ?? parseNonNegInt(env.VIDEO_FAKE_FAIL_TIMES) ?? Number.POSITIVE_INFINITY;

    if (mode !== 'success' && callNo <= failTimes) {
      if (mode === 'retryable') {
        throw new ProviderError(
          `fake provider: simulated 503 (call ${callNo})`,
          'PROVIDER_ERROR',
          true,
        );
      }
      if (mode === 'timeout') {
        throw new ProviderError(
          `fake provider: simulated timeout (call ${callNo})`,
          'TIMEOUT',
          true,
        );
      }
      throw new ProviderError(
        `fake provider: simulated content blocked (call ${callNo})`,
        'PROVIDER_ERROR',
        false,
      );
    }

    return {
      data: Buffer.from(loadSample()),
      mime: 'video/mp4',
      durationSec: FAKE_SAMPLE_DURATION_SEC,
      providerJobId: `fake-${this.id}-${callNo}`,
      ...(this.opts.providerCost ? { providerCost: this.opts.providerCost } : {}),
    };
  }
}
