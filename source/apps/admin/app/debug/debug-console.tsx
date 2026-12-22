'use client';

// Admin debug screen (T-911, T-913, contracts/05): pick a template from a gallery, fill the same
// inputs the customer does (image slots, text, note) + the stub toggle, then watch the agent in a
// full-screen console (session, prompts, thinking, tool calls + results, video job, video, usage).
// Labels are Vietnamese; the console content stays the agent's own (English / JSON) output.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Plus, RotateCcw } from 'lucide-react';
import type { DebugEventDto, DebugRunStatusDto, Template } from '@ugc/core';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { usePickedImageUrls } from '@/lib/use-picked-image-urls';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { StatusView } from '@/components/ui/status-view';
import { AgentConsole } from '@/components/admin/debug/agent-console';
import { emptyDebugInput, type DebugInput } from '@/components/admin/debug/debug-input';
import { hasRunFinished } from '@/components/admin/debug/group-events';
import { RunDialog } from '@/components/admin/debug/run-dialog';
import { TemplatePicker, TemplatePickerSkeleton } from '@/components/admin/debug/template-picker';

type ActiveRun = {
  runId: string;
  template: Template;
  /** The exact input sent (kept for "Chạy lại"). */
  input: DebugInput;
};

const RUN_POLL_MS = 2500;
/** Quiet time after the final `run_finished` before the live stream is closed (T-920). */
const STREAM_GRACE_MS = 2500;
const TERMINAL: ReadonlySet<DebugRunStatusDto['runStatus']> = new Set(['completed', 'failed']);

function inputSummary(template: Template, input: DebugInput): string {
  const texts = template.inputSchema.textFields
    .map((field) => {
      const value = input.inputValues[field.key]?.trim();
      return field.type === 'select' ? (field.options?.find((o) => o.value === value)?.label ?? value) : value;
    })
    .filter((value): value is string => !!value)
    .map((value) => (value.length > 28 ? `${value.slice(0, 28)}…` : value));
  const parts = [...texts];
  if (input.images.length > 0) parts.push(`${input.images.length} ảnh tải lên`);
  return parts.join(' · ');
}

export function DebugConsole() {
  const imageUrl = usePickedImageUrls();

  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Gallery → dialog
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [input, setInput] = useState<DebugInput>(emptyDebugInput);
  const [inputSlug, setInputSlug] = useState<string | null>(null);
  const [files, setFiles] = useState<readonly { path: string }[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Console
  const [run, setRun] = useState<ActiveRun | null>(null);
  const [status, setStatus] = useState<DebugRunStatusDto | null>(null);
  const [events, setEvents] = useState<DebugEventDto[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);

  const streamRef = useRef<{ close(): void } | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const pending = useRef<DebugEventDto[]>([]);
  const frame = useRef<number | null>(null);

  const selected = useMemo(() => templates.find((t) => t.slug === selectedSlug) ?? null, [templates, selectedSlug]);

  useEffect(() => {
    let active = true;
    api.admin
      .listTemplates()
      .then(
        (res) => {
          if (active) setTemplates(res.templates.flatMap((t) => (t.valid === true ? [t] : [])));
        },
        (err) => {
          if (active) setLoadError(errorMessage(err));
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Sample images of the opened template (fallback for required slots without an upload).
  useEffect(() => {
    if (!selectedSlug) return;
    let active = true;
    setFiles(null);
    api.admin.listTemplateFiles(selectedSlug).then(
      (res) => {
        if (active) setFiles(res.files);
      },
      () => {
        if (active) setFiles([]);
      },
    );
    return () => {
      active = false;
    };
  }, [selectedSlug]);

  const closeStream = useCallback(() => {
    streamRef.current?.close();
    streamRef.current = null;
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    pending.current = [];
  }, []);

  useEffect(() => closeStream, [closeStream]);

  // SSE bursts (history replay) are applied once per animation frame, not once per event.
  const enqueue = useCallback((event: DebugEventDto) => {
    if (seen.current.has(event.id)) return;
    seen.current.add(event.id);
    pending.current.push(event);
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const batch = pending.current;
      pending.current = [];
      if (batch.length === 0) return;
      setEvents((prev) => [...prev, ...batch].sort((a, b) => a.seq - b.seq));
    });
  }, []);

  // Follow the run status (video, cost, error) until it is terminal.
  useEffect(() => {
    if (!run) return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const tick = async () => {
      try {
        const next = await api.admin.getDebugRun(run.runId);
        if (!active) return;
        setStatus(next);
        if (TERMINAL.has(next.runStatus) && timer) {
          clearInterval(timer);
          timer = null;
        }
      } catch {
        // transient — the next tick retries
      }
    };
    void tick();
    timer = setInterval(() => void tick(), RUN_POLL_MS);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [run]);

  // T-920: the agent session ends right after the video job is accepted, long before the video is
  // done, so the stream must NOT close on the agent finishing. It stays open until the run is
  // terminal AND the final `run_finished` step arrived (written by the media worker / watchdog, or by
  // the agent when no job was accepted). A short quiet period lets the agent's last events
  // (usage, agent_finished) land when the video finished faster than the agent wrapped up.
  useEffect(() => {
    if (!status || !TERMINAL.has(status.runStatus) || !hasRunFinished(events)) return;
    const timer = setTimeout(closeStream, STREAM_GRACE_MS);
    return () => clearTimeout(timer);
  }, [status, events, closeStream]);

  function resetConsole() {
    closeStream();
    seen.current = new Set();
    setEvents([]);
    setStatus(null);
    setStreamError(null);
    setRun(null);
  }

  function openTemplate(slug: string) {
    // A different template starts from a clean form; the same one keeps what was typed.
    if (slug !== inputSlug) {
      setInput(emptyDebugInput());
      setInputSlug(slug);
    }
    setFormError(null);
    setSelectedSlug(slug);
  }

  const start = useCallback(
    async (template: Template, sent: DebugInput) => {
      setStarting(true);
      setFormError(null);
      try {
        const created = await api.admin.createDebugRun(
          {
            templateSlug: template.slug,
            inputValues: sent.inputValues,
            note: sent.note,
            stub: sent.stub,
          },
          sent.images.map((image) => ({ slot: image.slot, file: image.file, fileName: image.file.name })),
        );
        // Only now drop the previous run: a failed (re)start keeps the old console on screen.
        resetConsole();
        setRun({ runId: created.runId, template, input: sent });
        setSelectedSlug(null);

        // History first (a reconnect never loses it), then live SSE (replays + dedups).
        const history = await api.admin.listDebugEvents(created.runId);
        for (const event of history.events) enqueue(event);
        streamRef.current = api.admin.streamDebugRun(created.runId, enqueue, () =>
          setStreamError('Mất kết nối trực tiếp — đang thử lại.'),
        );
      } catch (err) {
        setFormError(errorMessage(err));
      } finally {
        setStarting(false);
      }
    },
    // resetConsole/enqueue only touch refs + setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enqueue],
  );

  const running = !status || !TERMINAL.has(status.runStatus);

  // --- console view ---------------------------------------------------------------------------
  if (run) {
    return (
      <div className="fixed inset-0 z-40 flex flex-col bg-bg">
        <AgentConsole
          className="h-full"
          events={events}
          status={status}
          running={running}
          streamError={streamError}
          title={
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate text-card-title font-bold text-text">{run.template.name}</span>
              <Chip tone={run.input.stub ? 'primary' : 'danger'}>{run.input.stub ? 'Stub' : 'Gen thật'}</Chip>
              <span className="truncate text-small text-muted">{inputSummary(run.template, run.input)}</span>
            </div>
          }
          actions={
            <>
              <Button
                variant="primary"
                icon={<RotateCcw className="size-4" aria-hidden />}
                loading={starting}
                disabled={running}
                onClick={() => void start(run.template, run.input)}
              >
                Chạy lại
              </Button>
              <Button
                icon={<Pencil className="size-4" aria-hidden />}
                onClick={() => {
                  // Back to the form of the same template with the same input.
                  setInput(run.input);
                  setInputSlug(run.template.slug);
                  const slug = run.template.slug;
                  resetConsole();
                  setSelectedSlug(slug);
                }}
              >
                Sửa input
              </Button>
              <Button
                variant="ghost"
                icon={<Plus className="size-4" aria-hidden />}
                onClick={() => {
                  setInput(emptyDebugInput());
                  setInputSlug(null);
                  resetConsole();
                }}
              >
                Phiên mới
              </Button>
            </>
          }
        />
        {formError && (
          <p role="alert" className="border-t border-border bg-surface px-4 py-2 text-small text-danger">
            {formError}
          </p>
        )}
      </div>
    );
  }

  // --- gallery view ---------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-page-title font-extrabold text-text">Chạy thử</h1>
        <p className="text-small text-muted">
          Chọn một mẫu, nhập thông tin như khách rồi chạy đúng luồng tạo video để xem agent làm gì. Chỉ dùng nội bộ.
        </p>
      </header>

      {loadError && (
        <div role="alert">
          <StatusView
            tone="error"
            title="Chưa tải được danh sách mẫu."
            detail={loadError}
            actions={<Button onClick={() => window.location.reload()}>Thử lại</Button>}
          />
        </div>
      )}

      {!loadError && loading && <TemplatePickerSkeleton />}

      {!loadError && !loading && templates.length === 0 && (
        <p className="py-10 text-center text-body text-muted">Chưa có mẫu hợp lệ để chạy thử.</p>
      )}

      {!loadError && templates.length > 0 && <TemplatePicker templates={templates} onSelect={openTemplate} />}

      {selected && (
        <RunDialog
          template={selected}
          input={input}
          onChange={setInput}
          files={files}
          busy={starting}
          error={formError}
          imageUrl={imageUrl}
          onSubmit={(sent) => void start(selected, sent)}
          onClose={() => setSelectedSlug(null)}
        />
      )}
    </div>
  );
}
