import { z } from 'zod';

/** Longest valid correlation id: 2-char prefix + 36-char UUID. */
export const CORRELATION_ID_MAX_LENGTH = 38;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const correlationId = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_${UUID}$`));

export const TraceId = correlationId('t');
export type TraceId = z.infer<typeof TraceId>;

export const RequestId = correlationId('r');
export type RequestId = z.infer<typeof RequestId>;

export const ConnectionId = correlationId('c');
export type ConnectionId = z.infer<typeof ConnectionId>;
