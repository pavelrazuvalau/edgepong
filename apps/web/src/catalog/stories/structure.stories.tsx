import { useState } from 'react';
import '../../shared/i18n';
import {
  AppFrame,
  Badge,
  Banner,
  Button,
  Delta,
  ListRow,
  ListView,
  SectionHeader,
  TopBar,
  type Tab,
} from '../../shared/ui';
import type { Story } from '../story';

const Icon = ({ d }: { d: string }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round]"
  >
    <path d={d} />
  </svg>
);

const TABS: readonly Tab[] = [
  { id: 'home', label: 'Home', icon: <Icon d="M4 11l8-7 8 7v9H4z" /> },
  { id: 'matches', label: 'Matches', icon: <Icon d="M5 5h14v14H5zM12 5v14" /> },
  {
    id: 'players',
    label: 'Players',
    icon: <Icon d="M12 4a4 4 0 100 8 4 4 0 000-8zM4 20a8 8 0 0116 0" />,
  },
  { id: 'more', label: 'More', icon: <Icon d="M5 12h.01M12 12h.01M19 12h.01" /> },
  { id: 'settings', label: 'Settings', icon: <Icon d="M12 8a4 4 0 100 8 4 4 0 000-8z" /> },
];

type Player = { id: string; name: string; elo: number; delta: number };

const NAMES = ['Ana Kowalska', 'Boris Petrov', 'Chen Wei', 'Dana Novak', 'Emil Berg', 'Farah Ali'];
const CYRILLIC = [
  'Анна Ковальская',
  'Борис Петров',
  'Владислав Константинопольский-Заречный',
  'Дарья',
];
const LONG = [
  'Maximilian Alexander Konstantinopolitanov-Wolfeschlegelsteinhausen',
  'Supercalifragilisticexpialidocious_without_any_spaces_at_all_in_the_name',
  'X',
];

const player = (name: string, i: number): Player => ({
  id: `p${i}`,
  name,
  elo: 1000 + ((i * 37) % 900),
  delta: ((i * 7) % 41) - 20,
});
const players = (names: readonly string[], n = names.length): Player[] =>
  Array.from({ length: n }, (_, i) => player(`${names[i % names.length] ?? ''}`, i));

const row = (p: Player) => (
  <ListRow
    leading={
      <span className="font-display text-lead w-8 text-right tabular-nums">{p.id.slice(1)}</span>
    }
    title={p.name}
    meta={`Elo ${p.elo}`}
    trailing={<Delta value={p.delta} surface="page" />}
    onClick={() => undefined}
  />
);

const empty = {
  title: 'Add your first player',
  action: <Button variant="primary">Add player</Button>,
};

function List({ items, error }: { items: Player[] | null; error?: string | undefined }) {
  return (
    <ListView
      items={items}
      error={error}
      onRetry={() => undefined}
      renderItem={row}
      empty={empty}
    />
  );
}

const leagues = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `l${i}`, label: `Tuesday league ${i + 1}` }));

function Switcher({ count }: { count: number }) {
  const [id, setId] = useState('l0');
  return (
    <TopBar
      title="Leaderboard"
      switcher={{ items: leagues(count), currentId: id, onSelect: setId }}
    />
  );
}

function Frame() {
  const [current, setCurrent] = useState('home');
  return (
    <AppFrame tabs={TABS} current={current} onSelect={setCurrent} topBar={<Switcher count={3} />}>
      <List items={players(NAMES)} />
    </AppFrame>
  );
}

const story = (id: string, title: string, render: Story['render']): Story => ({
  id,
  title,
  group: 'Structure',
  surface: 'page',
  render,
});

export const structureStories: Story[] = [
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
  story('structure/top-bar', 'Top bar: 1, 3 and 12 leagues', () => (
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
  )),
  story('structure/app-frame', 'App frame: tab bar, or side rail from 820 × 500 px', () => (
    <Frame />
  )),
  story('structure/parts', 'Badges, delta, section header, banners', () => (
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
      <ListRow title="Ana Kowalska" meta="Elo 1203" trailing={<Delta value={4} surface="page" />} />
    </div>
  )),
];
