import { useState } from 'react';
import '../../../shared/i18n';
import { AppFrame, type Tab } from '../../../shared/ui';
import type { CatalogItem } from '../../model/types';
import { Switcher } from './league-switcher';
import { List, NAMES, players } from './players';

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

function Frame() {
  const [current, setCurrent] = useState('home');
  return (
    <AppFrame tabs={TABS} current={current} onSelect={setCurrent} topBar={<Switcher count={3} />}>
      <List items={players(NAMES)} />
    </AppFrame>
  );
}

export const item: CatalogItem = {
  title: 'App frame',
  description: 'The tab bar, or the side rail from 820 × 500 px.',
  stories: [
    {
      id: 'structure/app-frame',
      title: 'App frame: tab bar, or side rail from 820 × 500 px',
      surface: 'page',
      layout: 'screen',
      render: () => <Frame />,
    },
  ],
};
