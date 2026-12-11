import type { PlayerView } from '@edgepong/contracts';
import { scoringPresets, type MatchOutcome, type MatchRules } from '@edgepong/domain/scoring';
import { useEffect, useState, type ReactNode } from 'react';
import { EnterResultForm, useRecordResult } from '../../features/record-result';
import { MatchSettings, TossControl, type Settings } from '../../features/start-match';
import { CoreProvider } from '../../shared/api/core';
import '../../shared/i18n';
import { seededRandom } from '../../shared/lib/random';
import { MatchSummary } from '../../widgets/match-summary';
import type { Story } from '../story';
import { newMatchWorld, type NewMatchWorld } from './new-match-world';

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

function EnteredSummary(props: { world: NewMatchWorld; outcome: MatchOutcome; back: () => void }) {
  const { world, outcome, back } = props;
  const input = useRecordResult({
    leagueId: world.leagueId,
    players: world.players,
    names: NAMES,
    rules: rulesOf('ittf-11', 2),
    rated: true,
    outcome,
    back,
  });
  return (
    <div className="bg-table-deep text-line min-h-dvh">
      <MatchSummary input={input} onPlayAgain={() => undefined} onBackToLeague={() => undefined} />
    </div>
  );
}

/**
 * Enter result → summary over a real in-memory core. The form stays mounted (hidden) while the summary shows, so
 * Back keeps the typed values; Confirm records the result.
 */
function EnteredFlowStory() {
  const [world, setWorld] = useState<NewMatchWorld | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<MatchOutcome | null>(null);
  useEffect(() => {
    let live = true;
    newMatchWorld().then(
      (w) => {
        if (live) setWorld(w);
      },
      (error: unknown) => {
        if (live) setFailed(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      live = false;
    };
  }, []);
  if (failed !== null) {
    return (
      <p role="alert" className="p-4">
        {`catalog: the new-match world was not built: ${failed}`}
      </p>
    );
  }
  if (world === null) return <div data-catalog-pending className="h-dvh" />;
  return (
    <CoreProvider core={world.core} ctx={world.ctx} ids={world.ids}>
      <div className="grid min-h-dvh" hidden={outcome !== null}>
        <EnterResultForm rules={rulesOf('ittf-11', 2)} names={NAMES} onContinue={setOutcome} />
      </div>
      {outcome === null ? null : (
        <EnteredSummary world={world} outcome={outcome} back={() => setOutcome(null)} />
      )}
    </CoreProvider>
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
  story('entered-flow', 'Enter result → summary → Confirm (in-memory core)', 'page', () => (
    <EnteredFlowStory />
  )),
];
