// pino logger with the standard correlation fields (contracts/11, contracts/08).
// Usage:
//   const log = createLogger({ service: 'api' });
//   log.info({ projectId, runId }, 'run started');
//   const runLog = log.child({ projectId, runId });
// JSON output by default in production; `LOG_FORMAT=pretty` pretty-prints (no extra dep).
import { Writable } from 'node:stream';
import pino, { type Logger as PinoLogger } from 'pino';

/** Standard correlation fields carried on every log line. */
export type LogContext = {
  service?: string;
  projectId?: string;
  runId?: string;
  generationId?: string;
};

export type Logger = PinoLogger;

export type LoggerOptions = LogContext & {
  /** `trace|debug|info|warn|error|fatal|silent` (or numeric). Defaults to env LOG_LEVEL / 'info'. */
  level?: string;
  /** `pretty` | `json`. Defaults to env LOG_FORMAT, else pretty outside production. */
  format?: 'pretty' | 'json';
  /** Extra static fields (e.g. `{ component: 'media-worker' }`). */
  base?: Record<string, unknown>;
  /** Override the output stream (tests, log shipping). Defaults to stdout. */
  destination?: NodeJS.WritableStream;
};

const LEVEL_LABELS: Record<number, string> = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO ',
  40: 'WARN ',
  50: 'ERROR',
  60: 'FATAL',
};

/** Minimal pretty transport: `HH:mm:ss.SSS LEVEL [service] message {fields}`. */
function prettyStream(target: NodeJS.WritableStream): NodeJS.WritableStream {
  return new Writable({
    write(chunk: Buffer, _enc, cb) {
      try {
        const rec = JSON.parse(chunk.toString()) as Record<string, unknown> & {
          level?: number;
          time?: number;
          msg?: string;
        };
        const { level, time, msg, pid, hostname, ...rest } = rec;
        const ts = new Date(time ?? Date.now()).toISOString().slice(11, 23);
        const label = LEVEL_LABELS[level ?? 30] ?? String(level);
        const service = rest.service ? ` [${String(rest.service)}]` : '';
        delete rest.service;
        const fields = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
        target.write(`${ts} ${label}${service} ${msg ?? ''}${fields}\n`);
      } catch {
        target.write(chunk);
      }
      cb();
    },
  });
}

/** Create a pino logger bound to `{ service }`; `.child({ projectId, runId })` for a run. */
export function createLogger(options: LoggerOptions = {}): Logger {
  const { service, projectId, runId, generationId, level, format, base, destination } = options;
  const env = process.env;
  const resolvedFormat =
    format ?? (env.LOG_FORMAT === 'pretty' || env.LOG_FORMAT === 'json' ? env.LOG_FORMAT : undefined);
  const pretty = (resolvedFormat ?? (env.NODE_ENV === 'production' ? 'json' : 'pretty')) === 'pretty';

  // `service` lives in `base` (it must also show on records logged before any child binding).
  const context: Record<string, string> = {};
  if (projectId) context.projectId = projectId;
  if (runId) context.runId = runId;
  if (generationId) context.generationId = generationId;

  const root = pino(
    {
      level: level ?? env.LOG_LEVEL ?? 'info',
      base: { ...(service ? { service } : {}), ...base },
    },
    pretty ? prettyStream(destination ?? process.stdout) : destination,
  );
  return root.child(context);
}
