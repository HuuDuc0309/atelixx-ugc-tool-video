// Stub voice for admin debug runs (T-923): a valid SILENT mp3 whose length follows the text, so the
// whole voice -> compose flow can be exercised without calling ElevenLabs (no network, no cost).
import {
  VOICE_MIME,
  countVoiceCharacters,
  type SynthesizeVoiceInput,
  type SynthesizeVoiceOutput,
  type VoiceSegment,
} from '@ugc/core';
import { parseMp3, silentMp3Frames } from './mp3.js';

/** MPEG-1 Layer III, 128 kbps, 44.1 kHz, mono, no CRC, no padding (417-byte frames, 26.1 ms each). */
const STUB_HEADER = Buffer.from([0xff, 0xfb, 0x90, 0xc0]);
const STUB_SAMPLE_RATE = 44_100;
const STUB_SAMPLES_PER_FRAME = 1152;
/** Rough Vietnamese speaking rate used to size the fake clip. */
export const STUB_CHARS_PER_SEC = 14;
export const STUB_MIN_SEC = 0.5;
export const STUB_MAX_SEC = 30;

/** Estimated speaking time of the lines (text + pauses between them, not after the last). */
export function estimateSpeechSec(segments: readonly Pick<VoiceSegment, 'text' | 'pauseAfterSec'>[]): number {
  const chars = countVoiceCharacters(segments);
  const pauses = segments.slice(0, -1).reduce((sum, segment) => sum + (segment.pauseAfterSec ?? 0), 0);
  return Math.min(STUB_MAX_SEC, Math.max(STUB_MIN_SEC, chars / STUB_CHARS_PER_SEC + pauses));
}

/** Fake `synthesize`: real `characters`, estimated duration, silent mp3. Never touches the network. */
export function synthesizeStubVoice(
  input: Pick<SynthesizeVoiceInput, 'segments'>,
): SynthesizeVoiceOutput<Buffer> {
  const sec = estimateSpeechSec(input.segments);
  const frames = Math.max(1, Math.round((sec * STUB_SAMPLE_RATE) / STUB_SAMPLES_PER_FRAME));
  const data = silentMp3Frames(STUB_HEADER, frames);
  const parsed = parseMp3(data);
  return {
    data,
    mime: VOICE_MIME,
    durationSec: parsed ? Math.round(parsed.durationSec * 1000) / 1000 : null,
    characters: countVoiceCharacters(input.segments),
  };
}
