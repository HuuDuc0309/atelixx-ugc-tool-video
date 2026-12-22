// Shared Higgsfield reference-to-video adapter for Wan 3 and Happy Wan.
// Both models use the same Authorization header, image upload, async status and download protocol;
// descriptors below own model-specific validation and payload fields.
// Protocol verified against the old worker (apps/worker/src/providers/higgsfield-video.ts), the
// @higgsfield/client v2 SDK, and the Happy Wan / Wan 3 API reference pages (see catalog.ts).
//
// Image-URL decision: the adapter owns upload. `VideoProvider.generate` keeps taking image
// Buffers, so api passes the MinIO bytes exactly like for Gemini and does NOT presign anything.
import { checkVideoParams } from '@ugc/core';
import { ProviderError, parseRetryAfterMs, providerErrorFromHttp } from './errors.js';
import { probeVideo } from './ffprobe.js';
import { prepareReferenceImages } from './image-prep.js';
import {
  HAPPY_WAN_MODEL,
  HAPPY_WAN_MODEL_INFO,
  WAN_MODEL,
  WAN_MODEL_INFO,
  cloneModelInfo,
} from './catalog.js';
import {
  VIDEO_GENERATE_TIMEOUT_MS,
  type GenerateVideoInput,
  type GenerateVideoOutput,
  type VideoModelInfo,
  type VideoProvider,
} from './types.js';
import { sleep, throwIfAborted } from './util.js';

export const HIGGSFIELD_MODEL = WAN_MODEL;
export { HAPPY_WAN_MODEL };
export const HIGGSFIELD_API_BASE = 'https://api.higgsfield.ai';
export const HIGGSFIELD_RESOLUTION = '720p';
/** Happy Wan default resolution when the template sets none. */
export const HAPPY_WAN_RESOLUTION = '1080p';
export const HIGGSFIELD_POLL_INTERVAL_MS = 5_000;
const REQUEST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

type HiggsfieldDescriptor = {
  info: VideoModelInfo;
  buildPayload(input: GenerateVideoInput, imageUrls: string[]): Record<string, unknown>;
};

const DESCRIPTORS: readonly HiggsfieldDescriptor[] = [
  {
    info: WAN_MODEL_INFO,
    buildPayload: (input, imageUrls) => ({
      prompt: input.prompt,
      duration: input.durationSec,
      resolution: input.resolution ?? HIGGSFIELD_RESOLUTION,
      aspect_ratio: input.aspectRatio,
      generate_audio: true,
      image_urls: imageUrls,
    }),
  },
  {
    info: HAPPY_WAN_MODEL_INFO,
    buildPayload: (input, imageUrls) => ({
      prompt: input.prompt,
      duration: input.durationSec,
      resolution: input.resolution ?? HAPPY_WAN_RESOLUTION,
      aspect_ratio: input.aspectRatio,
      generate_audio: true,
      mode: 'omni_reference',
      image_urls: imageUrls,
    }),
  },
];

export type HiggsfieldCredentials = { keyId: string; keySecret: string };

/**
 * Credentials from env, or null when incomplete. Accepts split keys
 * (HIGGSFIELD_API_KEY + HIGGSFIELD_SECRET) or a combined "KEY_ID:KEY_SECRET" in either.
 * Never throws.
 */
export function resolveHiggsfieldCredentials(
  env: NodeJS.ProcessEnv = process.env,
): HiggsfieldCredentials | null {
  const rawKey = env.HIGGSFIELD_API_KEY?.trim() ?? '';
  const rawSecret = env.HIGGSFIELD_SECRET?.trim() ?? '';
  if (rawKey.includes(':') && !rawSecret) {
    const [keyId, keySecret, ...extra] = rawKey.split(':');
    return keyId && keySecret && extra.length === 0 ? { keyId, keySecret } : null;
  }
  if (rawSecret.includes(':') && !rawKey) {
    const [keyId, keySecret, ...extra] = rawSecret.split(':');
    return keyId && keySecret && extra.length === 0 ? { keyId, keySecret } : null;
  }
  if (rawKey && rawSecret) return { keyId: rawKey, keySecret: rawSecret };
  return null;
}

export type HiggsfieldVideoProviderOptions = {
  /** Env source (default: process.env, read on each call). */
  env?: NodeJS.ProcessEnv;
  /** fetch implementation (tests). */
  fetch?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
  /** ffprobe replacement (tests). */
  probe?: typeof probeVideo;
};

type UploadUrlResponse = {
  public_url?: string;
  upload_url?: string;
  upload_headers?: Record<string, string>;
};

type V2Response = {
  status?: string;
  request_id?: string;
  status_url?: string;
  error?: unknown;
  video?: { url?: string };
};

export class HiggsfieldVideoProvider implements VideoProvider {
  readonly id = 'higgsfield' as const;
  private readonly opts: HiggsfieldVideoProviderOptions;

  constructor(opts: HiggsfieldVideoProviderOptions = {}) {
    // Must not throw: the registry constructs adapters lazily, before keys may exist.
    this.opts = opts;
  }

  private get env(): NodeJS.ProcessEnv {
    return this.opts.env ?? process.env;
  }

  models(): VideoModelInfo[] {
    return DESCRIPTORS.map((descriptor) => cloneModelInfo(descriptor.info));
  }

  isConfigured(): boolean {
    return resolveHiggsfieldCredentials(this.env) !== null;
  }

  async generate(input: GenerateVideoInput): Promise<GenerateVideoOutput> {
    const signal = input.signal;
    throwIfAborted(signal);
    const descriptor = DESCRIPTORS.find((candidate) => candidate.info.model === input.model);
    if (!descriptor) {
      throw new ProviderError(`unknown model higgsfield/${input.model}`, 'INVALID_PARAMS', false);
    }

    // Validate every documented/app boundary before image conversion, upload, or paid submit.
    const info = descriptor.info;
    const problems = checkVideoParams(info, {
      durationSec: input.durationSec,
      aspectRatio: input.aspectRatio,
      ...(input.resolution !== undefined ? { resolution: input.resolution } : {}),
      refImageCount: input.referenceImages.length,
    });
    if (input.prompt.trim() === '') problems.push('prompt is empty');
    if (info.prompt.minChars !== null && input.prompt.length < info.prompt.minChars) {
      problems.push(`prompt is shorter than ${info.prompt.minChars} characters`);
    }
    if (info.prompt.maxChars !== null && input.prompt.length > info.prompt.maxChars) {
      problems.push(`prompt is longer than ${info.prompt.maxChars} characters`);
    }
    if (problems.length > 0) {
      throw new ProviderError(problems.join('; '), 'INVALID_PARAMS', false);
    }

    const fetchImpl = this.opts.fetch ?? fetch;
    const creds = resolveHiggsfieldCredentials(this.env);
    if (!creds) {
      throw new ProviderError(
        'Higgsfield is not configured: set HIGGSFIELD_API_KEY and HIGGSFIELD_SECRET (KEY_ID:KEY_SECRET)',
        'PROVIDER_ERROR',
        false,
      );
    }

    const deadline = Date.now() + (this.opts.timeoutMs ?? VIDEO_GENERATE_TIMEOUT_MS);
    const pollIntervalMs = this.opts.pollIntervalMs ?? HIGGSFIELD_POLL_INTERVAL_MS;
    const headers = { authorization: `Key ${creds.keyId}:${creds.keySecret}` };

    // Uploads are parallel; Promise.all keeps the order the prompt labels refer to.
    const images = await prepareReferenceImages(input.referenceImages);
    const imageUrls = await Promise.all(
      images.map((image) =>
        this.uploadImage(fetchImpl, creds, image.data, image.mime, deadline, signal),
      ),
    );

    const submitted = await this.requestJson<V2Response>(
      fetchImpl,
      `${HIGGSFIELD_API_BASE}/${info.model}`,
      {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(descriptor.buildPayload(input, imageUrls)),
      },
      deadline,
      signal,
      // T-921: a 429 on the submit means Higgsfield created no request yet (safe to defer).
      true,
    );
    const requestId = submitted.request_id;
    if (!requestId) {
      throw new ProviderError('Higgsfield returned no request id', 'PROVIDER_ERROR', true);
    }

    let current: V2Response = submitted;
    while (!['completed', 'failed', 'nsfw', 'canceled'].includes(current.status ?? '')) {
      if (Date.now() + pollIntervalMs > deadline) {
        throw new ProviderError(
          `Higgsfield did not return a video in time (still ${current.status ?? 'unknown'})`,
          'TIMEOUT',
          true,
        );
      }
      await sleep(pollIntervalMs, signal);
      current = await this.requestJson<V2Response>(
        fetchImpl,
        `${HIGGSFIELD_API_BASE}/requests/${encodeURIComponent(requestId)}/status`,
        { method: 'GET', headers },
        deadline,
        signal,
      );
    }

    if (current.status !== 'completed') {
      const reason = typeof current.error === 'string' ? current.error : '';
      if (/credit balance|top up/i.test(reason)) {
        throw new ProviderError(
          'Higgsfield account is out of credit; top up before generating again',
          'PROVIDER_ERROR',
          false,
        );
      }
      // nsfw = content filter; failed/canceled = terminal. Retrying the same prompt cannot help.
      throw new ProviderError(
        current.status === 'nsfw'
          ? 'Higgsfield blocked the video (nsfw content filter)'
          : `Higgsfield video generation ${current.status ?? 'failed'}${reason ? `: ${reason.slice(0, 300)}` : ''}`,
        'PROVIDER_ERROR',
        false,
      );
    }

    const url = current.video?.url;
    if (!url || !/^https:\/\//.test(url)) {
      throw new ProviderError('Higgsfield completed without a video URL', 'PROVIDER_ERROR', true);
    }
    const data = await this.download(fetchImpl, url, signal);

    const probed = await (this.opts.probe ?? probeVideo)(data);
    if (probed && !probed.hasVideo) {
      throw new ProviderError(
        'Higgsfield returned data that is not a readable video',
        'PROVIDER_ERROR',
        true,
      );
    }

    return {
      data,
      mime: 'video/mp4',
      durationSec: probed?.durationSec ?? null,
      providerJobId: requestId,
    };
  }

  /**
   * Uploads one prepared JPEG and returns its public URL. `POST /files/generate-upload-url`
   * authenticates with the v1 `hf-api-key` / `hf-secret` headers (not `Authorization: Key ...`);
   * the PUT must reuse exactly the `upload_headers` Higgsfield returns (the S3 signature covers
   * them), so we never add our own content-type.
   */
  private async uploadImage(
    fetchImpl: typeof fetch,
    creds: HiggsfieldCredentials,
    data: Buffer,
    mime: string,
    deadline: number,
    signal?: AbortSignal,
  ): Promise<string> {
    const upload = await this.requestJson<UploadUrlResponse>(
      fetchImpl,
      `${HIGGSFIELD_API_BASE}/files/generate-upload-url`,
      {
        method: 'POST',
        headers: {
          'hf-api-key': creds.keyId,
          'hf-secret': creds.keySecret,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ content_type: mime }),
      },
      deadline,
      signal,
      true,
    );
    if (!upload.public_url || !upload.upload_url) {
      throw new ProviderError(
        'Higgsfield returned an invalid image upload link',
        'PROVIDER_ERROR',
        true,
      );
    }
    let put: Response;
    try {
      put = await fetchImpl(upload.upload_url, {
        method: 'PUT',
        headers: upload.upload_headers ?? { 'content-type': mime },
        body: data,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
          : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (cause) {
      if (signal?.aborted) throw abortError(signal, cause);
      throw new ProviderError(
        'Could not upload a reference image to Higgsfield',
        'PROVIDER_ERROR',
        true,
        { cause },
      );
    }
    if (!put.ok) {
      throw new ProviderError(
        `Higgsfield reference image upload failed (${put.status})`,
        'PROVIDER_ERROR',
        put.status >= 500 || put.status === 429,
        put.status === 429
          ? { rateLimit: { retryAfterMs: parseRetryAfterMs(put.headers.get('retry-after')) } }
          : undefined,
      );
    }
    return upload.public_url;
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
      throw new ProviderError('Could not download the Higgsfield video', 'PROVIDER_ERROR', true, {
        cause,
      });
    }
    if (!response.ok) {
      throw providerErrorFromHttp(response.status, `Higgsfield video download ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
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
    if (budget <= 0) throw new ProviderError('Higgsfield request timed out', 'TIMEOUT', true);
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
      const err = cause as { name?: string };
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new ProviderError('Higgsfield request timed out', 'TIMEOUT', true, { cause });
      }
      throw new ProviderError('Could not reach the Higgsfield API', 'PROVIDER_ERROR', true, {
        cause,
      });
    }
    if (!response.ok) {
      const detail = (await response.json().catch(() => ({}))) as {
        detail?: string | { message?: string };
        message?: string;
        error?: string;
      };
      const message =
        (typeof detail.detail === 'string' ? detail.detail : detail.detail?.message) ??
        detail.message ??
        detail.error ??
        'request failed';
      throw providerErrorFromHttp(response.status, `Higgsfield ${response.status}: ${message.slice(0, 300)}`, {
        preAccept,
        retryAfter: response.headers.get('retry-after'),
      });
    }
    return (await response.json()) as T;
  }
}

function abortError(signal: AbortSignal, cause?: unknown): ProviderError {
  return new ProviderError('video generation aborted', 'TIMEOUT', true, {
    cause: cause ?? signal.reason,
  });
}
