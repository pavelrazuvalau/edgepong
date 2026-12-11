import type { AppCoreError } from '@edgepong/app-core';
import { ok, type Result } from '@edgepong/domain';
import type { MatchOutcome, MatchRules } from '@edgepong/domain/scoring';
import { useMemo, useRef } from 'react';
import { projectOutcome, type SummaryInput } from '../../../entities/match';
import { useCore } from '../../../shared/api/core';

export type RecordResultArgs = {
  leagueId: string;
  /** Player ids by side. */
  players: { readonly A: string; readonly B: string };
  names: { readonly A: string; readonly B: string };
  rules: MatchRules;
  rated: boolean;
  /** The entered result, as `EnterResultForm` gives it (accepted by the domain). */
  outcome: MatchOutcome;
  /** Back to the form, the typed values kept (the form's owner keeps it mounted or keeps its values). */
  back: () => void;
};

type Saved = Result<{ matchId: string }, AppCoreError>;

/**
 * What the summary (spec §7.3, MT-7) gets for a result entered after the fact (MT-2, MT-3): the outcome folded by
 * the domain (`projectOutcome`, A at the left end), `back` to the form, and `confirm`, which records the result with
 * the acting player's confirmation (`core.matches.recordResult`, `confirmation: { confirmed: true }`). A confirm
 * while one is in flight or after one succeeded returns that one's result and never records the match twice; a
 * refused one can be tried again.
 */
export function useRecordResult(args: RecordResultArgs): SummaryInput {
  const { core, ctx } = useCore();
  const { leagueId, players, names, rules, rated, outcome, back } = args;
  const saving = useRef<Promise<Saved> | null>(null);
  const final = useMemo(() => projectOutcome(rules, outcome), [rules, outcome]);

  return useMemo<SummaryInput>(() => {
    const record = async (): Promise<Saved> => {
      const saved = await core.matches.recordResult(ctx, {
        leagueId,
        a: players.A,
        b: players.B,
        rules,
        rated,
        outcome,
        confirmation: { confirmed: true },
      });
      return saved.ok ? ok({ matchId: saved.value.id }) : saved;
    };
    return {
      names,
      leftSide: 'A',
      final,
      rated,
      leagueId,
      players,
      back,
      confirm: () => {
        if (saving.current !== null) return saving.current;
        const attempt = record().then(
          (saved) => {
            if (!saved.ok) saving.current = null;
            return saved;
          },
          (error: unknown) => {
            saving.current = null;
            throw error;
          },
        );
        saving.current = attempt;
        return attempt;
      },
    };
  }, [core, ctx, leagueId, players, names, rules, rated, outcome, final, back]);
}
