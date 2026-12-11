import '../../../shared/i18n';
import { Button, TopBar } from '../../../shared/ui';
import type { CatalogItem } from '../../model/types';
import { Switcher } from './league-switcher';

export const item: CatalogItem = {
  title: 'Top bar',
  description: 'The top bar with a league switcher of 1, 3 and 12 leagues, and a long title.',
  stories: [
    {
      id: 'structure/top-bar',
      title: 'Top bar: 1, 3 and 12 leagues',
      surface: 'page',
      render: () => (
        <div className="flex flex-col gap-4">
          <Switcher count={1} />
          <Switcher count={3} />
          <Switcher count={12} />
          <TopBar
            title="A very long screen title that does not fit on the screen"
            actions={
              <Button variant="quiet" surface="table">
                Edit
              </Button>
            }
          />
        </div>
      ),
    },
  ],
};
