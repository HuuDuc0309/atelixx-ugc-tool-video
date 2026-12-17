/**
 * Validate work_space/ (contracts/01-template.md) — run with `pnpm exec tsx scripts/validate-workspace.ts`.
 *
 * Checks:
 *  - config/agent.json against AgentConfigSchema;
 *  - every templates/<slug>/template.json against TemplateSchema;
 *  - video provider/model + duration/aspect against the model limits (contract 10) and
 *    imageSlots against the model's reference-image count;
 *  - instructionsFile / cover / skills / rules exist inside work_space;
 *  - folder name == slug, allowed extensions;
 *  - every skill SKILL.md has YAML frontmatter with `name` (== folder) and `description`,
 *    so Claude Agent SDK `settingSources: ['project']` can load it.
 *
 * Exit code 1 on any error. agent-service must NOT import @ugc/providers (contract 12), so the
 * M1 model list is hardcoded here from contracts/10-video-provider.md. Update it when an
 * adapter's `models()` changes (T-031 / T-032).
 */
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AgentConfigSchema,
  TemplateSchema,
  WORKSPACE_ALLOWED_EXTENSIONS,
  checkVideoParams,
  validateTemplateAgainstModels,
  type Template,
  type VideoModelInfo,
} from '@ugc/core';

/** contracts/10-video-provider.md — mirrors the adapters' `models()`. */
const VIDEO_MODELS: VideoModelInfo[] = [
  {
    provider: 'gemini',
    model: 'gemini-omni-1.1-flash-preview',
    label: 'Gemini Omni 1.1 Flash',
    durations: { min: 3, max: 10 },
    aspectRatios: ['9:16', '16:9'],
    minRefImages: 1,
    maxRefImages: 6,
  },
  {
    provider: 'higgsfield',
    model: 'alibaba/wan-3.0/reference-to-video',
    label: 'Higgsfield Wan 3.0',
    durations: { min: 2, max: 30 },
    aspectRatios: ['9:16', '16:9'],
    minRefImages: 1,
    maxRefImages: 6,
  },
];

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(SCRIPT_DIR, '..', 'work_space');
const TEMPLATES_DIR = path.join(WORKSPACE, 'templates');
const SKILLS_DIR = path.join(WORKSPACE, '.claude', 'skills');
const RULES_DIR = path.join(WORKSPACE, 'rules');
const AGENT_CONFIG = path.join(WORKSPACE, 'config', 'agent.json');

const errors: string[] = [];
const warnings: string[] = [];
const checked: string[] = [];

function error(where: string, message: string): void {
  errors.push(`${where}: ${message}`);
}

function warn(where: string, message: string): void {
  warnings.push(`${where}: ${message}`);
}

async function readJson(file: string): Promise<unknown> {
  const raw = await readFile(file, 'utf8');
  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    throw new Error(`invalid JSON (${(err as Error).message})`);
  }
}

function isInsideWorkspace(relPath: string): boolean {
  if (!relPath || path.isAbsolute(relPath) || relPath.includes('..')) return false;
  return path.resolve(WORKSPACE, relPath).startsWith(WORKSPACE + path.sep);
}

function hasAllowedExtension(file: string): boolean {
  return WORKSPACE_ALLOWED_EXTENSIONS.includes(
    path.extname(file).toLowerCase() as (typeof WORKSPACE_ALLOWED_EXTENSIONS)[number],
  );
}

/** Minimal YAML frontmatter reader for SKILL.md: only top-level `name` / `description`. */
function readFrontmatter(md: string): Record<string, string> | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
  if (!match?.[1]) return null;
  const out: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv?.[1] && kv[2] !== undefined) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '').trim();
  }
  return out;
}

async function validateAgentConfig(): Promise<void> {
  const where = 'config/agent.json';
  if (!existsSync(AGENT_CONFIG)) {
    error(where, 'missing');
    return;
  }
  let json: unknown;
  try {
    json = await readJson(AGENT_CONFIG);
  } catch (err) {
    error(where, (err as Error).message);
    return;
  }
  const parsed = AgentConfigSchema.safeParse(json);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      error(where, `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    }
    return;
  }
  if (parsed.data.maxTurns > 20) warn(where, `maxTurns ${parsed.data.maxTurns} > 20 slows every run`);
  if (!parsed.data.defaultModel) error(where, 'defaultModel is empty');
  checked.push(`${where} (defaultModel="${parsed.data.defaultModel}", maxTurns=${parsed.data.maxTurns})`);
}

async function validateSkill(name: string): Promise<void> {
  const where = `.claude/skills/${name}/SKILL.md`;
  const file = path.join(SKILLS_DIR, name, 'SKILL.md');
  if (!existsSync(file)) {
    error(where, 'missing (skill folder needs SKILL.md)');
    return;
  }
  const md = await readFile(file, 'utf8');
  const fm = readFrontmatter(md);
  if (!fm) {
    error(where, 'no YAML frontmatter (`---` block) — the SDK will not load it');
    return;
  }
  if (!fm.name) error(where, 'frontmatter is missing `name`');
  else if (fm.name !== name) error(where, `frontmatter name "${fm.name}" != folder "${name}"`);
  if (!fm.description) error(where, 'frontmatter is missing `description`');
  else if (fm.description.length > 1024) error(where, 'description longer than 1024 chars');
  else if (fm.description.length < 40) warn(where, 'description is short; the model uses it to decide when to load the skill');
  if (!fm.description?.includes('TODO') && md.length < 1500) warn(where, 'SKILL.md is thin');
}

async function validateTemplateFolder(folder: string): Promise<Template | null> {
  const dir = path.join(TEMPLATES_DIR, folder);
  const where = `templates/${folder}`;
  const templateFile = path.join(dir, 'template.json');
  if (!existsSync(templateFile)) {
    error(where, 'missing template.json');
    return null;
  }

  let json: unknown;
  try {
    json = await readJson(templateFile);
  } catch (err) {
    error(`${where}/template.json`, (err as Error).message);
    return null;
  }

  const parsed = TemplateSchema.safeParse(json);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      error(`${where}/template.json`, `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    }
    return null;
  }
  const template = parsed.data;

  if (template.slug !== folder) error(where, `slug "${template.slug}" != folder "${folder}"`);

  // Video model limits (contract 10).
  for (const problem of validateTemplateAgainstModels(template, VIDEO_MODELS)) {
    error(`${where}/template.json`, problem);
  }
  const model = VIDEO_MODELS.find(
    (m) => m.provider === template.video.provider && m.model === template.video.model,
  );
  if (model) {
    const minImages = template.inputSchema.imageSlots.reduce((sum, s) => sum + s.min, 0);
    const maxImages = template.inputSchema.imageSlots.reduce((sum, s) => sum + s.max, 0);
    if (minImages < model.minRefImages) {
      error(
        `${where}/template.json`,
        `imageSlots require at least ${minImages} image(s) but ${model.provider}/${model.model} needs >= ${model.minRefImages}`,
      );
    }
    if (maxImages > model.maxRefImages) {
      error(
        `${where}/template.json`,
        `imageSlots allow up to ${maxImages} images but ${model.provider}/${model.model} accepts <= ${model.maxRefImages}`,
      );
    }
    const problems = checkVideoParams(model, {
      durationSec: template.video.params.durationSec,
      aspectRatio: template.video.params.aspectRatio,
      refImageCount: Math.min(Math.max(minImages, model.minRefImages), maxImages),
    });
    for (const problem of problems) error(`${where}/template.json`, problem);
  }

  // instructionsFile
  if (!isInsideWorkspace(path.join('templates', folder, template.instructionsFile))) {
    error(`${where}/template.json`, `instructionsFile "${template.instructionsFile}" escapes the template folder`);
  } else {
    const file = path.join(dir, template.instructionsFile);
    if (!existsSync(file)) error(where, `instructionsFile "${template.instructionsFile}" not found`);
    else {
      const md = await readFile(file, 'utf8');
      if (md.trim().length < 400) warn(where, 'instructions.md is very short');
    }
  }

  // cover
  if (template.cover) {
    if (!isInsideWorkspace(path.join('templates', folder, template.cover))) {
      error(`${where}/template.json`, `cover "${template.cover}" escapes the template folder`);
    } else if (!hasAllowedExtension(template.cover)) {
      error(`${where}/template.json`, `cover "${template.cover}" has an extension not allowed by contract 01`);
    } else if (!existsSync(path.join(dir, template.cover))) {
      error(where, `cover "${template.cover}" not found`);
    }
  }

  // skills + rules
  for (const skill of template.skills) {
    if (!existsSync(path.join(SKILLS_DIR, skill, 'SKILL.md'))) {
      error(`${where}/template.json`, `skill "${skill}" not found in .claude/skills/`);
    }
  }
  for (const rule of template.rules) {
    if (!isInsideWorkspace(path.join('rules', rule))) {
      error(`${where}/template.json`, `rule "${rule}" escapes rules/`);
    } else if (!existsSync(path.join(RULES_DIR, rule))) {
      error(`${where}/template.json`, `rule "${rule}" not found in rules/`);
    }
  }

  checked.push(
    `${where} (${template.video.provider}/${template.video.model}, ${template.video.params.durationSec}s, ` +
      `${template.video.params.aspectRatio}, ${template.inputSchema.imageSlots.length} image slots)`,
  );
  return template;
}

async function main(): Promise<void> {
  if (!existsSync(WORKSPACE)) {
    error('work_space', `not found at ${WORKSPACE}`);
    return report();
  }
  if (!existsSync(TEMPLATES_DIR)) {
    error('work_space/templates', 'missing');
    return report();
  }

  await validateAgentConfig();

  const folders = (await readdir(TEMPLATES_DIR, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  if (folders.length === 0) error('work_space/templates', 'no template folders');

  const usedSkills = new Set<string>();
  for (const folder of folders) {
    const template = await validateTemplateFolder(folder);
    template?.skills.forEach((s) => usedSkills.add(s));
  }

  // Every skill must be loadable even if no template lists it yet.
  const skillFolders = existsSync(SKILLS_DIR)
    ? (await readdir(SKILLS_DIR, { withFileTypes: true }))
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
    : [];
  for (const skill of skillFolders) await validateSkill(skill);
  for (const skill of usedSkills) {
    if (!skillFolders.includes(skill)) error('templates', `skill "${skill}" used but missing`);
  }

  const rules = existsSync(RULES_DIR)
    ? (await readdir(RULES_DIR, { withFileTypes: true }))
        .filter((d) => d.isFile() && d.name.endsWith('.md'))
        .map((d) => d.name)
    : [];
  if (rules.length === 0) warn('work_space/rules', 'no rule files');

  report();
}

function report(): never {
  for (const line of checked) console.log(`ok   ${line}`);
  for (const line of warnings) console.warn(`warn ${line}`);
  for (const line of errors) console.error(`FAIL ${line}`);
  console.log(
    `\n${checked.length} ok · ${warnings.length} warning(s) · ${errors.length} error(s) — ` +
      (errors.length === 0 ? 'work_space is valid' : 'work_space is INVALID'),
  );
  process.exit(errors.length === 0 ? 0 : 1);
}

void main().catch((err: unknown) => {
  console.error(`FAIL validate-workspace crashed: ${(err as Error).stack ?? String(err)}`);
  process.exit(1);
});
