import { z } from 'zod';
import { TraceId } from '../observability/correlation-id.js';
import { ErrorCode } from './error-code.js';

export const ErrorResponse = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string(),
    traceId: TraceId.optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;
