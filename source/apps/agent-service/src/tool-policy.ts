// Deny-by-default tool gate for the agent (T-918). Wired as a SDK `PreToolUse` hook, which the
// SDK itself documents as the way to gate EVERY tool call (a `canUseTool` callback is skipped
// for anything already in `allowedTools`, and never called under `permissionMode: 'dontAsk'`).
//
// Rules:
//  - only the tool names in `allowedTools` run (everything else, incl. Bash/Write/Edit, is denied);
//  - `mcp__*` tools must come from our in-process server (`source: 'sdk'`) when the CLI says so;
//  - Read / Glob / Grep may only touch real paths inside: work_space, this run's scratch dir and
//    `<CLAUDE_CONFIG_DIR>/projects` (the CLI parks oversized tool results there);
//  - skills may not run shell commands embedded in their text (`PreSkillShellCommand`);
//  - disabled skills (T-937, skill-flags.ts) cannot be invoked, read, searched or have scripts run.
import path from 'node:path';
import { MCP_SERVER_NAME, TOOL_RUN_SCRIPT } from '@ugc/core';
import type { HookCallback, HookJSONOutput } from '@anthropic-ai/claude-agent-sdk';
import { isInside, isInsideAny, realDirOrNull, resolveReal } from './fs-guard.js';
import type { DisabledSkills } from './skill-flags.js';

export type ToolDecision = { allow: true } | { allow: false; reason: string };

export type ToolPolicyConfig = {
  /** Exact tool names the run may call (built-ins + fully-qualified MCP names). */
  allowedTools: readonly string[];
  workSpaceDir: string;
  scratchDir?: string;
  claudeConfigDir?: string;
  disabledSkills?: DisabledSkills;
};

export type ToolPolicy = {
  decide(toolName: string, toolInput: unknown, mcpSource?: string): ToolDecision;
};

const deny = (reason: string): ToolDecision => ({ allow: false, reason });
const ALLOW: ToolDecision = { allow: true };
const GLOB_CHARS = /[*?[\]{}()!]/;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** `..` as a path segment (either separator style). */
function hasParentSegment(value: string): boolean {
  return value.split(/[\\/]/).some((segment) => segment === '..');
}

function isAbsoluteLike(value: string): boolean {
  return path.isAbsolute(value) || /^[A-Za-z]:/.test(value) || value.startsWith('~');
}

export function createToolPolicy(config: ToolPolicyConfig): ToolPolicy {
  const allowed = new Set(config.allowedTools);
  const cwd = config.workSpaceDir;
  const hiddenDirs = config.disabledSkills?.hiddenDirs ?? [];
  const disabledNames = config.disabledSkills?.names ?? new Set<string>();

  /**
   * Whether `value` points into a hidden directory or, for a search root, contains one. Case is
   * ignored (Windows and its bind mounts) and so is surrounding whitespace (the CLI trims paths).
   */
  const touchesHidden = (value: string, base: string, searchRoot: boolean): boolean => {
    if (hiddenDirs.length === 0) return false;
    return [value, value.trim()].some((candidate) => {
      let real: string;
      try {
        real = resolveReal(path.isAbsolute(candidate) ? candidate : path.join(base, candidate));
      } catch {
        return true;
      }
      const target = real.toLowerCase();
      return hiddenDirs.some((dir) => {
        const hidden = dir.toLowerCase();
        return isInside(target, hidden) || (searchRoot && isInside(hidden, target));
      });
    });
  };

  /** Re-evaluated per call: scratch/claude dirs can appear after the policy is built. */
  const readRoots = (): string[] => {
    const roots: string[] = [];
    for (const dir of [config.workSpaceDir, config.scratchDir]) {
      const real = realDirOrNull(dir);
      if (real) roots.push(real);
    }
    if (config.claudeConfigDir) {
      const real = realDirOrNull(path.join(config.claudeConfigDir, 'projects'));
      if (real) roots.push(real);
    }
    return roots;
  };

  const pathAllowed = (value: unknown, label: string): ToolDecision => {
    if (typeof value !== 'string' || value.length === 0) return deny(`${label} must be a non-empty string`);
    if (value.startsWith('~')) return deny(`${label}: "~" paths are not allowed`);
    let real: string;
    try {
      real = resolveReal(path.isAbsolute(value) ? value : path.join(cwd, value));
    } catch {
      return deny(`${label} cannot be resolved safely`);
    }
    return isInsideAny(real, readRoots())
      ? ALLOW
      : deny(`${label} is outside the allowed directories (work_space and the run scratch dir)`);
  };

  /** A glob: no `..`; an absolute one must have its static prefix inside the allowed roots. */
  const globAllowed = (pattern: unknown, label: string): ToolDecision => {
    if (typeof pattern !== 'string' || pattern.length === 0) return deny(`${label} must be a non-empty string`);
    if (hasParentSegment(pattern)) return deny(`${label} must not contain ".."`);
    if (!isAbsoluteLike(pattern)) return ALLOW;
    const segments = pattern.split(/[\\/]/);
    const prefix: string[] = [];
    for (const segment of segments) {
      if (GLOB_CHARS.test(segment)) break;
      prefix.push(segment);
    }
    return pathAllowed(prefix.join('/') || '/', label);
  };

  /** The deepest directory a Glob can be shown to stay in (a pattern without "/" matches at any depth). */
  const globRoot = (pattern: string, dir: string): string => {
    const absolute = isAbsoluteLike(pattern);
    // On POSIX a backslash is an escape inside a glob, so such a segment is not a literal name.
    let segments = pattern.split(path.sep === '\\' ? /[\\/]/ : '/');
    if (!absolute) segments = segments.filter(Boolean);
    const prefix: string[] = [];
    for (const segment of segments.slice(0, -1)) {
      if (GLOB_CHARS.test(segment) || segment.includes('\\')) break;
      prefix.push(segment);
    }
    if (!absolute) return path.join(dir, ...prefix);
    const root = prefix.join('/');
    return root === '' || /^[A-Za-z]:$/.test(root) ? `${root}/` : root;
  };

  const searchAllowed = (root: string): ToolDecision =>
    touchesHidden(root, cwd, true)
      ? deny('search is too broad here; pass "path" for one folder, e.g. .claude/skills/<skill> or templates/<slug>')
      : ALLOW;

  const skillAllowed = (skill: unknown): ToolDecision => {
    if (disabledNames.size === 0) return ALLOW;
    if (typeof skill !== 'string') return deny('invalid Skill input');
    const name = skill.trim().replace(/^\/+/, '').toLowerCase();
    return disabledNames.has(name) || disabledNames.has(name.slice(name.lastIndexOf(':') + 1))
      ? deny(`skill "${skill}" is not available`)
      : ALLOW;
  };

  /** run_script must not execute, or be handed, a file of a disabled skill. */
  const scriptAllowed = (input: Record<string, unknown> | null): ToolDecision => {
    const refused = deny('script or argument is not available');
    const script = input?.script;
    if (typeof script === 'string' && touchesHidden(script, path.join(cwd, '.claude', 'skills'), false)) return refused;
    for (const arg of Array.isArray(input?.args) ? input.args : []) {
      if (typeof arg !== 'string') continue;
      const value = arg.startsWith('-') ? arg.slice(arg.indexOf('=') + 1) : arg;
      if (/[\\/]/.test(value) && touchesHidden(value, config.scratchDir ?? cwd, false)) return refused;
    }
    return ALLOW;
  };

  return {
    decide(toolName, toolInput, mcpSource) {
      if (!allowed.has(toolName)) return deny(`tool "${toolName}" is not available`);
      if (toolName.startsWith('mcp__') && mcpSource !== undefined && mcpSource !== 'sdk') {
        return deny('MCP tool does not come from the in-process app server');
      }
      const input = asRecord(toolInput);
      switch (toolName) {
        case 'Read': {
          if (!input) return deny('invalid Read input');
          const d = pathAllowed(input.file_path, 'file_path');
          if (d.allow && touchesHidden(input.file_path as string, cwd, false)) return deny('file_path is not available');
          return d;
        }
        case 'Glob': {
          if (!input) return deny('invalid Glob input');
          if (input.path !== undefined) {
            const d = pathAllowed(input.path, 'path');
            if (!d.allow) return d;
          }
          const d = globAllowed(input.pattern, 'pattern');
          if (!d.allow) return d;
          const dir = typeof input.path === 'string' ? input.path.trim() : cwd;
          return searchAllowed(globRoot(input.pattern as string, path.resolve(cwd, dir)));
        }
        case 'Grep': {
          if (!input) return deny('invalid Grep input');
          if (input.path !== undefined) {
            const d = pathAllowed(input.path, 'path');
            if (!d.allow) return d;
          }
          if (input.glob !== undefined) {
            const d = globAllowed(input.glob, 'glob');
            if (!d.allow) return d;
          }
          return searchAllowed(typeof input.path === 'string' ? input.path : cwd);
        }
        case 'Skill':
          return skillAllowed(input?.skill);
        case `mcp__${MCP_SERVER_NAME}__${TOOL_RUN_SCRIPT}`:
          return scriptAllowed(input);
        default:
          return ALLOW;
      }
    },
  };
}

const denyOutput = (reason: string): HookJSONOutput => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: reason,
  },
});

/** PreToolUse hook running the policy. Throwing is safe too: it is registered with `onFailure: 'block'`. */
export function createPreToolUseHook(policy: ToolPolicy, onDeny?: (tool: string, reason: string) => void): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const decision = policy.decide(input.tool_name, input.tool_input, input.mcp_server?.source);
    if (decision.allow) return {};
    onDeny?.(input.tool_name, decision.reason);
    return denyOutput(decision.reason);
  };
}

/** Skills must never run embedded shell snippets (`!command` in SKILL.md): always deny. */
export const denySkillShellHook: HookCallback = async (input) => {
  if (input.hook_event_name !== 'PreSkillShellCommand') return {};
  return {
    hookSpecificOutput: {
      hookEventName: 'PreSkillShellCommand',
      permissionDecision: 'deny',
      permissionDecisionReason: 'shell commands inside skills are disabled',
    },
  };
};
