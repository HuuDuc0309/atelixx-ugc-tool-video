'use client';

// Admin template list (contracts/05): every template folder, including invalid ones, so anh Thiện
// can open and fix them. Create = slug + name + optional copy source.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileWarning, Plus, Trash2 } from 'lucide-react';
import { SLUG_REGEX, type AdminTemplateDto } from '@ugc/core';
import { api } from '@/lib/api';
import { errorMessage, isApiError } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { StatusView } from '@/components/ui/status-view';
import { useToast } from '@/components/ui/toast';
import { AdminField, AdminSelect, AdminTextInput } from './admin-controls';
import { TemplateMediaControl } from './template-cover-control';

/** `2026-12-17T09:30:00.000Z` → `17/12/2026 09:30` (admin only, exact time matters). */
export function formatAdminTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Client-side slug check shared by create + edit (same regex the api enforces). */
export function slugError(slug: string): string | null {
  if (!slug) return 'Nhập mã mẫu.';
  if (!SLUG_REGEX.test(slug)) return 'Chữ thường, số và dấu gạch ngang, 2–49 ký tự.';
  return null;
}

type CreateState = {
  open: boolean;
  slug: string;
  name: string;
  copyFrom: string;
  slugError: string | null;
  nameError: string | null;
  error: string | null;
  busy: boolean;
};

const closedCreate: CreateState = {
  open: false,
  slug: '',
  name: '',
  copyFrom: '',
  slugError: null,
  nameError: null,
  error: null,
  busy: false,
};

/** `preview` / `cover` file name of a list item (invalid items are loose objects). */
function mediaOf(template: AdminTemplateDto, key: 'preview' | 'cover'): string | undefined {
  const value = (template as Record<string, unknown>)[key];
  return typeof value === 'string' && value ? value : undefined;
}

/** Warning-coloured button classes (Button has no danger variant). */
export const DANGER_BUTTON = 'border-danger/60 text-danger hover:bg-danger/10';

/**
 * T-916: confirm deleting a template. The admin must type the slug back before the button
 * works; the api checks the same `confirmSlug` and refuses while a video of it is running.
 */
export function DeleteTemplateDialog({
  slug,
  name,
  onClose,
  onDeleted,
}: {
  slug: string;
  name: string;
  onClose(): void;
  onDeleted(): void;
}) {
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function confirm() {
    if (busyRef.current || typed !== slug) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api.admin.deleteTemplate(slug, typed);
      toast.show(`Đã xoá mẫu "${name}".`, 'success');
      const shared = [...res.sharedRefs.skills, ...res.sharedRefs.rules];
      if (shared.length > 0) {
        toast.show(`Kỹ năng/quy tắc dùng chung vẫn còn: ${shared.join(', ')}.`, 'info');
      }
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75" aria-hidden onClick={() => !busy && onClose()} />
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Xoá mẫu"
        className="relative w-full max-w-md space-y-4 rounded-card border border-border bg-surface p-5"
        onSubmit={(event) => {
          event.preventDefault();
          void confirm();
        }}
      >
        <h2 className="text-card-title font-bold text-text">Xoá mẫu "{name}"?</h2>
        <p className="text-body text-muted">
          Xoá cả thư mục mẫu (ảnh bìa, video xem trước, ảnh mẫu, hướng dẫn) và mọi bản sao lưu của
          mẫu này. Không khôi phục được. Video khách đã tạo vẫn giữ nguyên.
        </p>
        <AdminField label={`Gõ lại mã mẫu "${slug}" để xác nhận`} htmlFor="delete-confirm">
          <AdminTextInput
            id="delete-confirm"
            value={typed}
            placeholder={slug}
            disabled={busy}
            onChange={setTyped}
          />
        </AdminField>
        {error && (
          <p role="alert" className="text-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Huỷ
          </Button>
          <Button
            type="submit"
            variant="secondary"
            className={DANGER_BUTTON}
            loading={busy}
            disabled={typed !== slug}
          >
            Xoá mẫu
          </Button>
        </div>
      </form>
    </div>
  );
}

export function TemplateList() {
  const router = useRouter();
  const toast = useToast();
  const [templates, setTemplates] = useState<AdminTemplateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [create, setCreate] = useState<CreateState>(closedCreate);
  const creating = useRef(false);
  const [deleting, setDeleting] = useState<{ slug: string; name: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    api.admin.listTemplates().then(
      (res) => {
        if (active) setTemplates(res.templates);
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
  }, [attempt]);

  /** Reflect a stored preview / cover change in the list without reloading. */
  function setTemplateMedia(slug: string, key: 'preview' | 'cover', value: string | undefined) {
    setTemplates((prev) =>
      prev.map((t) => {
        if (t.slug !== slug) return t;
        const { [key]: _old, ...rest } = t as AdminTemplateDto & Record<string, unknown>;
        return (value ? { ...rest, [key]: value } : rest) as AdminTemplateDto;
      }),
    );
  }

  function onDeleted(slug: string) {
    setTemplates((prev) => prev.filter((t) => t.slug !== slug));
    setDeleting(null);
  }

  async function submitCreate() {
    if (creating.current) return;
    const slugProblem = slugError(create.slug.trim());
    const nameProblem = create.name.trim() ? null : 'Nhập tên mẫu.';
    if (slugProblem || nameProblem) {
      setCreate((prev) => ({
        ...prev,
        slugError: slugProblem,
        nameError: nameProblem,
        error: null,
      }));
      return;
    }

    creating.current = true;
    setCreate((prev) => ({ ...prev, busy: true, error: null }));
    try {
      const { template } = await api.admin.createTemplate({
        slug: create.slug.trim(),
        name: create.name.trim(),
        copyFrom: create.copyFrom || undefined,
      });
      toast.show('Đã tạo mẫu mới. Đang mở để sửa…', 'success');
      router.push(`/templates/${encodeURIComponent(template.slug)}`);
      // Keep the lock until navigation unmounts this screen.
    } catch (err) {
      creating.current = false;
      const message =
        isApiError(err) && err.status === 409 ? 'Mã mẫu này đã có. Chọn mã khác.' : errorMessage(err);
      setCreate((prev) => ({ ...prev, busy: false, error: message }));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-page-title font-extrabold text-text">Mẫu video</h1>
          <p className="text-small text-muted">
            {loading ? 'Đang tải…' : `${templates.length} mẫu`}
          </p>
        </div>
        {!create.open && (
          <Button variant="primary" icon={<Plus className="size-5" aria-hidden />} onClick={() => setCreate({ ...closedCreate, open: true })}>
            Tạo mẫu mới
          </Button>
        )}
      </div>

      {create.open && (
        <Card title="Tạo mẫu mới">
          <form
            className="grid gap-4 sm:grid-cols-2"
            aria-label="Tạo mẫu mới"
            onSubmit={(event) => {
              event.preventDefault();
              void submitCreate();
            }}
          >
            <AdminField label="Mã mẫu" htmlFor="new-slug" hint="Chữ thường, số, gạch ngang. VD: counter-promo" error={create.slugError ?? undefined}>
              <AdminTextInput
                id="new-slug"
                value={create.slug}
                maxLength={49}
                placeholder="vd: khuyen-mai-thang-12"
                onChange={(value) => setCreate((prev) => ({ ...prev, slug: value, slugError: null }))}
              />
            </AdminField>
            <AdminField label="Tên mẫu" htmlFor="new-name" hint="Tên khách thấy ở trang chủ" error={create.nameError ?? undefined}>
              <AdminTextInput
                id="new-name"
                value={create.name}
                maxLength={80}
                placeholder="vd: Khuyến mãi tháng 12"
                onChange={(value) => setCreate((prev) => ({ ...prev, name: value, nameError: null }))}
              />
            </AdminField>
            <AdminField label="Copy từ mẫu" htmlFor="new-copy" hint="Bỏ trống = mẫu trống" className="sm:col-span-2">
              <AdminSelect
                id="new-copy"
                value={create.copyFrom}
                options={[
                  { value: '', label: 'Không copy' },
                  ...templates.map((t) => ({
                    value: t.slug,
                    label: `${t.name ?? t.slug} (${t.slug})`,
                  })),
                ]}
                onChange={(value) => setCreate((prev) => ({ ...prev, copyFrom: value }))}
              />
            </AdminField>
            {create.error && (
              <p role="alert" className="text-body text-danger sm:col-span-2">
                {create.error}
              </p>
            )}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button
                variant="ghost"
                disabled={create.busy}
                onClick={() => setCreate(closedCreate)}
              >
                Huỷ
              </Button>
              <Button type="submit" variant="primary" loading={create.busy}>
                Tạo mẫu
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && (
        <div role="status" aria-label="Đang tải mẫu">
          <Card>
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-field bg-surface-2" />
              ))}
            </div>
          </Card>
        </div>
      )}

      {!loading && loadError && (
        <div role="alert">
          <StatusView
            tone="error"
            title="Chưa tải được danh sách mẫu."
            detail={loadError}
            actions={<Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>}
          />
        </div>
      )}

      {!loading && !loadError && templates.length === 0 && (
        <Card className="text-center text-muted">Chưa có mẫu nào. Tạo mẫu đầu tiên ở trên.</Card>
      )}

      {!loading && !loadError && templates.length > 0 && (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {templates.map((template) => (
            <li
              key={template.slug}
              className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <Link
                href={`/templates/${encodeURIComponent(template.slug)}`}
                className="flex min-w-0 flex-1 flex-col gap-2 rounded-field transition hover:opacity-80 focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-body font-semibold text-text">{template.name ?? template.slug}</span>
                  <span className="font-mono text-small text-muted">{template.slug}</span>
                  {template.valid ? (
                    <Chip tone="success">Hợp lệ</Chip>
                  ) : (
                    <Chip tone="danger" icon={<FileWarning className="size-3.5" aria-hidden />}>
                      Có lỗi
                    </Chip>
                  )}
                  {'enabled' in template && (
                    <Chip tone={template.enabled ? 'primary' : 'neutral'}>
                      {template.enabled ? 'Đang hiện' : 'Đang ẩn'}
                    </Chip>
                  )}
                  {template.valid && template.voice && <Chip tone="primary">Có giọng đọc</Chip>}
                </div>
                {template.valid ? (
                  <p className="text-small text-muted">
                    Lưu lần cuối: {formatAdminTime(template.version)}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1">
                    <p className="text-small text-muted">Lưu lần cuối: {formatAdminTime(template.version)}</p>
                    <p className="text-small text-danger">Cần sửa {template.errors.length} lỗi để dùng được mẫu này.</p>
                  </div>
                )}
              </Link>
              <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                <TemplateMediaControl
                  slug={template.slug}
                  cover={mediaOf(template, 'cover')}
                  preview={mediaOf(template, 'preview')}
                  disabled={!template.valid}
                  onCoverChange={(cover) => setTemplateMedia(template.slug, 'cover', cover)}
                  onPreviewChange={(preview) => setTemplateMedia(template.slug, 'preview', preview)}
                />
                {!template.valid && (
                  <p className="mt-1 text-small text-muted">Sửa lỗi mẫu trước khi đổi ảnh bìa hoặc video.</p>
                )}
                <Button
                  variant="secondary"
                  className={DANGER_BUTTON}
                  icon={<Trash2 className="size-4" aria-hidden />}
                  aria-label={`Xoá mẫu ${template.name ?? template.slug}`}
                  onClick={() => setDeleting({ slug: template.slug, name: template.name ?? template.slug })}
                >
                  Xoá mẫu
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {deleting && (
        <DeleteTemplateDialog
          slug={deleting.slug}
          name={deleting.name}
          onClose={() => setDeleting(null)}
          onDeleted={() => onDeleted(deleting.slug)}
        />
      )}

      {!loading && !loadError && templates.some((t) => !t.valid) && (
        <p className="text-small text-muted">
          Mẫu "Có lỗi" vẫn mở và sửa được; khách chỉ thấy mẫu hợp lệ và đang hiện.
        </p>
      )}
    </div>
  );
}
