// Draft model for /admin/agent (config/agent.json, contracts/01-template.md AgentConfigSchema,
// contracts/05 PUT /api/admin/files). Pure (no React) so the form and tests share the rules.
import { AgentConfigSchema, AGENT_MAX_TURNS, type AgentConfig } from '@ugc/core';

export const AGENT_CONFIG_PATH = 'config/agent.json';

export const MAX_EXTRA_SYSTEM_PROMPT = 4000;

export type AgentConfigDraft = {
  defaultModel: string;
  maxTurns: string;
  extraSystemPrompt: string;
};

export type AgentConfigIssues = Partial<Record<keyof AgentConfigDraft, string>>;

export function emptyAgentDraft(): AgentConfigDraft {
  return { defaultModel: '', maxTurns: String(AGENT_MAX_TURNS), extraSystemPrompt: '' };
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/**
 * `config/agent.json` text → draft. Invalid JSON or missing fields fall back to defaults; the
 * `error` tells the editor the file needs fixing before it can be saved from here.
 */
export function parseAgentConfig(text: string): { draft: AgentConfigDraft; error: string | null } {
  // An empty file = no config yet: the admin fills it in and saves.
  if (text.trim() === '') return { draft: emptyAgentDraft(), error: null };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { draft: emptyAgentDraft(), error: 'File config/agent.json không phải JSON hợp lệ.' };
  }
  const r = record(raw);
  const draft: AgentConfigDraft = {
    defaultModel: typeof r.defaultModel === 'string' ? r.defaultModel : '',
    maxTurns:
      typeof r.maxTurns === 'number' || typeof r.maxTurns === 'string'
        ? String(r.maxTurns)
        : String(AGENT_MAX_TURNS),
    extraSystemPrompt: typeof r.extraSystemPrompt === 'string' ? r.extraSystemPrompt : '',
  };
  const parsed = AgentConfigSchema.safeParse(raw);
  return {
    draft,
    error: parsed.success ? null : 'File config/agent.json chưa đúng cấu trúc. Sửa ở trang File agent.',
  };
}

/** Draft → the JSON written to config/agent.json (stable key order). */
export function agentConfigJson(draft: AgentConfigDraft): string {
  const config: AgentConfig = {
    defaultModel: draft.defaultModel.trim(),
    maxTurns: Number(draft.maxTurns),
    extraSystemPrompt: draft.extraSystemPrompt,
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

/** Field errors (Vietnamese); empty = the api will accept it. */
export function validateAgentDraft(
  draft: AgentConfigDraft,
  llmModelIds: readonly string[],
): AgentConfigIssues {
  const issues: AgentConfigIssues = {};
  const model = draft.defaultModel.trim();
  if (!model) issues.defaultModel = 'Chọn model mặc định.';
  else if (llmModelIds.length > 0 && !llmModelIds.includes(model)) {
    issues.defaultModel = 'Model này không có trên 9router.';
  }
  const turns = Number(draft.maxTurns);
  if (!Number.isInteger(turns) || turns < 1 || turns > 50) {
    issues.maxTurns = 'Số lượt từ 1 đến 50.';
  }
  if (draft.extraSystemPrompt.length > MAX_EXTRA_SYSTEM_PROMPT) {
    issues.extraSystemPrompt = `Tối đa ${MAX_EXTRA_SYSTEM_PROMPT} ký tự.`;
  }
  return issues;
}

/** 9router dashboard (contracts/11: llm-router exposes 20128 on the host). */
export const ROUTER_DASHBOARD_URL = 'http://localhost:20128/dashboard';
