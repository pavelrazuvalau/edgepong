import { TournamentIdInput, type TournamentView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { voidMatch, type MatchRecord } from '../../matches/index.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { BusinessLog } from '../../shared/logger.js';
import { defineCommand } from '../../shared/use-case.js';
import { projectFor } from '../project.js';
import { requireDrawn } from '../require-drawn.js';
import type { TournamentRead } from '../tournament-reader.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.cancel` (spec 4b §5.1): a drawn tournament stops. Every live linked match is voided (`voidMatch`:
 * its scorer gets `MATCH_NOT_LIVE` on the next append); finished matches and their outcomes stay, in the rating
 * when rated. The draw is kept, so a cancelled tournament still shows its last projection, read-only. A live
 * match never counted for the rating, so voiding it reports no event.
 */
export const cancelTournament = defineCommand<TournamentIdInput, TournamentView>(
  'tournaments.cancel',
  TournamentIdInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDrawn(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const { tournament } = read;
      const now = deps.clock.now();

      const { version, ...fields } = tournament;
      const cancelled = { ...fields, status: 'cancelled', updatedAt: now } as const;
      let changes = ChangeSet.empty.put('tournament', cancelled, version);
      const live = read.matches.filter((m) => m.status === 'live');
      for (const match of live) changes = await voidMatch(tx, changes, match, now);

      const voided = new Set(live.map((m) => m.id));
      const after: TournamentRead = {
        ...read,
        tournament: { ...cancelled, version: version + 1 },
        matches: read.matches.map((m): MatchRecord =>
          voided.has(m.id) ? { ...m, status: 'voided', updatedAt: now, version: m.version + 1 } : m,
        ),
        history: live.length > 0 ? read.history + 1 : read.history,
      };
      const log: BusinessLog[] = live.map((m) => ({
        event: 'match.voided',
        fields: { matchId: m.id, tournamentId: tournament.id },
      }));
      log.push({
        event: 'tournament.cancelled',
        fields: { tournamentId: tournament.id, leagueId: tournament.leagueId },
      });
      return ok({ changes, value: toTournamentView(after, projectFor(after)), events: [], log });
    }),
);
