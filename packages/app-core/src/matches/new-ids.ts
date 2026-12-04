import { parseMatchId, type MatchId } from '@edgepong/domain';
import type { CoreDeps } from '../shared/deps.js';
import { parseEventId, type EventId } from '../shared/ids.js';

type IdDeps = Pick<CoreDeps, 'ids'>;

function next<T>(deps: IdDeps, parse: (s: string) => T | null): T {
  const id = parse(deps.ids.next());
  if (id === null) throw new TypeError('IdGenerator returned an id that is not a UUID v7');
  return id;
}

export const newMatchId = (deps: IdDeps): MatchId => next(deps, parseMatchId);

/** The id the core gives an event it creates itself (e.g. `match.started`). */
export const newEventId = (deps: IdDeps): EventId => next(deps, parseEventId);

/** The row id of a stored match event (it has no brand of its own). */
export const newEventRecordId = (deps: IdDeps): string => next(deps, parseEventId);
