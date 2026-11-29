import type { z } from 'zod';
import { newTraceId } from '../observability';

export class HttpError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`HTTP ${status}`);
    this.name = 'HttpError';
    this.status = status;
    this.body = body;
  }
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** GET `url`, send a fresh `X-Trace-Id`, and validate the JSON body against `schema`. */
export async function httpGet<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'X-Trace-Id': newTraceId() },
  });
  const body = await readBody(response);
  if (!response.ok) throw new HttpError(response.status, body);
  return schema.parse(body);
}
