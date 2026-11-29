import { TraceId } from '@edgepong/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { HttpError, httpGet } from './http-client';

const Body = z.object({ ok: z.literal(true) });

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('httpGet', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a valid X-Trace-Id and returns the parsed body', async () => {
    const fetchMock = stubFetch(Response.json({ ok: true }));

    await expect(httpGet('/healthz', Body)).resolves.toEqual({ ok: true });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/healthz');
    const traceId = new Headers(init?.headers).get('X-Trace-Id');
    expect(TraceId.safeParse(traceId).success).toBe(true);
  });

  it('rejects with HttpError carrying the status and body on a non-2xx response', async () => {
    stubFetch(Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 }));

    const error = await httpGet('/api/x', Body).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(404);
    expect((error as HttpError).body).toEqual({ error: { code: 'NOT_FOUND' } });
  });

  it('keeps a non-JSON error body as text', async () => {
    stubFetch(new Response('boom', { status: 502 }));

    const error = await httpGet('/api/x', Body).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).body).toBe('boom');
  });

  it('rejects with a ZodError when the body does not match the schema', async () => {
    stubFetch(Response.json({ ok: false }));

    await expect(httpGet('/healthz', Body)).rejects.toBeInstanceOf(z.ZodError);
  });
});
