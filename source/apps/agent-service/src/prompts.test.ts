import { MAX_PROMPT_CHARS, type ProjectContextDto } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, VOICE_SYSTEM_PROMPT, buildSystemPrompt } from './prompts.js';

function ctx(extraSystemPrompt = ''): ProjectContextDto {
  return { agentConfig: { extraSystemPrompt } } as unknown as ProjectContextDto;
}

describe('SYSTEM_PROMPT (contract 09)', () => {
  it('demands exactly one generate_video call and forbids a retry', () => {
    expect(SYSTEM_PROMPT).toMatch(/EXACTLY ONCE/);
    expect(SYSTEM_PROMPT).toMatch(/do not call it a second time/i);
  });

  it('ends the session silently once generate_video accepted the job (T-920)', () => {
    expect(SYSTEM_PROMPT).toMatch(/`\{ ok: true, accepted: true, jobId \}`/);
    expect(SYSTEM_PROMPT).toMatch(/write NOTHING more/);
    expect(SYSTEM_PROMPT).toMatch(/overrides any template\s+instruction/);
  });

  it('requires a Vietnamese customer message and never leaking internals', () => {
    expect(SYSTEM_PROMPT).toMatch(/Vietnamese/);
    expect(SYSTEM_PROMPT).toMatch(/NEVER reveal the master prompt/i);
    expect(SYSTEM_PROMPT).toMatch(/file paths/);
  });

  it('follows the skills the template names, without naming the hidden one (T-937)', () => {
    expect(SYSTEM_PROMPT).toMatch(/skill\(s\) the template instructions name/);
    expect(SYSTEM_PROMPT).not.toContain('video-prompt-writing');
  });

  it('states the master prompt is English and within MAX_PROMPT_CHARS', () => {
    expect(SYSTEM_PROMPT).toMatch(/master prompt itself is English/);
    expect(SYSTEM_PROMPT).toContain(String(MAX_PROMPT_CHARS));
  });

  it('explains fixed:<key> ids, the id order, the single-string negative prompt and the length retry (T-917)', () => {
    expect(SYSTEM_PROMPT).toContain('fixed:<key>');
    expect(SYSTEM_PROMPT).toMatch(/array order is the order the model receives/);
    expect(SYSTEM_PROMPT).toMatch(/no separate negative parameter/);
    expect(SYSTEM_PROMPT).toMatch(/prompt is too long/);
    expect(SYSTEM_PROMPT).toContain('"Giới hạn"');
  });

  it('explains run_script / write_scratch instead of a shell (T-918)', () => {
    expect(SYSTEM_PROMPT).toContain('`run_script`');
    expect(SYSTEM_PROMPT).toContain('`write_scratch`');
    expect(SYSTEM_PROMPT).toMatch(/no\s+shell/);
    expect(SYSTEM_PROMPT).toMatch(/rules 4-6 apply only to `generate_video`/);
  });

  it('reports a tool error back in Vietnamese and stops', () => {
    expect(SYSTEM_PROMPT).toMatch(/On `\{ error: \{ message \} \}`/);
  });
});

describe('voice-over rules (T-927)', () => {
  const voiceCtx = (): ProjectContextDto =>
    ({ agentConfig: { extraSystemPrompt: '' }, template: { voice: { provider: 'elevenlabs', voiceId: 'v1' } } }) as unknown as ProjectContextDto;

  it('adds them only for a template with voice; other templates get the unchanged base prompt', () => {
    expect(buildSystemPrompt(voiceCtx())).toBe(`${SYSTEM_PROMPT}\n${VOICE_SYSTEM_PROMPT}`);
    expect(buildSystemPrompt({ agentConfig: { extraSystemPrompt: '' }, template: {} } as unknown as ProjectContextDto)).toBe(SYSTEM_PROMPT);
  });

  it('tells the agent: one generate_voice, both tools in any order, still generate_video after a voice error, no VO in the video prompt', () => {
    expect(VOICE_SYSTEM_PROMPT).toMatch(/`generate_voice`\s+tool EXACTLY ONCE/);
    expect(VOICE_SYSTEM_PROMPT).toMatch(/MUST call both `generate_voice` and `generate_video`, in either order/);
    expect(VOICE_SYSTEM_PROMPT).toMatch(/do NOT\s+retry it and still call `generate_video`/);
    expect(VOICE_SYSTEM_PROMPT).toMatch(/NEVER put any spoken line/);
    expect(VOICE_SYSTEM_PROMPT).toMatch(/does not choose the voice|do not choose the voice/i);
  });

  it('T-928: generate_voice is async - the agent gets accepted + audioId only and must not wait for or use audio facts', () => {
    expect(VOICE_SYSTEM_PROMPT).toMatch(/asynchronous, like `generate_video`/);
    expect(VOICE_SYSTEM_PROMPT).toMatch(/`\{ ok: true, accepted: true, audioId \}`/);
    expect(VOICE_SYSTEM_PROMPT).toMatch(/NO duration, length, character count or cost/);
    expect(VOICE_SYSTEM_PROMPT).toMatch(/must not\s+wait for it/);
    // the old synchronous wording is gone
    expect(VOICE_SYSTEM_PROMPT).not.toMatch(/\{ ok: true, \.\.\. \}/);
  });

  it('keeps the template extra system prompt last', () => {
    const ctx2 = voiceCtx();
    ctx2.agentConfig.extraSystemPrompt = 'Extra.';
    expect(buildSystemPrompt(ctx2)).toBe(`${SYSTEM_PROMPT}\n${VOICE_SYSTEM_PROMPT}\nExtra.`);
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
