import type { PlayerView } from '@edgepong/contracts';
import type { MatchRules } from '@edgepong/domain/scoring';
import { useState } from 'react';
import { MatchSettings, type Settings } from '../../../features/start-match';
import '../../../shared/i18n';
import { CYRILLIC, LONG, NAMES, newMatchStory, rulesOf } from './new-match-fixtures';
import { Screen } from './new-match-screen';
import type { CatalogItem } from '../../model/types';

const player = (id: string, displayName: string): PlayerView => ({
  id,
  displayName,
  color: '#aa3344',
  initials: displayName.slice(0, 1),
  isMe: id === 'a',
});
const playersOf = (names: { A: string; B: string }) => ({
  A: player('a', names.A),
  B: player('b', names.B),
});

/** The settings; what Score live / Enter result send is shown in `data-sent` for the browser test. */
function SettingsStory({ names, defaults }: { names: typeof NAMES; defaults: MatchRules }) {
  const [sent, setSent] = useState('');
  const show = (action: string) => (s: Settings) => setSent(JSON.stringify({ action, ...s }));
  return (
    <Screen data-sent={sent}>
      <MatchSettings
        players={playersOf(names)}
        defaults={defaults}
        onScoreLive={show('live')}
        onEnterResult={show('result')}
        onChangePlayer={(side) => setSent(JSON.stringify({ action: 'change', side }))}
      />
    </Screen>
  );
}

export const item: CatalogItem = {
  title: 'New match: settings',
  description: 'Players, format and rules before a match; Score live or Enter result.',
  order: 1,
  stories: [
    newMatchStory('settings', 'New match: settings (Bo3, to 11)', 'page', () => (
      <SettingsStory names={NAMES} defaults={rulesOf('ittf-11', 2)} />
    )),
    newMatchStory(
      'settings-one-game',
      'New match: settings, office default "1 game", Cyrillic',
      'page',
      () => <SettingsStory names={CYRILLIC} defaults={rulesOf('ittf-11', 1)} />,
    ),
    newMatchStory(
      'settings-long-names',
      'New match: settings, long names, Bo7 to 21',
      'page',
      () => <SettingsStory names={LONG} defaults={rulesOf('legacy-21', 4)} />,
    ),
  ],
};
