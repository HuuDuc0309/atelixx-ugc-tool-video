// RapidStory HappyWan REST adapter. Only uploads can be retried by rerunning generate().
import { downloadRapidStoryVideo, mediaUrl } from './rapidstory-download.js';
import {
  DEFAULT_CREDIT_PER_USD,
  effectiveMaxRefImages,
  effectivePromptMaxChars,
  isDurationAllowed,
} from '@ugc/core';
import { parseRetryAfterMs, ProviderError, providerErrorFromHttp } from './errors.js';
import { probeVideo } from './ffprobe.js';
import { prepareReferenceImage } from './image-prep.js';
import {
  RAPIDSTORY_API_BASE,
  RAPIDSTORY_DEFAULT_RESOLUTION,
  RAPIDSTORY_MODEL,
  RAPIDSTORY_MODEL_INFO,
  type RapidStoryModelInfo,
} from './rapidstory-model.js';
import {
  VIDEO_GENERATE_TIMEOUT_MS,
  type GenerateVideoInput,
  type GenerateVideoOutput,
  type VideoProvider,
} from './types.js';
import { sleep } from './util.js';

export { RAPIDSTORY_API_BASE, RAPIDSTORY_MODEL, RAPIDSTORY_MODEL_INFO };
export const RAPIDSTORY_POLL_INTERVAL_MS = 5_000;
const REQUEST_TIMEOUT_MS = 60_000;
/** Submit can answer slowly with many references, and it is never retried (a second POST could be billed). */
const SUBMIT_TIMEOUT_MS = 180_000;
const TOKEN_ENV = 'RAPIDSTORY_API_TOKEN';

export type RapidStoryVideoProviderOptions = {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  probe?: typeof probeVideo;
  download?: typeof downloadRapidStoryVideo;
  pollIntervalMs?: number;
  timeoutMs?: number;
};

export class RapidStoryVideoProvider implements VideoProvider {
  readonly id = 'rapidstory' as const;

  constructor(private readonly opts: RapidStoryVideoProviderOptions = {}) {}

  private get token(): string | undefined {
    return (this.opts.env ?? process.env)[TOKEN_ENV]?.trim();
  }

  /** The app's one FX rate, so the api converts the reported cost back to exactly `tokens_charged`. */
  private get vndPerUsd(): number {
    const raw = (this.opts.env ?? process.env).CREDIT_PER_USD?.trim();
    return raw ? Number(raw) : DEFAULT_CREDIT_PER_USD;
  }

  isConfigured(): boolean {
    return Boolean(this.token);
  }

  models(): RapidStoryModelInfo[] {
    return [structuredClone(RAPIDSTORY_MODEL_INFO)];
  }

  async generate(input: GenerateVideoInput): Promise<GenerateVideoOutput> {
    const model = RAPIDSTORY_MODEL_INFO;
    const resolution = input.resolution ?? RAPIDSTORY_DEFAULT_RESOLUTION;
    if (
      input.model !== model.model ||
      !input.prompt.trim() ||
      input.prompt.length > effectivePromptMaxChars(model) ||
      !isDurationAllowed(model.durations, input.durationSec) ||
      !model.aspectRatios.includes(input.aspectRatio) ||
      !model.output.resolutions?.includes(resolution) ||
      input.referenceImages.length < model.minRefImages ||
      input.referenceImages.length > effectiveMaxRefImages(model)
    ) {
      throw new ProviderError('Invalid RapidStory video parameters', 'INVALID_PARAMS', false);
    }
    const token = this.token;
    if (!token)
      throw new ProviderError(`RapidStory requires ${TOKEN_ENV}`, 'PROVIDER_ERROR', false);
    const headers = { authorization: `Bearer ${token}`, 'x-language': 'en' };
    const deadline = Date.now() + (this.opts.timeoutMs ?? VIDEO_GENERATE_TIMEOUT_MS);
    const pollInterval = this.opts.pollIntervalMs ?? RAPIDSTORY_POLL_INTERVAL_MS;
    const fetchImpl = this.opts.fetch ?? fetch;
    let delay = pollInterval;
    const remaining = () => {
      const budget = deadline - Date.now();
      if (input.signal?.aborted || budget <= 0) throw timeoutError();
      return budget;
    };

    // Never propagate raw transport exceptions, response bodies, signed URLs or AbortSignal reasons.
    async function request(
      phase: 'upload' | 'submit' | 'poll',
      url: string,
      init: RequestInit,
    ): Promise<Record<string, unknown>> {
      const timeout = AbortSignal.timeout(
        Math.min(remaining(), phase === 'submit' ? SUBMIT_TIMEOUT_MS : REQUEST_TIMEOUT_MS),
      );
      const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
      try {
        const response = await fetchImpl(url, { ...init, signal, redirect: 'error' });
        if (!response.ok) {
          const retryAfter = response.headers.get('retry-after');
          if (phase === 'poll' && response.status === 429) {
            delay = Math.max(pollInterval, parseRetryAfterMs(retryAfter) ?? 0);
          }
          const body: unknown = await response.json().catch(() => null);
          const code = isObject(body) ? errorCode(body.code) : null;
          const message = `RapidStory ${phase} failed (${response.status}${code ? ` ${code}` : ''})`;
          if (response.status === 400 || response.status === 413 || response.status === 415) {
            throw new ProviderError(message, 'INVALID_PARAMS', false);
          }
          const error = providerErrorFromHttp(response.status, message, {
            preAccept: phase === 'upload' || phase === 'submit',
            retryAfter,
          });
          // A POST transport failure/5xx is ambiguous. Only a definitive 429 rejection is deferrable.
          if (phase === 'submit' && !error.rateLimit) {
            throw new ProviderError(message, error.code, false);
          }
          throw error;
        }
        if (phase === 'submit' && response.status !== 202) throw invalidResponse();
        const body: unknown = await response.json();
        if (!isObject(body)) throw invalidResponse();
        return body;
      } catch (error) {
        if (input.signal?.aborted) throw timeoutError();
        if (error instanceof ProviderError) throw error;
        const retryable = phase === 'upload' || phase === 'poll';
        throw new ProviderError(
          `RapidStory ${phase} failed`,
          timeout.aborted ? 'TIMEOUT' : 'PROVIDER_ERROR',
          retryable,
        );
      }
    }

    // Upload prepared bytes directly, never a MinIO URL. Sequential uploads keep the order and
    // bound memory / in-flight requests even for templates with many references.
    const urls: string[] = [];
    for (const image of input.referenceImages) {
      remaining();
      const prepared = await prepareReferenceImage(image.data);
      const uploaded = await request('upload', `${RAPIDSTORY_API_BASE}/uploads`, {
        method: 'POST',
        headers: { ...headers, 'content-type': prepared.mime },
        body: new Uint8Array(prepared.data),
      });
      if (uploaded.object !== 'upload' || uploaded.kind !== 'image') throw invalidResponse();
      urls.push(mediaUrl(uploaded.url));
    }

    const submitted = await request('submit', `${RAPIDSTORY_API_BASE}/videos`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: RAPIDSTORY_MODEL,
        prompt: input.prompt,
        duration: input.durationSec,
        resolution,
        aspect_ratio: input.aspectRatio,
        generate_audio: true,
        reference_images: urls,
      }),
    });
    const id = submitted.id;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,256}$/.test(id)) throw invalidResponse();
    // RapidStory bills `tokens_charged` in VND (1 token = 1 VND). The shared provider
    // contract stores provider costs in USD, so convert once at the adapter boundary.
    const tokensCharged =
      typeof submitted.tokens_charged === 'number' &&
      Number.isFinite(submitted.tokens_charged) &&
      submitted.tokens_charged >= 0
        ? submitted.tokens_charged
        : null;

    // From this point a retry can only read the same job. No failure can enqueue a fresh paid POST.
    let url: string;
    for (;;) {
      if (remaining() <= delay) throw timeoutError();
      await sleep(delay, input.signal).catch(() => {
        throw timeoutError();
      });
      delay = pollInterval;
      try {
        const job = await request('poll', `${RAPIDSTORY_API_BASE}/videos/${id}`, {
          method: 'GET',
          headers,
        });
        if (job.id !== undefined && job.id !== id) throw invalidResponse();
        if (job.status === 'queued' || job.status === 'processing') continue;
        if (job.status === 'failed') {
          const code = isObject(job.error) ? errorCode(job.error.code) : null;
          throw new ProviderError(
            `RapidStory video failed${code ? ` (${code})` : ''}`,
            'PROVIDER_ERROR',
            false,
          );
        }
        if (job.status !== 'succeeded') throw invalidResponse();
        url = mediaUrl(job.video_url);
        break;
      } catch (error) {
        if (!(error instanceof ProviderError) || !error.retryable) throw error;
      }
    }
    const timeout = AbortSignal.timeout(Math.min(remaining(), 120_000));
    const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
    const data = await (this.opts.download ?? downloadRapidStoryVideo)(url, signal).catch(() => {
      if (signal.aborted) throw timeoutError();
      throw new ProviderError('RapidStory video download failed', 'PROVIDER_ERROR', false);
    });
    remaining();
    const probed = await (this.opts.probe ?? probeVideo)(data).catch(() => {
      throw invalidResponse();
    });
    remaining();
    if (probed && !probed.hasVideo) throw invalidResponse();
    return {
      data,
      mime: 'video/mp4',
      providerJobId: id,
      durationSec: probed?.durationSec ?? null,
      providerCost:
        tokensCharged === null
          ? null
          : { amount: tokensCharged / this.vndPerUsd, currency: 'USD' },
    };
  }
}

function timeoutError(): ProviderError {
  return new ProviderError('RapidStory generation aborted or timed out', 'TIMEOUT', false);
}

function invalidResponse(): ProviderError {
  return new ProviderError('RapidStory returned an invalid response', 'PROVIDER_ERROR', false);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Never echo arbitrary server codes/messages: they may include the original prompt or URLs.
const ERROR_CODES = new Set([
  'missing_token',
  'invalid_token',
  'token_expired',
  'token_revoked',
  'insufficient_tokens',
  'account_locked',
  'model_disabled',
  'model_unavailable',
  'status_unavailable',
  'too_many_inflight',
  'rate_limited',
  'invalid_request',
  'invalid_media_url',
  'content_blocked',
  'not_found',
  'upstream_error',
]);
function errorCode(value: unknown): string | null {
  return typeof value === 'string' && ERROR_CODES.has(value) ? value : null;
}
