import { Button, Delta, ListRow, ListView } from '../../../shared/ui';

export type Player = { id: string; name: string; elo: number; delta: number };

export const NAMES = [
  'Ana Kowalska',
  'Boris Petrov',
  'Chen Wei',
  'Dana Novak',
  'Emil Berg',
  'Farah Ali',
];
export const CYRILLIC = [
  'Анна Ковальская',
  'Борис Петров',
  'Владислав Константинопольский-Заречный',
  'Дарья',
];
export const LONG = [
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
export const players = (names: readonly string[], n = names.length): Player[] =>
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

/** A list of players in every state the list view has (empty, loading, error, rows). */
export function List({ items, error }: { items: Player[] | null; error?: string | undefined }) {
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
