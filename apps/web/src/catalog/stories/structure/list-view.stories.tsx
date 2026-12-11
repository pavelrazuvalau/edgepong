import '../../../shared/i18n';
import type { CatalogItem, Story } from '../../model/types';
import { CYRILLIC, List, LONG, NAMES, players } from './players';

const story = (id: string, title: string, render: Story['render']): Story => ({
  id,
  title,
  surface: 'page',
  render,
});

export const item: CatalogItem = {
  title: 'List view',
  description:
    'A windowed list: empty, one row, typical, 250 rows, long and Cyrillic names, loading, error.',
  keywords: ['List row', 'Empty state', 'Inline error'],
  stories: [
    story('structure/list-empty', 'List: empty', () => <List items={[]} />),
    story('structure/list-one', 'List: one item', () => <List items={players(NAMES, 1)} />),
    story('structure/list-typical', 'List: typical', () => <List items={players(NAMES)} />),
    story('structure/list-250', 'List: 250 rows, windowed', () => (
      <List items={players(NAMES, 250)} />
    )),
    story('structure/list-long-names', 'List: long names', () => <List items={players(LONG)} />),
    story('structure/list-cyrillic', 'List: Cyrillic names', () => (
      <List items={players(CYRILLIC)} />
    )),
    story('structure/list-loading', 'List: loading', () => <List items={null} />),
    story('structure/list-error', 'List: error', () => (
      <List items={null} error="Could not load players. Check the connection." />
    )),
  ],
};
