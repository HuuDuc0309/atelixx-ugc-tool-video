// "Ảnh ví dụ" of an image slot (T-936). The api stores the file and patches `example` of that slot in
// template.json in one step; these helpers mirror the change in the editor's draft + saved snapshot.
import type { ImageSlot } from '@ugc/core';

/** The slot with `example` set, or without the key when undefined (kept last, as `toTemplateJson` writes it). */
export function withSlotExample<T extends ImageSlot>(slot: T, example: string | undefined): T {
  const { example: _previous, ...rest } = slot;
  return (example ? { ...rest, example } : rest) as T;
}

/** Same change applied to a template.json text written by `toTemplateJson`. */
export function setSlotExampleInJson(text: string, slotKey: string, example: string | undefined): string {
  const json = JSON.parse(text) as { inputSchema: { imageSlots: ImageSlot[] } };
  json.inputSchema.imageSlots = json.inputSchema.imageSlots.map((slot) =>
    slot.key === slotKey ? withSlotExample(slot, example) : slot,
  );
  return `${JSON.stringify(json, null, 2)}\n`;
}

/** Image slots of a saved template.json snapshot. */
export function savedImageSlots(text: string): ImageSlot[] {
  return (JSON.parse(text) as { inputSchema: { imageSlots: ImageSlot[] } }).inputSchema.imageSlots;
}
