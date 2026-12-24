// T-937: a skill whose SKILL.md frontmatter says `disable-model-invocation: true` must be invisible to
// the agent (kept on disk for A/B testing). Read on every run, so editing the file needs no restart.
// sdk.ts drops such skills from the SDK `skills` list; tool-policy.ts blocks their files.
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { Logger } from '@ugc/shared/agent';

export type DisabledSkills = {
  /** Lower-cased folder names (and frontmatter names) of the disabled skills. */
  names: ReadonlySet<string>;
  /** Directories the agent must not read or search; empty when no skill is disabled. */
  hiddenDirs: readonly string[];
};

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const DISABLE_FLAG = /^disable-model-invocation[ \t]*:[ \t]*(["']?)true\1[ \t]*(?:#.*)?\r?$/im;
const NAME_LINE = /^name[ \t]*:[ \t]*["']?([^"'\r\n#]+)/m;

export function loadDisabledSkills(workSpaceDir: string, logger?: Logger): DisabledSkills {
  const names = new Set<string>();
  const hiddenDirs: string[] = [];
  const skillsRoot = path.join(workSpaceDir, '.claude', 'skills');

  let entries: string[] = [];
  let realRoot = skillsRoot;
  try {
    realRoot = realpathSync.native(skillsRoot);
    entries = readdirSync(realRoot);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger?.warn({ err }, 'cannot list skills, treating all as enabled');
    }
  }

  for (const entry of entries) {
    const dir = path.join(realRoot, entry);
    try {
      const frontmatter = FRONTMATTER.exec(readFileSync(path.join(dir, 'SKILL.md'), 'utf8'))?.[1];
      if (!frontmatter || !DISABLE_FLAG.test(frontmatter)) continue;
      names.add(entry.toLowerCase());
      const name = NAME_LINE.exec(frontmatter)?.[1]?.trim();
      if (name) names.add(name.toLowerCase());
      // Both the path in the skills tree and where it really lives (the folder may be a symlink).
      hiddenDirs.push(dir, realpathSync.native(dir));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOTDIR') continue; // a plain file, not a skill
      logger?.warn({ err, skill: entry }, 'cannot read SKILL.md, treating the skill as enabled');
    }
  }

  // The admin editor keeps old copies of SKILL.md (with their old flag) in `.versions/`.
  if (hiddenDirs.length > 0) hiddenDirs.push(path.join(realRoot, '..', '..', '.versions'));
  return { names, hiddenDirs };
}
