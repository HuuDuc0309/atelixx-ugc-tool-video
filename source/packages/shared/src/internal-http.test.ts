// internal-http with a mock fetch (no network).
import { AppError, SERVICE_TOKEN_HEADER } from '@ugc/core';
import { describe, expect, it, vi } from 'vitest';
import { createInternalHttp } from './internal-http.js';

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const fn = vi.fn(async () =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    }),
  );
  return fn as unknown as typeof globalThis.fetch & ReturnType<typeof vi.fn>;
}

describe('createInternalHttp', () => {
  it('sends the service token header and parses JSON', async () => {
    const fetch = mockFetch(200, { ok: true });
    const http = createInternalHttp({ baseUrl: 'http://api:4000', serviceToken: 'tok', fetch });

    const data = await http.get<{ ok: boolean }>('/internal/projects/p1/context');
    expect(data).toEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api:4000/internal/projects/p1/context');
    expect(new Headers(init.headers).get(SERVICE_TOKEN_HEADER)).toBe('tok');
  });

  it('post serializes the JSON body and sets content-type', async () => {
    const fetch = mockFetch(204, undefined);
    const http = createInternalHttp({ baseUrl: 'http://api:4000', serviceToken: 'tok', fetch });
    await http.post('/internal/events', { type: 'status' });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"type":"status"}');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
  });

  it('maps a standard error body to AppError with code/message/retryAfterSec', async () => {
    const fetch = mockFetch(429, { error: { code: 'RATE_LIMITED', message: 'bận', retryAfterSec: 5 } });
    const http = createInternalHttp({ baseUrl: 'http://api:4000', serviceToken: 'tok', fetch });

    const err = await http.get('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    const appErr = err as AppError;
    expect(appErr.code).toBe('RATE_LIMITED');
    expect(appErr.message).toBe('bận');
    expect(appErr.retryAfterSec).toBe(5);
    expect(appErr.httpStatus).toBe(429);
  });

  it('falls back to INTERNAL when the body is not a standard error', async () => {
    const fetch = mockFetch(500, '<html>boom</html>');
    const http = createInternalHttp({ baseUrl: 'http://api:4000', serviceToken: 'tok', fetch });
    await expect(http.post('/internal/runs/r1/finish', {})).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('maps network failures to AppError (INTERNAL / TIMEOUT)', async () => {
    const http = createInternalHttp({
      baseUrl: 'http://api:4000',
      serviceToken: 'tok',
      fetch: (async () => {
        throw Object.assign(new Error('socket'), { name: 'TypeError' });
      }) as typeof fetch,
    });
    await expect(http.get('/x')).rejects.toMatchObject({ code: 'INTERNAL' });

    const httpTimeout = createInternalHttp({
      baseUrl: 'http://api:4000',
      serviceToken: 'tok',
      fetch: (async () => {
        throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      }) as typeof fetch,
    });
    await expect(httpTimeout.get('/x')).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('aborts after timeoutMs', async () => {
    const fakeFetch: typeof globalThis.fetch = (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
        );
      });
    const http = createInternalHttp({
      baseUrl: 'http://api:4000',
      serviceToken: 'tok',
      fetch: fakeFetch,
    });
    await expect(http.get('/slow', { timeoutMs: 20 })).rejects.toMatchObject({ code: 'TIMEOUT' });
  }, 2000);

  it('accepts any 2xx (202/204) and returns status + data', async () => {
    const fetch = mockFetch(202, { jobId: 'j1' });
    const http = createInternalHttp({ baseUrl: 'http://api:4000', serviceToken: 'tok', fetch });
    const res = await http.request<{ jobId: string }>('POST', '/internal/media/jobs', { body: {} });
    expect(res.status).toBe(202);
    expect(res.data.jobId).toBe('j1');

    const empty = mockFetch(204, undefined);
    const http2 = createInternalHttp({ baseUrl: 'http://api:4000', serviceToken: 'tok', fetch: empty });
    await expect(http2.post('/internal/events', {})).resolves.toBeUndefined();
  });
});
