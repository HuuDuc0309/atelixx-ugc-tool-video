// Shared primitive schemas.
import { z } from 'zod';
import { FIELD_KEY_REGEX, SLUG_REGEX } from './constants.js';

/** UUID v4 id (`crypto.randomUUID()`), contracts/README.md. */
export const IdSchema = z.uuid();
export type Id = z.infer<typeof IdSchema>;

/** ISO 8601 timestamp string as used in API/event payloads (`Date.prototype.toISOString()`). */
export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

export const SlugSchema = z.string().regex(SLUG_REGEX);
export const FieldKeySchema = z.string().regex(FIELD_KEY_REGEX);

/** `Record<string, string>` — customer text inputs keyed by `textFields[].key`. */
export const InputValuesSchema = z.record(z.string(), z.string());
export type InputValues = z.infer<typeof InputValuesSchema>;
