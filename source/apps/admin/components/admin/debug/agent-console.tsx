'use client';

// Agent console (T-913): a Claude-Code-CLI-like log of one agent run — session header, system /
// user prompt, thinking, every assistant message, tool calls with their paired results, video
// job steps, the video and a usage footer. Pure view over `DebugEventDto[]` (+ run status), so
// the free-chat screen (T-912) can reuse it. Labels are Vietnamese; log content stays as the
// agent wrote it (English / JSON).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  AudioLines,
  Bot,
  Brain,
  ChevronRight,
  Film,
  Layers,
  Pause,
  Terminal,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import type { DebugEventDto, DebugRunStatusDto } from '@ugc/core';
import { mediaUrl } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Chip } from '@/components/ui/chip';
import { formatCost } from '../generations/format';
import { CopyButton } from './copy-button';
import {
  applyFilters,
  DEFAULT_FILTERS,
  groupEvents,
  offsetSeconds,
  prettyText,
  transcriptText,
  type ConsoleBlock,
  type ConsoleFilters,
  type ConsoleModel,
} from './group-events';
import { JsonView } from './json-view';
import {
  ComposePanel,
  CostPanel,
  FinalVideoPanel,
  VoicePanel,
  WarningsBanner,
  describeFit,
  describeStepError,
  fmtSeconds,
  fmtUsdAmount,
} from './run-outputs';

// --- formatting ---------------------------------------------------------------------------

function fmtDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${String(Math.round(s - m * 60)).padStart(2, '0')}s`;
}

function fmtNum(n: number | null | undefined): string {
  return n === null || n === undefined ? '—' : n.toLocaleString('vi-VN');
}

function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return `$${n < 0.01 ? n.toFixed(5) : n.toFixed(4)}`;
}

const RUN_LABELS: Record<DebugRunStatusDto['runStatus'], string> = {
  queued: 'Đang chờ',
  running: 'Đang chạy',
  completed: 'Xong',
  failed: 'Lỗi',
};

// --- small building blocks ------------------------------------------------------------------

/** Clips tall content with a "Xem hết" toggle (no nested scrollbars inside the console). */
function Clamp({ children, max = 224 }: { children: ReactNode; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setOverflow(el.scrollHeight > max + 8);
  });
  return (
    <div className="relative">
      <div
        ref={ref}
        className={cn(!open && overflow && 'overflow-hidden')}
        style={!open && overflow ? { maxHeight: max } : undefined}
      >
        {children}
      </div>
      {overflow && !open && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 h-10 bg-gradient-to-t from-surface to-transparent" />
      )}
      {overflow && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-1 text-small font-medium text-primary hover:underline"
        >
          {open ? 'Thu gọn' : 'Xem hết'}
        </button>
      )}
    </div>
  );
}

function Gutter({ at, first }: { at: string; first: string | null }) {
  const t = offsetSeconds(at, first);
  return (
    <span className="select-none pt-0.5 text-right font-mono text-small tabular-nums text-muted/70">
      {t === null ? '' : `+${t.toFixed(1)}s`}
    </span>
  );
}

function Row({ at, first, children }: { at: string; first: string | null; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-3">
      <Gutter at={at} first={first} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-2">
      <span className="text-small font-semibold uppercase tracking-wide text-muted">{children}</span>
      {action}
    </div>
  );
}

// --- blocks -------------------------------------------------------------------------------------

function PromptBlock({ block }: { block: Extract<ConsoleBlock, { type: 'prompt' }> }) {
  const label = block.role === 'system' ? 'System prompt' : 'User prompt';
  return (
    <details className="group rounded-field border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-body font-semibold text-text">
        <ChevronRight className="size-4 text-muted transition group-open:rotate-90" aria-hidden />
        <span>{label}</span>
        <span className="text-small font-normal text-muted">{fmtNum(block.text.length)} ký tự</span>
        <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
          <CopyButton text={block.text} label="Chép" />
        </span>
      </summary>
      <div className="border-t border-border px-3 py-2">
        <Clamp max={420}>
          <JsonView value={block.text} plain />
        </Clamp>
      </div>
    </details>
  );
}

function AssistantBlock({ block }: { block: Extract<ConsoleBlock, { type: 'assistant' }> }) {
  return (
    <div className="border-l-2 border-success/60 pl-3">
      <SectionLabel action={<CopyButton text={block.text} />}>
        <span className="inline-flex items-center gap-1.5 text-success">
          <Bot className="size-3.5" aria-hidden /> Agent
        </span>
      </SectionLabel>
      <p className="whitespace-pre-wrap break-words text-body leading-relaxed text-text">{block.text}</p>
    </div>
  );
}

function ThinkingBlock({ block }: { block: Extract<ConsoleBlock, { type: 'thinking' }> }) {
  return (
    <details className="group border-l-2 border-border pl-3" open>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-small font-semibold uppercase tracking-wide text-muted">
        <ChevronRight className="size-3.5 transition group-open:rotate-90" aria-hidden />
        <Brain className="size-3.5" aria-hidden /> Thinking
      </summary>
      <div className="mt-1 opacity-70">
        <Clamp max={200}>
          <p className="whitespace-pre-wrap break-words text-body italic leading-relaxed text-muted">{block.text}</p>
        </Clamp>
      </div>
    </details>
  );
}

function ToolBlock({
  block,
  showResult,
}: {
  block: Extract<ConsoleBlock, { type: 'tool' }>;
  showResult: boolean;
}) {
  const failed = block.result?.isError === true;
  const short = block.name.replace(/^mcp__app__/, 'app · ');
  // Read/Grep/Skill results are plain text; MCP results are JSON.
  const plainResult = !block.name.startsWith('mcp__');
  return (
    <div
      className={cn(
        'rounded-field border bg-surface',
        failed ? 'border-danger/60' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <Wrench className="size-4 text-primary" aria-hidden />
        <span className="font-mono text-body font-semibold text-text">{short}</span>
        {block.toolUseId && (
          <span className="font-mono text-small text-muted/70" title={block.toolUseId}>
            {block.toolUseId.slice(-8)}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">
          {block.result === null ? (
            <Chip tone="primary">Đang chạy…</Chip>
          ) : failed ? (
            <Chip tone="danger">Lỗi</Chip>
          ) : (
            <Chip tone="success">Xong</Chip>
          )}
        </span>
      </div>

      {block.input !== null && (
        <div className="border-t border-border px-3 py-2">
          <SectionLabel action={<CopyButton text={block.input} />}>Input</SectionLabel>
          <Clamp max={280}>
            <JsonView value={block.input} />
          </Clamp>
        </div>
      )}

      {showResult && block.result && (
        <div className={cn('border-t px-3 py-2', failed ? 'border-danger/40 bg-danger/5' : 'border-border')}>
          <SectionLabel
            action={<CopyButton text={prettyText(block.result.output)} />}
          >
            <span className={failed ? 'text-danger' : undefined}>{failed ? 'Kết quả (lỗi)' : 'Kết quả'}</span>
          </SectionLabel>
          <Clamp max={280}>
            <JsonView value={block.result.output} plain={plainResult} className={failed ? 'text-danger' : undefined} />
          </Clamp>
        </div>
      )}
    </div>
  );
}

function StepBlock({
  block,
  generation,
}: {
  block: Extract<ConsoleBlock, { type: 'step' }>;
  generation: DebugRunStatusDto['generation'];
}) {
  const data = (block.data !== null && typeof block.data === 'object' ? block.data : {}) as Record<string, unknown>;
  let label: ReactNode;
  switch (block.name) {
    case 'run_started':
      label = (
        <>
          Bắt đầu chạy
          {typeof data.agentModel === 'string' && <span className="text-muted"> · agent {data.agentModel}</span>}
          {data.stub === true && <Chip tone="primary" className="ml-2">Stub</Chip>}
        </>
      );
      break;
    case 'run_finished':
      label = (
        <>
          Kết thúc
          <Chip tone={data.status === 'completed' ? 'success' : 'danger'} className="ml-2">
            {data.status === 'completed' ? 'Hoàn tất' : String(data.status ?? '—')}
          </Chip>
          {data.source === 'watchdog' && <span className="text-muted"> · quá thời gian chờ (watchdog)</span>}
        </>
      );
      break;
    case 'agent_finished':
      label = (
        <>
          Agent xong
          <Chip tone={data.error ? 'danger' : 'primary'} className="ml-2">
            {data.error ? 'Lỗi sau khi nhận job' : 'Chờ video'}
          </Chip>
          <span className="text-muted"> · job đã bàn giao cho worker video</span>
        </>
      );
      break;
    case 'media_job_created':
      label = (
        <>
          <Film className="mr-1.5 inline size-3.5 text-primary" aria-hidden />
          Tạo job video
          <span className="text-muted">
            {' '}
            · {String(data.jobId ?? '')}
            {/* the step stores credit; the USD amount comes from the run status */}
            {generation && generation.id === data.jobId && ` · ước tính ${fmtUsdAmount(generation.estimatedCostUsd)}`}
          </span>
          {data.stub === true && <Chip tone="primary" className="ml-2">Stub</Chip>}
        </>
      );
      break;
    case 'media_job_status':
      label = (
        <>
          <Film className="mr-1.5 inline size-3.5 text-primary" aria-hidden />
          Job video
          <Chip
            tone={data.status === 'succeeded' ? 'success' : data.status === 'failed' ? 'danger' : 'primary'}
            className="ml-2"
          >
            {String(data.status ?? '—')}
          </Chip>
          {data.status === 'failed' && data.error != null && (
            <span className="ml-2 text-danger">{JSON.stringify(data.error)}</span>
          )}
        </>
      );
      break;
    case 'voice_queued':
      label = (
        <>
          <AudioLines className="mr-1.5 inline size-3.5 text-primary" aria-hidden />
          Đã nhận lời đọc, đưa vào hàng đợi
          <Chip tone="primary" className="ml-2">Đang chờ</Chip>
          <span className="text-muted">
            {' '}
            · {fmtNum(typeof data.characters === 'number' ? data.characters : null)} ký tự · agent không chờ kết quả
          </span>
        </>
      );
      break;
    case 'voice_started':
      label = (
        <>
          <AudioLines className="mr-1.5 inline size-3.5 text-primary" aria-hidden />
          Bắt đầu tạo giọng đọc
          <Chip tone="primary" className="ml-2">Đang tạo</Chip>
          <span className="text-muted">
            {' '}
            · {voiceModelText(data)}
            {typeof data.languageCode === 'string' && ` · ngôn ngữ ${data.languageCode}`}
            {Array.isArray(data.voiceSettingsSent) &&
              (data.voiceSettingsSent.length > 0
                ? ` · ghi đè: ${data.voiceSettingsSent.join(', ')}`
                : ' · dùng cấu hình đã lưu của giọng')}
          </span>
        </>
      );
      break;
    case 'voice_generated':
      label = (
        <>
          <AudioLines className="mr-1.5 inline size-3.5 text-primary" aria-hidden />
          Đã tạo giọng đọc
          <Chip tone="success" className="ml-2">Xong</Chip>
          <span className="text-muted">
            {' '}
            · {voiceModelText(data)} · {fmtSeconds(typeof data.durationSec === 'number' ? data.durationSec : null)} ·{' '}
            {fmtNum(typeof data.characters === 'number' ? data.characters : null)} ký tự ·{' '}
            {fmtUsdAmount(typeof data.costUsd === 'number' ? data.costUsd : null)}
            {typeof data.costMultiplier === 'number' && data.costMultiplier !== 1 && ` (×${data.costMultiplier})`}
          </span>
        </>
      );
      break;
    case 'voice_late':
      label = (
        <>
          <AudioLines className="mr-1.5 inline size-3.5 text-danger" aria-hidden />
          Giọng đọc xong quá muộn, bỏ qua (video đã giao không VO)
          <Chip tone="danger" className="ml-2">Muộn</Chip>
          <span className="text-muted"> · đã tốn {fmtUsdAmount(typeof data.costUsd === 'number' ? data.costUsd : null)}</span>
        </>
      );
      break;
    case 'compose_waiting_voice':
      label = (
        <>
          <AudioLines className="mr-1.5 inline size-3.5 text-primary" aria-hidden />
          Video xong, đang chờ giọng đọc
          <Chip tone="primary" className="ml-2">Chờ giọng</Chip>
        </>
      );
      break;
    case 'voice_failed':
      label = (
        <>
          <AudioLines className="mr-1.5 inline size-3.5 text-danger" aria-hidden />
          Tạo giọng đọc lỗi
          <Chip tone="danger" className="ml-2">Lỗi</Chip>
          <span className="ml-2 break-all text-danger">{describeStepError(block.data) ?? block.raw ?? ''}</span>
        </>
      );
      break;
    case 'compose_started':
      label = (
        <>
          <Layers className="mr-1.5 inline size-3.5 text-primary" aria-hidden />
          Bắt đầu ghép giọng vào video
          <Chip tone="primary" className="ml-2">Đang ghép</Chip>
        </>
      );
      break;
    case 'compose_succeeded':
      label = (
        <>
          <Layers className="mr-1.5 inline size-3.5 text-success" aria-hidden />
          Ghép xong
          <Chip tone="success" className="ml-2">Hoàn tất</Chip>
          <span className="text-muted">
            {' '}
            · {describeFit(data.fitApplied !== null && typeof data.fitApplied === 'object' ? (data.fitApplied as Record<string, number>) : null)}
          </span>
        </>
      );
      break;
    case 'compose_failed':
      label = (
        <>
          <Layers className="mr-1.5 inline size-3.5 text-danger" aria-hidden />
          Ghép lỗi
          <Chip tone="danger" className="ml-2">Lỗi</Chip>
          <span className="ml-2 break-all text-danger">{describeStepError(block.data) ?? block.raw ?? ''}</span>
        </>
      );
      break;
    case 'compose_fallback':
      label = (
        <>
          <Layers className="mr-1.5 inline size-3.5 text-danger" aria-hidden />
          Dùng video gốc không VO
          <Chip tone="danger" className="ml-2">Fallback</Chip>
          {(describeStepError(block.data) ?? block.raw) && (
            <span className="ml-2 break-all text-muted">{describeStepError(block.data) ?? block.raw}</span>
          )}
        </>
      );
      break;
    case 'debug_truncated':
      label = <span className="text-danger">Log đã chạm trần dung lượng — các sự kiện sau không được ghi.</span>;
      break;
    default:
      label = (
        <>
          {block.name}
          {block.raw && (
            <span className="ml-2 break-all font-mono text-muted">
              {block.raw.length > 200 ? `${block.raw.slice(0, 200)}…` : block.raw}
            </span>
          )}
        </>
      );
  }
  return <p className="flex flex-wrap items-center gap-y-1 text-small text-muted">{label}</p>;
}

/** "giọng · model" of a `voice_started` / `voice_generated` step (the voice and model really used). */
function voiceModelText(data: Record<string, unknown>): string {
  const voice = typeof data.voiceId === 'string' ? data.voiceId : '—';
  const model = typeof data.modelId === 'string' ? data.modelId : '—';
  return `${voice} · ${model}`;
}

function ErrorBlock({ block }: { block: Extract<ConsoleBlock, { type: 'error' }> }) {
  return (
    <div className="rounded-field border border-danger/60 bg-danger/10 px-3 py-2">
      <SectionLabel action={<CopyButton text={block.text} />}>
        <span className="inline-flex items-center gap-1.5 text-danger">
          <TriangleAlert className="size-3.5" aria-hidden /> Lỗi · {block.name}
        </span>
      </SectionLabel>
      <Clamp max={240}>
        <JsonView value={block.text} className="text-danger" />
      </Clamp>
    </div>
  );
}

function renderBlock(
  block: ConsoleBlock,
  filters: ConsoleFilters,
  generation: DebugRunStatusDto['generation'],
): ReactNode {
  switch (block.type) {
    case 'prompt':
      return <PromptBlock block={block} />;
    case 'assistant':
      return <AssistantBlock block={block} />;
    case 'thinking':
      return <ThinkingBlock block={block} />;
    case 'tool':
      return <ToolBlock block={block} showResult={filters.toolResults} />;
    case 'step':
      return <StepBlock block={block} generation={generation} />;
    case 'error':
      return <ErrorBlock block={block} />;
  }
}

// --- header / footer ------------------------------------------------------------------------

function SessionHeader({ model, running }: { model: ConsoleModel; running: boolean }) {
  const s = model.session;
  if (!s) {
    return (
      <div className="rounded-field border border-border bg-surface px-4 py-3 text-body text-muted">
        {running ? 'Đang khởi động agent…' : 'Chưa có thông tin phiên.'}
      </div>
    );
  }
  const fact = (label: string, value: ReactNode) => (
    <div className="min-w-0">
      <dt className="text-small text-muted">{label}</dt>
      <dd className="truncate font-mono text-body text-text">{value}</dd>
    </div>
  );
  return (
    <div className="rounded-field border border-border bg-surface px-4 py-3">
      <div className="mb-2 flex items-center gap-2 text-small font-semibold uppercase tracking-wide text-muted">
        <Terminal className="size-3.5" aria-hidden /> Phiên agent
        <Chip tone={s.stub ? 'primary' : 'danger'}>{s.stub ? 'Stub video' : 'Gen video thật'}</Chip>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-4">
        {fact('Model agent', s.model ?? '—')}
        {fact('Thư mục (cwd)', s.cwd ?? '—')}
        {fact('Quyền (permission)', s.permissionMode ?? '—')}
        {fact('Claude Code', s.claudeCodeVersion ?? '—')}
      </dl>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <ChipList title="Tools" items={s.tools} />
        <ChipList title="Skills" items={s.skills} />
        <ChipList title="MCP servers" items={s.mcpServers.map((m) => (m.status ? `${m.name} (${m.status})` : m.name))} />
      </div>
    </div>
  );
}

function ChipList({ title, items }: { title: string; items: string[] }) {
  return (
    <details className="group min-w-0">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-small text-muted">
        <ChevronRight className="size-3.5 transition group-open:rotate-90" aria-hidden />
        {title} <span className="text-text">{items.length}</span>
      </summary>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.length === 0 ? (
          <span className="text-small text-muted">—</span>
        ) : (
          items.map((item) => (
            <span key={item} className="rounded-full border border-border bg-surface-2 px-2 py-0.5 font-mono text-small text-text">
              {item}
            </span>
          ))
        )}
      </div>
    </details>
  );
}

function Footer({
  model,
  status,
  running,
}: {
  model: ConsoleModel;
  status: DebugRunStatusDto | null;
  running: boolean;
}) {
  const u = model.usage;
  const g = status?.generation ?? null;
  const stat = (label: string, value: ReactNode, hint?: string) => (
    <div className="min-w-0" title={hint}>
      <dt className="text-small text-muted">{label}</dt>
      <dd className="truncate font-mono text-body text-text">{value}</dd>
    </div>
  );
  const runLabel = status ? RUN_LABELS[status.runStatus] : running ? 'Đang chạy' : '—';
  return (
    <footer className="border-t border-border bg-surface px-4 py-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 xl:grid-cols-8">
        {stat(
          'Trạng thái',
          <Chip tone={status?.runStatus === 'failed' ? 'danger' : status?.runStatus === 'completed' ? 'success' : 'primary'}>
            {runLabel}
          </Chip>,
        )}
        {stat('Số turn', fmtNum(u?.numTurns))}
        {stat('Thời lượng', fmtDuration(u?.durationMs), u?.durationApiMs != null ? `API: ${fmtDuration(u.durationApiMs)}` : undefined)}
        {stat('Token in / out', u ? `${fmtNum(u.tokens.input)} / ${fmtNum(u.tokens.output)}` : '—')}
        {stat('Cache đọc / ghi', u ? `${fmtNum(u.tokens.cacheRead)} / ${fmtNum(u.tokens.cacheCreation)}` : '—')}
        {stat('Chi phí LLM', fmtUsd(u?.totalCostUsd), 'Ước tính của SDK (qua 9router có thể không chính xác).')}
        {stat(
          'Video',
          g ? `${g.provider}/${g.model}${g.stub ? ' · stub' : ''}` : '—',
        )}
        {stat(
          'Chi phí video',
          g
            ? g.stub
              ? fmtUsdAmount(0)
              : `${formatCost(g.actualCostUsd, g.estimatedCostUsd)}${g.providerCost ? ` · NCC ${fmtUsdAmount(g.providerCost.amount)}` : ''}`
            : '—',
        )}
      </dl>
      {(status?.error || u?.isError) && (
        <p role="alert" className="mt-2 text-small text-danger">
          {status?.error ? `${status.error.code}: ${status.error.message}` : `SDK: ${u?.subtype}`}
        </p>
      )}
    </footer>
  );
}

// --- the console ----------------------------------------------------------------------------------

export type AgentConsoleProps = {
  events: readonly DebugEventDto[];
  status: DebugRunStatusDto | null;
  /** The run is still going (spinner texts, waiting state). */
  running: boolean;
  streamError?: string | null;
  /** Left side of the top bar (what is being run). */
  title?: ReactNode;
  /** Right side of the top bar (Chạy lại / Phiên mới…). */
  actions?: ReactNode;
  className?: string;
};

export function AgentConsole({ events, status, running, streamError, title, actions, className }: AgentConsoleProps) {
  const [filters, setFilters] = useState<ConsoleFilters>(DEFAULT_FILTERS);
  const [follow, setFollow] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const model = useMemo(() => groupEvents(events), [events]);
  const visible = useMemo(() => applyFilters(model.blocks, filters), [model.blocks, filters]);
  const first = events[0]?.createdAt ?? null;
  const videoUrl = mediaUrl(status?.videoUrl ?? status?.generation?.videoUrl ?? null);
  // T-922: voice-over outputs (all optional — runs of templates without voice show none of them).
  const generation = status?.generation ?? null;
  const voice = status?.voice ?? null;
  const voiceUrl = mediaUrl(status?.voiceUrl ?? null);
  const rawVideoUrl = mediaUrl(generation?.rawVideoUrl ?? null);
  const compose = generation?.compose ?? null;
  const costs = generation?.costs ?? null;
  const warnings = generation?.warnings;
  const tailAt = events.at(-1)?.createdAt ?? '';

  // Follow the tail like a terminal; scrolling up pauses it, scrolling back down resumes it.
  useEffect(() => {
    if (!follow) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [events.length, follow, videoUrl, filters, voice?.id, compose?.status, costs?.totalUsd]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    setFollow((prev) => (prev === nearBottom ? prev : nearBottom));
  }

  const toggle = (key: keyof ConsoleFilters) => setFilters((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <section className={cn('flex min-h-0 flex-col bg-bg', className)} aria-label="Console agent">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2.5">
        <div className="min-w-0 flex-1">{title}</div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-bg px-4 py-2">
        <span className="text-small text-muted">Hiện:</span>
        <Chip selected={filters.thinking} onClick={() => toggle('thinking')}>Thinking</Chip>
        <Chip selected={filters.toolResults} onClick={() => toggle('toolResults')}>Kết quả tool</Chip>
        <Chip selected={filters.steps} onClick={() => toggle('steps')}>Bước chạy</Chip>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Chip
          selected={follow}
          icon={follow ? <Pause className="size-3.5" aria-hidden /> : <ArrowDownToLine className="size-3.5" aria-hidden />}
          onClick={() => {
            const next = !follow;
            setFollow(next);
            if (next) {
              const el = scrollRef.current;
              if (el) el.scrollTop = el.scrollHeight;
            }
          }}
        >
          {follow ? 'Dừng cuộn' : 'Cuộn xuống cuối'}
        </Chip>
        <span className="ml-auto flex items-center gap-1">
          <CopyButton text={() => transcriptText(events, filters)} label="Chép text" />
          <CopyButton text={() => JSON.stringify(events, null, 2)} label="Chép JSON" />
        </span>
      </div>

      <WarningsBanner warnings={warnings} />

      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-3">
          {streamError && (
            <p role="alert" className="text-small text-danger">
              {streamError}
            </p>
          )}
          <SessionHeader model={model} running={running} />
          {visible.length === 0 && running && (
            <p className="text-small text-muted">Đang chờ agent bắt đầu…</p>
          )}
          {visible.map((block) => (
            <Row key={block.id} at={block.at} first={first}>
              {renderBlock(block, filters, generation)}
            </Row>
          ))}
          {voice && (
            <Row at={tailAt} first={first}>
              <VoicePanel voice={voice} audioUrl={voiceUrl} />
            </Row>
          )}
          {compose && (
            <Row at={tailAt} first={first}>
              <ComposePanel compose={compose} />
            </Row>
          )}
          {videoUrl && (
            <Row at={tailAt} first={first}>
              <FinalVideoPanel
                videoUrl={videoUrl}
                rawVideoUrl={rawVideoUrl}
                composed={compose?.status === 'succeeded' && rawVideoUrl !== null}
              />
            </Row>
          )}
          {costs && (
            <Row at={tailAt} first={first}>
              <CostPanel costs={costs} />
            </Row>
          )}
          {running && visible.length > 0 && (
            <p className="animate-pulse pl-[4.5rem] text-small text-muted">Agent đang làm việc…</p>
          )}
        </div>
      </div>

      <Footer model={model} status={status} running={running} />
    </section>
  );
}
