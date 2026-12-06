import { DrawTournamentInput, type TournamentView } from '@edgepong/contracts';
import { deriveRandom, err, ok } from '@edgepong/domain';
import type { SeededEntry } from '@edgepong/domain/tournament';
import { memberPort } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { checkDraw } from '../plan-check.js';
import { requireDraft } from '../require-draft.js';
import { seedField } from '../seed-field.js';
import type { TournamentRead } from '../tournament-reader.js';
import { toTournamentView } from '../view.js';

const byPlayerId = (x: { playerId: string }, y: { playerId: string }): number =>
  x.playerId < y.playerId ? -1 : x.playerId > y.playerId ? 1 : 0;

/** How the tournament is drawn: the method, the lot seed of every later lot, and the time. */
interface Draw {
  readonly method: DrawTournamentInput['method'];
  readonly seed: string;
  readonly at: number;
}

/**
 * Puts the drawn records into `changes`: every entry with its seed, and the tournament as `drawn` with `draw`.
 * Returns the read as it will be stored, for the view.
 */
function putDraw(
  changes: ChangeSet,
  read: TournamentRead,
  seeded: readonly SeededEntry[],
  draw: Draw,
): { readonly changes: ChangeSet; readonly after: TournamentRead } {
  let next = changes;
  const seedOf = new Map(seeded.map((e) => [e.entryId as string, e.seed]));
  const entries = read.entries.map(({ version, ...e }) => {
    const entrySeed = seedOf.get(e.playerId);
    // Every seeding returns the whole field (manual: checked to be a permutation of it).
    if (entrySeed === undefined) throw new Error(`draw: no seed for entry ${e.id}`);
    const drawn = { ...e, seed: entrySeed, updatedAt: draw.at };
    next = next.put('tournamentEntry', drawn, version);
    return { ...drawn, version: version + 1 };
  });
  const { version, ...fields } = read.tournament;
  const tournament = { ...fields, status: 'drawn', draw, updatedAt: draw.at } as const;
  next = next.put('tournament', tournament, version);
  return {
    changes: next,
    after: { ...read, tournament: { ...tournament, version: version + 1 }, entries },
  };
}

/**
 * `tournaments.draw` (TR-3, spec 4b §5.1, §5.2): fixes the field of a draft. Every entry must still be an active
 * league member (a read check each, so a concurrent removal wins); the entries, sorted by player id (§8), are
 * seeded by rating, manual order or lot with `deriveRandom(seed, 'seeding')`, where `seed` is a fresh id that
 * also seeds every later lot of the tournament; the projection of the draw must initialize
 * (`ENTRIES_INVALID` / `PLAN_INVALID` with the stage otherwise). Nothing is written on any failure.
 */
export const drawTournament = defineCommand<DrawTournamentInput, TournamentView>(
  'tournaments.draw',
  DrawTournamentInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDraft(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const { tournament } = read;
      const { leagueId } = tournament;
      const field = [...read.entries].sort(byPlayerId);

      let changes = ChangeSet.empty;
      for (const { playerId } of field) {
        const member = await memberPort.activeMember(tx, leagueId, playerId);
        if (member === undefined) return err(appError('NOT_A_MEMBER', { leagueId, playerId }));
        changes = changes.expect('membership', member.id, member.version);
      }

      const seed = deps.ids.next();
      const playerIds = field.map((e) => e.playerId);
      const seeded = await seedField(
        tx,
        { leagueId, playerIds },
        input,
        deriveRandom(seed, 'seeding'),
      );
      if (!seeded.ok) return seeded;
      const projection = checkDraw(tournament.plan, seeded.value, seed);
      if (!projection.ok) return projection;

      const draw = { method: input.method, seed, at: deps.clock.now() };
      const put = putDraw(changes, read, seeded.value, draw);
      return ok({
        changes: put.changes,
        value: toTournamentView(put.after, projection.value),
        events: [],
        log: [
          {
            event: 'tournament.drawn',
            fields: { tournamentId: tournament.id, leagueId, entries: put.after.entries.length },
          },
        ],
      });
    }),
);
