// Customer-facing flow (contracts/04-rest-api-public.md): templates, projects, submit,
// media lookup and credit. Routes parse HTTP (multipart parts, Range header) and delegate
// here, so the whole submit sequence is testable with stub repositories/storage.
//
// Submit order follows contract 04: validate → upload MinIO → write referenceImages +
// inputValues/note/templateVersion AND lock draft→running (one conditional update, see
// `lockWithInput`) → message user → run queued → enqueue agent.run → event run.started.
// Nothing before the lock may leave the project running; nothing after it may leave it
// running without a run (compensated below).
import {
  AgentRunJobSchema,
  ApiPaths,
  AppError,
  ALLOWED_IMAGE_MIME,
  CreateDebugRunReqSchema,
  CreateProjectReqSchema,
  DEFAULT_CREDIT_ACCOUNT_ID,
  GetCreditResSchema,
  ListProjectsQuerySchema,
  MAX_IMAGE_BYTES,
  MAX_NOTE_CHARS,
  MIME_TO_EXT,
  PROJECT_DEBUG_NOTE,
  ProjectSchema,
  effectiveMaxRefImages,
  SubmitProjectReqSchema,
  fixedReferenceMime,
  toPublicTemplateDto,
  validateSubmission,
  type AgentRunJob,
  type CreateProjectRes,
  type GetCreditRes,
  type ImageMime,
  type GetProjectRes,
  type ListProjectsRes,
  type ListTemplatesRes,
  type Project,
  type ProjectSummaryDto,
  type PublicTemplateDto,
  type ReferenceImage,
  type RunEvent,
  type SubmitProjectRes,
  type Template,
} from '@ugc/core';
import { newId, type Repositories } from '@ugc/db';
import type { VideoModelListItem } from '@ugc/providers';
import { keys, type EmitInput, type Storage } from '@ugc/shared';
import type { ProjectOwner } from '../auth/types.js';
import type { Workspace } from '../workspace/index.js';

/** Multipart parts as read by the route: raw `inputValues` JSON string + uploaded files. */
export type SubmissionImageInput = { slot: string; mime: string; data: Buffer };
export type SubmissionInput = {
  /** JSON string from the `inputValues` part (undefined when the part is missing). */
  inputValues: string | undefined;
  /** `note` part (undefined when missing). */
  note: string | undefined;
  images: SubmissionImageInput[];
  /** T-911: only the admin debug route may set this (public submit never does). */
  stub?: boolean;
};

export type ProjectMedia = { key: string; mime: string; size: number };

/**
 * T-933: customer data belongs to the signed-in user. `owner = null` means "no restriction" (AUTH_REQUIRED=false,
 * or the admin debug path that builds projects itself). Someone else's project — and a legacy project with no
 * owner — answers 404, never 403, so its existence is not revealed.
 */
function assertOwner(project: Pick<Project, 'userId'>, owner: ProjectOwner): void {
  if (owner !== null && project.userId !== owner.userId) throw new AppError('NOT_FOUND');
}

export type ProjectsServiceDeps = {
  repos: Repositories;
  storage: Pick<Storage, 'putObject' | 'getObject' | 'statObject' | 'getRange'>;
  workspace: Workspace;
  /**
   * `@ugc/providers.listVideoModels`: submit checks customer + fixed images against the template
   * model's budget (T-917). Without it only `REF_IMAGES_HARD_CEILING` applies.
   */
  listVideoModels?: () => VideoModelListItem[];
  /** Producer for `agent.run` (jobId = runId). */
  enqueueAgentRun: (job: AgentRunJob) => Promise<void>;
  /** `@ugc/shared` emitEvent bound to the app's Mongo + Redis. */
  emit: (input: EmitInput) => Promise<RunEvent>;
  logger: { warn(fields: Record<string, unknown>, message: string): void };
};

export type ProjectsService = {
  listTemplates(): Promise<ListTemplatesRes>;
  getTemplateCover(slug: string): Promise<{ path: string; mime: string; size: number }>;
  /** T-910: preview video file of a template (404 when it has none). */
  getTemplatePreview(slug: string): Promise<{ path: string; mime: string; size: number }>;
  /** T-936: example image of one image slot — only the file template.json declares (404 otherwise). */
  getTemplateSlotExample(slug: string, slotKey: string): Promise<{ path: string; mime: string; size: number }>;
  createProject(body: unknown, owner?: ProjectOwner): Promise<CreateProjectRes>;
  /**
   * T-911: create + submit an admin debug project. Same submit path as the customer, with
   * `debug: true`. T-913: `uploads` (multipart `images[<slot>]`) are the reference images;
   * any required slot without an upload falls back to the template folder's sample image.
   */
  createDebugRun(
    body: unknown,
    uploads?: SubmissionImageInput[],
  ): Promise<{ projectId: string; runId: string }>;
  listProjects(query: unknown, owner?: ProjectOwner): Promise<ListProjectsRes>;
  getProject(id: string, owner?: ProjectOwner): Promise<GetProjectRes>;
  submitProject(id: string, submission: SubmissionInput, owner?: ProjectOwner): Promise<SubmitProjectRes>;
  getVideo(projectId: string, owner?: ProjectOwner): Promise<ProjectMedia>;
  getImage(projectId: string, imageId: string, owner?: ProjectOwner): Promise<ProjectMedia>;
  getCredit(owner?: ProjectOwner): Promise<GetCreditRes>;
  /** T-933: throws 404 unless `owner` owns the project (used by the SSE route). */
  assertProjectOwner(projectId: string, owner: ProjectOwner): Promise<void>;
};

const IMAGE_EXT_MIME: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const PREVIEW_EXT_MIME: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
};

const COVER_NOT_FOUND = 'Mẫu video chưa có ảnh bìa.';
const PREVIEW_NOT_FOUND = 'Mẫu video chưa có video xem trước.';
const EXAMPLE_NOT_FOUND = 'Ô ảnh này chưa có ảnh ví dụ.';

/** Fields written by submit (validated with the core model before hitting Mongo). */
const SubmitWriteSchema = ProjectSchema.pick({
  referenceImages: true,
  inputValues: true,
  note: true,
  templateVersion: true,
});
type SubmitWrite = Pick<Project, 'referenceImages' | 'inputValues' | 'note' | 'templateVersion'>;

/** T-911: the admin debug submit always writes this note. `/videos` never shows it:
 * debug projects are excluded from the public list entirely (repos filter `debug: false`). */
const DEBUG_NOTE = PROJECT_DEBUG_NOTE;

function iso(date: Date): string {
  return date.toISOString();
}

/** `template.name – dd/mm/yyyy` (contract 02). */
export function projectTitle(templateName: string, now: Date = new Date()): string {
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${templateName} – ${day}/${month}/${now.getFullYear()}`;
}

/**
 * T-916: the template folder was deleted by an admin. Old projects (customer history) must stay
 * viewable, so the project screen gets a placeholder built from the project's own stored data.
 * `imageSlots` needs one entry by schema; nothing reads it for a project that is already submitted.
 */
export function removedTemplateDto(project: Pick<Project, 'templateSlug' | 'title'>): PublicTemplateDto {
  // Titles look like "<template name> – dd/mm/yyyy" (contract 02): keep the name part.
  const name = project.title.replace(/\s+–\s+\d{2}\/\d{2}\/\d{4}$/, '').trim();
  return {
    slug: project.templateSlug,
    name: name || 'Mẫu đã lưu',
    description: '',
    coverUrl: null,
    previewUrl: null,
    previewDurationSec: null,
    inputSchema: {
      textFields: [],
      imageSlots: [{ key: 'image', label: 'Ảnh', min: 0, max: 1, exampleUrl: null }],
    },
  };
}

export function toProjectDto(project: Project): {
  id: string;
  title: string;
  templateSlug: string;
  status: Project['status'];
  inputValues: Record<string, string>;
  note: string;
  referenceImages: { id: string; slot: string; url: string }[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
} {
  return {
    id: project._id,
    title: project.title,
    templateSlug: project.templateSlug,
    status: project.status,
    inputValues: project.inputValues,
    note: project.note,
    referenceImages: project.referenceImages.map((img) => ({
      id: img.id,
      slot: img.slot,
      url: ApiPaths.projectImage(project._id, img.id),
    })),
    createdAt: iso(project.createdAt),
    updatedAt: iso(project.updatedAt),
    completedAt: project.completedAt ? iso(project.completedAt) : null,
  };
}

/** Vietnamese message for a validation failure (details go to `errors`). */
function invalidParams(issues: readonly { field: string; message: string }[]): AppError {
  const message = [...new Set(issues.map((i) => i.message))].join(' ');
  return new AppError('INVALID_PARAMS', message, {
    errors: issues.map((i) => `${i.field}: ${i.message}`),
  });
}

function parseCursor(cursor: string): Date {
  const date = new Date(cursor);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('INVALID_PARAMS', 'Trang không hợp lệ, vui lòng tải lại.', {
      errors: [`cursor: not an ISO date ("${cursor}")`],
    });
  }
  return date;
}

function fileExt(fileName: string): string {
  return fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
}

function coverMime(fileName: string): string | null {
  return IMAGE_EXT_MIME[fileExt(fileName)] ?? null;
}

function previewMime(fileName: string): string | null {
  return PREVIEW_EXT_MIME[fileExt(fileName)] ?? null;
}

export function createProjectsService(deps: ProjectsServiceDeps): ProjectsService {
  const { repos, storage, workspace, logger } = deps;

  async function listTemplates(): Promise<ListTemplatesRes> {
    const entries = await workspace.listTemplates({ includeInvalid: false });
    const templates: Template[] = entries
      .map((entry) => entry.template)
      .filter((t): t is Template => t !== null && t.enabled);
    // listTemplates already sorts by order then name (contract 04).
    return { templates: await Promise.all(templates.map(publicTemplate)) };
  }

  /**
   * T-936: DTO with `exampleUrl` per slot. The version token (mtime + size) makes a replaced picture
   * show up at once despite the public cache header; a missing file means no `exampleUrl`.
   */
  async function publicTemplate(template: Template): Promise<PublicTemplateDto> {
    const versions: Record<string, string> = {};
    for (const slot of template.inputSchema.imageSlots) {
      if (!slot.example) continue;
      try {
        const file = await workspace.statFile(`templates/${template.slug}/${slot.example}`);
        versions[slot.key] = `${file.updatedAt.getTime().toString(36)}-${file.size.toString(36)}`;
      } catch (err) {
        // Display-only picture: a broken one must never take the template gallery down.
        logger.warn({ err, slug: template.slug, slot: slot.key }, 'slot example image unavailable');
      }
    }
    return toPublicTemplateDto(template, versions);
  }

  async function getTemplateSlotExample(
    slug: string,
    slotKey: string,
  ): Promise<{ path: string; mime: string; size: number }> {
    const template = await workspace.getTemplate(slug);
    // The request only picks a slot; the file name always comes from template.json.
    const example = template.inputSchema.imageSlots.find((s) => s.key === slotKey)?.example;
    const mime = example ? fixedReferenceMime(example) : null;
    if (!example || !mime) throw new AppError('NOT_FOUND', EXAMPLE_NOT_FOUND);
    try {
      const file = await workspace.statFile(`templates/${template.slug}/${example}`);
      return { path: file.path, mime, size: file.size };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new AppError('NOT_FOUND', EXAMPLE_NOT_FOUND);
      }
      throw err;
    }
  }

  async function getTemplateCover(
    slug: string,
  ): Promise<{ path: string; mime: string; size: number }> {
    const template = await workspace.getTemplate(slug);
    if (!template.cover) throw new AppError('NOT_FOUND', COVER_NOT_FOUND);
    const mime = coverMime(template.cover);
    if (!mime) throw new AppError('NOT_FOUND', COVER_NOT_FOUND);
    const rel = `templates/${template.slug}/${template.cover}`;
    try {
      const file = await workspace.statFile(rel);
      return { path: file.path, mime, size: file.size };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new AppError('NOT_FOUND', COVER_NOT_FOUND);
      }
      throw err;
    }
  }

  async function getTemplatePreview(
    slug: string,
  ): Promise<{ path: string; mime: string; size: number }> {
    const template = await workspace.getTemplate(slug);
    if (!template.preview) throw new AppError('NOT_FOUND', PREVIEW_NOT_FOUND);
    const mime = previewMime(template.preview);
    if (!mime) throw new AppError('NOT_FOUND', PREVIEW_NOT_FOUND);
    const rel = `templates/${template.slug}/${template.preview}`;
    try {
      const file = await workspace.statFile(rel);
      return { path: file.path, mime, size: file.size };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new AppError('NOT_FOUND', PREVIEW_NOT_FOUND);
      }
      throw err;
    }
  }

  async function getEnabledTemplate(slug: string): Promise<Template> {
    const template = await workspace.getTemplate(slug);
    // Disabled templates are invisible to the customer screen (contract 04).
    if (!template.enabled) throw new AppError('NOT_FOUND', 'Không tìm thấy mẫu video.');
    return template;
  }

  async function createProject(body: unknown, owner: ProjectOwner = null): Promise<CreateProjectRes> {
    // Public route: only `templateSlug` is read — a body `debug` field is ignored by design.
    const { templateSlug } = CreateProjectReqSchema.parse(body ?? {});
    const template = await getEnabledTemplate(templateSlug);
    const project = await repos.projects.create({
      title: projectTitle(template.name),
      templateSlug: template.slug,
      templateVersion: await workspace.getTemplateVersion(template.slug),
      // T-933: the project belongs to the signed-in user and is paid from that user's wallet.
      ...(owner ? { userId: owner.userId, creditAccountId: owner.creditAccountId } : {}),
    });
    return { project: toProjectDto(project) };
  }

  // --- T-911: admin debug run ---------------------------------------------------------

  /**
   * Sample image of a template folder for one slot (`<slotKey>.(jpg|png|webp)`), or null. T-936
   * example images (`example-*`) can never match: a slot key has no `-`.
   */
  async function templateSampleImage(
    template: Template,
    slotKey: string,
  ): Promise<SubmissionImageInput | null> {
    const files = await workspace.listTemplateFiles(template.slug);
    const extFor = (mime: (typeof ALLOWED_IMAGE_MIME)[number]): string => MIME_TO_EXT[mime];
    const file = files.find(
      (f) =>
        f.path.startsWith(`${slotKey}.`) &&
        ALLOWED_IMAGE_MIME.some((mime) => f.path.endsWith(`.${extFor(mime)}`)),
    );
    if (!file) return null;
    const mime = ALLOWED_IMAGE_MIME.find((m) => file.path.endsWith(`.${extFor(m)}`))!;
    const data = await workspace.readBinary(`templates/${template.slug}/${file.path}`);
    return { slot: slotKey, mime, data };
  }

  /**
   * Reference images of a debug run: every uploaded image as-is, plus the sample image for each
   * required slot (`min > 0`) that got no upload. A required slot with neither → 400 naming
   * every missing slot (the admin screen blocks this before sending).
   */
  async function debugReferenceImages(
    template: Template,
    uploads: SubmissionImageInput[],
  ): Promise<SubmissionImageInput[]> {
    const images = [...uploads];
    const missing: { key: string; label: string }[] = [];
    for (const slot of template.inputSchema.imageSlots) {
      if (slot.min <= 0) continue;
      if (uploads.some((u) => u.slot === slot.key)) continue;
      const sample = await templateSampleImage(template, slot.key);
      if (sample) images.push(sample);
      else missing.push({ key: slot.key, label: slot.label });
    }
    if (missing.length > 0) {
      const labels = missing.map((m) => `"${m.label}"`).join(', ');
      throw new AppError(
        'INVALID_PARAMS',
        `Thiếu ảnh cho ô ${labels}. Tải ảnh lên hoặc thêm ảnh mẫu vào thư mục mẫu trước khi chạy thử.`,
        {
          errors: missing.map(
            (m) => `images.${m.key}: no upload and no sample image templates/${template.slug}/${m.key}.(jpg|png|webp)`,
          ),
        },
      );
    }
    return images;
  }

  async function createDebugRun(
    body: unknown,
    uploads: SubmissionImageInput[] = [],
  ): Promise<{ projectId: string; runId: string }> {
    const req = CreateDebugRunReqSchema.parse(body ?? {});
    // Disabled templates are still runnable from the admin debug screen (operator's choice).
    const template = await workspace.getTemplate(req.templateSlug);
    // Resolve the images first: a 400 must not leave an orphan debug project behind.
    const images = await debugReferenceImages(template, uploads);
    const project = await repos.projects.create({
      title: projectTitle(template.name),
      templateSlug: template.slug,
      templateVersion: await workspace.getTemplateVersion(template.slug),
      debug: true,
    });
    // Keep the marker + the operator's note inside the customer note limit.
    const room = Math.max(0, MAX_NOTE_CHARS - DEBUG_NOTE.length - 1);
    const note = req.note.trim() === '' ? DEBUG_NOTE : `${DEBUG_NOTE} ${req.note.slice(0, room)}`;
    const { runId } = await submitProject(project._id, {
      inputValues: JSON.stringify(req.inputValues),
      note,
      images,
      stub: req.stub,
    });
    return { projectId: project._id, runId };
  }

  async function listProjects(query: unknown, owner: ProjectOwner = null): Promise<ListProjectsRes> {
    const { limit, cursor } = ListProjectsQuerySchema.parse(query ?? {});
    const page = await repos.projects.list({
      limit,
      cursor: cursor === undefined ? null : parseCursor(cursor),
      // T-911: the customer history never contains admin debug projects.
      debug: false,
      // T-933: only this user's projects (legacy projects without an owner never match).
      ...(owner ? { userId: owner.userId } : {}),
    });
    // Thumbnail = template cover, only once the video exists (same rule as the mock client).
    const covers = new Map<string, string | null>();
    if (page.items.some((p) => p.status === 'completed')) {
      for (const entry of await workspace.listTemplates({ includeInvalid: false })) {
        if (entry.template) {
          covers.set(
            entry.template.slug,
            entry.template.cover ? ApiPaths.templateCover(entry.template.slug) : null,
          );
        }
      }
    }
    const projects: ProjectSummaryDto[] = page.items.map((project) => ({
      id: project._id,
      title: project.title,
      templateSlug: project.templateSlug,
      status: project.status,
      createdAt: iso(project.createdAt),
      thumbnailUrl: project.status === 'completed' ? (covers.get(project.templateSlug) ?? null) : null,
    }));
    return { projects, nextCursor: page.nextCursor ? iso(page.nextCursor) : null };
  }

  async function getProject(id: string, owner: ProjectOwner = null): Promise<GetProjectRes> {
    const project = await repos.projects.getOrThrow(id);
    assertOwner(project, owner);
    // T-911: a debug project is invisible to the customer API (its id is admin-only).
    if (project.debug) throw new AppError('NOT_FOUND');
    // A deleted template (T-916) must not hide the customer's old video: fall back to stored data.
    const template = await workspace.getTemplate(project.templateSlug).then(
      publicTemplate,
      (err: unknown) => {
        if (err instanceof AppError && err.code === 'NOT_FOUND') return removedTemplateDto(project);
        throw err;
      },
    );
    const [messages, run, generation, lastEventSeq] = await Promise.all([
      repos.messages.listByProject(project._id),
      repos.runs.latestForProject(project._id),
      repos.generations.latestForProject(project._id),
      repos.events.lastSeq(project._id),
    ]);
    return {
      project: toProjectDto(project),
      template,
      messages: messages.map((m) => ({
        id: m._id,
        role: m.role,
        text: m.text,
        createdAt: iso(m.createdAt),
      })),
      run: run
        ? {
            id: run._id,
            status: run.status,
            error: run.error,
            createdAt: iso(run.createdAt),
            finishedAt: run.finishedAt ? iso(run.finishedAt) : null,
          }
        : null,
      result: generation
        ? {
            generationId: generation._id,
            status: generation.status,
            videoUrl:
              generation.status === 'succeeded'
                ? ApiPaths.projectVideo(project._id)
                : null,
            durationSec: generation.output?.durationSec ?? null,
            error: generation.error,
          }
        : null,
      lastEventSeq,
    };
  }

  /**
   * Parse the non-file parts. `inputValues` must be a JSON object of strings; note length
   * is left to `validateSubmission` so the customer gets its Vietnamese message.
   */
  function parseSubmitFields(submission: SubmissionInput): {
    inputValues: Record<string, string>;
    note: string;
  } {
    const parsed = SubmitProjectReqSchema.shape.inputValues.safeParse(submission.inputValues);
    if (!parsed.success) {
      throw new AppError('INVALID_PARAMS', 'Dữ liệu gửi lên chưa đúng định dạng.', {
        errors: ['inputValues: expected a JSON object of strings'],
      });
    }
    return { inputValues: parsed.data, note: submission.note ?? '' };
  }

  /**
   * Write the submission and lock draft→running in ONE conditional update. Separate
   * `pushReferenceImages` + `setInput` + `lock` calls would let a concurrent submit that
   * later loses the lock still append its images. A draft never has reference images
   * (only submit writes them, and submit locks), so `$set` equals contract 02's `$push`.
   */
  async function lockWithInput(projectId: string, runId: string, input: SubmitWrite): Promise<void> {
    const doc = SubmitWriteSchema.parse(input);
    const res = await repos.collections.projects.updateOne(
      { _id: projectId, status: 'draft' },
      { $set: { ...doc, status: 'running', activeRunId: runId, updatedAt: new Date() } },
    );
    if (res.modifiedCount === 0) {
      const exists = await repos.projects.get(projectId);
      throw new AppError(exists ? 'PROJECT_LOCKED' : 'NOT_FOUND');
    }
  }

  async function compensateSubmit(projectId: string, runId: string): Promise<void> {
    try {
      await repos.runs.finish(runId, {
        status: 'failed',
        error: { code: 'INTERNAL', message: 'Không bắt đầu tạo video được, vui lòng thử lại.' },
      });
      await repos.projects.setStatus(projectId, 'failed', { expectedStatus: 'running' });
    } catch (err) {
      logger.warn({ projectId, runId, err }, 'submit compensation failed');
    }
  }

  async function submitProject(
    id: string,
    submission: SubmissionInput,
    owner: ProjectOwner = null,
  ): Promise<SubmitProjectRes> {
    const project = await repos.projects.getOrThrow(id);
    assertOwner(project, owner);
    // Cheap early answer; `lock()` below is the atomic guard that actually decides.
    if (project.status !== 'draft') throw new AppError('PROJECT_LOCKED');
    // T-911: a stub generation is a debug-only shortcut — never let a customer project use it.
    const stub = submission.stub === true;
    if (stub && !project.debug) throw new AppError('INVALID_PARAMS', 'Chỉ lượt chạy thử mới được dùng video mẫu.');
    const template = await workspace.getTemplate(project.templateSlug);
    const { inputValues, note } = parseSubmitFields(submission);

    const modelInfo = deps
      .listVideoModels?.()
      .find((m) => m.provider === template.video.provider && m.model === template.video.model);
    const issues = validateSubmission(
      template.inputSchema,
      {
        inputValues,
        note,
        images: submission.images.map((img) => ({
          slot: img.slot,
          mime: img.mime,
          size: img.data.length,
        })),
      },
      {
        fixedCount: template.fixedReferences.length,
        ...(modelInfo ? { maxImages: effectiveMaxRefImages(modelInfo) } : {}),
      },
    );
    if (issues.length > 0) throw invalidParams(issues);

    // Upload before touching the project: a failed upload must leave it `draft`.
    const uploadedAt = new Date();
    const uploaded: ReferenceImage[] = [];
    for (const image of submission.images) {
      if (image.data.length > MAX_IMAGE_BYTES) {
        throw new AppError('INVALID_PARAMS', 'Mỗi ảnh tối đa 10 MB.', {
          errors: [`images.${image.slot}: too large`],
        });
      }
      const imageId = newId();
      // `validateSubmission` already rejected any mime outside ALLOWED_IMAGE_MIME.
      const key = keys.inputImage(project._id, imageId, image.mime as ImageMime);
      await storage.putObject(key, image.data, image.mime);
      uploaded.push({
        id: imageId,
        slot: image.slot,
        mime: image.mime,
        size: image.data.length,
        key,
        createdAt: uploadedAt,
      });
    }

    const templateVersion = await workspace.getTemplateVersion(template.slug);
    const runId = newId();
    await lockWithInput(project._id, runId, {
      referenceImages: uploaded,
      inputValues,
      note,
      templateVersion,
    });

    if (stub) {
      // Persist the choice before queueing so the agent (context) and the media worker agree.
      await repos.collections.projects.updateOne({ _id: project._id }, { $set: { stub: true } });
    }

    try {
      if (note.trim() !== '') {
        await repos.messages.insert({ projectId: project._id, role: 'user', text: note, runId });
      }
      await repos.runs.create({ _id: runId, projectId: project._id, trigger: 'create' });
      const job = AgentRunJobSchema.parse({ runId, projectId: project._id, trigger: 'create' });
      await deps.enqueueAgentRun(job);
    } catch (err) {
      // The job never reached the queue: nobody will ever finish this run. Fail run +
      // project so the customer sees an error instead of a spinner forever.
      logger.warn({ projectId: project._id, runId, err }, 'submit failed after lock, compensating');
      await compensateSubmit(project._id, runId);
      throw err;
    }

    // The job is queued: from here a failure must not touch the project. `run.started` is a
    // notification only (the client also reads `run` via GET /projects/:id).
    try {
      await deps.emit({ projectId: project._id, runId, type: 'run.started', payload: { runId } });
    } catch (err) {
      logger.warn({ projectId: project._id, runId, err }, 'run.started emit failed');
    }

    return { runId };
  }

  async function getVideo(projectId: string, owner: ProjectOwner = null): Promise<ProjectMedia> {
    const project = await repos.projects.getOrThrow(projectId);
    assertOwner(project, owner);
    if (project.debug) throw new AppError('NOT_FOUND');
    const generation = await repos.generations.latestForProject(project._id);
    if (!generation || generation.status !== 'succeeded' || !generation.output) {
      throw new AppError('NOT_FOUND', 'Video chưa sẵn sàng.');
    }
    const stat = await storage.statObject(generation.output.key);
    return { key: generation.output.key, mime: generation.output.mime, size: stat.size };
  }

  async function getImage(projectId: string, imageId: string, owner: ProjectOwner = null): Promise<ProjectMedia> {
    const project = await repos.projects.getOrThrow(projectId);
    assertOwner(project, owner);
    if (project.debug) throw new AppError('NOT_FOUND');
    const image = project.referenceImages.find((img) => img.id === imageId);
    if (!image) throw new AppError('NOT_FOUND', 'Không tìm thấy ảnh.');
    return { key: image.key, mime: image.mime, size: image.size };
  }

  async function getCredit(owner: ProjectOwner = null): Promise<GetCreditRes> {
    // T-933: each person sees their own wallet; the shared 'default' one only without login.
    const accountId = owner?.creditAccountId ?? DEFAULT_CREDIT_ACCOUNT_ID;
    const balance = await repos.credit.getBalance(accountId);
    return GetCreditResSchema.parse({ accountId, balance });
  }

  async function assertProjectOwner(projectId: string, owner: ProjectOwner): Promise<void> {
    assertOwner(await repos.projects.getOrThrow(projectId), owner);
  }

  return {
    listTemplates,
    getTemplateCover,
    getTemplatePreview,
    getTemplateSlotExample,
    createProject,
    createDebugRun,
    listProjects,
    getProject,
    submitProject,
    getVideo,
    getImage,
    getCredit,
    assertProjectOwner,
  };
}
