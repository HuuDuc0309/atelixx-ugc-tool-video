// Minimal MP3 (MPEG audio layer III) frame tools, no ffmpeg needed (T-923).
//
// Used by the ElevenLabs adapter to (1) measure the exact duration of a clip by counting frames,
// (2) strip ID3 / Xing / Info metadata so several clips can be glued with plain byte concatenation
// and (3) build frame-exact silence that matches the clip's format. Layer III only (that is what
// ElevenLabs returns). CBR/VBR both work: every frame is self-describing.

/** Parsed frame header facts. */
export type Mp3Header = {
  /** 1 = MPEG-1, 2 = MPEG-2, 25 = MPEG-2.5. */
  version: 1 | 2 | 25;
  sampleRate: number;
  bitrateKbps: number;
  channels: 1 | 2;
  /** 1152 (MPEG-1) or 576 (MPEG-2 / 2.5). */
  samplesPerFrame: number;
  /** Frame size in bytes (header included). */
  frameBytes: number;
  hasCrc: boolean;
};

export type Mp3Audio = {
  /** Audio frames only (no ID3, no Xing/Info frame, no trailing junk). Safe to concatenate. */
  data: Buffer;
  frameCount: number;
  durationSec: number;
  /** Header facts of the first audio frame (format of the whole clip). */
  format: Pick<Mp3Header, 'version' | 'sampleRate' | 'channels' | 'samplesPerFrame'> & {
    /** First frame's 4 header bytes; template for silent frames. */
    headerBytes: Buffer;
  };
};

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, -1];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, -1];
const SAMPLE_RATES: Record<1 | 2 | 25, readonly number[]> = {
  1: [44100, 48000, 32000, 0],
  2: [22050, 24000, 16000, 0],
  25: [11025, 12000, 8000, 0],
};

/** Parse the 4-byte frame header at `offset`; null when it is not a valid Layer III frame header. */
export function parseMp3Header(buf: Uint8Array, offset: number): Mp3Header | null {
  if (offset < 0 || offset + 4 > buf.length) return null;
  const b0 = buf[offset]!;
  const b1 = buf[offset + 1]!;
  const b2 = buf[offset + 2]!;
  const b3 = buf[offset + 3]!;
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const versionBits = (b1 >> 3) & 0x03;
  const layerBits = (b1 >> 1) & 0x03;
  if (versionBits === 1 || layerBits !== 1) return null; // reserved version / not layer III
  const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 25;
  const bitrateIndex = (b2 >> 4) & 0x0f;
  const sampleIndex = (b2 >> 2) & 0x03;
  const padding = (b2 >> 1) & 0x01;
  const bitrateKbps = (version === 1 ? BITRATES_V1_L3 : BITRATES_V2_L3)[bitrateIndex]!;
  const sampleRate = SAMPLE_RATES[version][sampleIndex]!;
  if (bitrateKbps <= 0 || sampleRate <= 0) return null; // free-format / bad
  const samplesPerFrame = version === 1 ? 1152 : 576;
  const frameBytes = Math.floor(((samplesPerFrame / 8) * bitrateKbps * 1000) / sampleRate) + padding;
  return {
    version,
    sampleRate,
    bitrateKbps,
    channels: ((b3 >> 6) & 0x03) === 3 ? 1 : 2,
    samplesPerFrame,
    frameBytes,
    hasCrc: (b1 & 0x01) === 0,
  };
}

function id3v2Size(buf: Uint8Array, offset: number): number {
  if (offset + 10 > buf.length) return 0;
  if (buf[offset] !== 0x49 || buf[offset + 1] !== 0x44 || buf[offset + 2] !== 0x33) return 0; // "ID3"
  const flags = buf[offset + 5]!;
  const size =
    ((buf[offset + 6]! & 0x7f) << 21) |
    ((buf[offset + 7]! & 0x7f) << 14) |
    ((buf[offset + 8]! & 0x7f) << 7) |
    (buf[offset + 9]! & 0x7f);
  return 10 + size + ((flags & 0x10) !== 0 ? 10 : 0);
}

/** A first frame carrying a Xing/Info/VBRI tag is metadata, not audio. */
function isInfoFrame(buf: Uint8Array, offset: number, header: Mp3Header): boolean {
  const sideInfo = header.version === 1 ? (header.channels === 1 ? 17 : 32) : header.channels === 1 ? 9 : 17;
  const tagAt = offset + 4 + (header.hasCrc ? 2 : 0) + sideInfo;
  const at = (pos: number): string =>
    pos + 4 <= buf.length ? String.fromCharCode(buf[pos]!, buf[pos + 1]!, buf[pos + 2]!, buf[pos + 3]!) : '';
  const tag = at(tagAt);
  return tag === 'Xing' || tag === 'Info' || at(offset + 4 + 32) === 'VBRI';
}

/**
 * Walk the frames of an MP3 byte stream. Returns null when no valid frame is found (not an mp3 /
 * empty / an error body). Leading ID3v2 and a Xing/Info frame are dropped, a truncated or trailing
 * garbage tail (ID3v1 "TAG", junk) is cut at the last whole frame.
 */
export function parseMp3(input: Uint8Array): Mp3Audio | null {
  const buf = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  let pos = id3v2Size(buf, 0);
  let start = -1;
  let end = 0;
  let frameCount = 0;
  let first: Mp3Header | null = null;
  let firstOffset = -1;

  while (pos + 4 <= buf.length) {
    const header = parseMp3Header(buf, pos);
    const next = header ? pos + header.frameBytes : 0;
    const whole = header !== null && next <= buf.length;
    // The FIRST frame must be followed by the end of the stream or another frame header: this rejects
    // false syncs inside metadata/junk. Later frames only need to be whole (a trailer may follow).
    const plausible =
      whole &&
      (frameCount > 0 || next === buf.length || next + 4 > buf.length || parseMp3Header(buf, next) !== null);
    if (!header || !whole || !plausible) {
      if (frameCount > 0) break; // end of audio (trailer / garbage)
      pos += 1; // still hunting for the first frame
      continue;
    }
    if (first === null) {
      first = header;
      firstOffset = pos;
      if (isInfoFrame(buf, pos, header)) {
        pos = next; // metadata frame: skip, audio starts at the next frame
        first = null;
        firstOffset = -1;
        continue;
      }
    } else if (
      header.sampleRate !== first.sampleRate ||
      header.channels !== first.channels ||
      header.version !== first.version
    ) {
      break; // format change mid-stream: cannot be glued reliably
    }
    if (start < 0) start = pos;
    frameCount += 1;
    end = next;
    pos = next;
  }

  if (!first || start < 0 || frameCount === 0) return null;
  return {
    data: Buffer.from(buf.subarray(start, end)),
    frameCount,
    durationSec: (frameCount * first.samplesPerFrame) / first.sampleRate,
    format: {
      version: first.version,
      sampleRate: first.sampleRate,
      channels: first.channels,
      samplesPerFrame: first.samplesPerFrame,
      headerBytes: Buffer.from(buf.subarray(firstOffset, firstOffset + 4)),
    },
  };
}

/**
 * `frames` frames of digital silence in the format of `headerBytes`: the header (CRC and padding
 * bits cleared) followed by zeros. An all-zero side-info/main-data block decodes to silence, and
 * `main_data_begin = 0` means it never borrows bytes from the neighbouring frames.
 */
export function silentMp3Frames(headerBytes: Uint8Array, frames: number): Buffer {
  if (frames <= 0) return Buffer.alloc(0);
  const probe = Buffer.from([headerBytes[0]!, headerBytes[1]! | 0x01, headerBytes[2]! & ~0x02, headerBytes[3]!]);
  const header = parseMp3Header(probe, 0);
  if (!header) throw new Error('Invalid mp3 header for silence');
  const frame = Buffer.alloc(header.frameBytes);
  probe.copy(frame, 0);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

/** Frames of silence that cover `sec` seconds (rounded to the nearest whole frame). */
export function silenceFrameCount(format: Mp3Audio['format'], sec: number): number {
  return Math.max(0, Math.round((sec * format.sampleRate) / format.samplesPerFrame));
}
