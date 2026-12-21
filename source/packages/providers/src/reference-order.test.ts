// T-917: the order of `referenceImages` is the order of "Image 1..N" in the prompt, so every adapter
// must hand the images to the model exactly in that order (also when uploads finish out of order).
// All HTTP is mocked; no paid call.
import { Buffer } from 'node:buffer';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { GeminiVideoProvider } from './gemini.js';
import { HIGGSFIELD_API_BASE, HIGGSFIELD_MODEL, HiggsfieldVideoProvider } from './higgsfield.js';
import { prepareReferenceImage } from './image-prep.js';
import { MAGI2_MODEL, TEIN_API_BASE, TeinVideoProvider } from './tein.js';
import type { GenerateVideoInput } from './types.js';

const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'] as const;

async function coloredImages(): Promise<GenerateVideoInput['referenceImages']> {
  return Promise.all(
    COLORS.map(async (background, index) => ({
      id: `img-${index + 1}`,
      mime: 'image/png',
      data: await sharp({ create: { width: 32, height: 32, channels: 3, background } })
        .png()
        .toBuffer(),
    })),
  );
}

/** What an adapter is expected to send for each input image (same preparation, input order). */
async function expectedBase64(images: GenerateVideoInput['referenceImages']): Promise<string[]> {
  return Promise.all(
    images.map(async (image) => (await prepareReferenceImage(image.data)).data.toString('base64')),
  );
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const base = (images: GenerateVideoInput['referenceImages']): Omit<GenerateVideoInput, 'model'> => ({
  prompt: 'Image 1 red, Image 2 green, Image 3 blue, Image 4 yellow.',
  referenceImages: images,
  durationSec: 8,
  aspectRatio: '9:16',
});

describe('reference image order reaches the model unchanged', () => {
  it('higgsfield: image_urls follow the input order even when uploads finish in reverse', async () => {
    const images = await coloredImages();
    const expected = await expectedBase64(images);
    const bodyByUrl = new Map<string, string>();
    let uploads = 0;
    let submitted: { image_urls: string[] } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      if (url === `${HIGGSFIELD_API_BASE}/files/generate-upload-url`) {
        uploads += 1;
        return json({
          public_url: `https://s3.example/public/${uploads}.jpg`,
          upload_url: `https://s3.example/signed/${uploads}`,
          upload_headers: { 'content-type': 'image/jpeg' },
        });
      }
      if (url.startsWith('https://s3.example/signed/')) {
        const n = Number(url.slice(url.lastIndexOf('/') + 1));
        // The earlier the upload started, the later it finishes.
        await new Promise((resolve) => setTimeout(resolve, (5 - n) * 15));
        bodyByUrl.set(`https://s3.example/public/${n}.jpg`, Buffer.from(init.body as Buffer).toString('base64'));
        return new Response('', { status: 200 });
      }
      if (url === `${HIGGSFIELD_API_BASE}/${HIGGSFIELD_MODEL}`) {
        submitted = JSON.parse(String(init.body)) as { image_urls: string[] };
        return json({ status: 'queued', request_id: 'req-1' });
      }
      if (url === `${HIGGSFIELD_API_BASE}/requests/req-1/status`) {
        return json({ request_id: 'req-1', status: 'completed', video: { url: 'https://cdn.example/v.mp4' } });
      }
      if (url === 'https://cdn.example/v.mp4') return new Response(Buffer.from([0, 1, 2, 3]));
      return json({ error: url }, 500);
    }) as unknown as typeof fetch;

    await new HiggsfieldVideoProvider({
      env: { HIGGSFIELD_API_KEY: 'key-id', HIGGSFIELD_SECRET: 'key-secret' },
      fetch: fetchImpl,
      pollIntervalMs: 0,
      timeoutMs: 10_000,
      probe: async () => null,
    }).generate({ ...base(images), model: HIGGSFIELD_MODEL });

    expect(submitted).not.toBeNull();
    const sentInOrder = submitted!.image_urls.map((url) => bodyByUrl.get(url));
    expect(sentInOrder).toEqual(expected);
  });

  it('tein: images[] follow the input order', async () => {
    const images = await coloredImages();
    let body: { images: string[] } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      if (url === `${TEIN_API_BASE}/v1/generate`) {
        body = JSON.parse(String(init.body)) as { images: string[] };
        return json({ id: 'gen-1', status: 'queued' }, 202);
      }
      if (url === `${TEIN_API_BASE}/v1/jobs/gen-1`) {
        return json({ id: 'gen-1', status: 'succeeded', data: [{ url: 'https://media.example/video.mp4' }] });
      }
      if (url === 'https://media.example/video.mp4') return new Response(Buffer.from([0, 1, 2, 3]));
      return json({ error: url }, 500);
    }) as unknown as typeof fetch;

    await new TeinVideoProvider({
      env: { TEIN_API_KEY: 'secret' },
      fetch: fetchImpl,
      pollIntervalMs: 0,
      timeoutMs: 10_000,
      probe: async () => ({ hasVideo: true, durationSec: 8, width: 1080, height: 1920 }),
    }).generate({ ...base(images), model: MAGI2_MODEL, resolution: '1080p' });

    expect(body).not.toBeNull();
    // Tein re-encodes to fit its body budget; the order check compares each sent image's dominant colour.
    const colours = await Promise.all(
      body!.images.map(async (uri) => {
        const raw = Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64');
        const { data } = await sharp(raw).resize(1, 1).raw().toBuffer({ resolveWithObject: true });
        return [data[0]!, data[1]!, data[2]!];
      }),
    );
    expect(colours).toHaveLength(4);
    const hot = colours.map((c) => c.indexOf(Math.max(...c)));
    expect(hot).toEqual([0, 1, 2, 0]); // red, green, blue, yellow(R+G → first max = R)
  });

  it('gemini: input[] = prompt text, then the images in the input order', async () => {
    const images = await coloredImages();
    const expected = await expectedBase64(images);
    let body: { input: { type: string; data?: string }[] } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      if (init.method === 'POST') {
        body = JSON.parse(String(init.body)) as typeof body;
        return json({ id: 'v1_abc', status: 'processing' });
      }
      return json({
        id: 'v1_abc',
        status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'video', data: Buffer.from([0, 1, 2]).toString('base64'), mime_type: 'video/mp4' }] }],
      });
    }) as unknown as typeof fetch;

    await new GeminiVideoProvider({
      env: { GEMINI_API_KEY: 'k' },
      fetch: fetchImpl,
      pollIntervalMs: 0,
      timeoutMs: 10_000,
      probe: async () => null,
    })
      .generate({ ...base(images), model: 'gemini-omni-1.1-flash' })
      .catch(() => undefined); // the fake video bytes are not a real mp4; only the request matters

    expect(body).not.toBeNull();
    expect(body!.input.map((part) => part.type)).toEqual(['text', 'image', 'image', 'image', 'image']);
    expect(body!.input.slice(1).map((part) => part.data)).toEqual(expected);
  });
});
