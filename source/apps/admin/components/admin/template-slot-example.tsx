'use client';

// "Ảnh ví dụ" of one image slot in the template editor (T-936): the picture the customer sees next to
// that upload slot. Upload / change / remove apply at once (like "Ảnh cố định"); no "Lưu" needed. The
// slot itself must already be saved, because the api writes into the stored template.json.
import { useState } from 'react';
import type { ImageSlot } from '@ugc/core';
import { adminFileUrl, api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { COVER_ACCEPT, validateCoverFile } from '@/lib/template-preview';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

const PICK_BUTTON =
  'inline-flex min-h-11 items-center rounded-full border border-border bg-surface-2 px-5 text-body font-semibold text-text transition ';

type Props = {
  slug: string;
  /** Slot as currently in the draft. */
  slot: ImageSlot;
  /** Slot with the same key in the saved template.json, if any. */
  savedSlot: ImageSlot | undefined;
  /** Another example upload/removal is running (they all rewrite template.json). */
  busy: boolean;
  onBusyChange(busy: boolean): void;
  /** Stored in template.json: mirror it in the draft + saved snapshot. */
  onStored(slotKey: string, example: string | undefined): void;
  error?: string | undefined;
};

export function TemplateSlotExample({ slug, slot, savedSlot, busy, onBusyChange, onStored, error }: Props) {
  const toast = useToast();
  // Cache buster: the file name stays the same when the picture is replaced.
  const [version, setVersion] = useState(() => Date.now());
  const [broken, setBroken] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const ready = savedSlot !== undefined && savedSlot.example === slot.example;
  const locked = busy || !ready;
  const name = slot.label || slot.key;
  const url = slot.example ? `${adminFileUrl(`${slug}/${slot.example}`)}&t=${version}` : null;

  async function run(task: () => Promise<string | undefined>, done: string) {
    setWorking(true);
    onBusyChange(true);
    try {
      onStored(slot.key, await task());
      setVersion(Date.now());
      setBroken(null);
      toast.show(done, 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setWorking(false);
      onBusyChange(false);
    }
  }

  function pick(file: File) {
    const problem = validateCoverFile(file); // same image rules as the cover
    if (problem) return toast.show(problem, 'error');
    void run(
      async () => (await api.admin.uploadSlotExample(slug, slot.key, file)).example ?? undefined,
      'Đã lưu ảnh ví dụ.',
    );
  }

  function remove() {
    if (!window.confirm(`Xoá ảnh ví dụ của ô "${name}"?`)) return;
    void run(async () => {
      await api.admin.deleteSlotExample(slug, slot.key);
      return undefined;
    }, 'Đã xoá ảnh ví dụ.');
  }

  return (
    <div role="group" aria-label={`Ảnh ví dụ của ${name}`} className="mt-3 flex flex-wrap items-center gap-3">
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-field border border-border bg-surface text-center text-small text-muted">
        {!url ? (
          'Chưa có'
        ) : broken === url ? (
          'Không mở được'
        ) : (
          <img src={url} alt="" className="size-full object-cover" onError={() => setBroken(url)} />
        )}
      </div>
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-small font-medium text-text">Ảnh ví dụ</p>
        <p className="text-small text-muted">
          {ready
            ? 'Khách sẽ thấy ảnh này để biết cần chụp gì. Tải xong là lưu ngay.'
            : 'Bấm Lưu trước, rồi thêm ảnh ví dụ cho ô này.'}
        </p>
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <label className={PICK_BUTTON + (locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-border/60')}>
          {working ? 'Đang tải…' : slot.example ? 'Đổi' : 'Tải lên'}
          <input
            type="file"
            accept={COVER_ACCEPT}
            className="sr-only"
            disabled={locked}
            aria-label={`${slot.example ? 'Đổi' : 'Tải lên'} ảnh ví dụ ${name}`}
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) pick(picked);
            }}
          />
        </label>
        {slot.example && (
          <Button variant="ghost" disabled={locked} aria-label={`Xoá ảnh ví dụ ${name}`} onClick={remove}>
            Xoá
          </Button>
        )}
      </div>
    </div>
  );
}
