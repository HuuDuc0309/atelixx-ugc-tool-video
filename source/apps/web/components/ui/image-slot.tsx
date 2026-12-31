// ImageSlot: square image upload/preview tile for the project form (contracts/13 §2 step 1).
// Required + empty → dashed primary border. Has image → thumbnail + green tick.
'use client';

import { useRef, type ChangeEvent } from 'react';
import { Check, ImagePlus, Plus, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ExampleImage } from './example-image';

export type ImageSlotItem = {
  id: string;
  /** Displayable url (absolute, data: or blob:). */
  url: string;
  /** Optional alt text. */
  alt?: string;
};

export type ImageSlotProps = {
  label: string;
  hint?: string;
  /** T-936: absolute url of the template's example picture for this slot (view only). */
  exampleUrl?: string | null;
  /** Images already chosen/uploaded for this slot. */
  images: ImageSlotItem[];
  /** The slot's limit (template; bounded by the video model). */
  max: number;
  /** Dashed primary border while the slot is empty and required. */
  required?: boolean;
  /** Disable picking/removing (submitted project). */
  disabled?: boolean;
  /** `accept` for the file input (defaults to images). */
  accept?: string;
  onPick(files: File[]): void;
  onRemove(imageId: string): void;
};

export function ImageSlot({
  label,
  hint,
  exampleUrl,
  images,
  max,
  required = false,
  disabled = false,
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
        <span className="text-body font-medium text-text">{label}</span>
        {max > 1 && (
          <span className="text-small tabular-nums text-muted">
            {images.length}/{max}
          </span>
        )}
      </div>

      <div className="flex items-start gap-3">
        {/* Tiles are 84-104px wide: three per row on a 320px phone, never stretched on desktop. */}
        <div
          className={cn(
            'grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(5.25rem,6.5rem))] gap-3',
            // Beside the example picture a 320px phone only keeps two tiles per row at the small size.
            exampleUrl && 'max-[359px]:grid-cols-[repeat(auto-fill,5.25rem)]',
          )}
        >
          {images.map((image) => (
            <div key={image.id} className="relative aspect-square">
              <div className="size-full overflow-hidden rounded-field border border-border bg-surface-2">
                {/* urls are api/data/blob, so a plain img is correct here */}
                <img
                  src={image.url}
                  alt={image.alt ?? label}
                  className="size-full object-cover"
                  draggable={false}
                  decoding="async"
                />
              </div>
              <span className="absolute bottom-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-success text-bg shadow-card">
                <Check className="size-3.5" strokeWidth={3} aria-hidden />
              </span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onRemove(image.id)}
                  aria-label={`Bỏ ảnh ${label}`}
                  // Visible 28px badge on the tile corner; the ::before grows the touch target to 48px.
                  className="absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full border border-border bg-surface text-text shadow-card transition before:absolute before:-inset-2.5 before:content-[''] hover:border-danger hover:text-danger"
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </div>
          ))}

          {canAdd && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className={cn(
                'flex aspect-square flex-col items-center justify-center gap-1.5 rounded-field text-muted transition hover:text-text active:scale-[0.97]',
                isEmpty && required
                  ? 'border-2 border-dashed border-primary bg-primary/5 hover:bg-primary/10'
                  : 'border border-border bg-surface-2 hover:border-primary/60',
              )}
            >
              {isEmpty ? (
                <ImagePlus className="size-6" strokeWidth={1.75} aria-hidden />
              ) : (
                <Plus className="size-6" strokeWidth={1.75} aria-hidden />
              )}
              <span className="text-small">{isEmpty ? 'Thêm ảnh' : 'Thêm'}</span>
            </button>
          )}
        </div>
        {exampleUrl && <ExampleImage url={exampleUrl} label={label} />}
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
