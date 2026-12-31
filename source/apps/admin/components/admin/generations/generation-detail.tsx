'use client';

// One generation in full (contracts/05 GET /api/admin/generations/:id): master prompt (copyable),
// reference images, the customer's input, the video and the run error. Admin only — technical
// data is expected here (contracts/13 §6).
import { useEffect, useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import type { GenerationDetailDto } from '@ugc/core';
import { api, mediaUrl } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { StatusView } from '@/components/ui/status-view';
import { useToast } from '@/components/ui/toast';
import { formatAdminTime } from '../template-list';
import { fmtUsdAmount } from '../debug/run-outputs';
import {
  formatCost,
  formatElapsed,
  generationStatusLabel,
  generationStatusTone,
} from './format';

export type GenerationDetailProps = {
  id: string;
  /** Compact mode drops the outer card padding (used in the compare view). */
  compact?: boolean;
};

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function GenerationDetail({ id, compact = false }: GenerationDetailProps) {
  const toast = useToast();
  const [detail, setDetail] = useState<GenerationDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api.admin.getGeneration(id).then(
      (res) => {
        if (active) setDetail(res);
      },
      (err) => {
        if (active) setError(errorMessage(err));
      },
    ).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [id, attempt]);

  if (loading) return <p className="text-small text-muted">Đang tải…</p>;
  if (error || !detail) {
    return (
      <StatusView
        tone="error"
        title="Không mở được lượt tạo này."
        detail={error}
        actions={<Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>}
      />
    );
  }

  const video = mediaUrl(detail.videoUrl);
  const inputEntries = Object.entries(detail.inputValues);

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={generationStatusTone(detail.status)}>
          {generationStatusLabel(detail.status)}
        </Chip>
        <span className="text-small text-muted">{formatAdminTime(detail.createdAt)}</span>
        <span className="font-mono text-small text-muted">{detail.templateSlug}</span>
        {detail.templateVersion && (
          <span className="font-mono text-small text-muted">v {formatAdminTime(detail.templateVersion)}</span>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-small sm:grid-cols-4">
        <div>
          <dt className="text-muted">Model video</dt>
          <dd className="font-mono text-text">{detail.provider}/{detail.model}</dd>
        </div>
        <div>
          <dt className="text-muted">Model LLM</dt>
          <dd className="font-mono text-text">{detail.agentModel ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted">Chi phí</dt>
          <dd className="text-text">
            {formatCost(detail.actualCostUsd, detail.estimatedCostUsd)}
            {detail.providerCost && (
              <span className="text-muted"> · NCC {fmtUsdAmount(detail.providerCost.amount)}</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Thời gian</dt>
          <dd className="text-text">{formatElapsed(detail.durationMs)}</dd>
        </div>
        <div>
          <dt className="text-muted">Thông số</dt>
          <dd className="text-text">
            {detail.params.durationSec} giây · {detail.params.aspectRatio}
            {detail.params.resolution ? ` · ${detail.params.resolution}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Project</dt>
          <dd className="truncate font-mono text-text">{detail.projectId}</dd>
        </div>
      </dl>

      {detail.error && (
        <p role="alert" className="rounded-field border border-danger/40 bg-danger/10 px-4 py-3 text-small text-danger">
          {detail.error.code}: {detail.error.message}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Video">
          {video ? (
            <div className="flex flex-col gap-2">
              <video
                src={video}
                controls
                playsInline
                className="max-h-[60vh] w-full rounded-card bg-black object-contain"
              />
              <a
                href={video}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 text-small text-muted transition hover:text-text"
              >
                <ExternalLink className="size-4" aria-hidden />
                Mở video
              </a>
            </div>
          ) : (
            <p className="text-small text-muted">Chưa có video cho lượt này.</p>
          )}
        </section>

        <section aria-label="Ảnh tham chiếu" className="space-y-2">
          <h3 className="text-small font-medium text-muted">Ảnh tham chiếu</h3>
          {detail.referenceImages.length === 0 ? (
            <p className="text-small text-muted">Không có ảnh.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {detail.referenceImages.map((image) => (
                <a
                  key={image.id}
                  href={mediaUrl(image.url) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="group relative aspect-square overflow-hidden rounded-field border border-border bg-surface-2"
                >
                  {/* urls are api/data/blob */}
                  <img
                    src={mediaUrl(image.url) ?? ''}
                    alt={image.slot}
                    className="size-full object-cover"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-bg/70 px-1.5 py-0.5 text-small text-text">
                    {image.slot}
                  </span>
                </a>
              ))}
            </div>
          )}
        </section>
      </div>

      <section aria-label="Master prompt" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-small font-medium text-muted">Master prompt</h3>
          <Button
            variant="ghost"
            icon={<Copy className="size-4" aria-hidden />}
            onClick={() => {
              void copyText(detail.masterPrompt).then((ok) =>
                toast.show(ok ? 'Đã sao chép prompt.' : 'Chưa sao chép được.', ok ? 'success' : 'error'),
              );
            }}
          >
            Sao chép
          </Button>
        </div>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-field border border-border bg-surface-2 p-3 font-mono text-small leading-relaxed text-text">
          {detail.masterPrompt}
        </pre>
      </section>

      <section aria-label="Khách đã điền" className="space-y-2">
        <h3 className="text-small font-medium text-muted">Khách đã điền</h3>
        {inputEntries.length === 0 && !detail.note ? (
          <p className="text-small text-muted">Không có.</p>
        ) : (
          <div className="space-y-2">
            {inputEntries.length > 0 && (
              <table className="w-full text-small">
                <tbody>
                  {inputEntries.map(([key, value]) => (
                    <tr key={key} className="border-b border-border/60 last:border-0">
                      <th scope="row" className="w-40 py-1.5 pr-3 text-left font-mono font-normal text-muted">
                        {key}
                      </th>
                      <td className="py-1.5 text-text">{value || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {detail.note && (
              <p className="rounded-field border border-border bg-surface-2 p-3 text-small text-text">
                <span className="text-muted">Ghi chú: </span>
                {detail.note}
              </p>
            )}
          </div>
        )}
      </section>

      {detail.messages.length > 0 && (
        <section aria-label="Tin nhắn agent" className="space-y-2">
          <h3 className="text-small font-medium text-muted">Tin nhắn agent</h3>
          <ul className="space-y-1.5">
            {detail.messages.map((message) => (
              <li key={message.id} className="rounded-field border border-border bg-surface-2 p-2.5 text-small text-text">
                <span className="mr-2 font-mono text-muted">{message.role}</span>
                {message.text}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
