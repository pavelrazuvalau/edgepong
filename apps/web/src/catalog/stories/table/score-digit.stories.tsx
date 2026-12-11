import '../../../shared/i18n';
import { ScoreDigit } from '../../../shared/ui';
import { tableStory } from './table-story';
import type { CatalogItem } from '../../model/types';

export const item: CatalogItem = {
  title: 'Score digit',
  description: 'The score digits in a two-digit slot, phone and remote sizes.',
  order: 2,
  stories: [
    tableStory('score-digit/two-digits', 'Score digits, two-digit slot', () => (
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
  ],
};
