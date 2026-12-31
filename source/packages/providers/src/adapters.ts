// Built-in video adapters. Hook point for T-031 (gemini) / T-032 (higgsfield):
// add the adapter file, then uncomment its import + entry below. Nothing else changes.
// Factories are called lazily (first getVideoProvider/listVideoModels), so constructing an
// adapter must not throw when its env keys are missing — report that via isConfigured().
import type { VideoProvider, VideoProviderId } from './types.js';
import { GeminiVideoProvider } from './gemini.js';
import { HiggsfieldVideoProvider } from './higgsfield.js';
import { TeinVideoProvider } from './tein.js';
import { RapidStoryVideoProvider } from './rapidstory.js';

export const BUILTIN_ADAPTERS: Partial<Record<VideoProviderId, () => VideoProvider>> = {
  gemini: () => new GeminiVideoProvider(),
  higgsfield: () => new HiggsfieldVideoProvider(),
  tein: () => new TeinVideoProvider(),
  rapidstory: () => new RapidStoryVideoProvider(),
};
