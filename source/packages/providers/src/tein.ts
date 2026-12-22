// Tein MAGI-2 async video adapter.
// Reference images stay private: Tein documents HTTPS URLs or base64 data for media inputs, so the
// adapter sends prepared JPEGs as data URIs instead of exposing MinIO or managing public URLs.
import { checkVideoParams } from '@ugc/core';
import { ProviderError, parseRetryAfterMs } from './errors.js';
import { probeVideo } from './ffprobe.js';
import { prepareReferenceImages } from './image-prep.js';
import { cloneModelInfo, MAGI2_MODEL, MAGI2_MODEL_INFO } from './catalog.js';
import {
  VIDEO_GENERATE_TIMEOUT_MS,
  type GenerateVideoInput,
  type GenerateVideoOutput,
  type VideoModelInfo,
  type VideoProvider,
} from './types.js';
import { sleep, throwIfAborted } from './util.js';

export { MAGI2_MODEL };
export const TEIN_API_BASE = 'https://api.tein.ai';
export const TEIN_POLL_INTERVAL_MS = 5_000;
export const TEIN_DEFAULT_RESOLUTION = '1080p';
/** Whole-JSON-body budget; the edge answers 413 somewhere between 5 MB and 8 MB (probed). */
export const TEIN_MAX_BODY_BYTES = 4_500_000;
const IMAGE_STEPS = [
  { maxEdge: 2048, quality: 90 },
  { maxEdge: 1600, quality: 85 },
  { maxEdge: 1280, quality: 80 },
  { maxEdge: 1024, quality: 75 },
  { maxEdge: 768, quality: 70 },
] as const;
const REQUEST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled', 'canceled', 'expired']);

type TeinErrorBody = {
  error?: { code?: unknown; message?: unknown; field?: unknown } | string;
  code?: unknown;
  message?: unknown;
};

type TeinJob = {
  id?: unknown;
  status?: unknown;
  data?: unknown;
  usage?: unknown;
  error?: unknown;
};

export type TeinVideoProviderOptions = {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
  probe?: typeof probeVideo;
};

export class TeinVideoProvider implements VideoProvider {
  readonly id = 'tein' as const;
  private readonly opts: TeinVideoProviderOptions;

  constructor(opts: TeinVideoProviderOptions = {}) {
    this.opts = opts;
  }

  private get env(): NodeJS.ProcessEnv {
    return this.opts.env ?? process.env;
  }

  models(): VideoModelInfo[] {
    return [cloneModelInfo(MAGI2_MODEL_INFO)];
  }

  isConfigured(): boolean {
    return Boolean(this.env.TEIN_API_KEY?.trim());
  }

  async generate(input: GenerateVideoInput): Promise<GenerateVideoOutput> {
    throwIfAborted(input.signal);
    if (input.model !== MAGI2_MODEL) {
      throw new ProviderError(`unknown model tein/${input.model}`, 'INVALID_PARAMS', false);
    }

    const problems = checkVideoParams(MAGI2_MODEL_INFO, {
      durationSec: input.durationSec,
      aspectRatio: input.aspectRatio,
      ...(input.resolution !== undefined ? { resolution: input.resolution } : {}),
      refImageCount: input.referenceImages.length,
    });
    if (input.prompt.trim() === '') problems.push('prompt is empty');
    if (input.prompt.length > 15_000) problems.push('prompt is longer than 15000 characters');
    const resolution = input.resolution ?? TEIN_DEFAULT_RESOLUTION;
    if (resolution === '720p' && input.durationSec > 15) {
      problems.push('durationSec must be 4-15 for 720p');
    }
    if (resolution === '720p' && input.referenceImages.length > 9) {
      problems.push('reference image count must be 0-9 for 720p');
    }
    if (problems.length > 0) {
      throw new ProviderError(problems.join('; '), 'INVALID_PARAMS', false);
    }

    const apiKey = this.env.TEIN_API_KEY?.trim();
    if (!apiKey) {
      throw new ProviderError('Tein is not configured: set TEIN_API_KEY', 'PROVIDER_ERROR', false);
    }

    const fetchImpl = this.opts.fetch ?? fetch;
    const deadline = Date.now() + (this.opts.timeoutMs ?? VIDEO_GENERATE_TIMEOUT_MS);
    const pollIntervalMs = this.opts.pollIntervalMs ?? TEIN_POLL_INTERVAL_MS;
    const headers = {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
    };
    const imageData = await prepareImageDataUris(input.referenceImages, input.prompt.length);

    const submitted = await this.requestJson<TeinJob>(
      fetchImpl,
      `${TEIN_API_BASE}/v1/generate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: MAGI2_MODEL,
          mode: imageData.length > 0 ? 'multi_reference' : 'text_to_video',
          prompt: input.prompt,
          ...(imageData.length > 0 ? { images: imageData } : {}),
          duration: input.durationSec,
          resolution,
          aspect_ratio: input.aspectRatio,
          generate_audio: true,
        }),
      },
      deadline,
      input.signal,
      // T-921: a 429 on the submit means Tein created nothing (concurrency_limit_exceeded / rate_limited).
      true,
    );
    const providerJobId = stringValue(submitted.id);
    if (!providerJobId) {
      throw new ProviderError('Tein returned no job id', 'PROVIDER_ERROR', true);
    }

    // Once Tein accepted a paid job, transient poll failures are retried against the same job id.
    // They never escape to BullMQ (which would invoke generate() again and submit another job).
    let current = submitted;
    while (!TERMINAL_STATUSES.has(stringValue(current.status) ?? '')) {
      const status = stringValue(current.status);
      if (status !== 'queued' && status !== 'running') {
        throw new ProviderError(
          `Tein job ${providerJobId} returned unknown status ${status ?? 'missing'}`,
          'PROVIDER_ERROR',
          false,
        );
      }
      if (Date.now() + pollIntervalMs > deadline) {
        throw new ProviderError(
          `Tein job ${providerJobId} did not finish in time (still ${status})`,
          'TIMEOUT',
          false,
        );
      }
      await sleep(pollIntervalMs, input.signal);
      try {
        current = await this.requestJson<TeinJob>(
          fetchImpl,
          `${TEIN_API_BASE}/v1/jobs/${encodeURIComponent(providerJobId)}`,
          { method: 'GET', headers: { authorization: headers.authorization } },
          deadline,
          input.signal,
        );
      } catch (error) {
        if (!(error instanceof ProviderError) || !error.retryable) throw error;
        current = { id: providerJobId, status };
      }
    }

    if (current.status !== 'succeeded') {
      throw new ProviderError(
        `Tein job ${providerJobId} ${String(current.status)}${formatJobError(current.error)}`,
        current.status === 'expired' ? 'TIMEOUT' : 'PROVIDER_ERROR',
        false,
      );
    }

    const videoUrl = firstOutputUrl(current.data);
    if (!videoUrl) {
      throw new ProviderError(
        `Tein job ${providerJobId} succeeded without a video URL`,
        'PROVIDER_ERROR',
        true,
      );
    }
    const data = await this.download(fetchImpl, videoUrl, input.signal);
    const probed = await (this.opts.probe ?? probeVideo)(data);
    if (probed && !probed.hasVideo) {
      throw new ProviderError('Tein returned data that is not a readable video', 'PROVIDER_ERROR', true);
    }

    const cost = succeededCost(current.usage);
    return {
      data,
      mime: 'video/mp4',
      durationSec: probed?.durationSec ?? null,
      providerJobId,
      ...(cost !== null ? { providerCost: { amount: cost, currency: 'USD' } as const } : {}),
    };
  }

  private async requestJson<T>(
    fetchImpl: typeof fetch,
    url: string,
    init: RequestInit,
    deadline: number,
    signal?: AbortSignal,
    preAccept = false,
  ): Promise<T> {
    throwIfAborted(signal);
    const budget = Math.min(REQUEST_TIMEOUT_MS, deadline - Date.now());
    if (budget <= 0) throw new ProviderError('Tein request timed out', 'TIMEOUT', true);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        ...init,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(budget)])
          : AbortSignal.timeout(budget),
      });
    } catch (cause) {
      if (signal?.aborted) throw abortError(signal, cause);
      const name = (cause as { name?: unknown })?.name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ProviderError('Tein request timed out', 'TIMEOUT', true, { cause });
      }
      throw new ProviderError('Could not reach the Tein API', 'PROVIDER_ERROR', true, { cause });
    }
    if (!response.ok) throw await teinHttpError(response, preAccept);
    try {
      return (await response.json()) as T;
    } catch (cause) {
      throw new ProviderError(`Tein returned invalid JSON (${response.status})`, 'PROVIDER_ERROR', true, {
        cause,
      });
    }
  }

  private async download(
    fetchImpl: typeof fetch,
    url: string,
    signal?: AbortSignal,
  ): Promise<Buffer> {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)])
          : AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
    } catch (cause) {
      if (signal?.aborted) throw abortError(signal, cause);
      throw new ProviderError('Could not download the Tein video', 'PROVIDER_ERROR', true, { cause });
    }
    if (!response.ok) {
      throw new ProviderError(
        `Tein video download failed (${response.status})`,
        'PROVIDER_ERROR',
        response.status === 429 || response.status >= 500,
      );
    }
    return Buffer.from(await response.arrayBuffer());
  }
}

/**
 * Prepares JPEG data URIs that fit Tein's request body limit. Probed (free, invalid-duration
 * requests): ~5 MB bodies reach validation, ~8 MB get 413 from the edge, so the whole JSON body
 * (images + prompt) is budgeted at 4.5 MB by re-encoding smaller/lower quality until it fits.
 */
async function prepareImageDataUris(
  referenceImages: GenerateVideoInput['referenceImages'],
  promptChars: number,
): Promise<string[]> {
  if (referenceImages.length === 0) return [];
  const budget = TEIN_MAX_BODY_BYTES - 4_096 - promptChars * 4;
  for (const step of IMAGE_STEPS) {
    const prepared = await prepareReferenceImages(referenceImages, step);
    const uris = prepared.map(
      (image) => `data:${image.mime};base64,${image.data.toString('base64')}`,
    );
    if (uris.reduce((sum, uri) => sum + uri.length + 3, 0) <= budget) return uris;
  }
  throw new ProviderError(
    'reference images are too large for the Tein request limit even after compression',
    'INVALID_PARAMS',
    false,
  );
}

async function teinHttpError(response: Response, preAccept: boolean): Promise<ProviderError> {
  const body = (await response.json().catch(() => ({}))) as TeinErrorBody;
  const nested = typeof body.error === 'object' && body.error !== null ? body.error : undefined;
  const code = stringValue(nested?.code) ?? stringValue(body.code);
  const message =
    stringValue(nested?.message) ??
    (typeof body.error === 'string' ? body.error : undefined) ??
    stringValue(body.message) ??
    'request failed';
  const text = `Tein ${response.status}${code ? ` ${code}` : ''}: ${message.slice(0, 300)}`;
  if (response.status === 408 || response.status === 504) {
    return new ProviderError(text, 'TIMEOUT', true);
  }
  if (response.status === 429 && preAccept) {
    return new ProviderError(text, 'PROVIDER_ERROR', true, {
      rateLimit: { retryAfterMs: parseRetryAfterMs(response.headers.get('retry-after')) },
    });
  }
  if (response.status === 429 || response.status >= 500) {
    return new ProviderError(text, 'PROVIDER_ERROR', true);
  }
  if (
    response.status === 413 ||
    (response.status === 422 &&
      ['invalid_params', 'file_not_accepted', 'task_type_mismatch'].includes(code ?? ''))
  ) {
    return new ProviderError(text, 'INVALID_PARAMS', false);
  }
  return new ProviderError(text, 'PROVIDER_ERROR', false);
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function firstOutputUrl(data: unknown): string | null {
  if (!Array.isArray(data)) return null;
  const url = stringValue((data[0] as { url?: unknown } | undefined)?.url);
  if (!url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function succeededCost(usage: unknown): number | null {
  if (typeof usage !== 'object' || usage === null) return null;
  const value = usage as { cost?: unknown; estimated?: unknown };
  return value.estimated !== true && typeof value.cost === 'number' && Number.isFinite(value.cost) && value.cost >= 0
    ? value.cost
    : null;
}

function formatJobError(error: unknown): string {
  if (typeof error === 'string' && error) return `: ${error.slice(0, 300)}`;
  if (typeof error !== 'object' || error === null) return '';
  const e = error as { code?: unknown; message?: unknown };
  const message = stringValue(e.message) ?? stringValue(e.code);
  return message ? `: ${message.slice(0, 300)}` : '';
}

function abortError(signal: AbortSignal, cause?: unknown): ProviderError {
  return new ProviderError('video generation aborted', 'TIMEOUT', true, {
    cause: cause ?? signal.reason,
  });
}
