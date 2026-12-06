/** Log event keys of the core (spec 4a §4.3); they follow the 07 §2 key shape `^[a-z]+(\.[a-z][a-z_]*)+$`. */
export type UseCaseLogEvent = 'usecase.completed' | 'usecase.rejected' | 'usecase.failed';

/** Business state changes a command reports in `Decision.log`; never a `usecase.*` key. */
export type BusinessLogEvent =
  | 'match.started'
  | 'match.finished'
  | 'match.corrected'
  | 'match.deleted'
  | 'match.voided'
  | 'league.created'
  | 'rating.refreshed'
  | 'tournament.created'
  | 'tournament.drawn'
  | 'tournament.draw_undone'
  | 'tournament.cancelled'
  | 'tournament.withdrawal'
  | 'tournament.corrected'
  | 'tournament.correction.ignored_started';

/** What `createAppCore` logs about the rating refresh that follows a committed command. */
export type RefreshLogEvent = 'rating.refresh.conflict' | 'rating.refresh.failed';

/**
 * What the `data` use cases log themselves (spec 4b §6.2): an export and an import are not change sets, so their
 * lines do not go through `Decision.log`. Counts per kind, ids and codes only, never names or file contents (07 §4).
 */
export type DataLogEvent =
  | 'data.exported'
  | 'data.imported'
  | 'data.import.refresh_failed'
  | 'data.import.history_unreadable';

export type LogEvent = UseCaseLogEvent | BusinessLogEvent | RefreshLogEvent | DataLogEvent;

/** One business log line a command asks the runner to write once its change set is committed. */
export interface BusinessLog {
  readonly event: BusinessLogEvent;
  readonly fields: LogFields;
  /** `info` when absent; `warn` for a committed change that carries something to look at. */
  readonly level?: 'info' | 'warn';
}

/** Flat ids, codes, counts and durations only: no display names, notes or other free text (07 §4). */
export type LogFields = Readonly<Record<string, string | number | boolean | null>>;

/**
 * The logging port: the server binds it to pino (Phase 8), the client to its diagnostics (Phase 6).
 * Implementations must not throw; the runner still guards every call so a logger can never change a result.
 */
export interface CoreLogger {
  debug(event: LogEvent, fields: LogFields): void;
  info(event: LogEvent, fields: LogFields): void;
  warn(event: LogEvent, fields: LogFields): void;
  error(event: LogEvent, fields: LogFields): void;
}
