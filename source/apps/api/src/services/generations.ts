// Internal media jobs (contracts/06-internal-api.md) — the single gate through which the
// agent may spend video credit. Routes stay thin; the whole sequence lives here so it is
// testable with stub repositories, a stub rate limiter and stub provider helpers.
//
// Check order is part of the contract and is load-bearing for money:
//   schema (400) → run running & matching project (409) → images belong to project / template
//   fixed images exist (400) → prompt length + model limits/pricing (400) → rate limit (429) →
//   estimateCost → reserve + insert (402/409)
//   → enqueue `media.video` → status video/running.
// Nothing moves credit before the rate-limit gate. `repos.createGenerationWithReserve`
// (contract 02) uses a guarded atomic debit and compensates insert failures. The combined
// debit/ledger/insert is NOT transactional; see the T-015 reconciliation blocker.
// Resolution (template.video.resolution, optional) feeds both the model-limit check and the price.
import {
  ApiPaths,
  AppError,
  CreateMediaJobReqSchema,
  CreateMediaJobResSchema,
  FIXED_REFERENCE_ID_PREFIX,
  GetMediaJobResSchema,
  IdSchema,
  MediaVideoJobSchema,
  checkVideoParams,
  effectivePromptMaxChars,
  parseFixedReferenceId,
  statusPayload,
  type CreateMediaJobReq,
  type CreateMediaJobRes,
  type GetMediaJobRes,
  type MediaVideoJob,
  type RunEvent,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import type { VideoModelListItem } from '@ugc/providers';
import type { EmitInput } from '@ugc/shared';
import type { Workspace } from '../workspace/index.js';
import type { VideoRateLimiter } from './rate-limit.js';

export type GenerationsServiceDeps = {
  repos: Pick<Repositories, 'projects' | 'runs' | 'generations' | 'credit' | 'createGenerationWithReserve'>;
  /** `statFile` checks that a template's fixed reference image still exists (T-917). */
  workspace: Pick<Workspace, 'getTemplate' | 'statFile'>;
  rateLimiter: VideoRateLimiter;
  /** `@ugc/providers.estimateCost` bound to the api config's VIDEO_PRICING (resolution optional). */
  estimateCost: (provider: string, model: string, durationSec: number, resolution?: string) => number;
  /** Reject unpriced models (for this resolution) before rate limiting (contract check order). */
  hasPricing: (provider: string, model: string, resolution?: string) => boolean;
  /** `@ugc/providers.listVideoModels`. */
  listVideoModels: () => VideoModelListItem[];
  /** Atomic queued → failed only. Never take settlement ownership from a running worker. */
  cancelQueued: (generationId: string) => Promise<boolean>;
  /**
   * `ctx.queues.mediaVideo.forModel(provider, model).add` (jobId = generationId, MEDIA_VIDEO_JOB_OPTIONS).
   * T-921: every video model has its own queue, so the target model travels with the job.
   */
  enqueueMediaVideo: (job: MediaVideoJob, target: { provider: string; model: string }) => Promise<void>;
  /** `@ugc/shared` emitEvent bound to the app's Mongo + Redis. */
  emit: (input: EmitInput) => Promise<RunEvent>;
  logger: {
    warn(fields: Record<string, unknown>, message: string): void;
    error(fields: Record<string, unknown>, message: string): void;
  };
};

export type GenerationsService = {
  /** contract 06 POST /internal/media/jobs → 202 CreateMediaJobRes. */
  createMediaJob(body: unknown): Promise<CreateMediaJobRes>;
  /** contract 06 GET /internal/media/jobs/:jobId → 200 GetMediaJobRes. */
  getMediaJob(jobId: string): Promise<GetMediaJobRes>;
};

const MODEL_UNAVAILABLE = 'Mẫu video này chưa sẵn sàng, vui lòng thử lại sau.';

export function createGenerationsService(deps: GenerationsServiceDeps): GenerationsService {
  const { repos, workspace, rateLimiter, estimateCost, listVideoModels, enqueueMediaVideo, emit, logger } =
    deps;

  /** Events are notifications: a Redis hiccup must not fail a job that already persisted. */
  async function safeEmit(input: EmitInput): Promise<void> {
    try {
      await emit(input);
    } catch (err) {
      logger.warn(
        { projectId: input.projectId, runId: input.runId, type: input.type, err },
        'internal media event emit failed',
      );
    }
  }

  async function createMediaJob(body: unknown): Promise<CreateMediaJobRes> {
    const req: CreateMediaJobReq = CreateMediaJobReqSchema.parse(body ?? {});
    const params = req.params;

    // --- run must be running and belong to this project -------------------------------
    const run = await repos.runs.get(req.runId);
    if (!run || run.status !== 'running' || run.projectId !== req.projectId) {
      throw new AppError('RUN_NOT_ACTIVE');
    }

    const project = await repos.projects.getOrThrow(req.projectId);

    // --- T-911: stub is a debug-only request ------------------------------------------
    // agent-service forwards `ctx.project.stub`; a non-debug project can never set it.
    const stub = (req.stub ?? false) && project.debug === true;

    // --- the order of referenceImageIds is the model's Image 1..N: no duplicates -----------
    const duplicated = params.referenceImageIds.filter(
      (id, index) => params.referenceImageIds.indexOf(id) !== index,
    );
    if (duplicated.length > 0) {
      throw new AppError(
        'INVALID_PARAMS',
        `Mỗi ảnh chỉ được dùng một lần trong referenceImageIds (trùng: ${[...new Set(duplicated)].join(', ')}).`,
        { errors: [`referenceImageIds has duplicates: ${[...new Set(duplicated)].join(', ')}`] },
      );
    }

    // --- provider/model + limits come from the template (contract 01) ----------------
    const template = await workspace.getTemplate(project.templateSlug);

    // --- reference images: customer images belong to this project, `fixed:<key>` ones to the
    //     template (T-917). Nothing reads the bytes here — only existence is checked. ---------
    const projectImageIds = new Set(project.referenceImages.map((image) => image.id));
    const fixedByKey = new Map(template.fixedReferences.map((ref) => [ref.key, ref]));
    const foreign: string[] = [];
    for (const id of params.referenceImageIds) {
      const fixedKey = parseFixedReferenceId(id);
      if (fixedKey === null) {
        if (id.startsWith(FIXED_REFERENCE_ID_PREFIX) || !projectImageIds.has(id)) foreign.push(id);
        continue;
      }
      const fixed = fixedByKey.get(fixedKey);
      if (!fixed) {
        foreign.push(id);
        continue;
      }
      try {
        await workspace.statFile(`templates/${template.slug}/${fixed.file}`);
      } catch (err) {
        throw new AppError(
          'INVALID_PARAMS',
          `Ảnh cố định "${fixed.label}" của mẫu không còn trên hệ thống, nhờ admin kiểm tra lại mẫu.`,
          { errors: [`fixed reference ${id}: file "${fixed.file}" is missing in template ${template.slug}`], cause: err },
        );
      }
    }
    if (foreign.length > 0) {
      throw new AppError('INVALID_PARAMS', undefined, {
        errors: [`referenceImageIds not in project ${req.projectId} or template fixedReferences: ${foreign.join(', ')}`],
      });
    }
    const { provider, model } = template.video;
    const durationSec = params.durationSec ?? template.video.params.durationSec;
    const aspectRatio = params.aspectRatio ?? template.video.params.aspectRatio;
    // Resolution is a template (admin) setting; the agent cannot choose it.
    const resolution = template.video.resolution;

    const modelInfo = listVideoModels().find((m) => m.provider === provider && m.model === model);
    if (!modelInfo) {
      throw new AppError('INVALID_PARAMS', MODEL_UNAVAILABLE, {
        errors: [`unknown video model ${provider}/${model} (template ${template.slug})`],
      });
    }
    // --- prompt length is a per-model limit (T-917); say the number so the agent can shorten it ---
    const maxPromptChars = effectivePromptMaxChars(modelInfo);
    if (params.prompt.length > maxPromptChars) {
      throw new AppError(
        'INVALID_PARAMS',
        `Prompt dài ${params.prompt.length} ký tự, vượt giới hạn ${maxPromptChars} ký tự của model video. Hãy rút gọn prompt xuống dưới ${maxPromptChars} ký tự rồi gọi lại generate_video.`,
        {
          errors: [
            `prompt is ${params.prompt.length} characters, over the ${maxPromptChars} limit of ${provider}/${model}`,
          ],
        },
      );
    }
    const problems = checkVideoParams(modelInfo, {
      durationSec,
      aspectRatio,
      ...(resolution !== undefined ? { resolution } : {}),
      refImageCount: params.referenceImageIds.length,
    });
    if (problems.length > 0) throw new AppError('INVALID_PARAMS', undefined, { errors: problems });
    if (!deps.hasPricing(provider, model, resolution)) throw new AppError('INVALID_PARAMS', MODEL_UNAVAILABLE);

    // --- global rate limit (no credit touched yet) -----------------------------------
    const decision = await rateLimiter.check();
    if (!decision.allowed) {
      throw new AppError('RATE_LIMITED', undefined, { retryAfterSec: decision.retryAfterSec });
    }

    // --- price (a model without VIDEO_PRICING entry → 400) ---------------------------
    // T-911: a stub run still validates the model so the debug timeline reflects the real
    // template, but no credit is reserved for the fake provider call.
    const estimatedCost = stub ? 0 : estimateCost(provider, model, durationSec, resolution);

    // --- guarded reserve + insert; repository compensates insert failures -----------
    const { generation } = await repos.createGenerationWithReserve({
      projectId: project._id,
      runId: run._id,
      templateSlug: project.templateSlug,
      templateVersion: project.templateVersion,
      provider,
      model,
      agentModel: run.agentModel,
      masterPrompt: params.prompt,
      referenceImageIds: params.referenceImageIds,
      params: { durationSec, aspectRatio, ...(resolution !== undefined ? { resolution } : {}) },
      estimatedCost,
      creditAccountId: project.creditAccountId,
      ...(stub ? { stub: true } : {}),
    });

    // --- enqueue; the reservation must not survive a failed enqueue ----------------
    try {
      await enqueueMediaVideo(
        MediaVideoJobSchema.parse({ generationId: generation._id, ...(stub ? { stub: true } : {}) }),
        { provider, model },
      );
    } catch (err) {
      await compensateFailedEnqueue(generation._id, estimatedCost, project.creditAccountId, run._id, err);
      throw err;
    }

    await safeEmit({
      projectId: project._id,
      runId: run._id,
      type: 'status',
      payload: statusPayload('video', 'running'),
    });

    return CreateMediaJobResSchema.parse({ jobId: generation._id, estimatedCost });
  }

  /** Queue errors can be ambiguous: Redis may have accepted the job before disconnecting.
   * Cancel only a queued generation, atomically against the worker's claim. The winner owns
   * settlement. A running/terminal generation stays with its worker; never refund it twice.
   * DB settlement failures still require reconciliation (existing repository limitation).
   */
  async function compensateFailedEnqueue(
    generationId: string,
    estimatedCost: number,
    creditAccountId: string,
    runId: string,
    cause: unknown,
  ): Promise<void> {
    try {
      if (!(await deps.cancelQueued(generationId))) return;
      if (estimatedCost > 0) {
        await repos.credit.refund(estimatedCost, {
          accountId: creditAccountId,
          runId,
          generationId,
          note: 'compensate: media.video enqueue failed',
        });
      }
    } catch (err) {
      logger.error(
        { generationId, runId, estimatedCost, err, cause },
        'media.video enqueue failed and compensation failed — manual credit reconciliation needed',
      );
    }
  }

  async function getMediaJob(jobId: string): Promise<GetMediaJobRes> {
    const generation = await repos.generations.get(IdSchema.parse(jobId));
    if (!generation) throw new AppError('NOT_FOUND');

    return GetMediaJobResSchema.parse({
      jobId: generation._id,
      status: generation.status,
      result:
        generation.status === 'succeeded' && generation.output
          ? {
              videoUrl: ApiPaths.projectVideo(generation.projectId),
              durationSec: generation.output.durationSec,
            }
          : null,
      error: generation.error ? { code: generation.error.code, message: generation.error.message } : null,
    });
  }

  return { createMediaJob, getMediaJob };
}

/** Atomic cancellation competes with the media worker's queued → running claim. */
export function createQueuedGenerationCanceller(repos: Pick<Repositories, 'collections'>) {
  return async (generationId: string): Promise<boolean> => {
    const cancelled = await repos.collections.generations.findOneAndUpdate(
      { _id: generationId, status: 'queued' },
      { $set: {
        status: 'failed',
        error: { code: 'INTERNAL', message: 'Không thể đưa video vào hàng đợi, vui lòng thử lại sau.' },
        finishedAt: new Date(),
      } },
      { returnDocument: 'after' },
    );
    return cancelled !== null;
  };
}
