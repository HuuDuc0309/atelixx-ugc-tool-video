'use client';

// ImageSlot for the debug form: same tile as the customer form (copy — admin and web do not
// import each other) plus a `fallback` tile showing the template's sample image, used by the api
// when a required slot gets no upload.
import { useRef, type ChangeEvent } from 'react';
import { Check, ImagePlus, Plus, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ImageSlotItem = { id: string; url: string; alt?: string };

export type ImageSlotProps = {
  label: string;
  hint?: string | undefined;
  images: ImageSlotItem[];
  max: number;
  required?: boolean;
  disabled?: boolean;
  /** Sample image shown while the slot has no upload (the api falls back to it). */
  fallbackUrl?: string | null;
  accept?: string;
  onPick(files: File[]): void;
  onRemove(imageId: string): void;
};

export function ImageSlot({
  label,
  hint,
  images,
  max,
  required = false,
  disabled = false,
  fallbackUrl = null,
  accept = 'image/jpeg,image/png,image/webp',
  onPick,
  onRemove,
}: ImageSlotProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const canAdd = !disabled && images.length < max;
  const isEmpty = images.length === 0;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) onPick(files.slice(0, max - images.length));
    event.target.value = '';
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-body font-medium text-text">
          {label}
          {required && <span className="text-primary"> *</span>}
        </span>
        {max > 1 && (
          <span className="text-small text-muted">
            {images.length}/{max}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {images.map((image) => (
          <div
            key={image.id}
            className="relative aspect-square overflow-hidden rounded-field border border-border bg-surface-2"
          >
            <img src={image.url} alt={image.alt ?? label} className="size-full object-cover" draggable={false} />
            <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-success text-bg">
              <Check className="size-3.5" strokeWidth={3} aria-hidden />
            </span>
            {!disabled && (
              <button
                type="button"
                onClick={() => onRemove(image.id)}
                aria-label={`Bỏ ảnh ${label}`}
                className="absolute left-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-bg/70 text-text backdrop-blur hover:bg-bg"
              >
                <X className="size-4" aria-hidden />
              </button>
            )}
          </div>
        ))}

        {isEmpty && fallbackUrl && (
          <div
            className="relative aspect-square overflow-hidden rounded-field border border-dashed border-border bg-surface-2"
            title="Chưa tải ảnh — dùng ảnh mẫu của mẫu video"
          >
            <img src={fallbackUrl} alt={`${label} (ảnh mẫu)`} className="size-full object-cover opacity-80" draggable={false} />
            <span className="absolute inset-x-0 bottom-0 bg-bg/80 px-2 py-1 text-center text-small text-muted backdrop-blur">
              Ảnh mẫu
            </span>
          </div>
        )}

        {canAdd && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className={cn(
              'flex aspect-square flex-col items-center justify-center gap-1.5 rounded-field border bg-surface-2 text-muted transition hover:text-text',
              isEmpty && required && !fallbackUrl
                ? 'border-2 border-dashed border-primary'
                : 'border-border hover:border-primary/60',
            )}
          >
            {isEmpty ? <ImagePlus className="size-6" aria-hidden /> : <Plus className="size-6" aria-hidden />}
            <span className="text-small">{isEmpty ? 'Tải ảnh' : 'Thêm'}</span>
          </button>
        )}
      </div>

      {hint && isEmpty && <p className="text-small text-muted">{hint}</p>}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={max > 1}
        className="sr-only"
        onChange={handleChange}
        tabIndex={-1}
        aria-hidden
      />
    </div>
  );
}
