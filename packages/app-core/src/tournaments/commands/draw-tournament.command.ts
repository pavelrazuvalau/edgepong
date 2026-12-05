import { DrawTournamentInput, type TournamentView } from '@edgepong/contracts';
import { deriveRandom, err, ok } from '@edgepong/domain';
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

      const now = deps.clock.now();
      const seedOf = new Map(seeded.value.map((e) => [e.entryId as string, e.seed]));
      const entries = read.entries.map(({ version, ...e }) => {
        const entrySeed = seedOf.get(e.playerId);
        // Every seeding returns the whole field (manual: checked to be a permutation of it).
        if (entrySeed === undefined) throw new Error(`draw: no seed for entry ${e.id}`);
        const drawn = { ...e, seed: entrySeed, updatedAt: now };
        changes = changes.put('tournamentEntry', drawn, version);
        return { ...drawn, version: version + 1 };
      });
      const { version, ...fields } = tournament;
      const drawn = {
        ...fields,
        status: 'drawn',
        draw: { method: input.method, seed, at: now },
        updatedAt: now,
      } as const;
      changes = changes.put('tournament', drawn, version);

      const after: TournamentRead = {
        ...read,
        tournament: { ...drawn, version: version + 1 },
        entries,
      };
      return ok({
        changes,
        value: toTournamentView(after, projection.value),
        events: [],
        log: [
          {
            event: 'tournament.drawn',
            fields: { tournamentId: tournament.id, leagueId, entries: entries.length },
          },
        ],
      });
    }),
);
