import { describe, expect, it } from 'vitest';
import * as core from './index.js';

describe('@ugc/core entry', () => {
  it('exposes CONTRACT_VERSION = 18 and package name', () => {
    expect(core.CONTRACT_VERSION).toBe(18);
    expect(core.PACKAGE_NAME).toBe('@ugc/core');
  });

  it('exposes queue names from contract 07', () => {
    expect(core.QUEUE_AGENT_RUN).toBe('agent.run');
    expect(core.QUEUE_MEDIA_VIDEO).toBe('media.video');
    expect(core.QUEUE_VIDEO_COMPOSE).toBe('video.compose');
    expect(core.QUEUE_VIDEO_COMPOSE_RESULT).toBe('video.compose.result');
  });

  it('exposes enums matching contract 00', () => {
    expect(core.ProjectStatus).toEqual(['draft', 'running', 'completed', 'failed']);
    expect(core.GenerationStatus).toEqual(['queued', 'running', 'succeeded', 'failed']);
    expect(core.VideoProviderId).toEqual(['gemini', 'higgsfield', 'tein', 'rapidstory']);
    expect(core.AspectRatio).toEqual(['9:16', '16:9']);
    expect(core.ProjectStatusSchema.safeParse('draft').success).toBe(true);
    expect(core.ProjectStatusSchema.safeParse('done').success).toBe(false);
  });

  it('exposes default limits from contract 00', () => {
    expect(core.MAX_PROMPT_CHARS).toBe(25000);
    expect(core.DEFAULT_MODEL_PROMPT_CHARS).toBe(20000);
    expect(core.REF_IMAGES_HARD_CEILING).toBe(50);
    expect(core.FIXED_REFERENCE_ID_PREFIX).toBe('fixed:');
    expect(core.MAX_IMAGE_BYTES).toBe(10 * 1024 * 1024);
    expect(core.MAX_NOTE_CHARS).toBe(1000);
    expect(core.MEDIA_POLL_INTERVAL_MS).toBe(2000);
    expect(core.MEDIA_JOB_TIMEOUT_MS).toBe(900000);
    expect(core.SSE_HEARTBEAT_MS).toBe(15000);
    expect(core.AGENT_MAX_TURNS).toBe(20);
  });
});
