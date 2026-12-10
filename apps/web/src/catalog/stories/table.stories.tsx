import type { ReactNode } from 'react';
import '../../shared/i18n';
import {
  Court,
  GameChips,
  GameEndOverlay,
  SavingBall,
  ScoreDigit,
  type CourtProps,
  type CourtSide,
} from '../../shared/ui';
import type { Story } from '../story';

const side = (name: string, points: number, gamesWon = 0, rest: Partial<CourtSide> = {}) => ({
  name,
  points,
  gamesWon,
  ...rest,
});

const NAME_45 = 'Alexandrovich-Konstantinopolsky Ivan Petrovic'; // 45 characters
const CYRILLIC = 'Константинопольский-Преображенский Александр';
const LONG_WORD = 'Anastasiopoulos-Vandenberghe-Wolfeschlegelsteinhausen';

/** The scorer's frame: the court fills the screen below a header line. */
function Frame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="mx-auto flex h-dvh max-h-[60rem] w-full flex-col gap-3 p-3">
      <p className="font-text text-body text-line/80">League night · Best of 5 · Game 3</p>
      <div
        className={wide ? 'mx-auto flex min-h-0 w-full max-w-4xl flex-1' : 'flex min-h-0 flex-1'}
      >
        {children}
      </div>
    </div>
  );
}

const court = (
  id: string,
  title: string,
  props: Omit<CourtProps, 'swapKey'>,
  wide = false,
): Story => ({
  id: `court/${id}`,
  title,
  group: 'Table',
  surface: 'table',
  render: () => (
    <Frame wide={wide}>
      <Court {...props} swapKey={0} />
    </Frame>
  ),
});

const chips = (n: number) =>
  Array.from({ length: n }, (_, i) => (i % 3 === 1 ? { a: 9, b: 11 } : { a: 11, b: 7 + i }));

const simple = (id: string, title: string, render: () => ReactNode): Story => ({
  id,
  title,
  group: 'Table',
  surface: 'table',
  render,
});

export const tableStories: Story[] = [
  court('start', 'Court 0:0, serve left', {
    left: side('Anna', 0),
    right: side('Boris', 0),
    server: 'left',
  }),
  court('ten-all-left', 'Court 10:10, left serves', {
    left: side('Anna', 10, 1),
    right: side('Boris', 10, 1),
    server: 'left',
  }),
  court('ten-all-right', 'Court 10:10, right serves', {
    left: side('Anna', 10, 1),
    right: side('Boris', 10, 1),
    server: 'right',
  }),
  court('deuce', 'Court 23:21 (two digits)', {
    left: side('Anna', 23, 2),
    right: side('Boris', 21, 1),
    server: 'right',
  }),
  court('long-names', 'Court with 45-character and Cyrillic names', {
    left: side(NAME_45, 8, 0, { marks: ['yellow'] }),
    right: side(CYRILLIC, 9, 0, { marks: ['yellow', 'red'] }),
    server: 'left',
  }),
  court('long-word', 'Court with one long word and Cyrillic', {
    left: side(LONG_WORD, 11, 1),
    right: side('Ёжик', 4, 0),
    server: 'right',
  }),
  court(
    'remote',
    'Court, remote layout digits',
    { left: side('Anna', 23, 2), right: side('Boris', 21, 1), server: 'left', size: 'remote' },
    true,
  ),
  {
    id: 'court/focus-table',
    title: 'Court, keyboard focus on the left half',
    group: 'Table',
    surface: 'table',
    render: () => (
      <Frame>
        <Court left={side('Anna', 3)} right={side('Boris', 5)} server="left" swapKey={0} />
      </Frame>
    ),
  },
  simple('score-digit/two-digits', 'Score digits, two-digit slot', () => (
    <div className="font-display flex flex-col items-center gap-4 p-4">
      {(['phone', 'remote'] as const).map((size) => (
        <div key={size} className="flex items-baseline gap-3">
          <ScoreDigit value={23} size={size} />
          <span aria-hidden="true">:</span>
          <ScoreDigit value={7} size={size} />
        </div>
      ))}
    </div>
  )),
  simple('game-chips/one', 'Game chips, one game', () => (
    <div className="p-4">
      <GameChips games={chips(1)} winnerSide="A" />
    </div>
  )),
  simple('game-chips/five', 'Game chips, five games', () => (
    <div className="p-4">
      <GameChips games={chips(5)} winnerSide="A" />
    </div>
  )),
  simple('game-chips/seven', 'Game chips, seven games', () => (
    <div className="p-4">
      <GameChips games={chips(7)} winnerSide="B" />
    </div>
  )),
  simple('game-end-overlay/default', 'Game end over the court', () => (
    <Frame>
      <div className="relative flex min-h-0 min-w-0 flex-1">
        <Court left={side('Anna', 11, 1)} right={side('Boris', 8, 0)} server={null} swapKey={0} />
        <GameEndOverlay
          title="Game to Anna"
          detail="11 : 8 · games 1 : 0"
          actionLabel="Next game"
          onAction={() => undefined}
        />
      </div>
    </Frame>
  )),
  simple('game-end-overlay/long', 'Game end with a long Cyrillic title', () => (
    <Frame>
      <div className="relative flex min-h-0 min-w-0 flex-1">
        <Court left={side(CYRILLIC, 11, 2)} right={side(NAME_45, 9, 1)} server={null} swapKey={0} />
        <GameEndOverlay
          title={`Гейм: ${CYRILLIC}`}
          detail="11 : 9 · games 2 : 1"
          actionLabel="Next game"
          onAction={() => undefined}
        />
      </div>
    </Frame>
  )),
  simple('saving-ball/default', 'Saving ball', () => (
    <div className="flex justify-center p-8">
      <SavingBall label="Saving…" />
    </div>
  )),
];
