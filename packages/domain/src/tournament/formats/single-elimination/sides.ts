import type { Fixture } from '../../format.js';
import type { EntryId } from '../../ids.js';

/** Who goes through: the lone entry of a bye, the winner of a result; `null` while open. */
export function winnerOf(f: Fixture): EntryId | null {
  if (f.status === 'bye') return f.a ?? f.b;
  if (f.outcome === undefined) return null;
  return f.outcome.winner === 'A' ? f.a : f.b;
}

/** The loser of a result; `null` for a bye or an open fixture. */
export function loserOf(f: Fixture): EntryId | null {
  if (f.outcome === undefined) return null;
  return f.outcome.winner === 'A' ? f.b : f.a;
}
