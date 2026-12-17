// Higgsfield Wan 3 reference-to-video adapter (contracts/10-video-provider.md).
// One call = one video. Wan takes reference images as public URLs (`image_urls`), so the adapter
// uploads the prepared JPEGs to Higgsfield's own storage first (generate-upload-url + PUT), then
// submits `POST /<model>` and polls `GET /requests/<id>/status` until completed/failed/nsfw.
// Endpoints/auth/payload verified against the old worker (apps/worker/src/providers/higgsfield-video.ts)
// and the @higgsfield/client@0.2.6 v2 SDK it used.
//
// Image-URL decision (no contract change needed): the adapter owns upload. `VideoProvider.generate`
// keeps taking image Buffers, so api/T-016 passes the MinIO bytes exactly like for Gemini and does
// NOT presign anything. Uploaded copies are ephemeral on Higgsfield's side; MinIO stays private.
import { checkVideoParams } from '@ugc/core';
import { ProviderError, providerErrorFromHttp } from './errors.js';
import { probeVideo } from './ffprobe.js';
import { prepareReferenceImages } from './image-prep.js';
import {
  VIDEO_GENERATE_TIMEOUT_MS,
  type GenerateVideoInput,
  type GenerateVideoOutput,
  type VideoModelInfo,
  type VideoProvider,
} from './types.js';
import { sleep, throwIfAborted } from './util.js';

export const HIGGSFIELD_MODEL = 'alibaba/wan-3.0/reference-to-video';
export const HIGGSFIELD_API_BASE = 'https://api.higgsfield.ai';
export const HIGGSFIELD_RESOLUTION = '720p';
export const HIGGSFIELD_POLL_INTERVAL_MS = 5_000;
/** Wan 3.0 hosts read at most this many prompt characters and truncate the rest silently. */
export const WAN_PROMPT_MAX_CHARS = 20_000;
/** Media request timeouts (upload URL, PUT, submit, status poll). */
const REQUEST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

const MODELS: readonly VideoModelInfo[] = [
  {
    provider: 'higgsfield',
    model: HIGGSFIELD_MODEL,
    label: 'Wan 3 reference-to-video',
    durations: { min: 2, max: 30 },
    aspectRatios: ['9:16', '16:9'],
    maxRefImages: 6,
    minRefImages: 1,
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
  error?: unknown;
  video?: { url?: string };
};

// Wan takes no per-image captions: the master prompt itself must name the references in upload
// order (the agent writes "Image 1: …" lines; see contracts/10 and the old worker).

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
    return MODELS.map((m) => ({ ...m }));
  }

  isConfigured(): boolean {
    return resolveHiggsfieldCredentials(this.env) !== null;
  }

  async generate(input: GenerateVideoInput): Promise<GenerateVideoOutput> {
    const signal = input.signal;
    throwIfAborted(signal);
    const fetchImpl = this.opts.fetch ?? fetch;
    const creds = resolveHiggsfieldCredentials(this.env);
    if (!creds) {
      throw new ProviderError(
        'Higgsfield is not configured: set HIGGSFIELD_API_KEY and HIGGSFIELD_SECRET (KEY_ID:KEY_SECRET)',
        'PROVIDER_ERROR',
        false,
      );
    }

    const model = MODELS.find((m) => m.model === input.model);
    if (!model) {
      throw new ProviderError(`unknown model higgsfield/${input.model}`, 'INVALID_PARAMS', false);
    }
    const problems = checkVideoParams(model, {
      durationSec: input.durationSec,
      aspectRatio: input.aspectRatio,
      refImageCount: input.referenceImages.length,
    });
    if (input.prompt.trim() === '') problems.push('prompt is empty');
    if (problems.length > 0) {
      throw new ProviderError(problems.join('; '), 'INVALID_PARAMS', false);
    }
    if (input.prompt.length > WAN_PROMPT_MAX_CHARS) {
      throw new ProviderError(
        `prompt is ${input.prompt.length} chars, Wan 3 reads at most ${WAN_PROMPT_MAX_CHARS}`,
        'INVALID_PARAMS',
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
      `${HIGGSFIELD_API_BASE}/${input.model}`,
      {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt: input.prompt,
          duration: input.durationSec,
          resolution: HIGGSFIELD_RESOLUTION,
          aspect_ratio: input.aspectRatio,
          generate_audio: false,
          image_urls: imageUrls,
        }),
      },
      deadline,
      signal,
    );
    const requestId = submitted.request_id;
    if (!requestId) {
      throw new ProviderError('Higgsfield returned no request id', 'PROVIDER_ERROR', true);
    }

    let current: V2Response = submitted;
    while (
      current.status !== 'completed' &&
      current.status !== 'failed' &&
      current.status !== 'nsfw'
    ) {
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
      // nsfw = content filter (credits usually refunded); failed = render failed. Retrying the same
      // prompt cannot help, so both are non-retryable.
      throw new ProviderError(
        current.status === 'nsfw'
          ? 'Higgsfield blocked the video (nsfw content filter)'
          : `Higgsfield video generation failed${reason ? `: ${reason.slice(0, 300)}` : ''}`,
        'PROVIDER_ERROR',
        false,
      );
    }

    const url = current.video?.url;
    if (!url || !/^https:\/\//.test(url)) {
      throw new ProviderError('Higgsfield completed without a video URL', 'PROVIDER_ERROR', true);
    }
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
    const data = Buffer.from(await response.arrayBuffer());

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
   * authenticates with the v1 `hf-api-key` / `hf-secret` headers (not `Authorization: Key …`);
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
        {
          cause,
        },
      );
    }
    if (!put.ok) {
      throw new ProviderError(
        `Higgsfield reference image upload failed (${put.status})`,
        'PROVIDER_ERROR',
        put.status >= 500 || put.status === 429,
      );
    }
    return upload.public_url;
  }

  private async requestJson<T>(
    fetchImpl: typeof fetch,
    url: string,
    init: RequestInit,
    deadline: number,
    signal?: AbortSignal,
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
      throw providerErrorFromHttp(
        response.status,
        `Higgsfield ${response.status}: ${message.slice(0, 300)}`,
      );
    }
    return (await response.json()) as T;
  }
}

function abortError(signal: AbortSignal, cause?: unknown): ProviderError {
  return new ProviderError('video generation aborted', 'TIMEOUT', true, {
    cause: cause ?? signal.reason,
  });
}
