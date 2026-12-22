import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createPreToolUseHook, createToolPolicy, denySkillShellHook } from './tool-policy.js';

const root = mkdtempSync(path.join(os.tmpdir(), 't918-policy-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const ws = path.join(root, 'ws');
const scratch = path.join(root, 'scratch');
const claude = path.join(root, 'claude');
const outside = path.join(root, 'outside');
for (const dir of [path.join(ws, '.claude', 'skills', 'demo'), scratch, path.join(claude, 'projects', 'p'), outside]) {
  mkdirSync(dir, { recursive: true });
}
writeFileSync(path.join(ws, 'a.md'), 'a');
writeFileSync(path.join(outside, 'secret.txt'), 'S');
writeFileSync(path.join(claude, '.claude.json'), '{}');

let canSymlink = false;
try {
  symlinkSync(outside, path.join(ws, 'escape'), 'dir');
  symlinkSync(path.join(outside, 'secret.txt'), path.join(scratch, 'secret-link.md'), 'file');
  canSymlink = true;
} catch {
  canSymlink = false;
}

const ALLOWED = [
  'Skill',
  'Read',
  'Glob',
  'Grep',
  'mcp__app__get_project_context',
  'mcp__app__generate_video',
  'mcp__app__run_script',
  'mcp__app__write_scratch',
];
const policy = createToolPolicy({ allowedTools: ALLOWED, workSpaceDir: ws, scratchDir: scratch, claudeConfigDir: claude });
const allowed = (tool: string, input: unknown, src?: string) => policy.decide(tool, input, src).allow;

describe('tool names', () => {
  it('allows exactly the allowedTools list', () => {
    for (const name of ALLOWED) expect(allowed(name, name === 'Read' ? { file_path: 'a.md' } : name === 'Glob' ? { pattern: '*.md' } : name === 'Grep' ? { pattern: 'x' } : {}, name.startsWith('mcp__') ? 'sdk' : undefined)).toBe(true);
  });

  it.each(['Bash', 'Write', 'Edit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Task', 'Agent', 'ToolSearch', 'PowerShell', 'Monitor', 'mcp__evil__exec', 'mcp__app__other', 'bash', 'read', ''])(
    'denies %s',
    (name) => {
      expect(allowed(name, { command: 'id', file_path: path.join(scratch, 'x.md') }, 'sdk')).toBe(false);
    },
  );

  it('denies an mcp tool that is not served by the in-process server, when the CLI says so', () => {
    expect(allowed('mcp__app__run_script', {}, 'project')).toBe(false);
    expect(allowed('mcp__app__run_script', {}, 'plugin')).toBe(false);
    expect(allowed('mcp__app__run_script', {}, 'sdk')).toBe(true);
    expect(allowed('mcp__app__run_script', {}, undefined)).toBe(true);
  });

  it('does not allow script tools when they are not in the run allowlist', () => {
    const noScripts = createToolPolicy({ allowedTools: ['Skill', 'Read'], workSpaceDir: ws });
    expect(noScripts.decide('mcp__app__run_script', {}, 'sdk').allow).toBe(false);
    expect(noScripts.decide('Glob', { pattern: '*' }).allow).toBe(false);
  });
});

describe('Read', () => {
  it('allows work_space, scratch and the claude projects dir (absolute and relative)', () => {
    expect(allowed('Read', { file_path: path.join(ws, 'a.md') })).toBe(true);
    expect(allowed('Read', { file_path: 'a.md' })).toBe(true);
    expect(allowed('Read', { file_path: path.join(ws, 'not-yet-created.md') })).toBe(true);
    expect(allowed('Read', { file_path: path.join(scratch, 'out.md') })).toBe(true);
    expect(allowed('Read', { file_path: path.join(claude, 'projects', 'p', 'tool-results', 'x.txt') })).toBe(true);
  });

  it.each([
    ['/etc/passwd', '/etc/passwd'],
    ['/proc/self/environ', '/proc/self/environ'],
    ['traversal', '../outside/secret.txt'],
    ['deep traversal', 'a/../../outside/secret.txt'],
    ['tilde', '~/.ssh/id_rsa'],
    ['empty', ''],
  ])('denies %s', (_label, file_path) => {
    expect(allowed('Read', { file_path })).toBe(false);
  });

  it('denies absolute outside paths and the claude config root (only projects/ is readable)', () => {
    expect(allowed('Read', { file_path: path.join(outside, 'secret.txt') })).toBe(false);
    expect(allowed('Read', { file_path: path.join(claude, '.claude.json') })).toBe(false);
    expect(allowed('Read', { file_path: path.join(root, 'ws-evil', 'x') })).toBe(false); // shared prefix
  });

  it('denies a missing/odd input shape', () => {
    expect(allowed('Read', {})).toBe(false);
    expect(allowed('Read', { file_path: 5 })).toBe(false);
    expect(allowed('Read', null)).toBe(false);
    expect(allowed('Read', 'x')).toBe(false);
  });

  it('follows symlinks: a link that leaves the allowed dirs is denied', () => {
    if (!canSymlink) return;
    expect(allowed('Read', { file_path: path.join(ws, 'escape', 'secret.txt') })).toBe(false);
    expect(allowed('Read', { file_path: path.join(scratch, 'secret-link.md') })).toBe(false);
  });

  it('without a scratch dir, scratch is not readable', () => {
    const p = createToolPolicy({ allowedTools: ['Read'], workSpaceDir: ws });
    expect(p.decide('Read', { file_path: path.join(scratch, 'x.md') }).allow).toBe(false);
    expect(p.decide('Read', { file_path: path.join(ws, 'a.md') }).allow).toBe(true);
  });
});

describe('Glob / Grep', () => {
  it('allows default roots and patterns inside the allowed dirs', () => {
    expect(allowed('Glob', { pattern: '**/*.md' })).toBe(true);
    expect(allowed('Glob', { pattern: '*.md', path: path.join(ws, '.claude') })).toBe(true);
    expect(allowed('Glob', { pattern: `${scratch.split(path.sep).join('/')}/*.md` })).toBe(true);
    expect(allowed('Grep', { pattern: 'x' })).toBe(true);
    expect(allowed('Grep', { pattern: 'x', path: scratch, glob: '*.md' })).toBe(true);
  });

  it.each([
    ['glob traversal', { pattern: '../outside/*' }],
    ['glob traversal deep', { pattern: 'a/../../outside/*' }],
    ['glob backslash traversal', { pattern: '..\\outside\\*' }],
    ['glob absolute outside', { pattern: '/etc/*' }],
    ['glob absolute root', { pattern: '/**/*.json' }],
    ['glob path outside', { pattern: '*', path: '/etc' }],
    ['glob path traversal', { pattern: '*', path: '..' }],
    ['glob tilde', { pattern: '~/*' }],
    ['glob missing pattern', {}],
  ])('denies %s', (_label, input) => {
    expect(allowed('Glob', input)).toBe(false);
  });

  it.each([
    ['grep path outside', { pattern: 'x', path: '/proc/self' }],
    ['grep path traversal', { pattern: 'x', path: '../outside' }],
    ['grep glob traversal', { pattern: 'x', glob: '../../*' }],
    ['grep glob absolute', { pattern: 'x', glob: '/etc/*' }],
  ])('denies %s', (_label, input) => {
    expect(allowed('Grep', input)).toBe(false);
  });
});

describe('hooks', () => {
  const hook = createPreToolUseHook(policy);
  const ctx = { signal: new AbortController().signal };
  const input = (tool_name: string, tool_input: unknown, extra: object = {}) =>
    ({ hook_event_name: 'PreToolUse', tool_name, tool_input, tool_use_id: 't1', session_id: 's', transcript_path: '', cwd: ws, ...extra }) as never;

  it('returns an empty (no-opinion) result when the call is allowed', async () => {
    expect(await hook(input('Read', { file_path: 'a.md' }), 't1', ctx)).toEqual({});
  });

  it('returns a deny decision with a reason for Bash / Write / out-of-bounds reads, and reports it', async () => {
    const denied: string[] = [];
    const h = createPreToolUseHook(policy, (tool) => denied.push(tool));
    for (const [tool, toolInput] of [
      ['Bash', { command: 'python3 -I /workspace/.claude/skills/x/scripts/y.py' }],
      ['Write', { file_path: path.join(scratch, 'x.md'), content: 'x' }],
      ['Read', { file_path: '/etc/passwd' }],
    ] as const) {
      const out = await h(input(tool, toolInput), 't1', ctx);
      expect(out).toMatchObject({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny' } });
      expect(JSON.stringify(out)).toContain('permissionDecisionReason');
    }
    expect(denied).toEqual(['Bash', 'Write', 'Read']);
  });

  it('passes the MCP server source through to the policy', async () => {
    const out = await hook(input('mcp__app__run_script', {}, { mcp_server: { name: 'app', source: 'project' } }), 't1', ctx);
    expect(out).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } });
    expect(await hook(input('mcp__app__run_script', {}, { mcp_server: { name: 'app', source: 'sdk' } }), 't1', ctx)).toEqual({});
  });

  it('ignores other hook events', async () => {
    expect(await hook({ hook_event_name: 'Stop' } as never, undefined, ctx)).toEqual({});
  });

  it('denySkillShellHook refuses shell snippets embedded in skills', async () => {
    const out = await denySkillShellHook({ hook_event_name: 'PreSkillShellCommand', tool_name: 'Bash', tool_input: { command: 'id' } } as never, undefined, ctx);
    expect(out).toMatchObject({ hookSpecificOutput: { hookEventName: 'PreSkillShellCommand', permissionDecision: 'deny' } });
  });
});

describe('generate_voice in the tool policy (T-927)', () => {
  it('is denied by default (old templates) and allowed once the run lists it, only from our in-process server', () => {
    expect(policy.decide('mcp__app__generate_voice', { segments: [{ text: 'x' }] }, 'sdk').allow).toBe(false);
    const withVoice = createToolPolicy({
      allowedTools: [...ALLOWED, 'mcp__app__generate_voice'],
      workSpaceDir: ws,
      scratchDir: scratch,
    });
    expect(withVoice.decide('mcp__app__generate_voice', { segments: [{ text: 'x' }] }, 'sdk').allow).toBe(true);
    expect(withVoice.decide('mcp__app__generate_voice', { segments: [{ text: 'x' }] }, 'user-mcp').allow).toBe(false);
  });
});
