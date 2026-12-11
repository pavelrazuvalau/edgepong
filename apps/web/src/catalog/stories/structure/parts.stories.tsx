import '../../../shared/i18n';
import { Badge, Banner, Button, Delta, ListRow, SectionHeader } from '../../../shared/ui';
import type { CatalogItem } from '../../model/types';

export const item: CatalogItem = {
  title: 'Parts',
  description: 'Badges, rating deltas, a sticky section header and banners.',
  keywords: ['Badge', 'Delta', 'Section header', 'Banner', 'List row'],
  stories: [
    {
      id: 'structure/parts',
      title: 'Badges, delta, section header, banners',
      surface: 'page',
      render: () => (
        <div className="flex flex-col gap-4">
          <Banner>You are offline. Changes are saved on this device.</Banner>
          <Banner
            tone="error"
            action={
              <Button variant="quiet" surface="table">
                Retry
              </Button>
            }
          >
            Could not sync
          </Banner>
          <div className="flex flex-wrap gap-2 px-3">
            <Badge kind="you" />
            <Badge kind="lot" />
            <Badge kind="yellow" />
            <Badge kind="red" />
            <Badge kind="timeout" />
          </div>
          <div className="flex flex-wrap gap-4 px-3">
            <Delta value={12} surface="page" />
            <Delta value={-8} surface="page" />
            <Delta value={0} surface="page" />
            <Delta value={-123} surface="page" />
            <span className="flex gap-4 bg-table-deep p-2">
              <Delta value={12} surface="table" />
              <Delta value={-8} surface="table" />
            </span>
          </div>
          <SectionHeader title="A" sticky />
          <ListRow
            title="Ana Kowalska"
            meta="Elo 1203"
            trailing={<Delta value={4} surface="page" />}
          />
        </div>
      ),
    },
  ],
};
