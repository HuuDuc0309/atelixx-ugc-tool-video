// Per-customer short-term script memory, agent side (T-934).
//   * `recentScriptsFile`: the api's `recentScripts` → the JSON `compose.py --recent @recent.json` reads;
//   * `extractScriptMeta`: the last `META: {...}` line a `compose.py` run printed → the ids-only `ScriptMeta`
//     the api stores. Read from the script's own stdout, never from what the model says it did.
import { ScriptMetaSchema, type ScriptMeta } from '@ugc/core';

/** Scratch file the composer reads (`--recent @recent.json`). */
export const RECENT_SCRATCH_FILE = 'recent.json';

/**
 * T-939: scratch file the script tools (compose / check / vo_segments) read the template's voice speed from, so
 * their syllable budget follows the speed the voice is played at. No file = natural speed (1.0).
 */
export const VOICE_SCRATCH_FILE = 'voice.json';

export function voiceScratchFile(tempo: number): string {
  return JSON.stringify({ tempo });
}

/** T-951: scratch file with the template's shot budget (`template.shotConfig`). No file = skill defaults. */
export const SHOT_CONFIG_SCRATCH_FILE = 'shot_config.json';

/** Only the composer of a skill feeds the memory. */
export function isComposeScript(script: string): boolean {
  return /(^|[\\/])compose\.py$/.test(script);
}

/**
 * `compose.py --recent` accepts a list of `{ template, chain, claims, lines: [id] }` objects (the shape of its own
 * `META` line, lines as bare ids). Ids only, no text. Returns null when there is nothing to hand over.
 */
export function recentScriptsFile(recent: readonly ScriptMeta[] | undefined): string | null {
  if (!recent || recent.length === 0) return null;
  return JSON.stringify(
    recent.map((m) => ({ template: m.template, chain: m.chain, claims: m.claims, lines: m.lineIds })),
  );
}

/**
 * The LAST `META:` line of a `compose.py` stdout (a run with several variants prints one per variant), mapped to
 * ids only: the spoken text in `lines[].text` is dropped here. Null when absent, unparsable or invalid.
 */
export function extractScriptMeta(stdout: string): ScriptMeta | null {
  const lines = stdout.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]!.trim();
    if (!line.startsWith('META:')) continue;
    try {
      const raw = JSON.parse(line.slice('META:'.length)) as Record<string, unknown>;
      const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
      const lineIds = rawLines
        .map((l) => (typeof l === 'string' ? l : (l as { id?: unknown } | null)?.id))
        .filter((id): id is string => typeof id === 'string');
      const parsed = ScriptMetaSchema.safeParse({
        template: typeof raw.template === 'string' ? raw.template : '',
        chain: raw.chain,
        claims: raw.claims,
        lineIds,
        seed: typeof raw.seed === 'number' && Number.isInteger(raw.seed) ? raw.seed : null,
      });
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
  return null;
}
