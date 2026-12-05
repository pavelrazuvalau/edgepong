import { err, ok, type Result } from '@edgepong/domain';
import type { ZodType } from 'zod';
import { fromZod, type AppCoreError } from './app-core-error.js';
import type { ChangeSet } from './change-set.js';
import type { CoreEvent } from './core-event.js';
import type { Ctx } from './ctx.js';
import type { CoreDeps } from './deps.js';
import { dispatch, logSafely } from './dispatch.js';
import type { BusinessLog } from './logger.js';
import type { Store } from './store.js';

/** What a command decides: the records to write, its value and the events to report once they are written. */
export interface Decision<O> {
  readonly changes: ChangeSet;
  readonly value: O;
  readonly events: readonly CoreEvent[];
  /** Business log lines (at their `level`, `info` by default), written only after the change set is committed. */
  readonly log?: readonly BusinessLog[];
}

export type CommandResult<O> = Result<
  { readonly value: O; readonly events: readonly CoreEvent[] },
  AppCoreError
>;

/** What a query sees: the store can be read, never committed to. */
export type QueryDeps = Omit<CoreDeps, 'store'> & { readonly store: Pick<Store, 'read'> };

export type Command<O> = (
  deps: CoreDeps,
) => (ctx: Ctx, input: unknown) => Promise<CommandResult<O>>;
export type Query<O> = (
  deps: CoreDeps,
) => (ctx: Ctx, input: unknown) => Promise<Result<O, AppCoreError>>;

/**
 * A command: parse the input, decide (reads through `deps.store.read`, no I/O besides), commit the change
 * set (skipped when it is empty), then return the value and the events. A commit conflict is returned as
 * is; nothing is retried. An empty change set with events or business log lines is a programming error:
 * it throws (logged as `usecase.failed`).
 * `name` is the log key of the use case, e.g. `matches.recordResult`.
 */
export function defineCommand<I, O>(
  name: string,
  schema: ZodType<I>,
  decide: (deps: CoreDeps, ctx: Ctx, input: I) => Promise<Result<Decision<O>, AppCoreError>>,
): Command<O> {
  return (deps) => (ctx, input) =>
    dispatch(deps, name, async () => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) return err(fromZod(parsed.error));
      const decision = await decide(deps, ctx, parsed.data);
      if (!decision.ok) return decision;
      const { changes, events, log = [] } = decision.value;
      if (changes.isEmpty) {
        // A decision that writes nothing (e.g. a batch of already stored events) is not committed at all,
        // and so it has nothing to report: an event or a log line here would describe a change never made.
        if (events.length > 0 || log.length > 0) {
          throw new Error(
            `${name}: a decision with an empty change set must not report events or log lines`,
          );
        }
      } else {
        const committed = await deps.store.commit(changes);
        if (!committed.ok) return committed;
      }
      for (const line of log) {
        logSafely((l) => l[line.level ?? 'info'](line.event, line.fields), deps);
      }
      return ok({ value: decision.value.value, events });
    });
}

/** A query: parse the input and run; it never commits. */
export function defineQuery<I, O>(
  name: string,
  schema: ZodType<I>,
  run: (deps: QueryDeps, ctx: Ctx, input: I) => Promise<Result<O, AppCoreError>>,
): Query<O> {
  return (deps) => (ctx, input) =>
    dispatch(deps, name, async () => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) return err(fromZod(parsed.error));
      return run(deps, ctx, parsed.data);
    });
}
