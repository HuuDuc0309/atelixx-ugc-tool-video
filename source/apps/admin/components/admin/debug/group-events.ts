// Pure grouping of the admin debug timeline into console blocks (T-913, contracts/09).
// No React: the console renders these blocks, tests feed raw events. Reusable by the chat
// screen (T-912), which produces the same event kinds.
import {
  DebugSessionInfoSchema,
  DebugUsageInfoSchema,
  type DebugEventDto,
  type DebugSessionInfo,
  type DebugUsageInfo,
} from '@ugc/core';

export type ConsoleEvent = DebugEventDto;

export type ToolResultPart = {
  seq: number;
  output: string | null;
  isError: boolean;
  at: string;
};

export type ConsoleBlock =
  | { type: 'prompt'; id: string; seq: number; at: string; role: 'system' | 'user'; text: string }
  | { type: 'assistant'; id: string; seq: number; at: string; text: string }
  | { type: 'thinking'; id: string; seq: number; at: string; text: string }
  | {
      type: 'tool';
      id: string;
      seq: number;
      at: string;
      name: string;
      toolUseId: string | null;
      /** Raw JSON string of the arguments (null for a result that never saw its call). */
      input: string | null;
      /** Null while the tool is still running. */
      result: ToolResultPart | null;
    }
  | { type: 'step'; id: string; seq: number; at: string; name: string; data: unknown; raw: string | null }
  | { type: 'error'; id: string; seq: number; at: string; name: string; text: string };

export type ConsoleModel = {
  blocks: ConsoleBlock[];
  /** SDK init (first `session` event), null until the agent starts. */
  session: DebugSessionInfo | null;
  /** SDK result (last `usage` event). */
  usage: DebugUsageInfo | null;
  /** The run reported `run_finished`. */
  finished: { status: string; at: string } | null;
  /** The log was cut by the per-run budget (`debug_truncated` step). */
  truncated: boolean;
};

/** Steps that only repeat what the typed events already show. */
const HIDDEN_STEPS = new Set(['query', 'result']);

export function parseJson(value: string | null): unknown {
  if (value === null || value === '') return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Turn a flat, seq-ordered event list into console blocks:
 * - `tool_call` + `tool_result` collapse into one `tool` block (paired by `toolUseId`; legacy
 *   rows without an id pair FIFO by tool name);
 * - consecutive `assistant` texts merge into one block;
 * - `file` events (a duplicate of the Read/Skill call) are dropped;
 * - `session` / `usage` / `run_finished` feed the header and footer instead of the stream.
 */
export function groupEvents(events: readonly ConsoleEvent[]): ConsoleModel {
  const blocks: ConsoleBlock[] = [];
  let session: DebugSessionInfo | null = null;
  let usage: DebugUsageInfo | null = null;
  let finished: ConsoleModel['finished'] = null;
  let truncated = false;

  const byToolUseId = new Map<string, Extract<ConsoleBlock, { type: 'tool' }>>();
  const pendingByName = new Map<string, Extract<ConsoleBlock, { type: 'tool' }>[]>();

  for (const event of events) {
    const at = event.createdAt;
    switch (event.kind) {
      case 'session': {
        if (session) break;
        const parsed = DebugSessionInfoSchema.safeParse(parseJson(event.output) ?? {});
        session = parsed.success ? parsed.data : null;
        break;
      }
      case 'usage': {
        const parsed = DebugUsageInfoSchema.safeParse(parseJson(event.output) ?? {});
        if (parsed.success) usage = parsed.data;
        break;
      }
      case 'prompt': {
        blocks.push({
          type: 'prompt',
          id: event.id,
          seq: event.seq,
          at,
          role: event.name === 'system' ? 'system' : 'user',
          text: event.input ?? event.output ?? '',
        });
        break;
      }
      case 'assistant': {
        const text = event.output ?? '';
        const last = blocks[blocks.length - 1];
        if (last && last.type === 'assistant') {
          last.text = `${last.text}\n\n${text}`;
        } else {
          blocks.push({ type: 'assistant', id: event.id, seq: event.seq, at, text });
        }
        break;
      }
      case 'thinking': {
        blocks.push({ type: 'thinking', id: event.id, seq: event.seq, at, text: event.output ?? '' });
        break;
      }
      case 'tool_call': {
        const block: Extract<ConsoleBlock, { type: 'tool' }> = {
          type: 'tool',
          id: event.id,
          seq: event.seq,
          at,
          name: event.name ?? 'tool',
          toolUseId: event.toolUseId,
          input: event.input,
          result: null,
        };
        blocks.push(block);
        if (event.toolUseId) byToolUseId.set(event.toolUseId, block);
        else {
          const list = pendingByName.get(block.name) ?? [];
          list.push(block);
          pendingByName.set(block.name, list);
        }
        break;
      }
      case 'tool_result': {
        const result: ToolResultPart = {
          seq: event.seq,
          output: event.output,
          isError: event.isError,
          at,
        };
        const paired =
          (event.toolUseId ? byToolUseId.get(event.toolUseId) : undefined) ??
          pendingByName.get(event.name ?? '')?.shift();
        if (paired && paired.result === null) {
          paired.result = result;
        } else {
          // A result whose call was never seen (log cut / replay gap): keep it visible.
          blocks.push({
            type: 'tool',
            id: event.id,
            seq: event.seq,
            at,
            name: event.name ?? 'tool',
            toolUseId: event.toolUseId,
            input: null,
            result,
          });
        }
        break;
      }
      case 'file':
        break;
      case 'error': {
        blocks.push({
          type: 'error',
          id: event.id,
          seq: event.seq,
          at,
          name: event.name ?? 'error',
          text: event.output ?? event.input ?? '',
        });
        break;
      }
      case 'step': {
        const name = event.name ?? 'step';
        if (HIDDEN_STEPS.has(name)) break;
        if (name === 'debug_truncated') truncated = true;
        const data = parseJson(event.output);
        if (name === 'run_finished') {
          finished = { status: String(asRecord(data).status ?? ''), at };
        }
        blocks.push({ type: 'step', id: event.id, seq: event.seq, at, name, data, raw: event.output });
        break;
      }
    }
  }

  return { blocks, session, usage, finished, truncated };
}

/**
 * T-920: has the run reached its LAST debug step? `run_finished` is written by whoever closes the run —
 * agent-service when no video job was accepted, otherwise the api's media worker (or the watchdog)
 * after the video is final. The agent's own end-of-session step is `agent_finished`, which only means
 * "waiting for the video", so the console must keep its stream open past it.
 */
export function hasRunFinished(events: readonly Pick<ConsoleEvent, 'kind' | 'name'>[]): boolean {
  return events.some((event) => event.kind === 'step' && event.name === 'run_finished');
}

/** Filters of the console toolbar. */
export type ConsoleFilters = { thinking: boolean; toolResults: boolean; steps: boolean };

export const DEFAULT_FILTERS: ConsoleFilters = { thinking: true, toolResults: true, steps: true };

export function applyFilters(blocks: readonly ConsoleBlock[], filters: ConsoleFilters): ConsoleBlock[] {
  return blocks.filter((block) => {
    if (block.type === 'thinking') return filters.thinking;
    if (block.type === 'step') return filters.steps;
    return true;
  });
}

/** Seconds from the first event, for the `+12.3s` gutter. */
export function offsetSeconds(at: string, first: string | null): number | null {
  if (!first) return null;
  const diff = (new Date(at).getTime() - new Date(first).getTime()) / 1000;
  return Number.isFinite(diff) ? Math.max(0, diff) : null;
}

/** Pretty text for a JSON-ish string (falls back to the raw text). */
export function prettyText(value: string | null): string {
  if (value === null) return '';
  const parsed = parseJson(value);
  if (typeof parsed === 'string') return parsed;
  try {
    return JSON.stringify(parsed, null, 2);
  } catch {
    return value;
  }
}

/** Plain-text transcript of the whole log (the "copy text" button). */
export function transcriptText(events: readonly ConsoleEvent[], filters: ConsoleFilters = DEFAULT_FILTERS): string {
  const model = groupEvents(events);
  const first = events[0]?.createdAt ?? null;
  const lines: string[] = [];
  if (model.session) {
    const s = model.session;
    lines.push(
      `# session model=${s.model ?? '?'} cwd=${s.cwd ?? '?'} permission=${s.permissionMode ?? '?'} stub=${s.stub}`,
      `# tools: ${s.tools.join(', ')}`,
      `# skills: ${s.skills.join(', ')}`,
      `# mcp: ${s.mcpServers.map((m) => `${m.name}(${m.status})`).join(', ')}`,
      '',
    );
  }
  for (const block of applyFilters(model.blocks, filters)) {
    const t = offsetSeconds(block.at, first);
    const stamp = t === null ? '' : `[+${t.toFixed(1)}s] `;
    switch (block.type) {
      case 'prompt':
        lines.push(`${stamp}${block.role.toUpperCase()} PROMPT`, block.text, '');
        break;
      case 'assistant':
        lines.push(`${stamp}ASSISTANT`, block.text, '');
        break;
      case 'thinking':
        lines.push(`${stamp}THINKING`, block.text, '');
        break;
      case 'tool':
        lines.push(`${stamp}TOOL ${block.name}${block.toolUseId ? ` (${block.toolUseId})` : ''}`);
        if (block.input !== null) lines.push(`input: ${prettyText(block.input)}`);
        if (block.result && filters.toolResults) {
          lines.push(`${block.result.isError ? 'ERROR ' : ''}result: ${prettyText(block.result.output)}`);
        } else if (!block.result) {
          lines.push('result: (pending)');
        }
        lines.push('');
        break;
      case 'step':
        lines.push(`${stamp}STEP ${block.name}${block.raw ? ` ${block.raw}` : ''}`);
        break;
      case 'error':
        lines.push(`${stamp}ERROR ${block.name}`, block.text, '');
        break;
    }
  }
  if (model.usage) {
    const u = model.usage;
    lines.push(
      `# usage turns=${u.numTurns ?? '?'} duration_ms=${u.durationMs ?? '?'} tokens in/out/cacheR/cacheW=${u.tokens.input}/${u.tokens.output}/${u.tokens.cacheRead}/${u.tokens.cacheCreation} cost_usd=${u.totalCostUsd ?? '?'}`,
    );
  }
  return lines.join('\n');
}
