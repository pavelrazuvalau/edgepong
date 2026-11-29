import { z } from 'zod';

export const CheckResult = z.object({
  status: z.enum(['ok', 'fail']),
  detail: z.string().optional(),
});
export type CheckResult = z.infer<typeof CheckResult>;

export const ReadyResponse = z.object({
  status: z.enum(['ready', 'not-ready']),
  checks: z.object({
    database: CheckResult,
    migrations: CheckResult,
    diskSpace: CheckResult,
  }),
});
export type ReadyResponse = z.infer<typeof ReadyResponse>;
