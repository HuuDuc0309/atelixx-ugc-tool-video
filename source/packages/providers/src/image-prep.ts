// Reference image preparation before sending to a video model (contract 10):
// auto-orient, resize long edge <= 2048px (never enlarge), flatten transparency on white, JPEG.
import sharp from 'sharp';
import { ProviderError } from './errors.js';
import type { ReferenceImage } from './types.js';

export const MAX_REF_IMAGE_EDGE = 2048;
export const REF_IMAGE_JPEG_QUALITY = 90;

export type PreparedImage = { data: Buffer; mime: 'image/jpeg'; width: number; height: number };

export async function prepareReferenceImage(
  data: Uint8Array,
  opts: { maxEdge?: number; quality?: number } = {},
): Promise<PreparedImage> {
  const maxEdge = opts.maxEdge ?? MAX_REF_IMAGE_EDGE;
  try {
    const { data: out, info } = await sharp(data, { failOn: 'error' })
      .rotate()
      .resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: opts.quality ?? REF_IMAGE_JPEG_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return { data: out, mime: 'image/jpeg', width: info.width, height: info.height };
  } catch (err) {
    throw new ProviderError(
      `reference image could not be processed: ${(err as Error).message}`,
      'INVALID_PARAMS',
      false,
      { cause: err },
    );
  }
}

/** Prepare every reference image (keeps id and order; mime becomes image/jpeg). */
export async function prepareReferenceImages(
  images: ReferenceImage[],
  opts?: { maxEdge?: number; quality?: number },
): Promise<ReferenceImage[]> {
  return Promise.all(
    images.map(async (img) => {
      const prepared = await prepareReferenceImage(img.data, opts);
      return { id: img.id, mime: prepared.mime, data: prepared.data };
    }),
  );
}
