/** Log event keys of the core (spec 4a §4.3); they follow the 07 §2 key shape `^[a-z]+(\.[a-z][a-z_]*)+$`. */
export type LogEvent =
  | 'usecase.completed'
  | 'usecase.rejected'
  | 'usecase.failed'
  | 'match.started'
  | 'match.finished'
  | 'match.corrected'
  | 'match.deleted'
  | 'league.created'
  | 'rating.refreshed'
  | 'rating.refresh.conflict';

/** Flat ids, codes, counts and durations only: no display names, notes or other free text (07 §4). */
export type LogFields = Readonly<Record<string, string | number | boolean | null>>;

/** The logging port: the server binds it to pino (Phase 8), the client to its diagnostics (Phase 6). */
export interface CoreLogger {
  debug(event: LogEvent, fields: LogFields): void;
  info(event: LogEvent, fields: LogFields): void;
  warn(event: LogEvent, fields: LogFields): void;
  error(event: LogEvent, fields: LogFields): void;
}
