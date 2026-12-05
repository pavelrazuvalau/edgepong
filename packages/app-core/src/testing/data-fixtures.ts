import type { ExportFile } from '@edgepong/contracts';
import type { PlayerId } from '@edgepong/domain';
import { appendEvents } from '../matches/commands/append-events.command.js';
import { setUpProfile } from '../players/commands/set-up-profile.command.js';
import { refreshRating } from '../rating/commands/refresh-rating.command.js';
import { exportData } from '../data/queries/export-data.query.js';
import { RECORD_KINDS, type AnyRecord } from '../shared/records.js';
import type { Store } from '../shared/store.js';
import { batch, OPPONENT_ID, points, recordJ3, startBo1 } from './match-fixtures.js';
import { KNOCKOUT_PLAN, memberId } from './tournament-fixtures.js';
import { drawnTournament, recordOk, startOk, won, type PlaySetup } from './tournament-play.js';
import { ACTOR_ID } from './use-case-setup.js';

/** The four players of `populated()`, best seed first. */
export const FIELD: readonly PlayerId[] = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4)];

/**
 * A store holding every exported kind and the derived ones (spec files only): a profile, four players in one
 * league, an after-the-fact match, a finished and a running live league match, and a drawn four-player knockout
 * with one result and one live fixture match; the rating projection is refreshed. Every step asserts it worked.
 */
export async function populated(): Promise<PlaySetup & { readonly tournamentId: string }> {
  const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FIELD);
  await recordJ3(s);
  const finished = await startBo1(s);
  const ended = await appendEvents(s.deps)(s.ctx, {
    matchId: finished,
    events: batch(1, points('A', 11)),
    confirmation: { confirmed: true },
  });
  if (!ended.ok) throw new Error(`populated: appendEvents ${ended.error.code}`);
  const running = await startBo1(s);
  const scored = await appendEvents(s.deps)(s.ctx, {
    matchId: running,
    events: batch(100, points('B', 3)),
  });
  if (!scored.ok) throw new Error(`populated: appendEvents ${scored.error.code}`);
  await recordOk(s, tournamentId, 'ko-r1-m1', won('A'));
  await startOk(s, tournamentId, 'ko-r1-m2');
  const profile = await setUpProfile(s.deps)(s.ctx, {
    displayName: 'Me',
    color: '#123456',
    initials: 'ME',
  });
  if (!profile.ok) throw new Error(`populated: setUpProfile ${profile.error.code}`);
  const refreshed = await refreshRating(s.deps)(s.ctx, { leagueId: s.leagueId, full: true });
  if (!refreshed.ok) throw new Error(`populated: refresh ${refreshed.error.code}`);
  return { ...s, tournamentId };
}

/** `data.export` of `s`; throws when it fails (setup only). */
export async function exportOf(s: PlaySetup): Promise<ExportFile> {
  const r = await exportData(s.deps)(s.ctx, {});
  if (!r.ok) throw new Error(`exportOf: ${r.error.code}`);
  return r.value;
}

/** Every record of every kind, each kind by id: the whole content of a store. */
export const contentOf = (store: Pick<Store, 'read'>) =>
  store.read(async (tx) => {
    const all: Record<string, readonly AnyRecord[]> = {};
    for (const kind of RECORD_KINDS) all[kind] = await tx.all(kind);
    return all;
  });

/** `file` with `kind`'s records replaced by `edit(records)`: a file a test breaks on purpose. */
export function withRecords(
  file: ExportFile,
  kind: keyof ExportFile['records'],
  edit: (records: readonly Readonly<Record<string, unknown>>[]) => readonly object[],
): ExportFile {
  return { ...file, records: { ...file.records, [kind]: edit(file.records[kind]) } };
}
