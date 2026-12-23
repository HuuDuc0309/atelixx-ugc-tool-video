// Typed collections (types from @ugc/core models).
import {
  Collections,
  type Counter,
  type CreditAccount,
  type DebugEventDoc,
  type Generation,
  type LedgerEntry,
  type Message,
  type Project,
  type Run,
  type RunEventDoc,
  type ScriptUsage,
  type Session,
  type Setting,
  type User,
  type VoiceClip,
  type WorkspaceVersion,
} from '@ugc/core';
import type { Collection, Db } from 'mongodb';

export type DbCollections = {
  projects: Collection<Project>;
  messages: Collection<Message>;
  runs: Collection<Run>;
  generations: Collection<Generation>;
  runEvents: Collection<RunEventDoc>;
  /** Admin debug timeline (T-911) — never exposed to the customer API. */
  debugEvents: Collection<DebugEventDoc>;
  counters: Collection<Counter>;
  settings: Collection<Setting>;
  creditAccounts: Collection<CreditAccount>;
  creditLedger: Collection<LedgerEntry>;
  workspaceVersions: Collection<WorkspaceVersion>;
  /** Voice-over clips (T-922): one per run. */
  voiceClips: Collection<VoiceClip>;
  /** Google sign-in accounts (T-933). */
  users: Collection<User>;
  /** Login sessions (T-933), TTL on `expiresAt`. */
  sessions: Collection<Session>;
  /** Per-customer short-term script memory (T-934). */
  scriptUsages: Collection<ScriptUsage>;
};

export function getCollections(db: Db): DbCollections {
  return {
    projects: db.collection<Project>(Collections.projects),
    messages: db.collection<Message>(Collections.messages),
    runs: db.collection<Run>(Collections.runs),
    generations: db.collection<Generation>(Collections.generations),
    runEvents: db.collection<RunEventDoc>(Collections.runEvents),
    debugEvents: db.collection<DebugEventDoc>(Collections.debugEvents),
    counters: db.collection<Counter>(Collections.counters),
    settings: db.collection<Setting>(Collections.settings),
    creditAccounts: db.collection<CreditAccount>(Collections.creditAccounts),
    creditLedger: db.collection<LedgerEntry>(Collections.creditLedger),
    workspaceVersions: db.collection<WorkspaceVersion>(Collections.workspaceVersions),
    voiceClips: db.collection<VoiceClip>(Collections.voiceClips),
    users: db.collection<User>(Collections.users),
    sessions: db.collection<Session>(Collections.sessions),
    scriptUsages: db.collection<ScriptUsage>(Collections.scriptUsages),
  };
}
