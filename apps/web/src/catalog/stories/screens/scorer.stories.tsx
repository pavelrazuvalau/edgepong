import { LiveMatchState } from '@edgepong/contracts';
import type { Result } from '@edgepong/domain';
import { foldMatch } from '@edgepong/domain/scoring';
import type { ApplyEditError } from '../../../features/score-match';
import '../../../shared/i18n';
import { EditScoreForm, ScorerView } from '../../../widgets/scorer';
import type { CatalogItem, Story } from '../../model/types';
import { BO3, useFakeScorerSession, type FakeSetup } from './fake-scorer-session';

const NAMES = { A: 'Anna', B: 'Boris' };
const LONG = {
  A: 'Alexandrovich-Konstantinopolsky Ivan Petrovic',
  B: 'Константинопольский-Преображенский Александр',
};

/** A tap point for the stories: the game-end card shows after Anna's point at 22 : 21. */
const TAP_A = ['A'] as const;

function FakeScorer({ setup, names }: { setup: FakeSetup; names: { A: string; B: string } }) {
  const session = useFakeScorerSession(setup);
  return (
    <div className="h-dvh">
      <ScorerView session={session} names={names} onFinished={() => undefined} />
    </div>
  );
}

const scorer = (
  id: string,
  title: string,
  setup: FakeSetup,
  names: { A: string; B: string } = NAMES,
): Story => ({
  id: `scorer/${id}`,
  title,
  surface: 'table',
  layout: 'screen',
  render: () => <FakeScorer setup={setup} names={names} />,
});

/** The edit form alone (it opens in a sheet over the scorer; the e2e test opens it there). */
function EditFormDemo() {
  const folded = foldMatch(BO3, [
    { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
    ...Array.from({ length: 11 }, () => ({ type: 'point.won', side: 'A' }) as const),
    ...Array.from({ length: 3 }, () => ({ type: 'point.won', side: 'B' }) as const),
  ]);
  if (!folded.ok) throw new Error('catalog: edit form state');
  const apply = (): Promise<Result<void, ApplyEditError>> =>
    Promise.resolve({ ok: false, error: 'lower-than-current' });
  return (
    <div className="mx-auto w-full max-w-xl bg-line p-4">
      <EditScoreForm state={LiveMatchState.parse(folded.value)} names={NAMES} onApply={apply} />
    </div>
  );
}

export const item: CatalogItem = {
  title: 'Scorer',
  description:
    'The live scorer over a fake session, from a fresh match to cards, expedite and a red card.',
  order: 4,
  stories: [
    scorer('fresh', 'Scorer, fresh match', {}),
    scorer('ten-all', 'Scorer at 10 : 10 in game 2', { games: [[11, 7]], current: [10, 10] }),
    scorer('one-game', 'Scorer, a one-game match: no games chip on the net', {
      rules: { ...BO3, gamesToWin: 1 },
      current: [4, 3],
    }),
    scorer('game-end', 'Scorer, game-end card after 23 : 21', {
      current: [22, 21],
      tap: TAP_A,
    }),
    scorer('deuce', 'Scorer, deuce run 23 : 22 (two digits)', {
      games: [[9, 11]],
      current: [23, 22],
    }),
    scorer('referee-cards', 'Scorer with cards and a timeout (open the referee to see them)', {
      current: [4, 6],
      then: [
        { type: 'card.issued', side: 'A', card: 'yellow' },
        { type: 'card.issued', side: 'A', card: 'yellow-red' },
        { type: 'timeout.taken', side: 'B' },
      ],
    }),
    scorer('expedite', 'Scorer with expedite on: the return counter', {
      games: [[11, 9]],
      current: [5, 4],
      then: [{ type: 'expedite.started', ballInPlay: false }],
    }),
    scorer('ends-swapped', 'Scorer after Swap ends at 3 : 2 (ends error corrected, Law 2.14.2)', {
      current: [3, 2],
      then: [{ type: 'sides.swapped' }],
    }),
    scorer(
      'all-marks',
      'Scorer with every mark on one side: yellow, two yellow-red, red, time-out',
      {
        current: [4, 6],
        then: [
          { type: 'card.issued', side: 'A', card: 'yellow' },
          { type: 'card.issued', side: 'A', card: 'yellow-red' },
          { type: 'card.issued', side: 'A', card: 'yellow-red' },
          { type: 'timeout.taken', side: 'A' },
          { type: 'card.issued', side: 'A', card: 'red' },
        ],
      },
    ),
    scorer('red-card', 'Scorer suspended by a red card (End match defaults to Disqualified)', {
      games: [[11, 6]],
      current: [2, 4],
      then: [{ type: 'card.issued', side: 'B', card: 'red' }],
    }),
    scorer(
      'long-names',
      'Scorer with 45-character and Cyrillic names',
      { current: [8, 9], then: [{ type: 'card.issued', side: 'B', card: 'yellow' }] },
      LONG,
    ),
    {
      id: 'scorer/edit-form',
      title: 'Edit score form, a finished game and the game in play',
      surface: 'page',
      layout: 'screen',
      render: () => <EditFormDemo />,
    },
  ],
};
