import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import { other } from '../../shared/side.js';
import { withScoreFlags } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { isOver } from './guards.js';

type MatchStarted = Extract<ScoreEvent, { type: 'match.started' }>;

export const matchStarted: Handler<MatchStarted> = (s, e, rules) => {
  if (isOver(s)) return err(domainError('MATCH_FINISHED'));
  if (s.status !== 'not-started') return err(domainError('MATCH_ALREADY_STARTED'));
  return ok(
    withScoreFlags(
      {
        ...s,
        status: 'in-progress',
        firstServer: e.firstServer,
        // Placeholders: serve order and ends are derived from the score in Task 4.
        server: e.firstServer,
        receiver: other(e.firstServer),
        leftEnd: e.sides.left,
      },
      rules,
    ),
  );
};
