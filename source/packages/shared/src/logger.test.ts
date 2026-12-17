// logger — writes through an injected Writable so tests capture records (no infra).
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.js';

function memoryStream() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  const records = () =>
    lines
      .join('')
      .split('\n')
      .filter((l) => l.trim().startsWith('{'))
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  return { stream, lines, records };
}

async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 50));
}

describe('createLogger', () => {
  it('json mode: binds service + per-call fields', async () => {
    const out = memoryStream();
    const log = createLogger({ service: 'test-svc', level: 'info', format: 'json', destination: out.stream });
    log.info({ projectId: 'p1' }, 'hello');
    await flush();
    const [rec] = out.records();
    expect(rec).toMatchObject({ service: 'test-svc', projectId: 'p1', msg: 'hello' });
  });

  it('child() merges run context fields', async () => {
    const out = memoryStream();
    const log = createLogger({ service: 'test-svc', level: 'info', format: 'json', destination: out.stream });
    const runLog = log.child({ projectId: 'p1', runId: 'r1', generationId: 'g1' });
    runLog.warn('locked');
    await flush();
    const [rec] = out.records();
    expect(rec).toMatchObject({
      service: 'test-svc',
      projectId: 'p1',
      runId: 'r1',
      generationId: 'g1',
      msg: 'locked',
    });
  });

  it('accepts a context object at creation time', async () => {
    const out = memoryStream();
    const log = createLogger({
      service: 'test-svc',
      projectId: 'p2',
      runId: 'r2',
      level: 'info',
      format: 'json',
      destination: out.stream,
    });
    log.error({ code: 'TIMEOUT' }, 'boom');
    await flush();
    const [rec] = out.records();
    expect(rec).toMatchObject({ service: 'test-svc', projectId: 'p2', runId: 'r2', code: 'TIMEOUT' });
  });

  it('pretty mode writes one human-readable line, not JSON', async () => {
    const out = memoryStream();
    const log = createLogger({ service: 'test-svc', level: 'info', format: 'pretty', destination: out.stream });
    log.info({ projectId: 'p1' }, 'hello');
    await flush();
    const text = out.lines.join('');
    expect(text).toContain('[test-svc]');
    expect(text).toContain('hello');
    expect(text).toContain('p1');
    expect(out.records()).toHaveLength(0);
  });

  it('respects the level (debug suppressed at info)', async () => {
    const out = memoryStream();
    const log = createLogger({ service: 'test-svc', level: 'info', format: 'json', destination: out.stream });
    log.debug('nope');
    log.info('yes');
    await flush();
    expect(out.records().map((r) => r.msg)).toEqual(['yes']);
  });
});
