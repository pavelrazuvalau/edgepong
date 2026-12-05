import { describe, expect, it } from 'vitest';
import { parseEventId, parseLeagueId, parseMembershipId, parseTournamentId } from './ids.js';

const V7 = '01890a5d-ac96-774b-bcce-b302099a8057';

describe.each([
  ['parseLeagueId', parseLeagueId],
  ['parseMembershipId', parseMembershipId],
  ['parseEventId', parseEventId],
  ['parseTournamentId', parseTournamentId],
])('%s', (_name, parse) => {
  it('accepts a lower-case UUID v7', () => expect(parse(V7)).toBe(V7));

  it.each(['', 'league-1', V7.toUpperCase(), '01890a5d-ac96-474b-bcce-b302099a8057'])(
    'rejects %j',
    (s) => expect(parse(s)).toBeNull(),
  );
});
