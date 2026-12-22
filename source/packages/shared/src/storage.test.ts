// storage key helpers (pure) — live MinIO round-trips live in index.test.ts (env-gated).
import { describe, expect, it } from 'vitest';
import { keys } from './storage.js';

describe('storage keys (contract 03)', () => {
  it('inputImage builds projects/<id>/inputs/<imageId>.<ext>', () => {
    expect(keys.inputImage('p1', 'img1', 'image/jpeg')).toBe('projects/p1/inputs/img1.jpg');
    expect(keys.inputImage('p1', 'img1', 'image/png')).toBe('projects/p1/inputs/img1.png');
    expect(keys.inputImage('p1', 'img1', 'image/webp')).toBe('projects/p1/inputs/img1.webp');
  });

  it('inputImage accepts explicit extensions', () => {
    expect(keys.inputImage('p1', 'img1', 'jpg')).toBe('projects/p1/inputs/img1.jpg');
    expect(keys.inputImage('p1', 'img1', 'webp')).toBe('projects/p1/inputs/img1.webp');
  });

  it('video builds projects/<id>/generations/<genId>/video.mp4', () => {
    expect(keys.video('p1', 'g1')).toBe('projects/p1/generations/g1/video.mp4');
    expect(keys.voice('p1', 'a1')).toBe('projects/p1/voice/a1.mp3');
  });

  it('rejects unsupported mime/extension and path traversal', () => {
    expect(() => keys.inputImage('p1', 'img1', 'image/gif' as 'image/jpeg')).toThrow();
    expect(() => keys.inputImage('p1', 'img1', 'gif' as 'jpg')).toThrow();
    expect(() => keys.inputImage('../etc', 'img1', 'png')).toThrow(/Invalid storage key segment/);
    expect(() => keys.video('p1', 'g/1')).toThrow(/Invalid storage key segment/);
    expect(() => keys.voice('p1', '../a')).toThrow(/Invalid storage key segment/);
  });
});
