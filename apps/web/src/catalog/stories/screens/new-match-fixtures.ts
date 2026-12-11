import { scoringPresets, type MatchRules } from '@edgepong/domain/scoring';
import type { ReactNode } from 'react';
import type { Story } from '../../model/types';

export const rulesOf = (preset: 'ittf-11' | 'legacy-21', gamesToWin: 1 | 2 | 3 | 4): MatchRules => {
  const found = scoringPresets.get(preset);
  if (!found.ok) throw new Error(`catalog: no preset ${preset}`);
  return found.value.rules(gamesToWin);
};
export const NAMES = { A: 'Anna', B: 'Igor' };
export const CYRILLIC = { A: 'Павел', B: 'Игорь' };
export const LONG = {
  A: 'Alexandrovich-Konstantinopolsky Ivan Petrovic',
  B: 'Константинопольский-Преображенский Александр',
};

/** A new-match step: a screen-level story (`new-match/<id>`). */
export const newMatchStory = (
  id: string,
  title: string,
  surface: Story['surface'],
  render: () => ReactNode,
): Story => ({ id: `new-match/${id}`, title, surface, layout: 'screen', render });
