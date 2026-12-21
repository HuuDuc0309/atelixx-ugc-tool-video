// work_space loader (contracts/01-template.md). api reads (and admin writes) the same
// directory agent-service mounts read-only. No Mongo/Redis here — filesystem + @ugc/core only.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AgentConfigSchema,
  AppError,
  SLUG_REGEX,
  TemplateSchema,
  fixedReferenceMime,
  formatZodIssues,
  resolveAgentModel as pickAgentModel,
  type AgentConfig,
  type ImageMime,
  type Template,
} from '@ugc/core';
import { resolveSafePath, safePath } from './paths.js';

/** One folder under `templates/`, valid or not (the admin list needs invalid ones too). */
export type TemplateEntry = {
  /** Folder name. Equals `template.slug` when the template is valid. */
  slug: string;
  /** Latest mtime of any file in the folder (ISO string); epoch when the folder is empty. */
  version: string;
  /** Parsed template, or null when template.json is missing/invalid. */
  template: Template | null;
  /** Why `template` is null (empty when valid). */
  errors: string[];
  /** true when the folder has no readable template.json at all. */
  missing: boolean;
};

export type WorkspaceFileInfo = { path: string; size: number; updatedAt: Date };

export type Workspace = {
  /** Absolute work_space root. */
  readonly root: string;
  /** Lexical-only containment check (no I/O). @throws AppError INVALID_PARAMS */
  safePath(rel: string): string;
  /** Containment + symlink check. @throws AppError INVALID_PARAMS */
  resolveSafePath(rel: string): Promise<string>;
  /** Every template folder (invalid ones included by default), sorted by order then name. */
  listTemplates(opts?: { includeInvalid?: boolean }): Promise<TemplateEntry[]>;
  /** Parsed template. NOT_FOUND when the folder is missing, TEMPLATE_INVALID when unreadable. */
  getTemplate(slug: string): Promise<Template>;
  /** Template folder version (max mtime), null when the folder does not exist. */
  getTemplateVersion(slug: string): Promise<string | null>;
  /** Latest mtime of a work_space path (ISO), null when it does not exist. */
  getPathVersion(rel: string): Promise<string | null>;
  /** instructions.md of the template (TEMPLATE_INVALID when missing). */
  readInstructions(template: Pick<Template, 'slug' | 'instructionsFile'>): Promise<string>;
  /** Contents of the rules the template declares (TEMPLATE_INVALID when one is missing). */
  readRules(names: readonly string[]): Promise<{ name: string; content: string }[]>;
  /** config/agent.json, validated (TEMPLATE_INVALID when missing/invalid). */
  readAgentConfig(): Promise<AgentConfig>;
  /**
   * template.agent.model → config/agent.json defaultModel → `envAgentModel`.
   * Reads config/agent.json when `agentConfig` is omitted; TEMPLATE_INVALID when none resolves.
   */
  resolveAgentModel(
    template: Pick<Template, 'agent'>,
    agentConfig?: AgentConfig | null,
    envAgentModel?: string | null,
  ): Promise<string>;
  /** Raw text of a work_space-relative file (admin file editor, internal context). */
  readText(rel: string): Promise<string>;
  /** Raw bytes of a work_space-relative file (T-911 sample reference images). */
  readBinary(rel: string): Promise<Buffer>;
  /**
   * Bytes of a template's fixed reference image (T-917, `fixed:<key>`), read from the template folder.
   * INVALID_PARAMS when the template has no such key or the file is gone.
   */
  readFixedReference(slug: string, key: string): Promise<{ key: string; mime: ImageMime; data: Buffer }>;
  /** Absolute path + stat of a work_space-relative file. */
  statFile(rel: string): Promise<{ path: string; size: number; updatedAt: Date }>;
  /** Files directly inside a template folder, sorted by path. */
  listTemplateFiles(slug: string): Promise<WorkspaceFileInfo[]>;
};

const TEMPLATE_FILE = 'template.json';
const AGENT_CONFIG_FILE = 'config/agent.json';
const EPOCH = new Date(0).toISOString();

/** work_space-relative paths used across the api (admin routes, internal context). */
export const workspacePaths = {
  templatesDir: 'templates',
  templateDir: (slug: string): string => `templates/${slug}`,
  templateFile: (slug: string): string => `templates/${slug}/${TEMPLATE_FILE}`,
  instructions: (slug: string, file = 'instructions.md'): string => `templates/${slug}/${file}`,
  agentConfig: AGENT_CONFIG_FILE,
  rulesDir: 'rules',
  rule: (name: string): string => `rules/${name}`,
} as const;

function assertSlug(slug: string): void {
  if (!SLUG_REGEX.test(slug)) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy mẫu video.', {
      errors: [`invalid template slug "${slug}"`],
    });
  }
}

function isEnoent(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === 'ENOENT';
}

/** Latest mtime of any file under `dir` (recursive, dot-entries skipped), null when missing. */
async function maxMtime(dir: string): Promise<Date | null> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (isEnoent(err)) return null;
    throw err;
  }
  let latest: Date | null = null;
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue; // .versions/, .gitkeep
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await maxMtime(full);
      if (nested && (!latest || nested > latest)) latest = nested;
      continue;
    }
    const info = await stat(full);
    if (!latest || info.mtime > latest) latest = info.mtime;
  }
  return latest;
}

async function readUtf8(path: string): Promise<string> {
  return readFile(path, 'utf8');
}

export function createWorkspace(root: string): Workspace {
  const templatesDir = join(root, 'templates');

  async function parseTemplate(slug: string): Promise<TemplateEntry> {
    const dir = join(templatesDir, slug);
    const version = (await maxMtime(dir))?.toISOString() ?? EPOCH;
    let raw: string;
    try {
      raw = await readFile(join(dir, TEMPLATE_FILE), 'utf8');
    } catch (err) {
      if (isEnoent(err)) {
        return {
          slug,
          version,
          template: null,
          errors: [`${TEMPLATE_FILE} is missing`],
          missing: true,
        };
      }
      return {
        slug,
        version,
        template: null,
        errors: [`cannot read ${TEMPLATE_FILE}: ${(err as Error).message}`],
        missing: false,
      };
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (err) {
      return {
        slug,
        version,
        template: null,
        errors: [`${TEMPLATE_FILE} is not valid JSON: ${(err as Error).message}`],
        missing: false,
      };
    }
    const parsed = TemplateSchema.safeParse(json);
    if (!parsed.success) {
      return { slug, version, template: null, errors: formatZodIssues(parsed.error), missing: false };
    }
    if (parsed.data.slug !== slug) {
      return {
        slug,
        version,
        template: null,
        errors: [`slug "${parsed.data.slug}" does not match folder name "${slug}"`],
        missing: false,
      };
    }
    return { slug, version, template: parsed.data, errors: [], missing: false };
  }

  async function readRequired(rel: string): Promise<string> {
    try {
      return await readUtf8(await resolveSafePath(root, rel));
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (isEnoent(err)) {
        throw new AppError('TEMPLATE_INVALID', undefined, { errors: [`"${rel}" is missing`] });
      }
      throw err;
    }
  }

  const workspace: Workspace = {
    root,

    safePath(rel) {
      return safePath(root, rel);
    },

    resolveSafePath(rel) {
      return resolveSafePath(root, rel);
    },

    async listTemplates(opts = {}) {
      const includeInvalid = opts.includeInvalid ?? true;
      let dirents;
      try {
        dirents = await readdir(templatesDir, { withFileTypes: true });
      } catch (err) {
        if (isEnoent(err)) return [];
        throw err;
      }
      const slugs = dirents
        .filter((d) => d.isDirectory() && !d.name.startsWith('.') && SLUG_REGEX.test(d.name))
        .map((d) => d.name);
      const entries = await Promise.all(slugs.map(parseTemplate));
      // Valid templates first (customer-facing order), invalid ones last so a broken
      // template.json never lands at the top of the admin list.
      return entries
        .filter((e) => includeInvalid || e.template !== null)
        .sort((a, b) => {
          if ((a.template === null) !== (b.template === null)) return a.template === null ? 1 : -1;
          if (a.template && b.template && a.template.order !== b.template.order) {
            return a.template.order - b.template.order;
          }
          return (a.template?.name ?? a.slug).localeCompare(b.template?.name ?? b.slug, 'vi');
        });
    },

    async getTemplate(slug) {
      assertSlug(slug);
      const entry = await parseTemplate(slug);
      if (entry.template) return entry.template;
      if (entry.missing) throw new AppError('NOT_FOUND', 'Không tìm thấy mẫu video.');
      throw new AppError('TEMPLATE_INVALID', undefined, { errors: entry.errors });
    },

    async getTemplateVersion(slug) {
      assertSlug(slug);
      return (await maxMtime(join(templatesDir, slug)))?.toISOString() ?? null;
    },

    async getPathVersion(rel) {
      const abs = safePath(root, rel);
      let info;
      try {
        info = await stat(abs);
      } catch (err) {
        if (isEnoent(err)) return null;
        throw err;
      }
      if (info.isDirectory()) return (await maxMtime(abs))?.toISOString() ?? null;
      return info.mtime.toISOString();
    },

    readInstructions(template) {
      return readRequired(workspacePaths.instructions(template.slug, template.instructionsFile));
    },

    async readRules(names) {
      const rules: { name: string; content: string }[] = [];
      for (const name of names) {
        rules.push({ name, content: await readRequired(workspacePaths.rule(name)) });
      }
      return rules;
    },

    async readAgentConfig() {
      const raw = await readRequired(AGENT_CONFIG_FILE);
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch (err) {
        throw new AppError('TEMPLATE_INVALID', undefined, {
          errors: [`${AGENT_CONFIG_FILE} is not valid JSON: ${(err as Error).message}`],
        });
      }
      const parsed = AgentConfigSchema.safeParse(json);
      if (!parsed.success) {
        throw new AppError('TEMPLATE_INVALID', undefined, { errors: formatZodIssues(parsed.error) });
      }
      return parsed.data;
    },

    async resolveAgentModel(template, agentConfig, envAgentModel) {
      // `undefined` = caller did not load agent.json (read it); `null` = explicitly no config.
      const config =
        agentConfig === undefined
          ? await workspace.readAgentConfig().catch(() => null)
          : agentConfig;
      const model = pickAgentModel(template, config, envAgentModel ?? null);
      if (!model) {
        throw new AppError('TEMPLATE_INVALID', undefined, {
          errors: [
            'no agent model: template.agent.model, config/agent.json defaultModel and AGENT_MODEL are all unset',
          ],
        });
      }
      return model;
    },

    async readText(rel) {
      return readUtf8(await resolveSafePath(root, rel));
    },

    async readBinary(rel) {
      return readFile(await resolveSafePath(root, rel));
    },

    async readFixedReference(slug, key) {
      const template = await workspace.getTemplate(slug);
      const ref = template.fixedReferences.find((candidate) => candidate.key === key);
      if (!ref) {
        throw new AppError('INVALID_PARAMS', undefined, {
          errors: [`template "${slug}" has no fixed reference "${key}"`],
        });
      }
      const mime = fixedReferenceMime(ref.file);
      if (!mime) {
        throw new AppError('INVALID_PARAMS', undefined, {
          errors: [`fixed reference "${key}": unsupported image type "${ref.file}"`],
        });
      }
      try {
        return { key, mime, data: await workspace.readBinary(`templates/${slug}/${ref.file}`) };
      } catch (err) {
        if (err instanceof AppError) throw err;
        if (isEnoent(err)) {
          throw new AppError('INVALID_PARAMS', undefined, {
            errors: [`fixed reference "${key}": file "${ref.file}" is missing in template "${slug}"`],
            cause: err,
          });
        }
        throw err;
      }
    },

    async statFile(rel) {
      const path = await resolveSafePath(root, rel);
      const info = await stat(path);
      return { path, size: info.size, updatedAt: info.mtime };
    },

    async listTemplateFiles(slug) {
      assertSlug(slug);
      const dir = join(templatesDir, slug);
      let dirents;
      try {
        dirents = await readdir(dir, { withFileTypes: true });
      } catch (err) {
        if (isEnoent(err)) throw new AppError('NOT_FOUND', 'Không tìm thấy mẫu video.');
        throw err;
      }
      const files = await Promise.all(
        dirents
          .filter((d) => d.isFile() && !d.name.startsWith('.'))
          .map(async (d) => {
            const info = await stat(join(dir, d.name));
            return { path: d.name, size: info.size, updatedAt: info.mtime };
          }),
      );
      return files.sort((a, b) => a.path.localeCompare(b.path));
    },
  };

  return workspace;
}
