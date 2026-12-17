import { MAX_PROMPT_CHARS, type ProjectContextDto } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, buildSystemPrompt } from './prompts.js';

function ctx(extraSystemPrompt = ''): ProjectContextDto {
  return { agentConfig: { extraSystemPrompt } } as unknown as ProjectContextDto;
}

describe('SYSTEM_PROMPT (contract 09)', () => {
  it('demands exactly one generate_video call and forbids a retry', () => {
    expect(SYSTEM_PROMPT).toMatch(/EXACTLY ONCE/);
    expect(SYSTEM_PROMPT).toMatch(/do not call it a second time/i);
  });

  it('requires a Vietnamese customer message and never leaking internals', () => {
    expect(SYSTEM_PROMPT).toMatch(/Vietnamese/);
    expect(SYSTEM_PROMPT).toMatch(/NEVER reveal the master prompt/i);
    expect(SYSTEM_PROMPT).toMatch(/file paths/);
  });

  it('tells the agent to follow the video-prompt-writing skill', () => {
    expect(SYSTEM_PROMPT).toContain('video-prompt-writing');
  });

  it('states the master prompt is English and within MAX_PROMPT_CHARS', () => {
    expect(SYSTEM_PROMPT).toMatch(/master prompt itself is English/);
    expect(SYSTEM_PROMPT).toContain(String(MAX_PROMPT_CHARS));
  });

  it('reports a tool error back in Vietnamese and stops', () => {
    expect(SYSTEM_PROMPT).toMatch(/On `\{ error: \{ message \} \}`/);
  });
});

describe('buildSystemPrompt', () => {
  it('returns the base prompt when there is no extra prompt', () => {
    expect(buildSystemPrompt(ctx())).toBe(SYSTEM_PROMPT);
    expect(buildSystemPrompt(ctx('   '))).toBe(SYSTEM_PROMPT);
  });

  it('appends the template extra system prompt', () => {
    expect(buildSystemPrompt(ctx('Extra: be extra careful.'))).toBe(
      `${SYSTEM_PROMPT}\nExtra: be extra careful.`,
    );
  });
});
