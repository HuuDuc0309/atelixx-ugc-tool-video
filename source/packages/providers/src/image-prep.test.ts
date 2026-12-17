import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { isProviderError } from './errors.js';
import { prepareReferenceImage, prepareReferenceImages } from './image-prep.js';

async function transparentPng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer();
}

describe('image-prep', () => {
  it('flattens transparent PNG on white and outputs JPEG', async () => {
    const out = await prepareReferenceImage(await transparentPng(64, 32));
    expect(out.mime).toBe('image/jpeg');
    expect([out.width, out.height]).toEqual([64, 32]);
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.hasAlpha).toBe(false);
    const { data } = await sharp(out.data).raw().toBuffer({ resolveWithObject: true });
    // Every pixel ~white (fully transparent red must not leak through).
    const min = Math.min(...data);
    expect(min).toBeGreaterThanOrEqual(250);
  });

  it('resizes oversized image so the long edge is 2048, keeping aspect', async () => {
    const big = await sharp({
      create: { width: 3000, height: 1500, channels: 3, background: '#3366cc' },
    })
      .jpeg()
      .toBuffer();
    const out = await prepareReferenceImage(big);
    expect(out.width).toBe(2048);
    expect(out.height).toBe(1024);
  });

  it('resizes portrait image by its height', async () => {
    const tall = await sharp({
      create: { width: 1000, height: 4096, channels: 3, background: '#00ff00' },
    })
      .png()
      .toBuffer();
    const out = await prepareReferenceImage(tall);
    expect(out.height).toBe(2048);
    expect(out.width).toBe(500);
  });

  it('never enlarges small images', async () => {
    const small = await sharp({
      create: { width: 100, height: 50, channels: 3, background: '#000' },
    })
      .webp()
      .toBuffer();
    const out = await prepareReferenceImage(small);
    expect([out.width, out.height]).toEqual([100, 50]);
    expect(out.mime).toBe('image/jpeg');
  });

  it('invalid bytes -> non-retryable ProviderError INVALID_PARAMS', async () => {
    const err = await prepareReferenceImage(Buffer.from('not an image')).catch((e: unknown) => e);
    expect(isProviderError(err)).toBe(true);
    if (!isProviderError(err)) return;
    expect(err.code).toBe('INVALID_PARAMS');
    expect(err.retryable).toBe(false);
  });

  it('prepareReferenceImages keeps ids and order', async () => {
    const png = await transparentPng(10, 10);
    const out = await prepareReferenceImages([
      { id: 'a', mime: 'image/png', data: png },
      { id: 'b', mime: 'image/png', data: png },
    ]);
    expect(out.map((i) => i.id)).toEqual(['a', 'b']);
    expect(out.every((i) => i.mime === 'image/jpeg')).toBe(true);
  });
});
