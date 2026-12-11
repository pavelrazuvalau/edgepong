import type { PlayerView } from '@edgepong/contracts';
import { scoringPresets, type MatchRules } from '@edgepong/domain/scoring';
import { useState, type ReactNode } from 'react';
import { EnterResultForm } from '../../features/record-result';
import { MatchSettings, TossControl, type Settings } from '../../features/start-match';
import '../../shared/i18n';
import { seededRandom } from '../../shared/lib/random';
import type { Story } from '../story';

const rulesOf = (preset: 'ittf-11' | 'legacy-21', gamesToWin: 1 | 2 | 3 | 4): MatchRules => {
  const found = scoringPresets.get(preset);
  if (!found.ok) throw new Error(`catalog: no preset ${preset}`);
  return found.value.rules(gamesToWin);
};
const NAMES = { A: 'Anna', B: 'Igor' };
const CYRILLIC = { A: 'Павел', B: 'Игорь' };
const LONG = {
  A: 'Alexandrovich-Konstantinopolsky Ivan Petrovic',
  B: 'Константинопольский-Преображенский Александр',
};
/** The seed of the toss stories; e2e/catalog/new-match.spec.ts knows what it draws. */
const TOSS_SEED = 1;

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

/** Fills the story's height, so a screen's actions sit at its bottom and taller content grows the page. */
const Screen = ({
  children,
  ...data
}: {
  children: ReactNode;
  [data: `data-${string}`]: string;
}) => (
  <div className="grid min-h-dvh" {...data}>
    {children}
  </div>
);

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

/** The toss over a seeded random source; the start sent is shown in `data-start`. */
function TossStory({ names }: { names: typeof NAMES }) {
  const [random] = useState(() => seededRandom(TOSS_SEED));
  const [start, setStart] = useState('');
  return (
    <Screen data-start={start}>
      <TossControl names={names} random={random} onStart={(s) => setStart(JSON.stringify(s))} />
    </Screen>
  );
}

/** The form; the outcome Continue sends is shown in `data-outcome`. */
function EnterStory({ names, rules }: { names: typeof NAMES; rules: MatchRules }) {
  const [outcome, setOutcome] = useState('');
  return (
    <Screen data-outcome={outcome}>
      <EnterResultForm
        rules={rules}
        names={names}
        onContinue={(o) => setOutcome(JSON.stringify(o))}
      />
    </Screen>
  );
}

const story = (
  id: string,
  title: string,
  surface: Story['surface'],
  render: () => ReactNode,
): Story => ({ id: `new-match/${id}`, title, group: 'New match', surface, render });

export const newMatchStories: Story[] = [
  story('settings', 'New match: settings (Bo3, to 11)', 'page', () => (
    <SettingsStory names={NAMES} defaults={rulesOf('ittf-11', 2)} />
  )),
  story(
    'settings-one-game',
    'New match: settings, office default "1 game", Cyrillic',
    'page',
    () => <SettingsStory names={CYRILLIC} defaults={rulesOf('ittf-11', 1)} />,
  ),
  story('settings-long-names', 'New match: settings, long names, Bo7 to 21', 'page', () => (
    <SettingsStory names={LONG} defaults={rulesOf('legacy-21', 4)} />
  )),
  story('toss', 'New match: sides and serve (seeded toss)', 'table', () => (
    <TossStory names={NAMES} />
  )),
  story('toss-long-names', 'New match: sides and serve, long Cyrillic names', 'table', () => (
    <TossStory names={LONG} />
  )),
  story('enter-result', 'Enter result: Bo3 to 11', 'page', () => (
    <EnterStory names={NAMES} rules={rulesOf('ittf-11', 2)} />
  )),
  story('enter-result-one-game', 'Enter result: 1 game, Cyrillic', 'page', () => (
    <EnterStory names={CYRILLIC} rules={rulesOf('ittf-11', 1)} />
  )),
  story('enter-result-bo7', 'Enter result: Bo7 to 21, long names', 'page', () => (
    <EnterStory names={LONG} rules={rulesOf('legacy-21', 4)} />
  )),
];
