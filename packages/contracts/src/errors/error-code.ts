import { z } from 'zod';

export const ErrorCode = z.enum([
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'BAD_REQUEST',
  'INTERNAL_ERROR',
  'RATE_LIMITED',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;
