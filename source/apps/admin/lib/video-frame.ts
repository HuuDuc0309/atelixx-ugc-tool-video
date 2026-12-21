// Browser-side frame grab (T-915): video -> <canvas> -> JPEG blob. No ffmpeg, no api change.
// The video must be same-origin (blob: URL of a File / fetched Blob) or the canvas is tainted.

/** Longest side of the saved cover; keeps the file small while staying sharp on the card. */
const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.85;
const MAX_COVER_BYTES = 10 * 1024 * 1024;

/** Default frame: ~1 s in, or the middle of a very short video. */
export function defaultFrameTime(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  return durationSec > 2 ? 1 : durationSec / 2;
}

/** Wait for an event once; reject on `error`. */
function once(video: HTMLVideoElement, ok: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      video.removeEventListener(ok, onOk);
      video.removeEventListener('error', onError);
    };
    const onOk = () => {
      done();
      resolve();
    };
    const onError = () => {
      done();
      reject(new Error('video error'));
    };
    video.addEventListener(ok, onOk);
    video.addEventListener('error', onError);
  });
}

/** Move to `timeSec` and wait until that frame is decoded. */
export async function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  const target = Math.max(0, Math.min(timeSec, Number.isFinite(video.duration) ? video.duration : timeSec));
  if (Math.abs(video.currentTime - target) < 0.001 && video.readyState >= 2) return;
  const seeked = once(video, 'seeked');
  video.currentTime = target;
  await seeked;
}

/** Draw the current frame to a JPEG (keeps the video's aspect ratio). */
export async function frameToJpeg(video: HTMLVideoElement): Promise<Blob> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) throw new Error('video has no frame');
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  for (const quality of [JPEG_QUALITY, 0.6, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size > 0 && blob.size <= MAX_COVER_BYTES) return blob;
  }
  throw new Error('cannot encode frame');
}

/** Hidden <video> over a Blob, ready (metadata loaded) to seek; call `dispose` when done. */
export async function openVideoBlob(
  source: Blob,
): Promise<{ video: HTMLVideoElement; dispose: () => void }> {
  const url = URL.createObjectURL(source);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const dispose = () => {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  try {
    const loaded = once(video, 'loadeddata');
    video.src = url;
    await loaded;
    return { video, dispose };
  } catch (err) {
    dispose();
    throw err;
  }
}

/** One JPEG frame of a video file at `timeSec` (default: ~1 s / middle). */
export async function captureVideoFrame(source: Blob, timeSec?: number): Promise<Blob> {
  const { video, dispose } = await openVideoBlob(source);
  try {
    await seekVideo(video, timeSec ?? defaultFrameTime(video.duration));
    return await frameToJpeg(video);
  } finally {
    dispose();
  }
}
