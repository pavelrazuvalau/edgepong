import { useState } from 'react';
import { TopBar } from '../../../shared/ui';

const leagues = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `l${i}`, label: `Tuesday league ${i + 1}` }));

/** A top bar whose league switcher holds `count` leagues. */
export function Switcher({ count }: { count: number }) {
  const [id, setId] = useState('l0');
  return (
    <TopBar
      title="Leaderboard"
      switcher={{ items: leagues(count), currentId: id, onSelect: setId }}
    />
  );
}
