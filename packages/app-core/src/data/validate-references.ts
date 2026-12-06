import type { AppCoreError } from '../shared/app-core-error.js';
import type { RecordMap } from '../shared/records.js';
import { EXPORTED_KINDS, type ValidatedSnapshot } from './exported-kinds.js';
import { importInvalid } from './import-invalid.js';

type Kind = (typeof EXPORTED_KINDS)[number];

/** One reference of a record: the field path it is named by, and whether what it names exists. */
type Reference<K extends Kind> = readonly [
  field: string,
  exists: (record: RecordMap[K]) => boolean,
];

type References = { readonly [K in Kind]: readonly Reference<K>[] };

const pair = (a: string, b: string): string => `${a}|${b}`;

/** What the references are checked against: the ids of each kind and the league × player memberships. */
function referencesOf(s: ValidatedSnapshot): References {
  const ids = (rows: readonly { readonly id: string }[]) => new Set(rows.map((r) => r.id));
  const [players, leagues, matches] = [ids(s.player), ids(s.league), ids(s.match)];
  // Each tournament's league: a linked match is read by its tournament and rated in its own league.
  const tournaments = new Map(s.tournament.map((t) => [t.id, t.leagueId]));
  // Any membership, a removed one too: 4a lets a member who has matches be removed (spec 4b §6.3 step 5).
  const members = new Set(s.membership.map((m) => pair(m.leagueId, m.playerId)));
  return {
    player: [],
    localProfile: [['playerId', (p) => players.has(p.playerId)]],
    league: [],
    membership: [
      ['leagueId', (m) => leagues.has(m.leagueId)],
      ['playerId', (m) => players.has(m.playerId)],
    ],
    match: [
      ['leagueId', (m) => leagues.has(m.leagueId)],
      ['a', (m) => players.has(m.a) && members.has(pair(m.leagueId, m.a))],
      ['b', (m) => players.has(m.b) && members.has(pair(m.leagueId, m.b))],
      [
        'tournament.tournamentId',
        (m) => {
          if (m.tournament === null) return true;
          const league = tournaments.get(m.tournament.tournamentId);
          // A tournament whose league is missing is refused on its own `leagueId`, the root cause.
          return league !== undefined && (league === m.leagueId || !leagues.has(league));
        },
      ],
    ],
    matchEvent: [['matchId', (e) => matches.has(e.matchId)]],
    tournament: [['leagueId', (t) => leagues.has(t.leagueId)]],
    tournamentEntry: [
      ['tournamentId', (e) => tournaments.has(e.tournamentId)],
      ['playerId', (e) => players.has(e.playerId)],
    ],
  };
}

/** The first record of `kind` with a reference to nothing, as `IMPORT_INVALID`, or null. */
function firstBroken<K extends Kind>(
  kind: K,
  rows: readonly RecordMap[K][],
  references: readonly Reference<K>[],
): AppCoreError | null {
  for (const [i, record] of rows.entries()) {
    const broken = references.find(([, exists]) => !exists(record));
    if (broken !== undefined) {
      return importInvalid('reference', kind, record.id, `records.${kind}.${i}.${broken[0]}`);
    }
  }
  return null;
}

/**
 * Step 4 of the import validation (spec 4b §6.3): every id a record names exists in the file — membership →
 * league, player; match → league, players, tournament; event → match; entry → tournament, player; profile →
 * player — both players of a match have a membership (active or removed) in its league, and a linked match is
 * in its tournament's league.
 */
export function checkReferences(snapshot: ValidatedSnapshot): AppCoreError | null {
  const references = referencesOf(snapshot);
  const check = <K extends Kind>(kind: K) => firstBroken(kind, snapshot[kind], references[kind]);
  for (const kind of EXPORTED_KINDS) {
    const problem = check(kind);
    if (problem !== null) return problem;
  }
  return null;
}
