// Admin work_space editing (contracts/05-rest-api-admin.md, 01-template.md).
// One place owns the write sequence so every mutation follows the same contract:
//   validate (template.json / config/agent.json) → path safety (.versions/ forbidden) →
//   backup the current file into `.versions/<stamp>/<path>` + `workspace_versions` row →
//   write the new content.
// Reads/restores resolve through the workspace loader (lexical rules + symlink checks from
// `workspace/paths.ts`), so nothing here can touch a file outside WORK_SPACE_DIR.
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  ALLOWED_IMAGE_MIME,
  AgentConfigSchema,
  ApiPaths,
  EXAMPLE_IMAGE_PREFIX,
  MIME_TO_EXT,
  SlotExampleFileSchema,
  SlotExampleResSchema,
  AppError,
  CreateDirReqSchema,
  MAX_IMAGE_BYTES,
  MAX_PREVIEW_BYTES,
  CreateDirResSchema,
  CreateTemplateReqSchema,
  DeleteFileResSchema,
  DeleteTemplateReqSchema,
  DeleteTemplateResSchema,
  FileHistoryResSchema,
  FileTreeResSchema,
  GenerationDetailDtoSchema,
  GenerationLogDtoSchema,
  ListAdminTemplatesResSchema,
  ListGenerationsQuerySchema,
  ListGenerationsResSchema,
  ListLlmModelsResSchema,
  ListTemplateFilesResSchema,
  ListVideoModelsResSchema,
  ReadFileResSchema,
  RenameFileReqSchema,
  RenameFileResSchema,
  RestoreFileReqSchema,
  SLUG_REGEX,
  TemplateSchema,
  WriteFileReqSchema,
  WriteFileResSchema,
  AdjustCreditReqSchema,
  AdjustCreditResSchema,
  AddCreditReqSchema,
  AddCreditResSchema,
  CreditUserDtoSchema,
  ListCreditUsersResSchema,
  DEFAULT_CREDIT_ACCOUNT_ID,
  GetCreditResSchema,
  CreateTemplateResSchema,
  formatZodIssues,
  isSafeWorkspaceDirPath,
  isSafeWorkspacePath,
  validateTemplateAgainstModels,
  displayGenerationCosts,
  generationCostsUsd,
  type AdjustCreditRes,
  type AddCreditRes,
  type GetCreditRes,
  type ListCreditUsersRes,
  type AdminTemplateDto,
  type CreateDirRes,
  type CreateTemplateRes,
  type DeleteFileRes,
  type DeleteTemplateRes,
  type FileHistoryRes,
  type FileTreeEntry,
  type FileTreeRes,
  type GenerationDetailDto,
  type GenerationLogDto,
  type ImageMime,
  type ListAdminTemplatesRes,
  type SlotExampleRes,
  type ListGenerationsRes,
  type ListLlmModelsRes,
  type ListTemplateFilesRes,
  type ListVideoModelsRes,
  type ReadFileRes,
  type RenameFileRes,
  type RestoreFileRes,
  type Template,
  type WriteFileRes,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import type { VideoModelListItem } from '@ugc/providers';
import { workspacePaths, type Workspace, type WorkspaceFileInfo } from '../workspace/index.js';

const VERSIONS_DIR = '.versions';
/** Top-level work_space folders a contract-05 path may start with. */
const ROOT_DIRS = ['templates', 'rules', 'config', '.claude'];
const TEMPLATE_JSON_RE = /^templates\/([a-z0-9][a-z0-9-]{1,48})\/template\.json$/;
const AGENT_CONFIG_REL = 'config/agent.json';
const TEMPLATE_FILE = 'template.json';
const INSTRUCTIONS_FILE = 'instructions.md';
const SKILL_FILE_RE = /^\.claude\/skills\/[^/]+\/SKILL\.md$/;

const BINARY_MIME: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  // T-910: template preview video (hover-play on the customer screen).
  mp4: 'video/mp4',
  webm: 'video/webm',
};
const EXT_FOR_MIME: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

const INVALID_PATH_MESSAGE = 'Đường dẫn tệp không hợp lệ.';
const VERSIONS_WRITE_MESSAGE = 'Thư mục .versions chỉ dùng cho bản sao lưu, không sửa trực tiếp.';
const DELETE_BLOCKED_MESSAGE = 'Không xoá được tệp này.';
const CREATE_EXISTS_MESSAGE = 'Mã mẫu này đã có. Chọn mã khác.';
const DELETE_BUSY_MESSAGE = 'Mẫu này đang có video chạy. Chờ video xong rồi hãy xoá.';
const DELETE_CONFIRM_MESSAGE = 'Mã xác nhận chưa khớp với mã mẫu. Nhập lại đúng mã để xoá.';
const DELETE_FAILED_MESSAGE = 'Chưa xoá được mẫu, vui lòng thử lại.';
/** Hidden holding folder while a template is removed: `templates/.trash-<8 hex>-<slug>`. */
const TRASH_PREFIX = '.trash-';

export type WorkspaceAdminDeps = {
  workspace: Workspace;
  repos: Pick<
    Repositories,
    'workspaceVersions' | 'generations' | 'projects' | 'messages' | 'credit' | 'users'
  >;
  /** `@ugc/providers.listVideoModels` — adapter list + `configured` (contract 10). */
  listVideoModels: () => VideoModelListItem[];
  /** 9router base URL (no `/v1`) + optional bearer key (contract 11). */
  router: { baseUrl: string; apiKey?: string | undefined };
  logger: { warn(fields: Record<string, unknown>, message: string): void };
  /** env CREDIT_PER_USD (VND per USD), to show the costs of records written before T-955. */
  creditPerUsd?: number;
  /** Injectable for tests. */
  now?: () => Date;
  fetchImpl?: typeof fetch;
};

/** Text file body, or the absolute path of a binary (image / preview video) for the route to stream. */
export type AdminFileRead =
  | ({ kind: 'text' } & ReadFileRes)
  | { kind: 'binary'; path: string; mime: string; size: number; updatedAt: string; file: string };

export type WorkspaceAdminService = {
  listTemplates(): Promise<ListAdminTemplatesRes>;
  createTemplate(body: unknown): Promise<CreateTemplateRes>;
  /** T-916: remove a template folder + its backups (`.versions` + `workspace_versions`). */
  deleteTemplate(slug: string, body: unknown): Promise<DeleteTemplateRes>;
  listTemplateFiles(slug: string): Promise<ListTemplateFilesRes>;
  readFile(rel: string): Promise<AdminFileRead>;
  writeTextFile(rel: string, body: unknown): Promise<WriteFileRes>;
  writeImageFile(rel: string, upload: { mime: string; data: Buffer }): Promise<WriteFileRes>;
  /** T-936: store the example picture of an image slot and name it in template.json. */
  setSlotExample(slug: string, slotKey: string, upload: { mime: string; data: Buffer }): Promise<SlotExampleRes>;
  /** T-936: drop the example picture of an image slot (file backed up, then removed). */
  removeSlotExample(slug: string, slotKey: string): Promise<SlotExampleRes>;
  deleteFile(rel: string): Promise<DeleteFileRes>;
  /** T-905: create a folder inside the writable roots (mkdir -p). */
  createDir(body: unknown): Promise<CreateDirRes>;
  /** T-905: rename a file or folder in place (same parent is not required). */
  renamePath(body: unknown): Promise<RenameFileRes>;
  fileTree(): Promise<FileTreeRes>;
  fileHistory(rel: string): Promise<FileHistoryRes>;
  restoreFile(body: unknown): Promise<RestoreFileRes>;
  listLlmModels(): Promise<ListLlmModelsRes>;
  listVideoModels(): Promise<ListVideoModelsRes>;
  listGenerations(query: unknown): Promise<ListGenerationsRes>;
  getGeneration(id: string): Promise<GenerationDetailDto>;
  adjustCredit(body: unknown): Promise<AdjustCreditRes>;
  /** T-933: balance of any wallet (default = the legacy shared one); the admin has no customer session. */
  getCredit(accountId?: string): Promise<GetCreditRes>;
  /** Admin-safe directory of signed-in users and their wallets. */
  listCreditUsers(): Promise<ListCreditUsersRes>;
  /** Add positive whole-number credit to a selected user's wallet. */
  addCredit(body: unknown): Promise<AddCreditRes>;
};

function isEnoent(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === 'ENOENT';
}

function extension(rel: string): string {
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

function binaryMime(rel: string): string | null {
  return BINARY_MIME[extension(rel)] ?? null;
}

/** Mime told by the first bytes (null = not a JPEG/PNG/WEBP), so a renamed file is refused. */
export function sniffImageMime(data: Buffer): ImageMime | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (data.length >= 12 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

type RawSlot = Record<string, unknown>;

/** `inputSchema.imageSlots` of an unvalidated template.json object ([] when absent). */
function rawImageSlots(json: unknown): RawSlot[] {
  const slots = (json as { inputSchema?: { imageSlots?: unknown } } | null)?.inputSchema?.imageSlots;
  return Array.isArray(slots) ? slots.filter((s): s is RawSlot => typeof s === 'object' && s !== null) : [];
}

/** Valid example file names a template.json text declares ([] when unreadable). */
function declaredExamples(text: string): string[] {
  try {
    return rawImageSlots(JSON.parse(text)).flatMap((s) => {
      const file = SlotExampleFileSchema.safeParse(s.example);
      return file.success ? [file.data] : [];
    });
  } catch {
    return [];
  }
}

/** `.versions/<ISO stamp>` — Windows forbids `:` in names, so ISO uses `-` (contract 01). */
export function versionStamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

/** Files the admin editor may never rename or delete (contract 05, T-905). */
export function isProtectedFile(rel: string): boolean {
  if (TEMPLATE_JSON_RE.test(rel) || AGENT_CONFIG_REL === rel) return true;
  return /^templates\/[a-z0-9][a-z0-9-]{1,48}\/instructions\.md$/.test(rel);
}

/** `templates/<slug>` — its name is the template slug referenced by projects (contract 01). */
export function isTemplateFolder(rel: string): boolean {
  return /^templates\/[a-z0-9][a-z0-9-]{1,48}$/.test(rel);
}

/** Only skills, rules, covers and preview videos may be deleted (contract 05: never template.json, instructions.md, config/agent.json). */
export function isDeletablePath(rel: string): boolean {
  if (SKILL_FILE_RE.test(rel)) return true;
  if (/^rules\/[^/]+\.md$/.test(rel)) return true;
  // Template cover images + preview video (any image/video name inside a template folder).
  if (/^templates\/[a-z0-9][a-z0-9-]{1,48}\/[^/]+\.(jpg|jpeg|png|webp|mp4|webm)$/.test(rel)) return true;
  return false;
}

export function createWorkspaceAdmin(deps: WorkspaceAdminDeps): WorkspaceAdminService {
  const { workspace, repos, logger } = deps;
  const now = deps.now ?? (() => new Date());
  const fetchImpl = deps.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  // --- path safety -------------------------------------------------------------------

  function assertSafePath(rel: string): void {
    if (!isSafeWorkspacePath(rel)) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
        errors: [`unsafe path "${rel}"`],
      });
    }
  }

  /** Writable target: safe path, never inside `.versions/` (backups are written internally). */
  function assertWritablePath(rel: string): void {
    assertSafePath(rel);
    const segments = rel.split('/');
    if (segments.includes(VERSIONS_DIR)) {
      throw new AppError('INVALID_PARAMS', VERSIONS_WRITE_MESSAGE, {
        errors: [`"${rel}" is inside ${VERSIONS_DIR}/`],
      });
    }
    // Writes only happen inside the work_space folders the contract defines (contract 01).
    if (!ROOT_DIRS.includes(segments[0]!)) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
        errors: [`"${rel}" must start with ${ROOT_DIRS.join('/')}/`],
      });
    }
  }

  /**
   * Paths are work_space-relative (contract 05: `templates/<slug>/template.json`,
   * `rules/<name>.md`, `config/agent.json`, `.claude/skills/...`). The T-043 admin editor
   * still sends template paths without the `templates/` prefix (`<slug>/template.json`), so
   * a path whose first segment is an existing template folder is mapped under `templates/`.
   * Only an existing folder is ever matched — nothing new is created outside `templates/`.
   */
  async function normalizePath(rel: string): Promise<string> {
    if (typeof rel !== 'string' || rel === '') return rel;
    const first = rel.split('/')[0]!;
    if (ROOT_DIRS.includes(first) || first === VERSIONS_DIR) return rel;
    return (await dirExists(`templates/${first}`)) ? `templates/${rel}` : rel;
  }

  function assertReadablePath(rel: string): void {
    assertSafePath(rel);
    if (rel.split('/').includes(VERSIONS_DIR)) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
        errors: [`"${rel}" is inside ${VERSIONS_DIR}/`],
      });
    }
  }

  /** File existence through the workspace loader (extension whitelist + symlink checks). */
  async function fileExists(rel: string): Promise<boolean> {
    try {
      await stat(await workspace.resolveSafePath(rel));
      return true;
    } catch (err) {
      if (isEnoent(err) || err instanceof AppError) return false;
      throw err;
    }
  }

  /**
   * T-905: absolute path of a folder, with the same containment/symlink guarantees as
   * `workspace.resolveSafePath` (which cannot be used: it requires a file extension).
   * Missing trailing components are fine (used by mkdir).
   */
  async function resolveSafeDir(rel: string): Promise<string> {
    if (!isSafeWorkspaceDirPath(rel)) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, { errors: [`unsafe path "${rel}"`] });
    }
    const rootAbs = resolve(workspace.root);
    const abs = resolve(rootAbs, ...rel.split('/'));
    const check = relative(rootAbs, abs);
    if (check === '' || check.startsWith('..') || isAbsolute(check)) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, { errors: ['path escapes work_space'] });
    }
    // Walk the existing part of the path: a symlinked parent could point outside work_space.
    let current = rootAbs;
    for (const part of rel.split('/')) {
      current = join(current, part);
      try {
        const info = await lstat(current);
        if (info.isSymbolicLink()) {
          throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
            errors: [`"${relative(rootAbs, current)}" is a symlink`],
          });
        }
      } catch (err) {
        if (isEnoent(err)) break; // the rest does not exist yet
        throw err;
      }
    }
    return abs;
  }

  /**
   * Folder existence. `fileExists` cannot be reused: `isSafeWorkspacePath` requires a file
   * extension, so a folder name is always "unsafe". Slugs are validated by the caller.
   */
  async function dirExists(rel: string): Promise<boolean> {
    if (!rel || rel.includes('\0') || rel.includes('\\')) return false;
    if (rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) return false;
    const segments = rel.split('/');
    if (segments.some((s) => s === '' || s === '.' || s === '..')) return false;
    const rootAbs = resolve(workspace.root);
    const abs = resolve(rootAbs, ...segments);
    const check = relative(rootAbs, abs);
    if (check === '' || check.startsWith('..') || isAbsolute(check)) return false;
    try {
      const info = await lstat(abs);
      return info.isDirectory() && !info.isSymbolicLink();
    } catch (err) {
      if (isEnoent(err)) return false;
      throw err;
    }
  }

  // --- backups -----------------------------------------------------------------------

  /** First free `.versions/<stamp>[-n]/<rel>` (a same-millisecond save must not overwrite). */
  async function nextBackupPath(rel: string): Promise<string> {
    const stamp = versionStamp(now());
    for (let n = 1; ; n += 1) {
      const dir = n === 1 ? stamp : `${stamp}-${n}`;
      const candidate = `${VERSIONS_DIR}/${dir}/${rel}`;
      if (!(await fileExists(candidate))) return candidate;
    }
  }

  /** Copy the current file into `.versions/` and record it. '' when the file does not exist. */
  async function backupCurrent(rel: string): Promise<string> {
    const abs = await workspace.resolveSafePath(rel);
    let data: Buffer;
    try {
      data = await readFile(abs);
    } catch (err) {
      if (isEnoent(err)) return '';
      throw err;
    }
    const backupPath = await nextBackupPath(rel);
    const backupAbs = await workspace.resolveSafePath(backupPath);
    await mkdir(dirname(backupAbs), { recursive: true });
    await writeFile(backupAbs, data);
    await repos.workspaceVersions.insert({ path: rel, backupPath });
    return backupPath;
  }

  async function writeAndReport(rel: string, data: Buffer | string, backupPath: string): Promise<WriteFileRes> {
    const abs = await workspace.resolveSafePath(rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, data);
    const info = await stat(abs);
    return WriteFileResSchema.parse({
      path: rel,
      updatedAt: info.mtime.toISOString(),
      backupPath,
    });
  }

  // --- template.json / agent.json validation -----------------------------------------

  function templateInvalid(errors: string[]): AppError {
    return new AppError('TEMPLATE_INVALID', 'Mẫu chưa hợp lệ nên chưa được lưu.', { errors });
  }

  /** Full contract-01 refine: schema, slug/folder match, model limits, referenced files exist. */
  async function parseTemplateText(slug: string, text: string): Promise<Template> {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (err) {
      throw templateInvalid([`${TEMPLATE_FILE} is not valid JSON: ${(err as Error).message}`]);
    }
    const parsed = TemplateSchema.safeParse(json);
    if (!parsed.success) throw templateInvalid(formatZodIssues(parsed.error));
    const template = parsed.data;

    const problems: string[] = [];
    if (template.slug !== slug) {
      problems.push(`slug "${template.slug}" does not match folder "${slug}"`);
    }
    problems.push(...validateTemplateAgainstModels(template, deps.listVideoModels()));
    if (!(await fileExists(`templates/${slug}/${template.instructionsFile}`))) {
      problems.push(`instructionsFile "${template.instructionsFile}" does not exist`);
    }
    // T-917: every fixed reference image must be a file of the template folder.
    for (const ref of template.fixedReferences) {
      if (!(await fileExists(`templates/${slug}/${ref.file}`))) {
        problems.push(
          `fixedReferences "${ref.key}" - file "${ref.file}" does not exist (templates/${slug}/${ref.file})`,
        );
      }
    }
    for (const skill of template.skills) {
      if (!(await fileExists(`.claude/skills/${skill}/SKILL.md`))) {
        problems.push(`skill "${skill}" does not exist (.claude/skills/${skill}/SKILL.md)`);
      }
    }
    for (const rule of template.rules) {
      if (!(await fileExists(`rules/${rule}`))) problems.push(`rule "${rule}" does not exist (rules/${rule})`);
    }
    if (problems.length > 0) throw templateInvalid(problems);
    return template;
  }

  /** Validate before touching the file: a 422 must leave the folder (and .versions/) untouched. */
  async function validateWrite(rel: string, text: string): Promise<void> {
    const templateMatch = TEMPLATE_JSON_RE.exec(rel);
    if (templateMatch) {
      await parseTemplateText(templateMatch[1]!, text);
      return;
    }
    if (rel === AGENT_CONFIG_REL) {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch (err) {
        throw templateInvalid([`${AGENT_CONFIG_REL} is not valid JSON: ${(err as Error).message}`]);
      }
      const parsed = AgentConfigSchema.safeParse(json);
      if (!parsed.success) throw templateInvalid(formatZodIssues(parsed.error));
    }
  }

  // --- templates ---------------------------------------------------------------------

  async function readTemplateName(dir: string): Promise<string | undefined> {
    try {
      const json = JSON.parse(await readFile(join(dir, TEMPLATE_FILE), 'utf8')) as unknown;
      const name = (json as { name?: unknown } | null)?.name;
      return typeof name === 'string' ? name : undefined;
    } catch {
      return undefined;
    }
  }

  async function listTemplates(): Promise<ListAdminTemplatesRes> {
    const entries = await workspace.listTemplates({ includeInvalid: true });
    const templates: AdminTemplateDto[] = [];
    for (const entry of entries) {
      if (entry.template) {
        templates.push({ ...entry.template, version: entry.version, valid: true, errors: [] });
        continue;
      }
      // Invalid folders stay editable: show what could be read so Admin can open them.
      const name = await readTemplateName(join(workspace.root, 'templates', entry.slug));
      templates.push({
        slug: entry.slug,
        ...(name !== undefined ? { name } : {}),
        version: entry.version,
        valid: false,
        errors: entry.errors,
      });
    }
    return ListAdminTemplatesResSchema.parse({ templates });
  }

  /** Default starter: one image slot and the first configured video model. */
  function starterTemplate(slug: string, name: string): Template {
    const models = deps.listVideoModels();
    const model = models.find((m) => m.configured) ?? models[0];
    if (!model) {
      throw new AppError('INTERNAL', 'Chưa có model video nào được cấu hình.');
    }
    const durations = model.durations;
    const durationSec = Array.isArray(durations)
      ? durations[0]!
      : Math.min(Math.max(5, durations.min), durations.max);
    return TemplateSchema.parse({
      slug,
      name,
      inputSchema: {
        textFields: [],
        imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 1 }],
      },
      video: {
        provider: model.provider,
        model: model.model,
        params: { durationSec, aspectRatio: model.aspectRatios[0] ?? '9:16' },
      },
    });
  }

  const STARTER_INSTRUCTIONS = [
    '# Hướng dẫn viết prompt',
    '',
    '<!-- TODO(Thiện): mô tả cách viết master prompt cho mẫu này. -->',
    '',
    '- Video dọc 9:16, phong cách UGC thật.',
    '- Giữ đúng bao bì sản phẩm theo ảnh tham chiếu.',
    '',
  ].join('\n');

  /** Copy cover/instructions (everything but template.json) from the source template folder. */
  async function copyTemplateFiles(from: string, to: string): Promise<void> {
    const sourceDir = join(workspace.root, 'templates', from);
    const targetDir = join(workspace.root, 'templates', to);
    const files = await readdir(sourceDir, { withFileTypes: true });
    for (const file of files) {
      if (!file.isFile() || file.name === TEMPLATE_FILE) continue;
      await writeFile(join(targetDir, file.name), await readFile(join(sourceDir, file.name)));
    }
  }

  async function createTemplate(body: unknown): Promise<CreateTemplateRes> {
    const req = CreateTemplateReqSchema.parse(body ?? {});
    if (await dirExists(`templates/${req.slug}`)) {
      // Contract 05 wants 409 for an existing slug; the error enum has no CONFLICT code, so
      // this uses the 409-mapped code with an explicit message (see task Ghi chú).
      throw new AppError('PROJECT_LOCKED', CREATE_EXISTS_MESSAGE);
    }
    if (req.copyFrom !== undefined && !(await dirExists(`templates/${req.copyFrom}`))) {
      throw new AppError('NOT_FOUND', 'Không tìm thấy mẫu để copy.');
    }

    // Copies keep the source's cover/skills/rules; only slug + name change (validated here).
    const template =
      req.copyFrom === undefined
        ? starterTemplate(req.slug, req.name)
        : TemplateSchema.parse({
            ...(await workspace.getTemplate(req.copyFrom)),
            slug: req.slug,
            name: req.name,
          });

    const problems = validateTemplateAgainstModels(template, deps.listVideoModels());
    if (problems.length > 0) throw templateInvalid(problems);

    // Write instructions.md + template.json first, then re-run the whole contract-01 refine
    // (including skills/rules existence) against the new folder.
    const targetDir = join(workspace.root, 'templates', req.slug);
    await mkdir(targetDir, { recursive: true });
    try {
      if (req.copyFrom === undefined) {
        await writeFile(join(targetDir, INSTRUCTIONS_FILE), STARTER_INSTRUCTIONS);
      } else {
        await copyTemplateFiles(req.copyFrom, req.slug);
      }
      const json = `${JSON.stringify(template, null, 2)}\n`;
      await writeFile(join(targetDir, TEMPLATE_FILE), json);
      const saved = await parseTemplateText(req.slug, json);
      return CreateTemplateResSchema.parse({ template: saved });
    } catch (err) {
      // Never leave a half-created template folder behind.
      await rm(targetDir, { recursive: true, force: true }).catch(() => undefined);
      throw err;
    }
  }

  // --- delete template (T-916) --------------------------------------------------------

  async function isRealDir(abs: string): Promise<boolean> {
    try {
      const info = await lstat(abs);
      return info.isDirectory() && !info.isSymbolicLink();
    } catch (err) {
      if (isEnoent(err)) return false;
      throw err;
    }
  }

  /** Everything under `dirAbs` that is not a directory; symlinks count once and are never followed. */
  async function countFiles(dirAbs: string): Promise<number> {
    let total = 0;
    for (const entry of await readdir(dirAbs, { withFileTypes: true })) {
      total += entry.isDirectory() ? await countFiles(join(dirAbs, entry.name)) : 1;
    }
    return total;
  }

  async function removeIfEmpty(dirAbs: string): Promise<void> {
    if ((await readdir(dirAbs)).length === 0) await rmdir(dirAbs);
  }

  /** Skills/rules a template.json names. Lenient on purpose: it must work for invalid templates too. */
  async function readSharedRefs(dirAbs: string): Promise<{ skills: string[]; rules: string[] }> {
    const names = (value: unknown): string[] =>
      Array.isArray(value)
        ? [...new Set(value.filter((v): v is string => typeof v === 'string' && v !== ''))]
        : [];
    try {
      const json = JSON.parse(await readFile(join(dirAbs, TEMPLATE_FILE), 'utf8')) as {
        skills?: unknown;
        rules?: unknown;
      } | null;
      return { skills: names(json?.skills), rules: names(json?.rules) };
    } catch {
      return { skills: [], rules: [] };
    }
  }

  /** Remove `.versions/<stamp>/templates/<slug>` for every stamp (other templates are never touched). */
  async function removeBackupFiles(slug: string): Promise<number> {
    const versionsAbs = join(workspace.root, VERSIONS_DIR);
    let stamps;
    try {
      stamps = await readdir(versionsAbs, { withFileTypes: true });
    } catch (err) {
      if (isEnoent(err)) return 0;
      throw err;
    }
    let removed = 0;
    for (const stamp of stamps) {
      if (!stamp.isDirectory()) continue;
      const stampAbs = join(versionsAbs, stamp.name);
      const templatesAbs = join(stampAbs, 'templates');
      const target = join(templatesAbs, slug);
      if (!(await isRealDir(templatesAbs)) || !(await isRealDir(target))) continue;
      removed += await countFiles(target);
      await rm(target, { recursive: true, force: true });
      // Tidy up only folders this removal left empty.
      await removeIfEmpty(templatesAbs);
      await removeIfEmpty(stampAbs);
    }
    return removed;
  }

  /** Leftover holding folders of this slug from an earlier delete that failed half-way. */
  async function sweepTrash(slug: string): Promise<number> {
    const templatesAbs = join(workspace.root, 'templates');
    let entries;
    try {
      entries = await readdir(templatesAbs, { withFileTypes: true });
    } catch (err) {
      if (isEnoent(err)) return 0;
      throw err;
    }
    // `.trash-<8 hex>-<slug>`: an exact match, so `foo` never sweeps the holding folder of `foo-bar`.
    const wanted = (name: string): boolean => {
      if (!name.startsWith(TRASH_PREFIX)) return false;
      const rest = name.slice(TRASH_PREFIX.length);
      return /^[0-9a-f]{8}$/.test(rest.slice(0, 8)) && rest.slice(8) === `-${slug}`;
    };
    let removed = 0;
    for (const entry of entries) {
      if (!entry.isDirectory() || !wanted(entry.name)) continue;
      const abs = join(templatesAbs, entry.name);
      removed += await countFiles(abs);
      await rm(abs, { recursive: true, force: true });
    }
    return removed;
  }

  /**
   * Remove `templates/<slug>/` plus its backups (`.versions/**` + `workspace_versions` rows).
   * Shared resources (skills, rules, config/agent.json) and other templates are never touched.
   * Safe sequence: validate → refuse while a project/run of the template is in flight → rename
   * the folder to a hidden holding name (it disappears from every listing at once) → re-check
   * → delete. A failed rename leaves everything as it was.
   */
  async function deleteTemplate(rawSlug: string, body: unknown): Promise<DeleteTemplateRes> {
    if (!SLUG_REGEX.test(rawSlug)) {
      throw new AppError('INVALID_PARAMS', 'Mã mẫu không hợp lệ.', {
        errors: [`invalid template slug "${rawSlug}"`],
      });
    }
    const slug = rawSlug;
    const { confirmSlug } = DeleteTemplateReqSchema.parse(body ?? {});
    if (confirmSlug !== slug) {
      throw new AppError('INVALID_PARAMS', DELETE_CONFIRM_MESSAGE, {
        errors: ['confirmSlug does not match the template slug'],
      });
    }

    const templateRel = `templates/${slug}`;
    const dirAbs = await resolveSafeDir(templateRel);
    const exists = await dirExists(templateRel);
    let removedFiles = 0;
    let sharedRefs: { skills: string[]; rules: string[] } = { skills: [], rules: [] };

    if (exists) {
      if (await repos.projects.hasActiveForTemplate(slug)) {
        throw new AppError('PROJECT_LOCKED', DELETE_BUSY_MESSAGE);
      }
      sharedRefs = await readSharedRefs(dirAbs);
      removedFiles = await countFiles(dirAbs);

      const holdingName = `${TRASH_PREFIX}${randomBytes(4).toString('hex')}-${slug}`;
      const trashAbs = join(workspace.root, 'templates', holdingName);
      try {
        await rename(dirAbs, trashAbs);
      } catch (err) {
        logger.warn({ err, slug }, 'template delete: rename to holding folder failed');
        throw new AppError('INTERNAL', DELETE_FAILED_MESSAGE);
      }
      // A submit that raced the first check may have locked a project by now: put it back.
      if (await repos.projects.hasActiveForTemplate(slug)) {
        await rename(trashAbs, dirAbs).catch((err: unknown) =>
          logger.warn({ err, slug, trashAbs }, 'template delete: could not restore folder'),
        );
        throw new AppError('PROJECT_LOCKED', DELETE_BUSY_MESSAGE);
      }
      try {
        await rm(trashAbs, { recursive: true, force: true });
      } catch (err) {
        logger.warn({ err, slug, trashAbs }, 'template delete: removing holding folder failed');
        throw new AppError('INTERNAL', DELETE_FAILED_MESSAGE);
      }
    }

    // Also runs when the folder is already gone, so a half-finished delete can be retried.
    removedFiles += await sweepTrash(slug);
    const removedBackups = await removeBackupFiles(slug);
    const removedRows = await repos.workspaceVersions.deleteByTemplate(slug);
    if (!exists && removedFiles === 0 && removedBackups === 0 && removedRows === 0) {
      throw new AppError('NOT_FOUND', 'Không tìm thấy mẫu này.');
    }
    return DeleteTemplateResSchema.parse({ slug, removedFiles, removedBackups, sharedRefs });
  }

  /**
   * Files directly inside `templates/<slug>` (contract 05). The admin file editor also uses
   * this endpoint to expand any work_space folder (`rules`, `.claude/skills`, …), so a plain
   * directory inside work_space is accepted too — always containment + symlink checked.
   */
  async function listTemplateFiles(slug: string): Promise<ListTemplateFilesRes> {
    const files = (await dirExists(`templates/${slug}`))
      ? await workspace.listTemplateFiles(slug)
      : await listDirFiles(slug);
    return ListTemplateFilesResSchema.parse({
      files: files.map((file) => ({
        path: file.path,
        size: file.size,
        updatedAt: file.updatedAt.toISOString(),
      })),
    });
  }

  async function listDirFiles(rel: string): Promise<WorkspaceFileInfo[]> {
    if (!(await dirExists(rel))) throw new AppError('NOT_FOUND', 'Không tìm thấy thư mục này.');
    const dir = resolve(workspace.root, ...rel.split('/'));
    const dirents = await readdir(dir, { withFileTypes: true });
    const files = await Promise.all(
      dirents
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
        .map(async (entry) => {
          const info = await stat(join(dir, entry.name));
          return { path: entry.name, size: info.size, updatedAt: info.mtime };
        }),
    );
    return files.sort((a, b) => a.path.localeCompare(b.path));
  }

  // --- files -------------------------------------------------------------------------

  async function readFileEntry(rawRel: string): Promise<AdminFileRead> {
    const rel = await normalizePath(rawRel);
    assertReadablePath(rel);
    const abs = await workspace.resolveSafePath(rel);
    let info;
    try {
      info = await stat(abs);
    } catch (err) {
      if (isEnoent(err)) throw new AppError('NOT_FOUND', 'Không tìm thấy tệp này.');
      throw err;
    }
    if (!info.isFile()) throw new AppError('NOT_FOUND', 'Không tìm thấy tệp này.');

    const mime = binaryMime(rel);
    if (mime) {
      return {
        kind: 'binary',
        path: rel,
        mime,
        size: info.size,
        updatedAt: info.mtime.toISOString(),
        file: abs,
      };
    }
    return {
      kind: 'text',
      ...ReadFileResSchema.parse({
        path: rel,
        content: await readFile(abs, 'utf8'),
        updatedAt: info.mtime.toISOString(),
      }),
    };
  }

  async function writeTextFile(rawRel: string, body: unknown): Promise<WriteFileRes> {
    const rel = await normalizePath(rawRel);
    assertWritablePath(rel);
    if (binaryMime(rel)) {
      throw new AppError('INVALID_PARAMS', 'Ảnh và video phải gửi dạng tệp (multipart).', {
        errors: [`"${rel}" is a binary (image/video) path`],
      });
    }
    const { content } = WriteFileReqSchema.parse(body ?? {});
    await validateWrite(rel, content);
    // T-936: a saved template.json may drop a slot (or its example) → that picture goes too.
    const slug = TEMPLATE_JSON_RE.exec(rel)?.[1];
    const previous = slug && (await fileExists(rel)) ? declaredExamples(await workspace.readText(rel)) : [];
    const backupPath = await backupCurrent(rel);
    const result = await writeAndReport(rel, content, backupPath);
    if (slug) await removeUnusedExamples(slug, previous, content);
    return result;
  }

  // --- slot example images (T-936) ----------------------------------------------------

  /**
   * Delete (after a backup) the files of `candidates` that the template.json text no longer uses
   * anywhere. Best effort: template.json is already saved, a leftover picture is harmless.
   */
  async function removeUnusedExamples(slug: string, candidates: readonly string[], text: string): Promise<void> {
    if (candidates.length === 0) return;
    const json = JSON.parse(text) as { cover?: unknown; preview?: unknown; fixedReferences?: unknown };
    const fixed = Array.isArray(json.fixedReferences) ? json.fixedReferences : [];
    const used = new Set(
      [...declaredExamples(text), json.cover, json.preview, ...fixed.map((r) => (r as { file?: unknown } | null)?.file)]
        .filter((f): f is string => typeof f === 'string')
        .map((f) => f.toLowerCase()), // Windows / macOS file systems ignore case
    );
    for (const file of new Set(candidates)) {
      if (used.has(file.toLowerCase())) continue;
      const rel = `templates/${slug}/${file}`;
      try {
        if (!(await fileExists(rel))) continue;
        await backupCurrent(rel);
        await rm(await workspace.resolveSafePath(rel), { force: true });
      } catch (err) {
        logger.warn({ err, slug, file }, 'could not remove unused slot example image');
      }
    }
  }

  /** The stored template.json (raw object, to keep its keys as written) and one of its image slots. */
  async function readStoredSlot(slug: string, slotKey: string) {
    const rel = workspacePaths.templateFile(slug);
    if (!SLUG_REGEX.test(slug) || !(await fileExists(rel))) {
      throw new AppError('NOT_FOUND', 'Không tìm thấy mẫu này.');
    }
    const text = await workspace.readText(rel);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (err) {
      throw templateInvalid([`${TEMPLATE_FILE} is not valid JSON: ${(err as Error).message}`]);
    }
    const slots = rawImageSlots(json);
    const slot = slots.find((s) => s.key === slotKey);
    if (!slot) {
      throw new AppError('NOT_FOUND', 'Không tìm thấy ô ảnh này. Bấm Lưu rồi thử lại.', {
        errors: [`template "${slug}" has no image slot "${slotKey}"`],
      });
    }
    return { rel, text, json, slots, slot };
  }

  async function setSlotExample(
    slug: string,
    slotKey: string,
    upload: { mime: string; data: Buffer },
  ): Promise<SlotExampleRes> {
    const stored = await readStoredSlot(slug, slotKey);
    const mime = ALLOWED_IMAGE_MIME.find((m) => m === upload.mime);
    if (!mime) {
      throw new AppError('INVALID_PARAMS', 'Chỉ nhận ảnh JPG, PNG hoặc WEBP.', {
        errors: [`content-type ${upload.mime} is not an allowed image`],
      });
    }
    if (upload.data.length > MAX_IMAGE_BYTES) {
      throw new AppError('INVALID_PARAMS', 'Ảnh quá lớn, tối đa 10 MB.', {
        errors: [`upload is ${upload.data.length} bytes`],
      });
    }
    if (sniffImageMime(upload.data) !== mime) {
      throw new AppError('INVALID_PARAMS', 'Tệp này không phải ảnh hợp lệ.', {
        errors: [`file content does not match ${mime}`],
      });
    }

    // `example-<slotKey>.<ext>`; a suffix when a renamed slot still owns that name.
    const taken = new Set(
      stored.slots.filter((s) => s !== stored.slot).map((s) => String(s.example ?? '').toLowerCase()),
    );
    const base = `${EXAMPLE_IMAGE_PREFIX}${slotKey}`;
    let file = `${base}.${MIME_TO_EXT[mime]}`;
    for (let n = 2; taken.has(file.toLowerCase()); n += 1) file = `${base}-${n}.${MIME_TO_EXT[mime]}`;

    const previous = declaredExamples(stored.text);
    stored.slot.example = file;
    const next = `${JSON.stringify(stored.json, null, 2)}\n`;
    // Validate the whole template first: a refused upload leaves the folder untouched.
    await parseTemplateText(slug, next);

    const imageRel = `templates/${slug}/${file}`;
    await writeAndReport(imageRel, upload.data, await backupCurrent(imageRel));
    await writeAndReport(stored.rel, next, await backupCurrent(stored.rel));
    await removeUnusedExamples(slug, previous, next);
    return SlotExampleResSchema.parse({ slug, slotKey, example: file });
  }

  async function removeSlotExample(slug: string, slotKey: string): Promise<SlotExampleRes> {
    const stored = await readStoredSlot(slug, slotKey);
    if (stored.slot.example !== undefined) {
      const previous = declaredExamples(stored.text);
      delete stored.slot.example;
      const next = `${JSON.stringify(stored.json, null, 2)}\n`;
      await parseTemplateText(slug, next);
      await writeAndReport(stored.rel, next, await backupCurrent(stored.rel));
      await removeUnusedExamples(slug, previous, next);
    }
    return SlotExampleResSchema.parse({ slug, slotKey, example: null });
  }

  async function writeImageFile(rawRel: string, upload: { mime: string; data: Buffer }): Promise<WriteFileRes> {
    const rel = await normalizePath(rawRel);
    assertWritablePath(rel);
    const extMime = binaryMime(rel);
    if (!extMime) {
      throw new AppError('INVALID_PARAMS', 'Chỉ nhận ảnh JPG, PNG, WEBP hoặc video MP4, WEBM.', {
        errors: [`"${rel}" must end with .jpg/.png/.webp/.mp4/.webm`],
      });
    }
    const expectedExt = EXT_FOR_MIME[upload.mime];
    if (!expectedExt || (expectedExt === 'jpg' ? !['jpg', 'jpeg'].includes(extension(rel)) : extension(rel) !== expectedExt)) {
      throw new AppError('INVALID_PARAMS', 'Định dạng tệp không khớp tên tệp.', {
        errors: [`content-type ${upload.mime} does not match "${rel}"`],
      });
    }
    // The route lifts the multipart cap to MAX_PREVIEW_BYTES for videos; images keep the 10 MB cap.
    const isVideo = upload.mime.startsWith('video/');
    if (upload.data.length > (isVideo ? MAX_PREVIEW_BYTES : MAX_IMAGE_BYTES)) {
      throw new AppError('INVALID_PARAMS', 'Tệp quá lớn.', {
        errors: [`"${rel}" is ${upload.data.length} bytes`],
      });
    }
    const backupPath = await backupCurrent(rel);
    return writeAndReport(rel, upload.data, backupPath);
  }

  /**
   * T-905: folders the admin may delete — a folder below a writable root that is not a
   * template folder (its name is the slug projects reference, contract 01). The root folders
   * themselves (`templates`, `rules`, `config`, `.claude`) and `.claude/skills/<name>` (a
   * skill is a skill only while SKILL.md exists) stay protected.
   */
  function isDeletableDir(rel: string): boolean {
    const segments = rel.split('/');
    if (segments.length < 2) return false;
    if (!ROOT_DIRS.includes(segments[0]!)) return false;
    if (segments[0] === 'config') return false;
    if (segments[0] === '.claude' && segments[1] === 'skills' && segments.length === 3) return false;
    if (isTemplateFolder(rel)) return false;
    return !isProtectedFile(rel);
  }

  async function deleteFile(rawRel: string): Promise<DeleteFileRes> {
    const rel = await normalizePath(rawRel);
    // A folder has no extension, so the file path guard (which requires one) cannot run.
    const isDir = await dirExists(rel);
    if (isDir) {
      if (!isSafeWorkspaceDirPath(rel)) {
        throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, { errors: [`unsafe path "${rel}"`] });
      }
      if (!isDeletableDir(rel)) {
        throw new AppError('INVALID_PARAMS', DELETE_BLOCKED_MESSAGE, {
          errors: [`"${rel}" is a protected folder`],
        });
      }
      const abs = await resolveSafeDir(rel);
      const children = await readdir(abs);
      if (children.length > 0) {
        throw new AppError('INVALID_PARAMS', 'Thư mục còn tệp bên trong, xoá hết trước đã.', {
          errors: [`"${rel}" is not empty (${children.length} entries)`],
        });
      }
      await rm(abs, { recursive: true, force: true });
      return DeleteFileResSchema.parse({ path: rel, backupPath: '' });
    }

    assertWritablePath(rel);
    if (!isDeletablePath(rel)) {
      throw new AppError('INVALID_PARAMS', DELETE_BLOCKED_MESSAGE, {
        errors: [`"${rel}" is not a skill, rule or cover`],
      });
    }
    const abs = await workspace.resolveSafePath(rel);
    try {
      await stat(abs);
    } catch (err) {
      if (isEnoent(err)) throw new AppError('NOT_FOUND', 'Không tìm thấy tệp này.');
      throw err;
    }
    const backupPath = await backupCurrent(rel);
    await rm(abs, { force: true });
    return DeleteFileResSchema.parse({ path: rel, backupPath });
  }

  // --- folder operations (T-905) ------------------------------------------------------

  async function createDir(body: unknown): Promise<CreateDirRes> {
    const { path: rawRel } = CreateDirReqSchema.parse(body ?? {});
    const rel = await normalizePath(rawRel);
    // Folder names have no extension: run the folder guard, then the writable-root rule.
    if (!isSafeWorkspaceDirPath(rel) || rel.split('/').includes(VERSIONS_DIR)) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, { errors: [`unsafe path "${rel}"`] });
    }
    if (!ROOT_DIRS.includes(rel.split('/')[0]!)) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
        errors: [`"${rel}" must start with ${ROOT_DIRS.join('/')}/`],
      });
    }
    if (await dirExists(rel)) {
      throw new AppError('INVALID_PARAMS', 'Thư mục này đã có rồi.', { errors: [`"${rel}" exists`] });
    }
    const abs = await resolveSafeDir(rel);
    await mkdir(abs, { recursive: true });
    return CreateDirResSchema.parse({ path: rel });
  }

  async function renamePath(body: unknown): Promise<RenameFileRes> {
    const req = RenameFileReqSchema.parse(body ?? {});
    const rel = await normalizePath(req.path);
    const newRel = await normalizePath(req.newPath);
    const isDir = await dirExists(rel);
    const existsAsDir = isDir;
    if (!existsAsDir) {
      // File branch: both sides must be valid file paths and stay inside the writable roots.
      assertWritablePath(rel);
      assertWritablePath(newRel);
    } else {
      if (!isSafeWorkspaceDirPath(rel) || !isSafeWorkspaceDirPath(newRel)) {
        throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, { errors: ['unsafe path'] });
      }
      if (rel.split('/').includes(VERSIONS_DIR) || newRel.split('/').includes(VERSIONS_DIR)) {
        throw new AppError('INVALID_PARAMS', VERSIONS_WRITE_MESSAGE);
      }
      if (!ROOT_DIRS.includes(rel.split('/')[0]!) || !ROOT_DIRS.includes(newRel.split('/')[0]!)) {
        throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
          errors: [`paths must start with ${ROOT_DIRS.join('/')}/`],
        });
      }
    }

    if (isProtectedFile(rel) || isProtectedFile(newRel)) {
      throw new AppError('INVALID_PARAMS', 'Không đổi tên được tệp này.', {
        errors: [`"${isProtectedFile(rel) ? rel : newRel}" is a required file`],
      });
    }
    if (isTemplateFolder(rel) || isTemplateFolder(newRel)) {
      throw new AppError('INVALID_PARAMS', 'Không đổi tên được thư mục mẫu.', {
        errors: ['template folders are referenced by slug'],
      });
    }
    if (!(await dirExists(rel)) && !(await fileExists(rel))) {
      throw new AppError('NOT_FOUND', 'Không tìm thấy tệp này.');
    }
    if ((await dirExists(newRel)) || (await fileExists(newRel))) {
      throw new AppError('INVALID_PARAMS', 'Đã có tệp hoặc thư mục cùng tên.', {
        errors: [`"${newRel}" already exists`],
      });
    }

    // Back up a file's current content before moving it, so history survives the rename.
    if (!isDir) await backupCurrent(rel);
    const abs = isDir ? await resolveSafeDir(rel) : await workspace.resolveSafePath(rel);
    const newAbs = isDir ? await resolveSafeDir(newRel) : await workspace.resolveSafePath(newRel);
    await mkdir(dirname(newAbs), { recursive: true });
    await rename(abs, newAbs);
    return RenameFileResSchema.parse({ path: rel, newPath: newRel });
  }

  async function walk(dirAbs: string, prefix: string, out: FileTreeEntry[]): Promise<void> {
    const entries = await readdir(dirAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === VERSIONS_DIR) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        out.push({ path: rel, type: 'dir' });
        await walk(join(dirAbs, entry.name), rel, out);
      } else if (entry.isFile()) {
        out.push({ path: rel, type: 'file' });
      }
    }
  }

  async function fileTree(): Promise<FileTreeRes> {
    const tree: FileTreeEntry[] = [];
    await walk(workspace.root, '', tree);
    tree.sort((a, b) => a.path.localeCompare(b.path));
    return FileTreeResSchema.parse({ tree });
  }

  async function fileHistory(rawRel: string): Promise<FileHistoryRes> {
    const rel = await normalizePath(rawRel);
    assertReadablePath(rel);
    const versions = await repos.workspaceVersions.listByPath(rel, 100);
    return FileHistoryResSchema.parse({
      versions: versions.map((version) => ({
        backupPath: version.backupPath,
        createdAt: version.createdAt.toISOString(),
      })),
    });
  }

  async function restoreFile(body: unknown): Promise<RestoreFileRes> {
    const req = RestoreFileReqSchema.parse(body ?? {});
    const rel = await normalizePath(req.path);
    assertWritablePath(rel);

    // A backup path is only usable for the file it belongs to, inside .versions/.
    assertSafePath(req.backupPath);
    const segments = req.backupPath.split('/');
    if (segments[0] !== VERSIONS_DIR || segments.length < 3) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
        errors: [`"${req.backupPath}" is not a ${VERSIONS_DIR}/ backup`],
      });
    }
    if (segments.slice(2).join('/') !== rel) {
      throw new AppError('INVALID_PARAMS', INVALID_PATH_MESSAGE, {
        errors: [`backup "${req.backupPath}" does not belong to "${rel}"`],
      });
    }

    const backupAbs = await workspace.resolveSafePath(req.backupPath);
    let data: Buffer;
    try {
      data = await readFile(backupAbs);
    } catch (err) {
      if (isEnoent(err)) throw new AppError('NOT_FOUND', 'Không tìm thấy bản sao lưu này.');
      throw err;
    }

    // Contract 05: restore also backs up the version it replaces.
    const backupPath = await backupCurrent(rel);
    return writeAndReport(rel, data, backupPath);
  }

  // --- models ------------------------------------------------------------------------

  async function listLlmModels(): Promise<ListLlmModelsRes> {
    const url = `${deps.router.baseUrl.replace(/\/+$/, '')}/v1/models`;
    let json: unknown;
    try {
      const res = await fetchImpl(url, {
        headers: {
          accept: 'application/json',
          ...(deps.router.apiKey ? { authorization: `Bearer ${deps.router.apiKey}` } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`router responded ${res.status}`);
      json = await res.json();
    } catch (err) {
      logger.warn({ err, url }, 'llm model list failed');
      throw new AppError('PROVIDER_ERROR', 'Chưa lấy được danh sách model từ 9router.');
    }

    // 9router mirrors the OpenAI shape (`{ data: [{ id, owned_by }] }`); accept `{ models }` too.
    const list = (json as { data?: unknown; models?: unknown } | null);
    const raw = Array.isArray(list?.data) ? list.data : Array.isArray(list?.models) ? list.models : null;
    if (!raw) {
      logger.warn({ url }, 'unexpected /v1/models response shape');
      throw new AppError('PROVIDER_ERROR', '9router trả dữ liệu không đúng định dạng.');
    }
    const models = raw.flatMap((item) => {
      const id = (item as { id?: unknown } | null)?.id;
      if (typeof id !== 'string' || id === '') return [];
      const ownedBy = (item as { owned_by?: unknown; ownedBy?: unknown }).owned_by ??
        (item as { ownedBy?: unknown }).ownedBy;
      return [{ id, ...(typeof ownedBy === 'string' ? { ownedBy } : {}) }];
    });
    return ListLlmModelsResSchema.parse({ models });
  }

  async function listVideoModels(): Promise<ListVideoModelsRes> {
    return ListVideoModelsResSchema.parse({ models: deps.listVideoModels() });
  }

  // --- generations -------------------------------------------------------------------

  function parseCursor(cursor: string): Date {
    const date = new Date(cursor);
    if (Number.isNaN(date.getTime())) {
      throw new AppError('INVALID_PARAMS', 'Trang không hợp lệ, vui lòng tải lại.', {
        errors: [`cursor: not an ISO date ("${cursor}")`],
      });
    }
    return date;
  }

  function toGenerationLog(
    generation: Awaited<ReturnType<Repositories['generations']['get']>> & {},
    project: { referenceImages: { id: string; slot: string }[] } | null,
  ): GenerationLogDto {
    const slots = new Map(project?.referenceImages.map((image) => [image.id, image.slot]) ?? []);
    const durationMs =
      generation.startedAt && generation.finishedAt
        ? generation.finishedAt.getTime() - generation.startedAt.getTime()
        : null;
    const costs = displayGenerationCosts(generation, deps.creditPerUsd);
    return GenerationLogDtoSchema.parse({
      id: generation._id,
      projectId: generation.projectId,
      templateSlug: generation.templateSlug,
      templateVersion: generation.templateVersion,
      provider: generation.provider,
      model: generation.model,
      agentModel: generation.agentModel,
      masterPrompt: generation.masterPrompt,
      referenceImages: generation.referenceImageIds.map((id) => ({
        id,
        slot: slots.get(id) ?? '',
        url: ApiPaths.projectImage(generation.projectId, id),
      })),
      params: generation.params,
      status: generation.status,
      error: generation.error,
      estimatedCost: generation.estimatedCost,
      actualCost: generation.actualCost,
      ...generationCostsUsd(generation, deps.creditPerUsd),
      providerCost: generation.providerCost ?? null,
      videoUrl:
        generation.status === 'succeeded' && generation.output
          ? ApiPaths.projectVideo(generation.projectId)
          : null,
      // T-927 (admin only, each present only when the generation has it)
      ...(costs ? { costs } : {}),
      ...(generation.warnings && generation.warnings.length > 0 ? { warnings: generation.warnings } : {}),
      ...(generation.compose
        ? {
            compose: {
              status: generation.compose.status,
              ...(generation.compose.error ? { error: generation.compose.error } : {}),
              ...(generation.compose.fitApplied ? { fitApplied: generation.compose.fitApplied } : {}),
            },
          }
        : {}),
      createdAt: generation.createdAt.toISOString(),
      durationMs,
    });
  }

  async function listGenerations(query: unknown): Promise<ListGenerationsRes> {
    const { templateSlug, model, agentModel, status, limit, cursor } = ListGenerationsQuerySchema.parse(
      query ?? {},
    );
    const page = await repos.generations.list({
      ...(templateSlug !== undefined ? { templateSlug } : {}),
      ...(model !== undefined ? { model } : {}),
      ...(agentModel !== undefined ? { agentModel } : {}),
      ...(status !== undefined ? { status } : {}),
      limit,
      cursor: cursor === undefined ? null : parseCursor(cursor),
    });
    const projects = new Map<string, { referenceImages: { id: string; slot: string }[] } | null>();
    for (const generation of page.items) {
      if (projects.has(generation.projectId)) continue;
      const project = await repos.projects.get(generation.projectId);
      projects.set(generation.projectId, project ? { referenceImages: project.referenceImages } : null);
    }
    return ListGenerationsResSchema.parse({
      items: page.items.map((generation) =>
        toGenerationLog(generation, projects.get(generation.projectId) ?? null),
      ),
      nextCursor: page.nextCursor ? page.nextCursor.toISOString() : null,
    });
  }

  async function getGeneration(id: string): Promise<GenerationDetailDto> {
    const generation = await repos.generations.get(id);
    if (!generation) throw new AppError('NOT_FOUND', 'Không tìm thấy lượt tạo video này.');
    const project = await repos.projects.getOrThrow(generation.projectId);
    const messages = await repos.messages.listByProject(project._id);
    return GenerationDetailDtoSchema.parse({
      ...toGenerationLog(generation, project),
      inputValues: project.inputValues,
      note: project.note,
      messages: messages.map((message) => ({
        id: message._id,
        role: message.role,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
      })),
    });
  }

  // --- credit ------------------------------------------------------------------------

  async function adjustCredit(body: unknown): Promise<AdjustCreditRes> {
    const req = AdjustCreditReqSchema.parse(body ?? {});
    const { balance } = await repos.credit.adjust(req.amount, {
      accountId: req.accountId,
      note: req.note,
    });
    return AdjustCreditResSchema.parse({ balance });
  }

  async function getCredit(accountId: string = DEFAULT_CREDIT_ACCOUNT_ID): Promise<GetCreditRes> {
    const balance = await repos.credit.getBalance(accountId);
    return GetCreditResSchema.parse({ accountId, balance });
  }

  async function listCreditUsers(): Promise<ListCreditUsersRes> {
    const users = await repos.users.list();
    const result = await Promise.all(
      users.map(async (user) => {
        // A user can briefly lack a wallet (crash during first sign-in; healed at the next one):
        // leave them out instead of failing the whole list.
        const account = await repos.credit.getAccount(user.creditAccountId);
        if (!account) return null;
        return CreditUserDtoSchema.parse({
          id: user._id,
          email: user.email,
          name: user.name,
          accountId: user.creditAccountId,
          balance: account.balance,
        });
      }),
    );
    return ListCreditUsersResSchema.parse({ users: result.filter((user) => user !== null) });
  }

  async function addCredit(body: unknown): Promise<AddCreditRes> {
    const req = AddCreditReqSchema.parse(body ?? {});
    const user = await repos.users.getById(req.userId);
    if (!user) throw new AppError('NOT_FOUND', 'Không tìm thấy người dùng.');
    const { balance } = await repos.credit.adjust(req.amount, {
      accountId: user.creditAccountId,
      note: req.note,
    });
    return AddCreditResSchema.parse({
      userId: user._id,
      accountId: user.creditAccountId,
      balance,
    });
  }

  return {
    listTemplates,
    createTemplate,
    deleteTemplate,
    listTemplateFiles,
    readFile: readFileEntry,
    writeTextFile,
    writeImageFile,
    setSlotExample,
    removeSlotExample,
    deleteFile,
    createDir,
    renamePath,
    fileTree,
    fileHistory,
    restoreFile,
    listLlmModels,
    listVideoModels,
    listGenerations,
    getGeneration,
    adjustCredit,
    getCredit,
    listCreditUsers,
    addCredit,
  };
}

