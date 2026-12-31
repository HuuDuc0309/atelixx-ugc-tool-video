import type { VideoMediaCapability } from '@ugc/core';
import type { VideoModelInfo } from './types.js';

export const RAPIDSTORY_API_BASE = 'https://api.rapidstory.ai/api/v1';
export const RAPIDSTORY_MODEL = 'happywan/video';
export const RAPIDSTORY_DEFAULT_RESOLUTION = '1080p';
const durations = [3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 45];

const media = (minCount: number, maxCount: number): VideoMediaCapability => ({
  minCount,
  maxCount,
  formats: null,
  mimeTypes: null,
  maxSizeMb: null,
  minDurationSec: null,
  maxDurationSec: null,
  totalMaxDurationSec: null,
  resolutions: null,
  notes: [],
});

// Keep this catalog entry independent until the shared provider union includes RapidStory.
export type RapidStoryModelInfo = Omit<VideoModelInfo, 'provider'> & { provider: 'rapidstory' };

export const RAPIDSTORY_MODEL_INFO: RapidStoryModelInfo = {
  provider: 'rapidstory',
  model: RAPIDSTORY_MODEL,
  label: 'RapidStory HappyWan',
  inputMode: 'reference-to-video',
  durations,
  aspectRatios: ['9:16', '16:9'],
  minRefImages: 1,
  maxRefImages: 50,
  prompt: { required: true, minChars: 1, maxChars: 50_000 },
  inputs: { images: media(1, 50), videos: media(0, 0), audio: media(0, 0) },
  output: {
    durations,
    aspectRatios: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    resolutions: ['480p', '720p', '1080p'],
    fps: null,
    audio: true,
    maxOutputs: 1,
    notes: ['Mặc định 1080p.'],
  },
  pricing: {
    provider: {
      formula: 'outputSeconds * rateByResolution',
      rates: [
        { amount: 0.0675, currency: 'USD', unit: 'second', conditions: { resolution: '480p' } },
        { amount: 0.135, currency: 'USD', unit: 'second', conditions: { resolution: '720p' } },
        { amount: 0.27, currency: 'USD', unit: 'second', conditions: { resolution: '1080p' } },
      ],
      notes: ['RapidStory token cost converted at 1 token = 1 VND and 26,000 VND/USD; customer wallet remains internal credit/VND.'],
    },
    internal: {
      unit: 'USD',
      formula: 'perSec(resolution) * durationSec',
      perSec: null,
      byResolution: null,
      env: 'VIDEO_PRICING',
    },
  },
  requiredEnv: [['RAPIDSTORY_API_TOKEN']],
  sourceUrl: `${RAPIDSTORY_API_BASE}/models`,
  limits: {
    concurrency: 5,
    perMin: 10,
    scope: 'unknown',
    verified: true,
    sourceUrl: `${RAPIDSTORY_API_BASE}/models`,
    notes: ['Giới hạn 5 tác vụ đồng thời và 10 lượt tạo video mỗi phút.'],
  },
  notes: ['Chỉ gửi ảnh tham chiếu qua API tải lên của RapidStory.'],
  available: true,
  unavailableReason: null,
};
