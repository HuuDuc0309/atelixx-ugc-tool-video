// Input model for the template modal + helpers between it and the api DTOs.
// Pure (no React) so form/status tests can build inputs without a browser.
import { MAX_NOTE_CHARS, type GetProjectRes, type PublicTemplateDto } from '@ugc/core';
import { mediaUrl } from '@/lib/api';

/** One image chosen in the form. `file` is null for images already stored server-side. */
export type PickedImage = { id: string; slot: string; file: File | null; url: string };

export type ProjectInput = {
  inputValues: Record<string, string>;
  note: string;
  images: PickedImage[];
};

export const emptyProjectInput: ProjectInput = { inputValues: {}, note: '', images: [] };

/** Input as last saved on the server (project screen after a reload / completed project). */
export function inputFromSnapshot(snapshot: GetProjectRes): ProjectInput {
  const { project } = snapshot;
  return {
    inputValues: { ...project.inputValues },
    note: project.note,
    images: project.referenceImages.map((image) => ({
      id: image.id,
      slot: image.slot,
      file: null,
      url: mediaUrl(image.url) ?? image.url,
    })),
  };
}

/** Keep only keys the template declares and clamp text to `maxLength` / the note limit. */
export function sanitizeInput(
  input: ProjectInput,
  template: Pick<PublicTemplateDto, 'inputSchema'>,
): ProjectInput {
  const schema = template.inputSchema;
  const inputValues: Record<string, string> = {};
  for (const field of schema.textFields) {
    inputValues[field.key] = (input.inputValues[field.key] ?? '').slice(0, field.maxLength);
  }
  return { inputValues, note: input.note.slice(0, MAX_NOTE_CHARS), images: input.images };
}
