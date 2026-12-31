'use client';

// Outputs of a debug run that has a voice-over (T-922/T-925, contracts/14): the VO clip (audio +
// lines + cost), the compose step (fitAudio result), the final video (+ the original without VO),
// the admin-only warnings and the USD cost table. Pure views over `DebugRunStatusDto`; labels are
// Vietnamese, the technical payloads (codes, messages) stay as the api sent them.
import { useState, type ReactNode } from 'react';
import { AudioLines, Film, Layers, TriangleAlert, Wallet } from 'lucide-react';
import type {
  FitApplied,
  GenerationComposeDto,
  GenerationCosts,
  GenerationWarning,
  VoiceClipDto,
} from '@ugc/core';
import { Chip } from '@/components/ui/chip';

// --- formatting (pure, shared with the console steps) ----------------------------------------------

/** `$0.0165` / `$1.50`: at least 2 decimals, up to 6, never scientific. */
export function fmtUsdAmount(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const fixed = n.toFixed(6).replace(/0+$/, '');
  const [int = '0', frac = ''] = fixed.split('.');
  return `$${int}.${frac.padEnd(2, '0')}`;
}

export function fmtSeconds(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return `${Number(n.toFixed(2))}s`;
}

/** What `fitAudio` did, in one line ("Đã cắt 1.2s ở 4 khoảng lặng · tăng tốc ×1.05 · cắt cứng 0.3s"). */
export function describeFit(fit: Partial<FitApplied> | null | undefined): string {
  if (!fit || typeof fit.removedSec !== 'number') return 'VO vừa khít video, không phải cắt.';
  const parts = [`Đã cắt ${fmtSeconds(fit.removedSec)} ở ${fit.gaps ?? 0} khoảng lặng`];
  if (fit.voiceTempo !== undefined && fit.voiceTempo !== 1) parts.unshift(`Tốc độ giọng ×${fit.voiceTempo}`);
  if (fit.tempoApplied !== undefined && fit.tempoApplied !== 1) parts.push(`tăng tốc ×${fit.tempoApplied}`);
  if (fit.hardTrimmedSec !== undefined && fit.hardTrimmedSec > 0) {
    parts.push(`cắt cứng cuối ${fmtSeconds(fit.hardTrimmedSec)}`);
  }
  return parts.join(' · ');
}

/** Best-effort one-line error of a `voice_failed` / `compose_failed` step payload (`{error:{code,message}}`, `{code,message}`, string…). */
export function describeStepError(data: unknown): string | null {
  if (typeof data === 'string') return data || null;
  if (data === null || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const source =
    record.error !== undefined && record.error !== null
      ? record.error
      : typeof record.message === 'string' || typeof record.code === 'string'
        ? record
        : null;
  if (source === null) return null;
  if (typeof source === 'string') return source;
  if (typeof source === 'object') {
    const e = source as Record<string, unknown>;
    const code = typeof e.code === 'string' ? e.code : null;
    const message = typeof e.message === 'string' ? e.message : null;
    if (code && message) return `${code}: ${message}`;
    return code ?? message;
  }
  return null;
}

// --- small building blocks ----------------------------------------------------------------------------

function Panel({
  icon,
  title,
  tone = 'neutral',
  aside,
  children,
}: {
  icon: ReactNode;
  title: string;
  tone?: 'neutral' | 'danger';
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={
        tone === 'danger'
          ? 'rounded-field border border-danger/60 bg-danger/10 p-3'
          : 'rounded-field border border-border bg-surface p-3'
      }
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-small font-semibold uppercase tracking-wide text-muted">
          {icon}
          {title}
        </span>
        {aside}
      </div>
      {children}
    </div>
  );
}

function Facts({ items }: { items: ReadonlyArray<readonly [string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-small text-muted">{label}</dt>
          <dd className="truncate font-mono text-body text-text">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// --- panels ---------------------------------------------------------------------------------------------

const WARNING_TITLES: Record<GenerationWarning['code'], string> = {
  VOICE_FAILED: 'Giọng đọc lỗi — khách nhận video gốc không VO',
  COMPOSE_FAILED: 'Ghép VO lỗi — khách nhận video gốc không VO',
};

/** Admin-only warnings (never shown to customers). Stays pinned above the scrolling log. */
export function WarningsBanner({ warnings }: { warnings: readonly GenerationWarning[] | undefined }) {
  if (!warnings || warnings.length === 0) return null;
  return (
    <div role="alert" className="border-b border-danger/50 bg-danger/10 px-4 py-2">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-1.5">
        {warnings.map((warning) => (
          <p key={warning.code} className="flex flex-wrap items-baseline gap-x-2 text-body text-danger">
            <TriangleAlert className="size-4 shrink-0 translate-y-0.5" aria-hidden />
            <span className="font-semibold">{WARNING_TITLES[warning.code] ?? warning.code}</span>
            <span className="font-mono text-small break-all">
              {warning.code}: {warning.message}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}

export function VoicePanel({ voice, audioUrl }: { voice: VoiceClipDto; audioUrl: string | null }) {
  const failed = voice.status === 'failed';
  const pending = voice.status === 'pending'; // T-928: queued/being made by the api worker
  return (
    <Panel
      icon={<AudioLines className="size-3.5" aria-hidden />}
      title="Giọng đọc (VO)"
      tone={failed ? 'danger' : 'neutral'}
      aside={
        <span className="flex items-center gap-1">
          {voice.stub && <Chip tone="primary">Stub</Chip>}
          <Chip tone={failed ? 'danger' : pending ? 'primary' : 'success'}>{failed ? 'Lỗi' : pending ? 'Đang tạo' : 'Đã tạo'}</Chip>
        </span>
      }
    >
      {pending && <p className="mb-3 animate-pulse text-body text-muted">Giọng đọc đang được tạo ở nền…</p>}
      {audioUrl && !failed && !pending && (
        // eslint-disable-next-line jsx-a11y/media-has-caption -- admin-only VO preview, the lines are listed below
        <audio controls preload="metadata" src={audioUrl} aria-label="Nghe giọng đọc" className="mb-3 w-full" />
      )}
      {failed && voice.error && (
        <p className="mb-3 break-words font-mono text-small text-danger">
          {voice.error.code}: {voice.error.message}
        </p>
      )}
      {voice.segments.length > 0 && (
        <ol className="mb-3 space-y-1">
          {voice.segments.map((segment, index) => (
            <li key={index} className="flex gap-2 text-body text-text">
              <span className="w-5 shrink-0 select-none text-right font-mono text-small text-muted/70">{index + 1}</span>
              <span className="min-w-0 break-words">
                {segment.text}
                {segment.pauseAfterSec ? (
                  <span className="ml-2 text-small text-muted">· nghỉ {fmtSeconds(segment.pauseAfterSec)}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      )}
      <Facts
        items={[
          ['Thời lượng', fmtSeconds(voice.durationSec)],
          ['Ký tự', voice.characters.toLocaleString('vi-VN')],
          ['Chi phí', fmtUsdAmount(voice.costUsd)],
          ['Giọng · model', `${voice.voiceId} · ${voice.modelId}`],
        ]}
      />
    </Panel>
  );
}

const COMPOSE_LABELS: Record<GenerationComposeDto['status'], { text: string; tone: 'primary' | 'success' | 'danger' | 'neutral' }> = {
  pending: { text: 'Đang ghép…', tone: 'primary' },
  succeeded: { text: 'Đã ghép', tone: 'success' },
  failed: { text: 'Ghép lỗi', tone: 'danger' },
  skipped: { text: 'Bỏ qua', tone: 'neutral' },
};

export function ComposePanel({ compose }: { compose: GenerationComposeDto }) {
  const label = COMPOSE_LABELS[compose.status];
  return (
    <Panel
      icon={<Layers className="size-3.5" aria-hidden />}
      title="Ghép VO vào video"
      tone={compose.status === 'failed' ? 'danger' : 'neutral'}
      aside={<Chip tone={label.tone}>{label.text}</Chip>}
    >
      {compose.status === 'succeeded' && <p className="text-body text-text">{describeFit(compose.fitApplied)}</p>}
      {compose.status === 'pending' && (
        <p className="animate-pulse text-body text-muted">Service video đang ghép giọng vào video…</p>
      )}
      {compose.status === 'failed' && (
        <p className="break-words font-mono text-small text-danger">
          {compose.error ? `${compose.error.code}: ${compose.error.message}` : 'Ghép lỗi.'}
        </p>
      )}
      {compose.status === 'skipped' && <p className="text-body text-muted">Không ghép (không có giọng đọc).</p>}
    </Panel>
  );
}

/** The final video and, when a composed one replaced it, a button to also play the original (no VO). */
export function FinalVideoPanel({
  videoUrl,
  rawVideoUrl,
  composed,
}: {
  videoUrl: string;
  rawVideoUrl: string | null;
  composed: boolean;
}) {
  const [showRaw, setShowRaw] = useState(false);
  return (
    <Panel
      icon={<Film className="size-3.5 text-success" aria-hidden />}
      title={composed ? 'Video cuối (đã ghép VO)' : 'Video kết quả'}
      aside={
        rawVideoUrl ? (
          <button
            type="button"
            aria-pressed={showRaw}
            onClick={() => setShowRaw((v) => !v)}
            className="text-small font-medium text-primary hover:underline"
          >
            {showRaw ? 'Ẩn video gốc' : 'Xem video gốc (không VO)'}
          </button>
        ) : null
      }
    >
      <div className={showRaw && rawVideoUrl ? 'grid gap-3 md:grid-cols-2' : undefined}>
        <video src={videoUrl} controls playsInline className="max-h-[60vh] w-full rounded-field bg-black object-contain" />
        {showRaw && rawVideoUrl && (
          <div>
            <p className="mb-1 text-small text-muted">Video gốc (không VO)</p>
            <video src={rawVideoUrl} controls playsInline className="max-h-[60vh] w-full rounded-field bg-black object-contain" />
          </div>
        )}
      </div>
    </Panel>
  );
}

export function CostPanel({ costs }: { costs: GenerationCosts }) {
  const rows: ReadonlyArray<readonly [string, number, boolean]> = [
    ['Video', costs.videoUsd, false],
    ['Giọng đọc', costs.voiceUsd, false],
    ['Tổng', costs.totalUsd, true],
  ];
  return (
    <Panel icon={<Wallet className="size-3.5" aria-hidden />} title="Chi phí (USD)">
      <table className="w-full max-w-sm text-body">
        <tbody>
          {rows.map(([label, value, total]) => (
            <tr key={label} className={total ? 'border-t border-border font-semibold text-text' : 'text-text'}>
              <th scope="row" className="py-1 pr-4 text-left font-normal text-muted">
                {label}
              </th>
              <td className="py-1 text-right font-mono tabular-nums">{fmtUsdAmount(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
