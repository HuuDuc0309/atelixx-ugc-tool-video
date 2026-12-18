'use client';

// Admin debug E2E screen (T-911, contracts/05): run the real customer flow with a timeline
// of what the agent is doing (prompt, tool calls, file reads, assistant message, media job).
// Labels are Vietnamese; the timeline content stays the agent's own (English/JSON) output.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Play, RefreshCw, RotateCcw, Terminal } from 'lucide-react';
import type {
  AdminTemplateDto,
  DebugEventDto,
  DebugRunStatusDto,
  Template,
} from '@ugc/core';
import { api, mediaUrl } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { StatusView } from '@/components/ui/status-view';
import { AdminCheckbox, AdminField, AdminSelect, AdminTextInput, AdminTextarea } from '@/components/admin/admin-controls';

type RunState = {
  projectId: string;
  runId: string;
};

type TimelineEntry = DebugEventDto & { /** client-side order */ };

const KIND_LABELS: Record<DebugEventDto['kind'], string> = {
  prompt: 'Prompt đã nạp',
  assistant: 'Agent trả lời',
  tool_call: 'Gọi tool',
  tool_result: 'Kết quả tool',
  file: 'Đọc file / skill',
  step: 'Bước chạy',
  error: 'Lỗi',
};

const KIND_TONE: Record<DebugEventDto['kind'], 'neutral' | 'primary' | 'success' | 'danger'> = {
  prompt: 'primary',
  assistant: 'success',
  tool_call: 'primary',
  tool_result: 'neutral',
  file: 'neutral',
  step: 'neutral',
  error: 'danger',
};

const STATUS_LABELS: Record<DebugRunStatusDto['runStatus'], string> = {
  queued: 'Đang chờ',
  running: 'Đang chạy',
  completed: 'Xong',
  failed: 'Lỗi',
};

const RUN_POLL_MS = 2500;

function templateList(dtos: AdminTemplateDto[]): Template[] {
  return dtos.flatMap((t) => (t.valid === true ? [t] : []));
}

function parseJson(value: string | null): unknown {
  if (value === null) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/** Pretty-print a debug field, but never explode a long payload. */
function pretty(value: string | null): string {
  const parsed = parseJson(value);
  if (typeof parsed === 'string') return parsed;
  try {
    return JSON.stringify(parsed, null, 2);
  } catch {
    return String(value);
  }
}

export function DebugConsole() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [slug, setSlug] = useState('');
  const [inputValues, setInputValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [stub, setStub] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const [run, setRun] = useState<RunState | null>(null);
  const [status, setStatus] = useState<DebugRunStatusDto | null>(null);
  const [events, setEvents] = useState<TimelineEntry[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  const streamRef = useRef<{ close(): void } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seen = useRef<Set<string>>(new Set());

  const template = useMemo(() => templates.find((t) => t.slug === slug) ?? null, [templates, slug]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.admin.listTemplates().then(
      (res) => {
        if (!active) return;
        const valid = templateList(res.templates);
        setTemplates(valid);
        setSlug((prev) => prev || valid[0]?.slug || '');
      },
      (err) => {
        if (active) setLoadError(errorMessage(err));
      },
    ).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // When the template changes, drop inputs the new template does not declare.
  useEffect(() => {
    if (!template) return;
    setInputValues((prev) => {
      const next: Record<string, string> = {};
      for (const field of template.inputSchema.textFields) next[field.key] = prev[field.key] ?? '';
      return next;
    });
  }, [template]);

  const closeStream = useCallback(() => {
    streamRef.current?.close();
    streamRef.current = null;
  }, []);

  useEffect(() => closeStream, [closeStream]);

  // Follow the run status while it is active (generation cost, video, error).
  useEffect(() => {
    if (!run) return;
    let active = true;
    const tick = async () => {
      try {
        const next = await api.admin.getDebugRun(run.runId);
        if (active) setStatus(next);
      } catch {
        // transient — the next tick retries
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), RUN_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [run]);

  useEffect(() => {
    if (autoScroll) bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [events, autoScroll]);

  function resetTimeline() {
    closeStream();
    seen.current = new Set();
    setEvents([]);
    setStatus(null);
    setStreamError(null);
    setRun(null);
  }

  async function start() {
    if (!template || starting) return;
    setFormError(null);
    // Required fields are validated by the api too; fail fast with a Vietnamese message.
    const missing = template.inputSchema.textFields.find(
      (field) => field.required && (inputValues[field.key] ?? '').trim() === '',
    );
    if (missing) {
      setFormError(`Vui lòng nhập "${missing.label}".`);
      return;
    }

    setStarting(true);
    resetTimeline();
    try {
      const created = await api.admin.createDebugRun({
        templateSlug: template.slug,
        inputValues,
        note,
        stub,
      });
      seen.current = new Set();
      setRun(created);

      // Live timeline (SSE). The stored history is read first so a reconnect never loses it.
      const history = await api.admin.listDebugEvents(created.runId);
      for (const event of history.events) {
        if (seen.current.has(event.id)) continue;
        seen.current.add(event.id);
        setEvents((prev) => [...prev, event]);
      }
      streamRef.current = api.admin.streamDebugRun(
        created.runId,
        (event) => {
          if (seen.current.has(event.id)) return;
          seen.current.add(event.id);
          setEvents((prev) => [...prev, event]);
        },
        () => setStreamError('Mất kết nối trực tiếp — đang thử lại.'),
      );
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  }

  // Top-level videoUrl (admin-only stream route); generation.videoUrl is the same value.
  const videoUrl = mediaUrl(status?.videoUrl ?? status?.generation?.videoUrl ?? null);
  const running = status?.runStatus === 'queued' || status?.runStatus === 'running';

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-page-title font-extrabold text-text">Chạy thử</h1>
          <p className="text-small text-muted">
            Chạy đúng luồng tạo video và xem agent làm gì. Chỉ dùng nội bộ.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {run && (
            <Button
              variant="ghost"
              icon={<Eraser className="size-4" aria-hidden />}
              onClick={resetTimeline}
            >
              Xoá timeline
            </Button>
          )}
          <Button
            variant="primary"
            icon={<Play className="size-4" aria-hidden />}
            loading={starting}
            disabled={!template || starting}
            onClick={() => void start()}
          >
            {run ? 'Chạy lại' : 'Chạy thử'}
          </Button>
        </div>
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

      {!loadError && (
        <Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <AdminField label="Mẫu video" htmlFor="debug-template" hint={loading ? 'Đang tải…' : undefined}>
              <AdminSelect
                id="debug-template"
                value={slug}
                placeholder="Chọn mẫu"
                options={templates.map((t) => ({ value: t.slug, label: `${t.name} (${t.slug})` }))}
                onChange={setSlug}
              />
            </AdminField>
            <div className="flex items-end">
              <AdminCheckbox
                label="Stub gen video (video mẫu, không trừ credit)"
                checked={stub}
                onChange={setStub}
              />
            </div>
          </div>

          {template && template.inputSchema.textFields.length > 0 && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {template.inputSchema.textFields.map((field) => (
                <AdminField
                  key={field.key}
                  label={`${field.label}${field.required ? ' *' : ''}`}
                  htmlFor={`debug-${field.key}`}
                >
                  {field.multiline ? (
                    <AdminTextarea
                      id={`debug-${field.key}`}
                      rows={2}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      value={inputValues[field.key] ?? ''}
                      onChange={(value) => setInputValues((prev) => ({ ...prev, [field.key]: value }))}
                    />
                  ) : (
                    <AdminTextInput
                      id={`debug-${field.key}`}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      value={inputValues[field.key] ?? ''}
                      onChange={(value) => setInputValues((prev) => ({ ...prev, [field.key]: value }))}
                    />
                  )}
                </AdminField>
              ))}
            </div>
          )}

          <div className="mt-4">
            <AdminField label="Ghi chú thêm (không bắt buộc)" htmlFor="debug-note">
              <AdminTextarea
                id="debug-note"
                rows={2}
                maxLength={1000}
                value={note}
                onChange={setNote}
              />
            </AdminField>
          </div>

          <p className="mt-3 text-small text-muted">
            Ảnh tham chiếu lấy từ thư mục mẫu (mỗi ô một ảnh mẫu). Tắt stub sẽ gọi model thật và trừ credit.
          </p>
          {formError && (
            <p role="alert" className="mt-2 text-body text-danger">
              {formError}
            </p>
          )}
        </Card>
      )}

      {run && (
        <Card
          title="Trạng thái"
          action={
            <div className="flex items-center gap-2">
              {status && (
                <Chip tone={status.runStatus === 'failed' ? 'danger' : status.runStatus === 'completed' ? 'success' : 'primary'}>
                  {STATUS_LABELS[status.runStatus]}
                </Chip>
              )}
              {running && <RefreshCw className="size-4 animate-spin text-muted" aria-hidden />}
            </div>
          }
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-small sm:grid-cols-4">
            <div>
              <dt className="text-muted">Video</dt>
              <dd className="font-mono text-text">
                {status?.generation
                  ? `${status.generation.provider}/${status.generation.model}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Chế độ</dt>
              <dd className="text-text">
                {status?.generation ? (status.generation.stub ? 'Stub (video mẫu)' : 'Thật (trừ credit)') : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Chi phí</dt>
              <dd className="text-text">
                {status?.generation
                  ? status.generation.stub
                    ? '0 credit'
                    : `${status.generation.actualCost ?? status.generation.estimatedCost} credit`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Lỗi</dt>
              <dd className="text-text">
                {status?.error ? `${status.error.code}: ${status.error.message}` : '—'}
              </dd>
            </div>
          </dl>

          {videoUrl && (
            <div className="mt-4">
              <video src={videoUrl} controls playsInline className="max-h-[60vh] w-full rounded-card bg-black object-contain" />
            </div>
          )}
        </Card>
      )}

      {run && (
        <Card
          title="Timeline"
          action={
            <label className="inline-flex items-center gap-2 text-small text-muted">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={autoScroll}
                onChange={(event) => setAutoScroll(event.target.checked)}
              />
              Tự cuộn
            </label>
          }
        >
          {streamError && (
            <p role="alert" className="mb-3 text-small text-danger">
              {streamError}
            </p>
          )}
          {events.length === 0 ? (
            <p className="text-small text-muted">Đang chờ agent bắt đầu…</p>
          ) : (
            <ol className="space-y-2" aria-label="Timeline chạy thử">
              {events.map((event) => (
                <li key={event.id} className="rounded-field border border-border bg-surface-2 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone={KIND_TONE[event.kind]}>{KIND_LABELS[event.kind]}</Chip>
                    {event.name && <span className="font-mono text-small text-text">{event.name}</span>}
                    <span className="text-small text-muted">{new Date(event.createdAt).toLocaleTimeString('vi-VN')}</span>
                  </div>
                  {event.input && (
                    <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-field bg-bg/60 p-2 font-mono text-small leading-relaxed text-text">
                      {pretty(event.input)}
                    </pre>
                  )}
                  {event.output && (
                    <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-field bg-bg/60 p-2 font-mono text-small leading-relaxed text-text">
                      {pretty(event.output)}
                    </pre>
                  )}
                </li>
              ))}
            </ol>
          )}
          <div ref={bottomRef} />
          <p className="mt-3 flex items-center gap-1.5 text-small text-muted">
            <Terminal className="size-3.5" aria-hidden />
            Nội dung log là output kỹ thuật của agent (tiếng Anh/JSON).
          </p>
        </Card>
      )}

      {run && !running && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            icon={<RotateCcw className="size-4" aria-hidden />}
            onClick={() => void start()}
          >
            Chạy lại
          </Button>
        </div>
      )}
    </div>
  );
}
