import '../../../shared/i18n';
import { GameChips } from '../../../shared/ui';
import { tableStory } from './table-story';
import type { CatalogItem } from '../../model/types';

const chips = (n: number) =>
  Array.from({ length: n }, (_, i) => (i % 3 === 1 ? { a: 9, b: 11 } : { a: 11, b: 7 + i }));

export const item: CatalogItem = {
  title: 'Game chips',
  description: 'The finished games of a match: one, five and seven games.',
  order: 3,
  stories: [
    tableStory('game-chips/one', 'Game chips, one game', () => (
      <div className="p-4">
        <GameChips games={chips(1)} winnerSide="A" />
      </div>
    )),
    tableStory('game-chips/five', 'Game chips, five games', () => (
      <div className="p-4">
        <GameChips games={chips(5)} winnerSide="A" />
      </div>
    )),
    tableStory('game-chips/seven', 'Game chips, seven games', () => (
      <div className="p-4">
        <GameChips games={chips(7)} winnerSide="B" />
      </div>
    )),
  ],
};
