import { z } from 'zod';

export const ErrorCode = z.enum([
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'INTERNAL_ERROR',
  'RATE_LIMITED',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;
