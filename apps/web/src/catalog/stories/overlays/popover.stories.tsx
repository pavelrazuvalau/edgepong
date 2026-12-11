import '../../../shared/i18n';
import { Button, Popover } from '../../../shared/ui';
import type { CatalogItem } from '../../model/types';

function PopoverDemo() {
  return (
    <div className="p-4">
      <Button id="rating-info" variant="secondary">
        What is the rating?
      </Button>
      <Popover anchorId="rating-info" label="About the rating">
        <p className="max-w-64 text-body">
          The rating changes after every confirmed match; a win against a stronger player moves it
          more.
        </p>
      </Popover>
    </div>
  );
}

export const item: CatalogItem = {
  title: 'Popover',
  description: 'A popover on an anchor button.',
  stories: [
    {
      id: 'overlays/popover',
      title: 'Popover on an anchor',
      surface: 'page',
      layout: 'screen',
      render: () => <PopoverDemo />,
    },
  ],
};
