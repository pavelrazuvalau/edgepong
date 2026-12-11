import type { PlayerView } from '@edgepong/contracts';
import { scoringPresets, type MatchRules } from '@edgepong/domain/scoring';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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

/**
 * Taps the buttons named `taps` in turn as each appears (a lot lands after its flights; at once under reduced
 * motion, as in the sweep), so a story can open at a later step of the toss.
 */
function useScriptedTaps(taps: readonly string[]) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = box.current;
    if (root === null || taps.length === 0) return;
    let next = 0;
    const step = () => {
      const label = taps[next];
      const button = [...root.querySelectorAll('button')].find((b) => b.textContent === label);
      if (button === undefined) return;
      next += 1;
      button.click();
      if (next === taps.length) observer.disconnect();
    };
    const observer = new MutationObserver(step);
    observer.observe(root, { childList: true, subtree: true });
    step();
    return () => observer.disconnect();
  }, [taps]);
  return box;
}

/** The toss over a seeded random source, after the scripted `taps`; the start sent is shown in `data-start`. */
function TossStory({ names, taps = [] }: { names: typeof NAMES; taps?: readonly string[] }) {
  const [random] = useState(() => seededRandom(TOSS_SEED));
  const [start, setStart] = useState('');
  const box = useScriptedTaps(taps);
  return (
    <Screen data-start={start}>
      <div ref={box} className="grid">
        <TossControl names={names} random={random} onStart={(s) => setStart(JSON.stringify(s))} />
      </div>
    </Screen>
  );
}

/** Seed 1 lands the lot on the right end: the player B wins it. */
const LOT = ['Random toss'] as const;
const LOT_END = ['Random toss', 'End'] as const;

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
  story('toss-lot', 'New match: Igor won the toss and chooses (seeded lot)', 'table', () => (
    <TossStory names={NAMES} taps={LOT} />
  )),
  story(
    'toss-lot-end-cyrillic',
    'New match: the winner chose the end, the opponent chooses serve or receive (Cyrillic)',
    'table',
    () => <TossStory names={CYRILLIC} taps={LOT_END} />,
  ),
  story(
    'toss-lot-long-names',
    'New match: the lot with long Cyrillic names, the winner chose the end',
    'table',
    () => <TossStory names={LONG} taps={LOT_END} />,
  ),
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
