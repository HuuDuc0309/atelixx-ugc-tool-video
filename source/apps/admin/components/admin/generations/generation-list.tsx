'use client';

// /generations — log of every video generation (contracts/05 GET /api/admin/generations).
// Filters server-side (template, video model, LLM model, status), cursor paging, a detail drawer
// with the master prompt + video, and a side-by-side compare of two generations.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronRight, X } from 'lucide-react';
import type { GenerationLogDto, GenerationStatus } from '@ugc/core';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import type { ListGenerationsParams } from '@/lib/api-types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { StatusView } from '@/components/ui/status-view';
import { AdminField, AdminSelect } from '../admin-controls';
import { formatAdminTime } from '../template-list';
import { GenerationDetail } from './generation-detail';
import {
  GENERATION_STATUSES,
  formatCost,
  formatElapsed,
  generationStatusLabel,
  generationStatusTone,
} from './format';

const PAGE_SIZE = 50;

type Filters = {
  templateSlug: string;
  model: string;
  agentModel: string;
  status: string;
};

const NO_FILTERS: Filters = { templateSlug: '', model: '', agentModel: '', status: '' };

type FilterOptions = {
  templates: string[];
  videoModels: string[];
  llmModels: string[];
};

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function toParams(filters: Filters, cursor?: string | null): ListGenerationsParams {
  return {
    limit: PAGE_SIZE,
    ...(filters.templateSlug ? { templateSlug: filters.templateSlug } : {}),
    ...(filters.model ? { model: filters.model } : {}),
    ...(filters.agentModel ? { agentModel: filters.agentModel } : {}),
    ...(filters.status ? { status: filters.status as GenerationStatus } : {}),
    ...(cursor ? { cursor } : {}),
  };
}

export function GenerationList() {
  const [items, setItems] = useState<GenerationLogDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [options, setOptions] = useState<FilterOptions>({ templates: [], videoModels: [], llmModels: [] });

  const [selected, setSelected] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');

  // Filter choices come from the api lists; any failure just leaves the select empty ("Tất cả").
  useEffect(() => {
    let active = true;
    Promise.all([
      api.admin.listTemplates().catch(() => ({ templates: [] })),
      api.admin.listVideoModels().catch(() => ({ models: [] })),
      api.admin.listLlmModels().catch(() => ({ models: [] })),
    ]).then(([templates, video, llm]) => {
      if (!active) return;
      setOptions({
        templates: uniqueSorted(templates.templates.map((t) => t.slug)),
        videoModels: uniqueSorted(video.models.map((m) => m.model)),
        llmModels: uniqueSorted(llm.models.map((m) => m.id)),
      });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    api.admin.listGenerations(toParams(filters)).then(
      (res) => {
        if (!active) return;
        setItems(res.items);
        setNextCursor(res.nextCursor);
      },
      (err) => {
        if (!active) return;
        // Never show rows from the previous filter under the new one.
        setItems([]);
        setNextCursor(null);
        setLoadError(errorMessage(err));
      },
    ).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [filters, attempt]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const res = await api.admin.listGenerations(toParams(filters, nextCursor));
      setItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }

  const filtered = useMemo(
    () => Object.values(filters).some(Boolean),
    [filters],
  );

  const templateOptions = useMemo(
    () => uniqueSorted([...options.templates, ...items.map((i) => i.templateSlug)]),
    [options.templates, items],
  );
  const videoModelOptions = useMemo(
    () => uniqueSorted([...options.videoModels, ...items.map((i) => i.model)]),
    [options.videoModels, items],
  );
  const llmModelOptions = useMemo(
    () =>
      uniqueSorted([
        ...options.llmModels,
        ...items.map((i) => i.agentModel ?? '').filter(Boolean),
      ]),
    [options.llmModels, items],
  );

  const compareOptions = useMemo(
    () =>
      items.map((item) => ({
        value: item.id,
        label: `${formatAdminTime(item.createdAt)} · ${item.templateSlug} · ${item.model}${
          item.agentModel ? ` · ${item.agentModel}` : ''
        }`,
      })),
    [items],
  );

  function updateFilter(key: keyof Filters, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  // Escape closes the detail drawer.
  useEffect(() => {
    if (!selected) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelected(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-page-title font-extrabold text-text">Lượt tạo video</h1>
          <p className="text-small text-muted">
            {loading ? 'Đang tải…' : `${items.length} lượt${nextCursor ? '+' : ''}`}
          </p>
        </div>
        <Button
          variant={compare ? 'primary' : 'secondary'}
          icon={<ArrowLeftRight className="size-4" aria-hidden />}
          aria-pressed={compare}
          onClick={() => setCompare((v) => !v)}
        >
          So sánh
        </Button>
      </header>

      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AdminField label="Mẫu" htmlFor="f-template">
            <AdminSelect
              id="f-template"
              value={filters.templateSlug}
              options={[
                { value: '', label: 'Tất cả mẫu' },
                ...templateOptions.map((slug) => ({ value: slug, label: slug })),
              ]}
              onChange={(value) => updateFilter('templateSlug', value)}
            />
          </AdminField>
          <AdminField label="Model video" htmlFor="f-model">
            <AdminSelect
              id="f-model"
              value={filters.model}
              options={[
                { value: '', label: 'Tất cả model video' },
                ...videoModelOptions.map((model) => ({ value: model, label: model })),
              ]}
              onChange={(value) => updateFilter('model', value)}
            />
          </AdminField>
          <AdminField label="Model LLM" htmlFor="f-agent">
            <AdminSelect
              id="f-agent"
              value={filters.agentModel}
              options={[
                { value: '', label: 'Tất cả model LLM' },
                ...llmModelOptions.map((model) => ({ value: model, label: model })),
              ]}
              onChange={(value) => updateFilter('agentModel', value)}
            />
          </AdminField>
          <AdminField label="Trạng thái" htmlFor="f-status">
            <AdminSelect
              id="f-status"
              value={filters.status}
              options={[
                { value: '', label: 'Mọi trạng thái' },
                ...GENERATION_STATUSES.map((status) => ({
                  value: status,
                  label: generationStatusLabel(status),
                })),
              ]}
              onChange={(value) => updateFilter('status', value)}
            />
          </AdminField>
        </div>
        {filtered && (
          <div className="mt-3 flex justify-end">
            <Button variant="ghost" onClick={() => setFilters(NO_FILTERS)}>
              Bỏ lọc
            </Button>
          </div>
        )}
      </Card>

      {compare && (
        <Card title="So sánh 2 lượt">
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Lượt A" htmlFor="c-a">
              <AdminSelect
                id="c-a"
                value={compareA}
                placeholder="Chọn lượt"
                options={compareOptions.filter((o) => o.value !== compareB)}
                onChange={setCompareA}
              />
            </AdminField>
            <AdminField label="Lượt B" htmlFor="c-b">
              <AdminSelect
                id="c-b"
                value={compareB}
                placeholder="Chọn lượt"
                options={compareOptions.filter((o) => o.value !== compareA)}
                onChange={setCompareB}
              />
            </AdminField>
          </div>
          {compareA && compareB ? (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {[compareA, compareB].map((id, index) => (
                <div key={id} className="rounded-card border border-border bg-surface-2/40 p-4">
                  <h3 className="mb-3 text-body font-bold text-text">Lượt {index === 0 ? 'A' : 'B'}</h3>
                  <GenerationDetail id={id} compact />
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-small text-muted">
              Chọn 2 lượt trong danh sách bên dưới để so sánh cạnh nhau.
            </p>
          )}
        </Card>
      )}

      {loading && (
        <div role="status" aria-label="Đang tải lượt tạo">
          <Card>
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-field bg-surface-2" />
              ))}
            </div>
          </Card>
        </div>
      )}

      {!loading && loadError && items.length === 0 && (
        <div role="alert">
          <StatusView
            tone="error"
            title="Chưa tải được danh sách lượt tạo."
            detail={loadError}
            actions={<Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>}
          />
        </div>
      )}

      {!loading && !loadError && items.length === 0 && (
        <Card className="text-center text-muted">
          {filtered ? 'Không có lượt nào khớp bộ lọc.' : 'Chưa có lượt tạo video nào.'}
        </Card>
      )}

      {!loading && items.length > 0 && (
        <div className="overflow-x-auto rounded-card border border-border bg-surface">
          <table className="w-full text-small">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th scope="col" className="px-4 py-2.5 font-medium">Thời gian</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Mẫu</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Model video</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Model LLM</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Trạng thái</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Chi phí (USD)</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Thời gian chạy</th>
                <th scope="col" className="px-4 py-2.5">
                  <span className="sr-only">Mở</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-border/60 transition last:border-0 hover:bg-surface-2"
                >
                  <td className="px-4 py-2.5 text-text">{formatAdminTime(item.createdAt)}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-mono text-text">{item.templateSlug}</span>
                    {item.templateVersion && (
                      <span className="ml-2 text-muted">{formatAdminTime(item.templateVersion)}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-text">
                    {item.provider}/{item.model}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-text">{item.agentModel ?? '—'}</td>
                  <td className="px-4 py-2.5">
                    <Chip tone={generationStatusTone(item.status)}>
                      {generationStatusLabel(item.status)}
                    </Chip>
                  </td>
                  <td className="px-4 py-2.5 text-text">
                    {formatCost(item.actualCostUsd, item.estimatedCostUsd)}
                  </td>
                  <td className="px-4 py-2.5 text-text">{formatElapsed(item.durationMs)}</td>
                  <td className="px-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => setSelected(item.id)}
                      aria-label={`Xem lượt ${formatAdminTime(item.createdAt)}`}
                      className="flex size-9 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text"
                    >
                      <ChevronRight className="size-4" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && nextCursor && (
        <div className="flex justify-center">
          <Button loading={loadingMore} onClick={() => void loadMore()}>
            Tải thêm
          </Button>
        </div>
      )}
      {!loading && loadError && items.length > 0 && (
        <p role="alert" className="text-small text-danger">
          {loadError}
        </p>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-bg/60" role="dialog" aria-modal="true" aria-label="Chi tiết lượt tạo">
          <button
            type="button"
            aria-label="Đóng chi tiết"
            className="absolute inset-0 cursor-default"
            onClick={() => setSelected(null)}
          />
          <aside className="relative flex h-full w-full max-w-3xl flex-col overflow-y-auto border-l border-border bg-surface p-5">
            <header className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-card-title font-bold text-text">Chi tiết lượt tạo</h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Đóng"
                className="flex size-10 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text"
              >
                <X className="size-5" aria-hidden />
              </button>
            </header>
            <GenerationDetail id={selected} />
          </aside>
        </div>
      )}
    </div>
  );
}
