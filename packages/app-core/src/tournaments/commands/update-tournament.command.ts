import { UpdateTournamentInput, type TournamentView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { checkDateOrder } from '../check-dates.js';
import { checkPlan } from '../plan-check.js';
import { requireDraft } from '../require-draft.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.update` (TR-1): the fields given replace a draft's (a date given as null is cleared). A changed date
 * is checked against the other date as it will be (the stored one when only one is given): `VALIDATION_FAILED` on
 * the field given, `endsOn` when both are. With no field besides the id it is a no-op: the current view, nothing
 * committed.
 */
export const updateTournament = defineCommand<UpdateTournamentInput, TournamentView>(
  'tournaments.update',
  UpdateTournamentInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDraft(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const fields = [input.name, input.startsOn, input.endsOn, input.rated, input.plan];
      if (fields.every((v) => v === undefined)) {
        return ok({ changes: ChangeSet.empty, value: toTournamentView(read, null), events: [] });
      }

      const { version, ...current } = read.tournament;
      // `null` clears a date; only an absent one keeps the stored date.
      const startsOn = input.startsOn !== undefined ? input.startsOn : current.startsOn;
      const endsOn = input.endsOn !== undefined ? input.endsOn : current.endsOn;
      const dates = checkDateOrder(
        startsOn,
        endsOn,
        input.endsOn === undefined ? 'startsOn' : 'endsOn',
      );
      if (!dates.ok) return dates;
      const plan = input.plan === undefined ? ok(current.plan) : checkPlan(input.plan);
      if (!plan.ok) return plan;

      const updated = {
        ...current,
        name: input.name ?? current.name,
        startsOn,
        endsOn,
        rated: input.rated ?? current.rated,
        plan: plan.value,
        updatedAt: deps.clock.now(),
      };
      return ok({
        changes: ChangeSet.empty.put('tournament', updated, version),
        value: toTournamentView(
          { ...read, tournament: { ...updated, version: version + 1 } },
          null,
        ),
        events: [],
      });
    }),
);
