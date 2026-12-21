'use client';

// "Ảnh cố định" card of the template editor (T-917): images the template always sends to the
// video model next to the customer's images. The customer never sees them. Add / replace / remove
// are one-step (upload + patch only `fixedReferences` of the stored template.json, like the cover);
// the Vietnamese name and the English role for the agent are ordinary draft edits saved by "Lưu".
import { useState } from 'react';
import type { FixedReference } from '@ugc/core';
import { adminFileUrl, api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import {
  FIXED_REF_ACCEPT,
  addFixedReference,
  removeFixedReference,
  replaceFixedReferenceImage,
  validateFixedImageFile,
  type FixedReferenceChange,
} from '@/lib/template-fixed-refs';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { AdminField, AdminSectionHeader, AdminTextInput, AdminTextarea } from './admin-controls';
import { newFieldKeyError } from './template-draft';

const PICK_BUTTON =
  'inline-flex min-h-11 items-center rounded-full border border-border bg-surface-2 px-5 text-body font-semibold text-text transition ';

type Props = {
  slug: string;
  refs: readonly FixedReference[];
  /** Keys already used by text fields / image slots (a fixed key must be unique across them). */
  usedKeys: readonly string[];
  /** Per-field problems from the draft validation (`fixedReferences.N.label` …). */
  issueFor(path: string): string | undefined;
  /** Edit label / role of one reference in the draft. */
  onPatch(index: number, patch: Partial<Pick<FixedReference, 'label' | 'role'>>): void;
  /** An one-step change was stored in template.json: mirror it in the draft + saved snapshot. */
  onStored(change: FixedReferenceChange): void;
};

export function TemplateFixedReferences({ slug, refs, usedKeys, issueFor, onPatch, onStored }: Props) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [bust, setBust] = useState<Record<string, number>>({});
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState({ key: '', label: '', role: '' });
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const locked = busy !== null;
  const imageUrl = (ref: FixedReference) =>
    `${adminFileUrl(`${slug}/${ref.file}`)}${bust[ref.key] ? `&t=${bust[ref.key]}` : ''}`;

  async function add() {
    const keyProblem = newFieldKeyError(draft.key, [...usedKeys, ...refs.map((r) => r.key)]);
    if (keyProblem) return setFormError(keyProblem);
    if (!draft.label.trim()) return setFormError('Nhập tên gọi cho ảnh.');
    if (!draft.role.trim()) return setFormError('Nhập vai trò của ảnh cho agent (tiếng Anh).');
    if (!file) return setFormError('Chọn một ảnh.');
    const problem = validateFixedImageFile(file);
    if (problem) return setFormError(problem);
    setBusy('add');
    setFormError(null);
    try {
      const ref = await addFixedReference(
        api.admin,
        slug,
        { key: draft.key, label: draft.label.trim(), role: draft.role.trim() },
        file,
      );
      onStored({ kind: 'add', ref });
      setDraft({ key: '', label: '', role: '' });
      setFile(null);
      toast.show('Đã thêm ảnh cố định.', 'success');
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function replace(ref: FixedReference, image: File) {
    const problem = validateFixedImageFile(image);
    if (problem) {
      toast.show(problem, 'error');
      return;
    }
    setBusy(ref.key);
    try {
      const stored = await replaceFixedReferenceImage(api.admin, slug, ref, image);
      if (stored !== ref.file) onStored({ kind: 'file', key: ref.key, file: stored });
      setBust((prev) => ({ ...prev, [ref.key]: Date.now() }));
      setBroken((prev) => ({ ...prev, [ref.key]: false }));
      toast.show('Đã đổi ảnh.', 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function remove(ref: FixedReference) {
    if (!window.confirm(`Xoá ảnh cố định "${ref.label || ref.key}"?`)) return;
    setBusy(ref.key);
    try {
      await removeFixedReference(api.admin, slug, ref);
      onStored({ kind: 'remove', key: ref.key });
      toast.show('Đã xoá ảnh cố định.', 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Ảnh cố định">
      <AdminSectionHeader
        title="Ảnh cố định"
        hint="Luôn gửi kèm cho model, khách không thấy. Thêm/đổi/xoá ảnh áp dụng ngay, không cần bấm Lưu."
      />
      {refs.length === 0 ? (
        <p className="text-small text-muted">Chưa có ảnh cố định.</p>
      ) : (
        <ul className="space-y-3">
          {refs.map((ref, index) => {
            const path = `fixedReferences.${index}`;
            const rowBusy = busy === ref.key;
            return (
              <li key={ref.key} className="rounded-field border border-border bg-surface-2 p-3">
                <div className="flex gap-3">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-field border border-border bg-surface">
                    {broken[ref.key] ? (
                      <div className="flex size-full items-center justify-center px-1 text-center text-small text-muted">
                        Không mở được
                      </div>
                    ) : (
                      <img
                        key={imageUrl(ref)}
                        src={imageUrl(ref)}
                        alt=""
                        className="size-full object-cover"
                        onError={() => setBroken((prev) => ({ ...prev, [ref.key]: true }))}
                      />
                    )}
                  </div>
                  <div className="grid min-w-0 flex-1 gap-3">
                    <AdminField
                      label={`Tên gọi (mã: fixed:${ref.key})`}
                      htmlFor={`fr-label-${index}`}
                      error={issueFor(`${path}.label`) ?? issueFor(`${path}.key`) ?? issueFor(`${path}.file`)}
                    >
                      <AdminTextInput
                        id={`fr-label-${index}`}
                        value={ref.label}
                        maxLength={80}
                        onChange={(label) => onPatch(index, { label })}
                      />
                    </AdminField>
                    <AdminField
                      label="Vai trò cho agent (tiếng Anh)"
                      htmlFor={`fr-role-${index}`}
                      hint="VD: size reference: the 4-pack held in a real adult hand"
                      error={issueFor(`${path}.role`)}
                    >
                      <AdminTextarea
                        id={`fr-role-${index}`}
                        rows={2}
                        maxLength={300}
                        value={ref.role}
                        onChange={(role) => onPatch(index, { role })}
                      />
                    </AdminField>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                  <label
                    className={
                      PICK_BUTTON + (locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-border/60')
                    }
                  >
                    {rowBusy ? 'Đang tải…' : 'Đổi ảnh'}
                    <input
                      type="file"
                      accept={FIXED_REF_ACCEPT}
                      className="sr-only"
                      disabled={locked}
                      aria-label={`Đổi ảnh ${ref.label || ref.key}`}
                      onChange={(event) => {
                        const picked = event.target.files?.[0];
                        event.target.value = '';
                        if (picked) void replace(ref, picked);
                      }}
                    />
                  </label>
                  <Button variant="ghost" disabled={locked} onClick={() => void remove(ref)}>
                    Xoá ảnh
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {issueFor('fixedReferences') && (
        <p role="alert" className="mt-2 text-small text-danger">
          {issueFor('fixedReferences')}
        </p>
      )}

      <div className="mt-3 rounded-field border border-dashed border-border p-3">
        <p className="mb-2 text-small font-medium text-muted">Thêm ảnh cố định</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <AdminTextInput
            aria-label="Mã ảnh cố định mới"
            placeholder="Mã (vd: sizeRef)"
            value={draft.key}
            maxLength={40}
            disabled={locked}
            onChange={(key) => {
              setDraft((prev) => ({ ...prev, key }));
              setFormError(null);
            }}
          />
          <AdminTextInput
            aria-label="Tên gọi ảnh cố định mới"
            placeholder="Tên gọi (tiếng Việt)"
            value={draft.label}
            maxLength={80}
            disabled={locked}
            onChange={(label) => {
              setDraft((prev) => ({ ...prev, label }));
              setFormError(null);
            }}
          />
          <AdminTextarea
            aria-label="Vai trò ảnh cố định mới"
            placeholder="Vai trò cho agent (tiếng Anh), vd: size reference: the 4-pack held in a real adult hand"
            rows={2}
            maxLength={300}
            value={draft.role}
            disabled={locked}
            className="sm:col-span-2"
            onChange={(role) => {
              setDraft((prev) => ({ ...prev, role }));
              setFormError(null);
            }}
          />
          <label
            className={
              PICK_BUTTON +
              'justify-self-start ' +
              (locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-border/60')
            }
          >
            {file ? file.name : 'Chọn ảnh'}
            <input
              type="file"
              accept={FIXED_REF_ACCEPT}
              className="sr-only"
              disabled={locked}
              aria-label="Chọn ảnh cố định mới"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                event.target.value = '';
                setFormError(null);
              }}
            />
          </label>
        </div>
        {formError && (
          <p role="alert" className="mt-1 text-small text-danger">
            {formError}
          </p>
        )}
        <div className="mt-2 flex justify-end">
          <Button loading={busy === 'add'} disabled={locked} onClick={() => void add()}>
            Thêm ảnh
          </Button>
        </div>
      </div>
    </section>
  );
}
