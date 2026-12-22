'use client';

// /agent — the agent's default LLM model + run limits (config/agent.json) and the video
// models with their key status (contracts/05: /llm-models, /video-models, PUT /files).
// Changing the default model here makes the next run log the new `agentModel`.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { AdminVideoModelDto, LlmModelDto } from '@ugc/core';
import { api } from '@/lib/api';
import { errorMessage, isApiError } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { StatusView } from '@/components/ui/status-view';
import { useToast } from '@/components/ui/toast';
import { AdminField, AdminSectionHeader, AdminSelect, AdminTextInput, AdminTextarea } from '@/components/admin/admin-controls';
import {
  AGENT_CONFIG_PATH,
  MAX_EXTRA_SYSTEM_PROMPT,
  ROUTER_DASHBOARD_URL,
  agentConfigJson,
  emptyAgentDraft,
  parseAgentConfig,
  validateAgentDraft,
  type AgentConfigDraft,
} from './agent-config';
import { formatDurations } from '@/components/admin/generations/format';

type LlmState = {
  models: LlmModelDto[];
  loading: boolean;
  error: string | null;
};

function countRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return 'chưa công bố';
  if (min === max) return String(max);
  return `${min ?? '?'}–${max ?? '?'}`;
}

function providerPrice(model: AdminVideoModelDto): string {
  const pricing = model.pricing.provider;
  if (pricing.rates?.length) {
    return pricing.rates
      .map((rate) => {
        const resolution =
          typeof rate.conditions.resolution === 'string' ? ` · ${rate.conditions.resolution}` : '';
        return `${rate.amount} ${rate.currency}/${rate.unit}${resolution}`;
      })
      .join('; ');
  }
  return pricing.formula ?? 'Nhà cung cấp chưa công bố';
}

function internalPrice(model: AdminVideoModelDto): string {
  const { perSec, byResolution } = model.pricing.internal;
  const parts: string[] = [];
  if (byResolution) {
    parts.push(...Object.entries(byResolution).map(([resolution, rate]) => `${resolution} ${rate}`));
  }
  if (perSec !== null) parts.push(byResolution ? `mặc định ${perSec}` : String(perSec));
  return parts.length > 0 ? `${parts.join(' · ')} credit/giây` : '? credit/giây';
}

function promptLimit(model: AdminVideoModelDto): string {
  const { minChars, maxChars } = model.prompt;
  if (minChars === null && maxChars === null) return 'chưa công bố';
  return `${minChars ?? '?'}–${maxChars ?? '?'} ký tự`;
}

const LIMIT_SOURCE: Record<string, string> = { env: 'env VIDEO_LIMITS', catalog: 'tài liệu', default: 'mặc định' };

/** T-921: what the api really runs the model at (read-only; the provider limit minus 1). */
function runLimits(model: AdminVideoModelDto): string {
  const effective = model.effectiveLimits;
  if (!effective) return 'chưa có';
  return `${effective.concurrency} song song · ${effective.perMin}/phút`;
}

function runLimitsNote(model: AdminVideoModelDto): string {
  const effective = model.effectiveLimits;
  if (!effective) return '';
  const declared = effective.declared;
  const raw = [
    declared.concurrency !== null ? `${declared.concurrency} song song` : null,
    declared.perMin !== null ? `${declared.perMin}/phút` : null,
  ].filter(Boolean);
  const origin = LIMIT_SOURCE[effective.source.concurrency] ?? effective.source.concurrency;
  const verified = model.limits ? (model.limits.verified ? '' : ' · chưa xác minh') : '';
  return raw.length > 0 ? `Giới hạn gốc ${raw.join(', ')} (${origin}), chạy trừ 1${verified}` : `Giới hạn chưa rõ, dùng mặc định${verified}`;
}

export function AgentSettings() {
  const toast = useToast();
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AgentConfigDraft | null>(null);
  const [savedJson, setSavedJson] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [llm, setLlm] = useState<LlmState>({ models: [], loading: true, error: null });
  const [videoModels, setVideoModels] = useState<AdminVideoModelDto[]>([]);
  const [videoLoading, setVideoLoading] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveAttempted, setSaveAttempted] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    api.admin.readFile(AGENT_CONFIG_PATH).then(
      (res) => {
        if (!active) return;
        const { draft: next, error } = parseAgentConfig(res.content);
        setDraft(next);
        setSavedJson(agentConfigJson(next));
        setFileError(error);
        setSaveError(null);
      },
      (err) => {
        if (!active) return;
        // No config yet: start from defaults, the first save creates the file.
        if (isApiError(err) && err.status === 404) {
          const next = emptyAgentDraft();
          setDraft(next);
          setSavedJson(agentConfigJson(next));
          setFileError(null);
          setSaveError(null);
          return;
        }
        setLoadError(errorMessage(err));
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    setLlm((prev) => ({ ...prev, loading: true, error: null }));
    api.admin.listLlmModels().then(
      (res) => {
        if (active) setLlm({ models: res.models, loading: false, error: null });
      },
      (err) => {
        // Router down: the rest of the screen still works, the model picker falls back to the
        // current value so the file stays editable.
        if (!active) return;
        setLlm({ models: [], loading: false, error: errorMessage(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    setVideoLoading(true);
    setVideoError(null);
    api.admin.listVideoModels().then(
      (res) => {
        if (active) setVideoModels(res.models);
      },
      (err) => {
        if (!active) return;
        setVideoModels([]);
        setVideoError(errorMessage(err));
      },
    ).finally(() => {
      if (active) setVideoLoading(false);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  const issues = useMemo(
    () => (draft ? validateAgentDraft(draft, llm.models.map((m) => m.id)) : {}),
    [draft, llm.models],
  );
  const dirty = draft !== null && savedJson !== null && agentConfigJson(draft) !== savedJson;
  // Errors appear once the admin edits (or tries to save), not on a fresh blank config.
  const showIssues = dirty || saveAttempted;

  function update(patch: Partial<AgentConfigDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setSaveError(null);
  }

  async function save() {
    if (!draft || savingRef.current) return;
    setSaveAttempted(true);
    if (Object.keys(issues).length > 0) {
      setSaveError('Còn lỗi cần sửa trước khi lưu.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    const json = agentConfigJson(draft);
    try {
      await api.admin.writeFile(AGENT_CONFIG_PATH, json);
      setSavedJson(json);
      setFileError(null);
      toast.show('Đã lưu cấu hình agent.', 'success');
    } catch (err) {
      setSaveError(
        isApiError(err) && err.status === 422
          ? 'Cấu hình chưa hợp lệ nên chưa được lưu.'
          : errorMessage(err),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <StatusView
        tone="error"
        title="Không mở được cấu hình agent"
        detail={loadError}
        actions={<Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>}
      />
    );
  }

  if (!draft) {
    return <StatusView tone="running" title="Đang mở cấu hình…" />;
  }

  const modelOptions = llm.models.map((m) => ({
    value: m.id,
    label: m.ownedBy ? `${m.id} · ${m.ownedBy}` : m.id,
  }));
  // Keep the saved model selectable even when 9router cannot be reached right now.
  const modelListed = llm.models.some((m) => m.id === draft.defaultModel);
  if (!modelListed && draft.defaultModel) {
    modelOptions.unshift({ value: draft.defaultModel, label: `${draft.defaultModel} (đang dùng)` });
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-page-title font-extrabold text-text">Agent</h1>
          <p className="text-small text-muted">
            Model mặc định viết prompt và giới hạn lượt chạy. Lưu là lần tạo video sau dùng ngay.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <Chip tone="primary">Chưa lưu</Chip>}
          <Button variant="primary" loading={saving} disabled={!dirty} onClick={() => void save()}>
            Lưu
          </Button>
        </div>
      </header>

      {(saveError || fileError) && (
        <p role="alert" className="rounded-field border border-danger/40 bg-danger/10 px-4 py-3 text-body text-danger">
          {saveError ?? fileError}
        </p>
      )}

      <Card>
        <AdminSectionHeader
          title="Model LLM"
          hint="9router chọn model viết prompt; mẫu có thể ghi đè riêng."
          action={
            <a
              href={ROUTER_DASHBOARD_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 text-small text-muted transition hover:text-text"
            >
              <ExternalLink className="size-4" aria-hidden />
              9router
            </a>
          }
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <AdminField
            label="Model mặc định"
            htmlFor="agent-model"
            hint={
              llm.loading
                ? 'Đang tải danh sách model…'
                : llm.error
                  ? 'Không lấy được danh sách model từ 9router — vẫn lưu được model đang dùng.'
                  : `${llm.models.length} model trên 9router`
            }
            error={showIssues ? issues.defaultModel : undefined}
          >
            <AdminSelect
              id="agent-model"
              value={draft.defaultModel}
              placeholder="Chọn model"
              options={modelOptions}
              onChange={(defaultModel) => update({ defaultModel })}
            />
          </AdminField>
          <AdminField label="Số lượt tối đa" htmlFor="agent-turns" hint="1–50" error={showIssues ? issues.maxTurns : undefined}>
            <AdminTextInput
              id="agent-turns"
              type="number"
              inputMode="numeric"
              value={draft.maxTurns}
              onChange={(maxTurns) => update({ maxTurns })}
            />
          </AdminField>
        </div>
        {llm.error && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="text-small text-danger">{llm.error}</p>
            <Button variant="ghost" icon={<RefreshCw className="size-4" aria-hidden />} onClick={() => setAttempt((n) => n + 1)}>
              Tải lại
            </Button>
          </div>
        )}
      </Card>

      <Card>
        <AdminSectionHeader
          title="Quy tắc chung"
          hint="Ghép vào system prompt của mọi lần chạy."
          action={
            <span className="text-small text-muted">
              {draft.extraSystemPrompt.length}/{MAX_EXTRA_SYSTEM_PROMPT}
            </span>
          }
        />
        <AdminField label="Nội dung" htmlFor="agent-extra" error={showIssues ? issues.extraSystemPrompt : undefined}>
          <AdminTextarea
            id="agent-extra"
            mono
            rows={6}
            maxLength={MAX_EXTRA_SYSTEM_PROMPT}
            value={draft.extraSystemPrompt}
            onChange={(extraSystemPrompt) => update({ extraSystemPrompt })}
          />
        </AdminField>
      </Card>

      <Card
        title="Model video"
        action={
          <span className="text-small text-muted">
            {videoModels.filter((m) => m.configured).length}/{videoModels.length} có key
          </span>
        }
      >
        {videoError && (
          <p role="alert" className="mb-3 text-small text-danger">
            {videoError}
          </p>
        )}
        {!videoError && videoModels.length === 0 && (
          <p className="text-small text-muted">{videoLoading ? 'Đang tải…' : 'Chưa có model video nào.'}</p>
        )}
        {videoModels.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-small">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">Model</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Giới hạn</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Input</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Output</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Giá</th>
                  <th scope="col" className="py-2 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {videoModels.map((model) => (
                  <tr key={`${model.provider}/${model.model}`} className="border-b border-border/60 last:border-0">
                    <td className="py-2 pr-4 align-top">
                      <a
                        href={model.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-text underline-offset-2 hover:underline"
                      >
                        {model.label}
                      </a>
                      <div className="font-mono text-muted">
                        {model.provider}/{model.model}
                      </div>
                      <div className="text-muted">Prompt: {promptLimit(model)}</div>
                    </td>
                    <td className="py-2 pr-4 align-top text-text">
                      <div>
                        {formatDurations(model.durations)} · {model.aspectRatios.join(', ')}
                      </div>
                      <div className="text-muted">
                        Env: {model.requiredEnv.map((group) => group.join(' + ')).join(' hoặc ')}
                      </div>
                      <div>Đang chạy: {runLimits(model)}</div>
                      <div className="max-w-64 text-muted">{runLimitsNote(model)}</div>
                    </td>
                    <td className="py-2 pr-4 align-top text-text">
                      <div>Ảnh {countRange(model.inputs.images.minCount, model.inputs.images.maxCount)}</div>
                      <div>
                        Video {countRange(model.inputs.videos.minCount, model.inputs.videos.maxCount)} ·
                        Audio {countRange(model.inputs.audio.minCount, model.inputs.audio.maxCount)}
                      </div>
                    </td>
                    <td className="py-2 pr-4 align-top text-text">
                      <div>{model.output.resolutions?.join(', ') ?? 'độ phân giải chưa công bố'}</div>
                      <div>
                        {model.output.fps?.join(', ') ?? '?'} fps · audio{' '}
                        {model.output.audio === null ? '?' : model.output.audio ? 'có' : 'không'}
                      </div>
                    </td>
                    <td className="py-2 pr-4 align-top text-text">
                      <div>{providerPrice(model)}</div>
                      <div className="text-muted">
                        Nội bộ: {internalPrice(model)}
                      </div>
                    </td>
                    <td className="py-2 align-top">
                      {!model.available ? (
                        <Chip tone="danger">Chưa khả dụng</Chip>
                      ) : model.configured ? (
                        <Chip tone="success">Đã có key</Chip>
                      ) : (
                        <Chip tone="danger">Thiếu key</Chip>
                      )}
                      {!model.available && model.unavailableReason && (
                        <p className="mt-1 max-w-64 text-muted">{model.unavailableReason}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-small text-muted">
        File: <span className="font-mono">{AGENT_CONFIG_PATH}</span> · mỗi lần lưu tạo bản sao lưu
        (khôi phục ở trang File agent).
      </p>
    </div>
  );
}
