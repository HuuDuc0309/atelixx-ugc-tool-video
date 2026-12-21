// Deny-by-default tool gate for the agent (T-918). Wired as a SDK `PreToolUse` hook, which the
// SDK itself documents as the way to gate EVERY tool call (a `canUseTool` callback is skipped
// for anything already in `allowedTools`, and never called under `permissionMode: 'dontAsk'`).
//
// Rules:
//  - only the tool names in `allowedTools` run (everything else, incl. Bash/Write/Edit, is denied);
//  - `mcp__*` tools must come from our in-process server (`source: 'sdk'`) when the CLI says so;
//  - Read / Glob / Grep may only touch real paths inside: work_space, this run's scratch dir and
//    `<CLAUDE_CONFIG_DIR>/projects` (the CLI parks oversized tool results there);
//  - skills may not run shell commands embedded in their text (`PreSkillShellCommand`).
import path from 'node:path';
import type { HookCallback, HookJSONOutput } from '@anthropic-ai/claude-agent-sdk';
import { isInsideAny, realDirOrNull, resolveReal } from './fs-guard.js';

export type ToolDecision = { allow: true } | { allow: false; reason: string };

export type ToolPolicyConfig = {
  /** Exact tool names the run may call (built-ins + fully-qualified MCP names). */
  allowedTools: readonly string[];
  workSpaceDir: string;
  scratchDir?: string;
  claudeConfigDir?: string;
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
          return pathAllowed(input.file_path, 'file_path');
        }
        case 'Glob': {
          if (!input) return deny('invalid Glob input');
          if (input.path !== undefined) {
            const d = pathAllowed(input.path, 'path');
            if (!d.allow) return d;
          }
          return globAllowed(input.pattern, 'pattern');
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
          return ALLOW;
        }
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
