import type { PlayerView } from '@edgepong/contracts';
import { useMemo, useState } from 'react';
import { MatchSettings, type Settings } from '../../features/start-match';
import { seededRandom } from '../../shared/lib/random';
import { EnterResultStep } from './enter-result-step';
import type { Loaded } from './flow-gate';
import { LivePath } from './live-path';

type Step =
  | { readonly at: 'settings' }
  | { readonly at: 'live'; readonly settings: Settings }
  | { readonly at: 'entered'; readonly settings: Settings };

export type NewMatchFlowProps = {
  loaded: Loaded;
  /** The opponent's player id; "me" plays side A. */
  opponent: string;
  /** Seeds the toss's random source. */
  seed: number;
};

function viewOf(loaded: Loaded, id: string): PlayerView {
  const view = loaded.views.get(id);
  if (view === undefined) throw new Error(`catalog: no player ${id} in the prototype world`);
  return view;
}

/**
 * A new match on the prototype world (spec §6, §7.4, §13), the opponent picker aside (the story passes the
 * opponent): settings → Score live → sides and serve → scorer → summary, or settings → Enter result → form →
 * summary. Play again starts the same players and format at the toss; Back to league returns to the settings. The
 * toss's random source is seeded and lives as long as the flow, so a second toss draws the seed's next result.
 */
export function NewMatchFlow({ loaded, opponent, seed }: NewMatchFlowProps) {
  const { world, league } = loaded;
  const [random] = useState(() => seededRandom(seed));
  const [step, setStep] = useState<Step>({ at: 'settings' });
  const views = useMemo(
    () => ({ A: viewOf(loaded, world.players.me), B: viewOf(loaded, opponent) }),
    [loaded, world, opponent],
  );
  const players = useMemo(() => ({ A: views.A.id, B: views.B.id }), [views]);
  const names = useMemo(() => ({ A: views.A.displayName, B: views.B.displayName }), [views]);
  const toLeague = () => setStep({ at: 'settings' });
  const match = { leagueId: world.leagueId, players, names, onBackToLeague: toLeague };

  if (step.at === 'live') {
    return <LivePath {...match} settings={step.settings} random={random} />;
  }
  if (step.at === 'entered') {
    const { settings } = step;
    return (
      <EnterResultStep
        {...match}
        settings={settings}
        onPlayAgain={() => setStep({ at: 'live', settings })}
      />
    );
  }
  return (
    <div className="grid min-h-dvh">
      <MatchSettings
        players={views}
        defaults={league.defaultRules}
        onScoreLive={(settings) => setStep({ at: 'live', settings })}
        onEnterResult={(settings) => setStep({ at: 'entered', settings })}
        onChangePlayer={() => undefined}
      />
    </div>
  );
}
