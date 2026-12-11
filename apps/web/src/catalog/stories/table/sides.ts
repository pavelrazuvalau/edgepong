import type { CourtSide } from '../../../shared/ui';

/** One side of the court: a name, the points of the game in play, games won and any marks. */
export const side = (
  name: string,
  points: number,
  gamesWon = 0,
  rest: Partial<CourtSide> = {},
) => ({
  name,
  points,
  gamesWon,
  ...rest,
});

export const NAME_45 = 'Alexandrovich-Konstantinopolsky Ivan Petrovic'; // 45 characters
export const CYRILLIC = 'Константинопольский-Преображенский Александр';
export const LONG_WORD = 'Anastasiopoulos-Vandenberghe-Wolfeschlegelsteinhausen';
