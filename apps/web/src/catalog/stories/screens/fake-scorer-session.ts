import { appError, type AppCoreError } from '@edgepong/app-core';
import type { MatchView, ScoreEvent } from '@edgepong/contracts';
import { err, ok, type Side } from '@edgepong/domain';
import { foldMatch, type MatchRules, type OverState } from '@edgepong/domain/scoring';
import { useEffect, useMemo, useState } from 'react';
import { planScoreEdit, wouldFinish, type ScoreEditTarget } from '../../../entities/match';
import { letStands, type PendingDecision, type ScorerSession } from '../../../features/score-match';

export const BO3: MatchRules = {
  gamesToWin: 2,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
};

export type FakeSetup = {
  rules?: MatchRules;
  /** Finished games and the score of the game in play, reached point by point from the start. */
  games?: readonly (readonly [number, number])[];
  current?: readonly [number, number];
  /** Events after the score (cards, timeouts, expedite). */
  then?: readonly ScoreEvent[];
  /** Points played once mounted, as if tapped (a game-end card shows). */
  tap?: readonly Side[];
};

const START: ScoreEvent = { type: 'match.started', firstServer: 'A', sides: { left: 'A' } };

function viewOf(rules: MatchRules, log: readonly ScoreEvent[]): MatchView {
  const folded = foldMatch(rules, log);
  if (!folded.ok || folded.value.status !== 'in-progress') {
    throw new Error(`catalog: the fake match is not live: ${JSON.stringify(folded)}`);
  }
  return {
    id: '00000000-0000-7000-8000-00000000c0de',
    leagueId: '00000000-0000-7000-8000-00000000ea9e',
    a: 'player-a',
    b: 'player-b',
    rules,
    rated: true,
    mode: 'live',
    status: 'live',
    outcome: null,
    playedAt: 0,
    endedAt: null,
    confirmation: null,
    tournament: null,
    state: folded.value,
  };
}

/** The opening log: the start, the points that reach the setup's score (the domain's edit plan), then `then`. */
function openingLog(rules: MatchRules, setup: FakeSetup): ScoreEvent[] {
  const start = viewOf(rules, [START]).state;
  if (!start) throw new Error('catalog: no state');
  const plan = planScoreEdit(start, { games: setup.games ?? [], current: setup.current ?? [0, 0] });
  if (!plan.ok) throw new Error(`catalog: unreachable setup: ${plan.error}`);
  return [
    START,
    ...plan.value.map((side): ScoreEvent => ({ type: 'point.won', side })),
    ...(setup.then ?? []),
  ];
}

/**
 * A `ScorerSession` without a core, for catalog stories: it folds its own log with the domain, holds the event
 * that would end the match like the real session, and refuses what the fold refuses. Deterministic: no time,
 * no randomness.
 */
export function useFakeScorerSession(setup: FakeSetup): ScorerSession {
  const rules = setup.rules ?? BO3;
  const [log, setLog] = useState(() => openingLog(rules, setup));
  const [pending, setPending] = useState<PendingDecision | null>(null);
  const [error, setError] = useState<AppCoreError | null>(null);
  const view = useMemo(() => viewOf(rules, log), [rules, log]);

  const submit = (event: ScoreEvent): Promise<void> => {
    if (pending) return Promise.resolve();
    const final = wouldFinish(rules, log, event);
    if (final) {
      setPending({ event, final: final satisfies OverState });
      return Promise.resolve();
    }
    const folded = foldMatch(rules, [...log, event]);
    if (folded.ok) {
      setLog([...log, event]);
      setError(null);
    } else {
      setError(appError('EVENT_REJECTED', { reason: folded.error.code, atIndex: log.length }));
    }
    return Promise.resolve();
  };

  const tap = setup.tap;
  useEffect(() => {
    if (!tap?.length) return;
    // After the first render, as a tap would be (the court first shows the score before it); once, even when
    // StrictMode runs the effect twice.
    let live = true;
    queueMicrotask(() => {
      if (live)
        setLog((l) => [...l, ...tap.map((side): ScoreEvent => ({ type: 'point.won', side }))]);
    });
    return () => {
      live = false;
    };
  }, [tap]);

  return {
    view,
    pending,
    error,
    letCalled: letStands(log),
    point: (side) => submit({ type: 'point.won', side }),
    undo: () => submit({ type: 'event.undone' }),
    referee: submit,
    applyEdit: (target: ScoreEditTarget) => {
      if (!view.state) return Promise.resolve(err('not-live' as const));
      const plan = planScoreEdit(view.state, target);
      if (!plan.ok) return Promise.resolve(plan);
      setLog([...log, ...plan.value.map((side): ScoreEvent => ({ type: 'point.won', side }))]);
      return Promise.resolve(ok(undefined));
    },
    confirm: () => Promise.resolve(ok({ matchId: view.id })),
    backToScoring: () => setPending(null),
  };
}
