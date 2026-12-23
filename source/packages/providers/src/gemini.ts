// Gemini Omni reference-to-video adapter (contracts/10-video-provider.md).
// One call = one video: master prompt + 1-6 reference images -> mp4 (inline base64).
//
// Two auth modes, chosen from env (api key wins):
//   GEMINI_API_KEY                                  -> generativelanguage.googleapis.com/v1beta
//   GOOGLE_APPLICATION_CREDENTIALS + VERTEX_PROJECT + VERTEX_LOCATION
//                                                    -> aiplatform.googleapis.com (service account, ADC)
// The API is the Gemini "Interactions" API; long renders run in the background and are polled
// by interaction id (see the old worker: apps/worker/src/providers/vertex-agent-*.ts).
import { GoogleAuth } from 'google-auth-library';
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
import { cloneModelInfo, GEMINI_MODEL, GEMINI_MODEL_INFO } from './catalog.js';

export { GEMINI_MODEL };
export const GEMINI_RESOLUTION = '720p';
export const GEMINI_POLL_INTERVAL_MS = 5_000;
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const VERTEX_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
/** Request timeout for polls and the initial submit in background mode. */
const REQUEST_TIMEOUT_MS = 60_000;
/** Video download timeout when the interaction returns a uri instead of inline base64. */
const DOWNLOAD_TIMEOUT_MS = 300_000;

const MODELS: readonly VideoModelInfo[] = [GEMINI_MODEL_INFO];

export type GeminiAuth =
  | { kind: 'api-key'; apiKey: string; baseUrl: string }
  | {
      kind: 'vertex';
      project: string;
      location: string;
      credentialsFile: string;
      baseUrl: string;
    };

/** Auth from env, or null when neither mode is fully configured. Never throws. */
export function resolveGeminiAuth(env: NodeJS.ProcessEnv = process.env): GeminiAuth | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (apiKey) return { kind: 'api-key', apiKey, baseUrl: GEMINI_API_BASE };

  const credentialsFile = env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  const project = env.VERTEX_PROJECT?.trim();
  const location = env.VERTEX_LOCATION?.trim();
  if (credentialsFile && project && location) {
    return {
      kind: 'vertex',
      project,
      location,
      credentialsFile,
      baseUrl: `https://aiplatform.googleapis.com/v1beta1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}`,
    };
  }
  return null;
}

export type GeminiVideoProviderOptions = {
  /** Env source (default: process.env, read on each call). */
  env?: NodeJS.ProcessEnv;
  /** fetch implementation (tests). */
  fetch?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
  /** Access token for Vertex mode (default: google-auth-library ADC). Tests inject a fake. */
  getVertexToken?: (auth: GeminiAuth) => Promise<string>;
  /** ffprobe replacement (tests). */
  probe?: typeof probeVideo;
};

type ContentPart = { type: string; text?: string; data?: string; mime_type?: string; uri?: string };
type Interaction = {
  id?: string;
  status?: string;
  error?: { message?: string };
  steps?: Array<{ type?: string; content?: ContentPart[] }>;
  output_video?: ContentPart;
};

const vertexTokenCache = new Map<string, string>();

async function defaultVertexToken(auth: GeminiAuth): Promise<string> {
  if (auth.kind !== 'vertex') throw new Error('vertex token requested for non-vertex auth');
  const cached = vertexTokenCache.get(auth.credentialsFile);
  if (cached) return cached;
  const client = await new GoogleAuth({
    keyFile: auth.credentialsFile,
    scopes: [VERTEX_SCOPE],
  }).getClient();
  const token = await client.getAccessToken();
  if (!token.token) throw new Error('Google ADC returned no access token');
  vertexTokenCache.set(auth.credentialsFile, token.token);
  return token.token;
}

function abortProviderError(signal?: AbortSignal, cause?: unknown): ProviderError {
  return new ProviderError('video generation aborted', 'TIMEOUT', true, {
    cause: cause ?? signal?.reason,
  });
}

export class GeminiVideoProvider implements VideoProvider {
  readonly id = 'gemini' as const;
  private readonly opts: GeminiVideoProviderOptions;

  constructor(opts: GeminiVideoProviderOptions = {}) {
    // Must not throw: the registry constructs adapters lazily, before keys may exist.
    this.opts = opts;
  }

  private get env(): NodeJS.ProcessEnv {
    return this.opts.env ?? process.env;
  }

  models(): VideoModelInfo[] {
    return MODELS.map(cloneModelInfo);
  }

  isConfigured(): boolean {
    return resolveGeminiAuth(this.env) !== null;
  }

  async generate(input: GenerateVideoInput): Promise<GenerateVideoOutput> {
    const signal = input.signal;
    throwIfAborted(signal);
    const fetchImpl = this.opts.fetch ?? fetch;
    const auth = resolveGeminiAuth(this.env);
    if (!auth) {
      throw new ProviderError(
        'Gemini is not configured: set GEMINI_API_KEY or GOOGLE_APPLICATION_CREDENTIALS + VERTEX_PROJECT + VERTEX_LOCATION',
        'PROVIDER_ERROR',
        false,
      );
    }

    const model = MODELS.find((m) => m.model === input.model);
    if (!model) {
      throw new ProviderError(`unknown model gemini/${input.model}`, 'INVALID_PARAMS', false);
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

    const deadline = Date.now() + (this.opts.timeoutMs ?? VIDEO_GENERATE_TIMEOUT_MS);
    const pollIntervalMs = this.opts.pollIntervalMs ?? GEMINI_POLL_INTERVAL_MS;

    const images = await prepareReferenceImages(input.referenceImages);
    const content: ContentPart[] = [{ type: 'text', text: input.prompt }];
    for (const image of images) {
      content.push({ type: 'image', data: image.data.toString('base64'), mime_type: image.mime });
    }

    const authHeaders = await this.authHeaders(auth);
    const body: Record<string, unknown> = {
      model: input.model,
      input: content,
      // Array form: proven against production in the old worker (Google treats it as a repeated
      // field, so a single object would also be accepted).
      response_format: [
        {
          type: 'video',
          aspect_ratio: input.aspectRatio,
          resolution: GEMINI_RESOLUTION,
          duration: `${input.durationSec}s`,
        },
      ],
      generation_config: { video_config: { task: 'reference_to_video' } },
    };
    if (auth.kind === 'vertex') {
      // Vertex only serves video generation as a background interaction.
      body.background = true;
      body.store = true;
    }

    let interaction = await this.requestJson<Interaction>(
      fetchImpl,
      `${auth.baseUrl}/interactions`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders },
        body: JSON.stringify(body),
      },
      deadline,
      signal,
      // T-921: a 429 on the submit means no interaction was created (safe to defer).
      true,
    );

    while (interaction.status !== 'completed') {
      if (interaction.status === 'failed' || interaction.status === 'cancelled') {
        const reason = (interaction.error?.message ?? interaction.status ?? 'unknown').slice(
          0,
          300,
        );
        throw new ProviderError(
          `Gemini did not complete the video: ${reason}`,
          'PROVIDER_ERROR',
          false,
        );
      }
      const id = interaction.id;
      if (!id || !/^[A-Za-z0-9_.:-]+$/.test(id)) {
        throw new ProviderError('Gemini returned no interaction id', 'PROVIDER_ERROR', false);
      }
      if (Date.now() + pollIntervalMs > deadline) {
        throw new ProviderError('Gemini video generation timed out', 'TIMEOUT', true);
      }
      await sleep(pollIntervalMs, signal);
      interaction = await this.requestJson<Interaction>(
        fetchImpl,
        `${auth.baseUrl}/interactions/${encodeURIComponent(id)}`,
        { method: 'GET', headers: authHeaders },
        deadline,
        signal,
      );
    }

    const video = this.findVideo(interaction);
    if (!video) {
      throw new ProviderError('Gemini completed without video output', 'PROVIDER_ERROR', false);
    }
    const data = video.data
      ? Buffer.from(video.data, 'base64')
      : await this.download(fetchImpl, auth, authHeaders, video.uri, signal);

    const probed = await (this.opts.probe ?? probeVideo)(data);
    if (probed && !probed.hasVideo) {
      throw new ProviderError(
        'Gemini returned data that is not a readable video',
        'PROVIDER_ERROR',
        true,
      );
    }

    return {
      data,
      mime: 'video/mp4',
      durationSec: probed?.durationSec ?? null,
      providerJobId: interaction.id ?? null,
    };
  }

  private findVideo(interaction: Interaction): ContentPart | null {
    if (interaction.output_video?.data || interaction.output_video?.uri) {
      return interaction.output_video;
    }
    const parts = interaction.steps?.flatMap((step) => step.content ?? []) ?? [];
    return parts.find((part) => part.type === 'video' && (part.data || part.uri)) ?? null;
  }

  private async authHeaders(auth: GeminiAuth): Promise<Record<string, string>> {
    if (auth.kind === 'api-key') return { 'x-goog-api-key': auth.apiKey };
    try {
      const token = await (this.opts.getVertexToken ?? defaultVertexToken)(auth);
      return { authorization: `Bearer ${token}` };
    } catch (cause) {
      throw new ProviderError(
        'Could not obtain a Google access token for Vertex AI',
        'PROVIDER_ERROR',
        true,
        { cause },
      );
    }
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
    if (budget <= 0) throw new ProviderError('Gemini video generation timed out', 'TIMEOUT', true);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        ...init,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(budget)])
          : AbortSignal.timeout(budget),
      });
    } catch (cause) {
      if (signal?.aborted) throw abortProviderError(signal, cause);
      const err = cause as { name?: string; message?: string };
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new ProviderError('Gemini request timed out', 'TIMEOUT', true, { cause });
      }
      throw new ProviderError('Could not reach the Gemini API', 'PROVIDER_ERROR', true, { cause });
    }
    if (!response.ok) {
      const detail = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      const message = `Gemini ${response.status}: ${(detail.error?.message ?? 'request failed').slice(0, 300)}`;
      throw providerErrorFromHttp(response.status, message, {
        preAccept,
        retryAfter: response.headers.get('retry-after'),
      });
    }
    return (await response.json()) as T;
  }

  private async download(
    fetchImpl: typeof fetch,
    auth: GeminiAuth,
    headers: Record<string, string>,
    uri: string | undefined,
    signal?: AbortSignal,
  ): Promise<Buffer> {
    if (!uri) {
      throw new ProviderError(
        'Gemini video output has neither data nor uri',
        'PROVIDER_ERROR',
        false,
      );
    }
    let url = uri;
    if (!/^https?:\/\//.test(url)) {
      url = `${auth.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
      if (auth.kind === 'api-key') url += `${url.includes('?') ? '&' : '?'}alt=media`;
    }
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)])
          : AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
    } catch (cause) {
      if (signal?.aborted) throw abortProviderError(signal, cause);
      throw new ProviderError('Could not download the Gemini video', 'PROVIDER_ERROR', true, {
        cause,
      });
    }
    if (!response.ok) {
      throw providerErrorFromHttp(response.status, `Gemini video download ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }
}
