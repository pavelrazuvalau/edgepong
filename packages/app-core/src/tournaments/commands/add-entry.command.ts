import { TournamentEntryInput, type TournamentView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { memberPort } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { newEntryId } from '../new-ids.js';
import { requireDraft } from '../require-draft.js';
import { touchTournament } from '../touch-tournament.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.addEntry` (TR-2): an active member of the league enters a draft, unseeded until the draw. The
 * membership is a read check, so a concurrent removal from the league wins; the tournament record is put too
 * (spec 4b §4.2). Organizer only from Phase 8 (LG-3, ADR-0009); any actor in local mode.
 */
export const addEntry = defineCommand<TournamentEntryInput, TournamentView>(
  'tournaments.addEntry',
  TournamentEntryInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDraft(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const { tournamentId, playerId } = input;
      const { leagueId } = read.tournament;
      const member = await memberPort.activeMember(tx, leagueId, playerId);
      if (member === undefined) return err(appError('NOT_A_MEMBER', { leagueId, playerId }));
      if (read.entries.some((e) => e.playerId === playerId)) {
        return err(appError('ALREADY_ENTERED', { tournamentId, playerId }));
      }

      const now = deps.clock.now();
      const entry = {
        id: newEntryId(deps),
        tournamentId: read.tournament.id,
        playerId: member.playerId,
        seed: null,
        withdrawnAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const touched = touchTournament(
        ChangeSet.empty
          .expect('membership', member.id, member.version)
          .put('tournamentEntry', entry, null),
        read,
        now,
      );
      const after = {
        ...read,
        tournament: touched.tournament,
        entries: [...read.entries, { ...entry, version: 1 }],
      };
      return ok({ changes: touched.changes, value: toTournamentView(after, null), events: [] });
    }),
);
