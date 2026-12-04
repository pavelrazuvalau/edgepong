import { UpdateLeagueSettingsInput, type LeagueView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { appError } from '../../shared/app-core-error.js';
import { canonicalJson } from '../../shared/canonical-json.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { CoreEvent } from '../../shared/core-event.js';
import { defineCommand } from '../../shared/use-case.js';
import { leagueReader, toLeagueView } from '../league-reader.js';
import { membershipReader } from '../membership-reader.js';
import { checkEloParams, checkRules } from '../validate-settings.js';

/**
 * `leagues.updateSettings` (LG-1, RT-1): name, default rules, Elo params. Any actor may change them:
 * league roles (LG-3, ADR-0009) are enforced from Phase 8, when policies arrive. A params change emits `LeagueRatingParamsChanged`.
 */
export const updateLeagueSettings = defineCommand<UpdateLeagueSettingsInput, LeagueView>(
  'leagues.updateSettings',
  UpdateLeagueSettingsInput,
  async (deps, ctx, input) => {
    const { current, myRole } = await deps.store.read(async (tx) => ({
      current: await leagueReader.get(tx, input.leagueId),
      myRole: await membershipReader.activeRole(tx, input.leagueId, ctx.actor),
    }));
    if (current === undefined) {
      return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
    }
    const rules = checkRules(input.defaultRules ?? current.defaultRules);
    if (!rules.ok) return rules;
    const params = checkEloParams(input.eloParams ?? current.rating.params);
    if (!params.ok) return params;

    const { version, ...fields } = current;
    const updated = {
      ...fields,
      name: input.name ?? current.name,
      defaultRules: rules.value,
      rating: { calculator: current.rating.calculator, params: params.value },
      updatedAt: deps.clock.now(),
    };
    // The same comparison as the rating's params hash: canonical JSON, whatever the key order.
    const paramsChanged = canonicalJson(current.rating.params) !== canonicalJson(params.value);
    const events: readonly CoreEvent[] = paramsChanged
      ? [{ type: 'LeagueRatingParamsChanged', leagueId: current.id }]
      : [];
    return ok({
      changes: ChangeSet.empty.put('league', updated, version),
      value: toLeagueView(updated, myRole),
      events,
    });
  },
);
