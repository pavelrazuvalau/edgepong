import { appError } from '@edgepong/app-core';
import type { ScoreEvent } from '@edgepong/contracts';
import { foldMatch, type MatchRules, type OverState } from '@edgepong/domain/scoring';
import { useEffect, useState } from 'react';
import type { SaveFailure, SummaryInput } from '../../../entities/match';
import { CoreProvider } from '../../../shared/api/core';
import '../../../shared/i18n';
import {
  frameAt,
  MatchSummary,
  summaryFacts,
  SummaryView,
  type EloPair,
  type SummaryFrame,
  type SummaryPhase,
} from '../../../widgets/match-summary';
import type { CatalogItem, Story } from '../../model/types';
import { BO3 } from './fake-scorer-session';
import { summaryWorld, type SummaryWorld } from './summary-world';

const BO5: MatchRules = { ...BO3, gamesToWin: 3 };
const BO7: MatchRules = { ...BO3, gamesToWin: 4 };
const NAMES = { A: 'Anna', B: 'Igor' };
const LONG = {
  A: 'Alexandrovich-Konstantinopolsky Ivan Petrovic',
  B: 'Константинопольский-Преображенский Александр',
};
/** Mock-ups 07/08: Anna 1600 → 1612, Igor 1544 → 1532. */
const ELO_A_WINS: EloPair = {
  left: { before: 1600, after: 1612, delta: 12 },
  right: { before: 1544, after: 1532, delta: -12 },
};

/** Games as [A, B] points, played out point by point (the winner of each game scores last). */
function over(rules: MatchRules, games: readonly [number, number][], then: ScoreEvent[] = []) {
  const events: ScoreEvent[] = games.flatMap(([a, b]) => {
    const [loser, winner]: ['A' | 'B', 'A' | 'B'] = a > b ? ['B', 'A'] : ['A', 'B'];
    const [lp, wp] = a > b ? [b, a] : [a, b];
    const point = (side: 'A' | 'B'): ScoreEvent => ({ type: 'point.won', side });
    // Alternate up to the loser's total, then the winner's run: no game ends early.
    const shared = Array.from({ length: lp }, () => [point(winner), point(loser)]).flat();
    return [...shared, ...Array.from({ length: wp - lp }, () => point(winner))];
  });
  const folded = foldMatch(rules, [
    { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
    ...events,
    ...then,
  ]);
  if (!folded.ok || (folded.value.status !== 'finished' && folded.value.status !== 'abandoned')) {
    throw new Error(`catalog: the summary match is not over: ${JSON.stringify(folded)}`);
  }
  return folded.value satisfies OverState;
}

type Setup = {
  final: OverState;
  /** The phase whose final frame shows. */
  phase: SummaryPhase;
  elo?: EloPair;
  /** A failed save. */
  error?: SaveFailure;
  names?: { A: string; B: string };
  leftSide?: 'A' | 'B';
  rated?: boolean;
};

function inputOf({ final, names = NAMES, leftSide = 'A', rated = true }: Setup): SummaryInput {
  return {
    names,
    leftSide,
    final,
    rated,
    leagueId: 'league',
    players: { A: 'player-a', B: 'player-b' },
    confirm: () => new Promise(() => undefined),
    back: () => undefined,
  };
}

const noop = () => undefined;
const ON = { onConfirm: noop, onBack: noop, onPlayAgain: noop, onBackToLeague: noop, onSkip: noop };

/** The summary at the final frame of `phase` (what reduced motion shows), without a core. */
function frameStory(id: string, title: string, setup: Setup): Story {
  const render = () => {
    const facts = summaryFacts(inputOf(setup));
    const frame: SummaryFrame = {
      ...frameAt(facts, setup.phase, setup.elo),
      error: setup.error ?? null,
    };
    return (
      <div className="h-dvh">
        <SummaryView facts={facts} frame={frame} on={ON} />
      </div>
    );
  };
  return { id: `summary/${id}`, title, surface: 'table', layout: 'screen', render };
}

/**
 * The live summary over a real in-memory core (e2e/catalog/summary.spec.ts plays it without reduced motion).
 * Shows a `data-catalog-pending` box until the world is built (an alert if it cannot be), and counts Confirm calls
 * in `data-confirms`.
 */
function FlowStory({ fail }: { fail: boolean }) {
  const [world, setWorld] = useState<SummaryWorld | null>(null);
  const [confirms, setConfirms] = useState(0);
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    summaryWorld(fail, () => setConfirms((n) => n + 1)).then(
      (w) => {
        if (live) setWorld(w);
      },
      (error: unknown) => {
        reportError(error); // the alert shows the message only; keep the stack and cause
        if (live) setFailed(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      live = false;
    };
  }, [fail]);
  // A world that cannot be built shows why (and stops being pending), so the sweep fails on it visibly.
  if (failed !== null) {
    return (
      <p role="alert" className="p-4">
        {`catalog: the summary world was not built: ${failed}`}
      </p>
    );
  }
  if (world === null) return <div data-catalog-pending className="h-dvh" />;
  return (
    <CoreProvider core={world.core} ctx={world.ctx} ids={world.ids}>
      <div className="h-dvh" data-confirms={confirms} data-done={done ?? undefined}>
        <MatchSummary
          input={world.input}
          onPlayAgain={() => setDone('play-again')}
          onBackToLeague={() => setDone('back-to-league')}
        />
      </div>
    </CoreProvider>
  );
}

const flow = (id: string, title: string, fail: boolean): Story => ({
  id: `summary/${id}`,
  title,
  surface: 'table',
  layout: 'screen',
  render: () => <FlowStory fail={fail} />,
});

const A_WINS = over(BO5, [
  [11, 8],
  [9, 11],
  [11, 7],
  [11, 9],
]);
const B_WINS = over(BO5, [
  [8, 11],
  [11, 9],
  [7, 11],
  [9, 11],
]);
const ELO_RIGHT: EloPair = {
  left: { before: 1600, after: 1588, delta: -12 },
  right: { before: 1544, after: 1556, delta: 12 },
};

const RETIRED = over(
  BO3,
  [[11, 6]],
  [
    ...Array.from({ length: 4 }, () => ({ type: 'point.won', side: 'B' }) as const),
    { type: 'match.abandoned', reason: 'retired', winner: 'A' },
  ],
);
const SEVEN_GAMES = over(BO7, [
  [11, 9],
  [9, 11],
  [12, 10],
  [8, 11],
  [11, 13],
  [11, 5],
  [11, 9],
]);
const ELO_LONG: EloPair = {
  left: { before: 1999, after: 2014, delta: 15 },
  right: { before: 2104, after: 2089, delta: -15 },
};

export const item: CatalogItem = {
  title: 'Summary',
  description: 'The match summary at each phase, and its live flow over an in-memory core.',
  order: 5,
  stories: [
    frameStory('decision', 'Summary: decision, winner left (3 : 1)', {
      final: A_WINS,
      phase: 'decision',
    }),
    frameStory('decision-right', 'Summary: decision, winner right (1 : 3, mirrored)', {
      final: B_WINS,
      phase: 'decision',
    }),
    frameStory('saving', 'Summary: saving', { final: A_WINS, phase: 'saving' }),
    frameStory('final', 'Summary: final with Elo, winner left', {
      final: A_WINS,
      phase: 'final',
      elo: ELO_A_WINS,
    }),
    frameStory('final-right', 'Summary: final with Elo, winner right', {
      final: B_WINS,
      phase: 'final',
      elo: ELO_RIGHT,
    }),
    frameStory('unrated', 'Summary: final of a friendly (no Elo)', {
      final: A_WINS,
      phase: 'final',
      rated: false,
    }),
    frameStory('retired', 'Summary: retired in game 2', { final: RETIRED, phase: 'decision' }),
    frameStory('save-failed', 'Summary: a failed save keeps the decision', {
      final: A_WINS,
      phase: 'decision',
      error: appError('CONCURRENT_MODIFICATION', { conflicts: [] }),
    }),
    frameStory(
      'save-refused',
      'Summary: a save refused for good (the match was voided elsewhere)',
      {
        final: A_WINS,
        phase: 'decision',
        error: appError('MATCH_NOT_LIVE', { matchId: 'match', status: 'voided' }),
      },
    ),
    frameStory(
      'long-names',
      'Summary: long Latin and Cyrillic names, seven games, final with Elo',
      {
        final: SEVEN_GAMES,
        names: LONG,
        phase: 'final',
        elo: ELO_LONG,
      },
    ),
    flow(
      'flow',
      'Summary flow over the in-memory core (Confirm saves, Elo from the rating)',
      false,
    ),
    flow('flow-fails', 'Summary flow whose save is refused', true),
  ],
};
