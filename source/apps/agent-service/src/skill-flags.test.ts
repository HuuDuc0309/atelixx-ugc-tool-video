import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { loadDisabledSkills } from './skill-flags.js';
import { createToolPolicy } from './tool-policy.js';

const root = mkdtempSync(path.join(os.tmpdir(), 't937-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const ws = path.join(root, 'ws');
const scratch = path.join(root, 'scratch');
const skills = path.join(ws, '.claude', 'skills');

function writeSkill(name: string, extra = ''): void {
  mkdirSync(path.join(skills, name, 'scripts'), { recursive: true });
  writeFileSync(path.join(skills, name, 'SKILL.md'), `---\nname: ${name}\n${extra}description: d\n---\nbody\n`);
  writeFileSync(path.join(skills, name, 'scripts', 'a.py'), '');
}
writeSkill('hidden-skill', 'disable-model-invocation: true\n');
writeSkill('open-skill');
mkdirSync(path.join(ws, 'templates', 't'), { recursive: true });
mkdirSync(scratch, { recursive: true });

const ALLOWED = ['Skill', 'Read', 'Glob', 'Grep', 'mcp__app__run_script'];
const policyFor = () =>
  createToolPolicy({ allowedTools: ALLOWED, workSpaceDir: ws, scratchDir: scratch, disabledSkills: loadDisabledSkills(ws) });
const allowed = (tool: string, input: unknown) => policyFor().decide(tool, input).allow;
const run = (script: string, args: string[] = []) => allowed('mcp__app__run_script', { script, args });
const hiddenFile = path.join(skills, 'hidden-skill', 'SKILL.md');

describe('loadDisabledSkills (T-937)', () => {
  it('lists only skills flagged in the frontmatter', () => {
    writeSkill('body-only');
    writeFileSync(path.join(skills, 'body-only', 'SKILL.md'), '---\nname: body-only\n---\ndisable-model-invocation: true\n');
    writeSkill('false-flag', 'disable-model-invocation: false\n');
    expect([...loadDisabledSkills(ws).names]).toEqual(['hidden-skill']);
  });

  it('accepts CRLF, a BOM, quotes and a trailing comment', () => {
    writeSkill('crlf');
    writeFileSync(path.join(skills, 'crlf', 'SKILL.md'), '\uFEFF---\r\nname: crlf\r\ndisable-model-invocation: "True" # A/B\r\n---\r\n');
    expect(loadDisabledSkills(ws).names.has('crlf')).toBe(true);
    rmSync(path.join(skills, 'crlf'), { recursive: true });
  });

  it('treats an unreadable SKILL.md as enabled and warns', () => {
    mkdirSync(path.join(skills, 'broken', 'SKILL.md'), { recursive: true });
    const warn = vi.fn();
    expect(loadDisabledSkills(ws, { warn } as never).names.has('broken')).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    rmSync(path.join(skills, 'broken'), { recursive: true });
  });

  it('a work_space without skills hides nothing', () => {
    expect(loadDisabledSkills(path.join(root, 'none')).hiddenDirs).toEqual([]);
  });
});

describe('tool gate for a disabled skill (T-937)', () => {
  it.each([
    hiddenFile,
    '.claude/skills/hidden-skill/SKILL.md',
    './.claude/skills/open-skill/../hidden-skill/SKILL.md',
    '.CLAUDE/Skills/HIDDEN-SKILL/skill.md',
    `  ${hiddenFile} `,
    '.versions/2026-01-01/.claude/skills/hidden-skill/SKILL.md',
  ])('denies Read %s', (file_path) => {
    expect(allowed('Read', { file_path })).toBe(false);
  });

  it('denies Read through a symlink (or junction) to it', () => {
    symlinkSync(path.join(skills, 'hidden-skill'), path.join(ws, 'templates', 'link'), 'junction');
    expect(allowed('Read', { file_path: 'templates/link/SKILL.md' })).toBe(false);
    rmSync(path.join(ws, 'templates', 'link'), { recursive: true });
  });

  it.each([
    ['Grep', { pattern: 'x' }],
    ['Grep', { pattern: 'x', path: ws }],
    ['Grep', { pattern: 'x', path: '.claude' }],
    ['Grep', { pattern: 'x', path: '.claude/skills', glob: '*.md' }],
    ['Grep', { pattern: 'x', path: hiddenFile }],
    ['Grep', { pattern: 'x', path: '.versions' }],
    ['Glob', { pattern: '**/*.md' }],
    ['Glob', { pattern: 'SKILL.md' }],
    ['Glob', { pattern: '*', path: '.claude/skills' }],
    ['Glob', { pattern: '.claude/skills/*/SKILL.md' }],
    ['Glob', { pattern: '.claude/skills/{open,hidden}-skill/*' }],
    ['Glob', { pattern: '.claude/skills/hidden-skill/**' }],
    ['Glob', { pattern: `${skills.split(path.sep).join('/')}/**/*.md` }],
  ])('denies %s %o', (tool, input) => {
    expect(allowed(tool, input)).toBe(false);
  });

  it('keeps enabled skills and templates reachable', () => {
    expect(allowed('Read', { file_path: '.claude/skills/open-skill/SKILL.md' })).toBe(true);
    expect(allowed('Grep', { pattern: 'x', path: '.claude/skills/open-skill' })).toBe(true);
    expect(allowed('Grep', { pattern: 'x', path: 'templates' })).toBe(true);
    expect(allowed('Glob', { pattern: '**/*.md', path: 'templates/t' })).toBe(true);
    expect(allowed('Glob', { pattern: '.claude/skills/open-skill/**' })).toBe(true);
    expect(allowed('Skill', { skill: 'open-skill' })).toBe(true);
  });

  it.each(['hidden-skill', '/hidden-skill', 'Hidden-Skill', 'project:hidden-skill'])('denies Skill %s', (skill) => {
    expect(allowed('Skill', { skill })).toBe(false);
  });

  it('refuses run_script running or reading a file of the disabled skill', () => {
    expect(run('hidden-skill/scripts/a.py')).toBe(false);
    expect(run('open-skill/scripts/a.py', [hiddenFile])).toBe(false);
    expect(run('open-skill/scripts/a.py', [`--in=${hiddenFile}`])).toBe(false);
    expect(run('open-skill/scripts/a.py', ['--date', '24/12', 'draft.md'])).toBe(true);
  });

  it('allows everything again once the flag is removed (read per run)', () => {
    writeSkill('hidden-skill');
    expect(allowed('Read', { file_path: hiddenFile })).toBe(true);
    expect(allowed('Grep', { pattern: 'x' })).toBe(true);
    expect(allowed('Skill', { skill: 'hidden-skill' })).toBe(true);
    writeSkill('hidden-skill', 'disable-model-invocation: true\n');
  });
});
