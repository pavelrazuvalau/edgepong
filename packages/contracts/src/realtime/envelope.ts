import { z } from 'zod';
import { TraceId } from '../observability/correlation-id.js';

/** Base WS message; extra keys (the payload) pass through for type-specific schemas. */
export const WsEnvelope = z.looseObject({
  v: z.literal(1),
  type: z.string(),
  id: z.string().optional(),
  traceId: TraceId.optional(),
});
export type WsEnvelope = z.infer<typeof WsEnvelope>;
