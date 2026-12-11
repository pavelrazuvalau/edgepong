import '../../../shared/i18n';
import { SavingBall } from '../../../shared/ui';
import { tableStory } from './table-story';
import type { CatalogItem } from '../../model/types';

export const item: CatalogItem = {
  title: 'Saving ball',
  description: 'The bouncing ball shown while a match is saved.',
  order: 5,
  stories: [
    tableStory('saving-ball/default', 'Saving ball', () => (
      <div className="flex justify-center p-8">
        <SavingBall label="Saving…" />
      </div>
    )),
  ],
};
