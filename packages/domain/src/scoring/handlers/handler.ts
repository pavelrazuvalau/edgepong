import type { DomainError } from '../../shared/domain-error.js';
import type { Result } from '../../shared/result.js';
import type { ScoreEvent, ScoringErrorCode } from '../events.js';
import type { FoldState } from '../fold-state.js';
import type { MatchRules } from '../rules.js';

export type Handler<E extends ScoreEvent> = (
  s: FoldState,
  e: E,
  rules: MatchRules,
) => Result<FoldState, DomainError<ScoringErrorCode>>;

/** `event.undone` is resolved before folding, so it has no handler. */
export type HandledType = Exclude<ScoreEvent['type'], 'event.undone'>;

export type HandlerMap = {
  readonly [K in HandledType]: Handler<Extract<ScoreEvent, { type: K }>>;
};
