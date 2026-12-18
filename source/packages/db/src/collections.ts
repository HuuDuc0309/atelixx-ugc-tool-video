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
  type Setting,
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
  };
}
