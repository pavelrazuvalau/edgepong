import { err, ok, type Result } from '@edgepong/domain';
import type { ZodType } from 'zod';
import { fromZod, type AppCoreError } from '../shared/app-core-error.js';
import type { Ctx } from '../shared/ctx.js';
import type { CoreDeps } from '../shared/deps.js';
import { dispatch } from '../shared/dispatch.js';
import type { Command } from '../shared/use-case.js';

/**
 * A command that writes through `Store.replaceAll`, not a `ChangeSet` (spec 4b §6.4): parse the input, then `run`,
 * which writes and logs its own business lines. Built on the same `dispatch` as `defineCommand`, so it writes the
 * same `usecase.*` lines; it reports no events (the import refreshes the rating itself).
 */
export function defineImport<I, O>(
  name: string,
  schema: ZodType<I>,
  run: (deps: CoreDeps, ctx: Ctx, input: I) => Promise<Result<O, AppCoreError>>,
): Command<O> {
  return (deps) => (ctx, input) =>
    dispatch(deps, name, async () => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) return err(fromZod(parsed.error));
      const r = await run(deps, ctx, parsed.data);
      return r.ok ? ok({ value: r.value, events: [] }) : r;
    });
}
