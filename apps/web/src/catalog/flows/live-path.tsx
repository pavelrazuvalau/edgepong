import type { Side } from '@edgepong/domain';
import { useState } from 'react';
import { TossControl, type Settings } from '../../features/start-match';
import { useCore } from '../../shared/api/core';
import type { RandomSource } from '../../shared/lib/random';
import { LiveMatchStep } from './live-match-step';

export type LivePathProps = {
  leagueId: string;
  settings: Settings;
  /** Player ids and names by side. */
  players: { readonly A: string; readonly B: string };
  names: { readonly A: string; readonly B: string };
  /** The toss's random source; it outlives this path, so the next toss draws the source's next result. */
  random: RandomSource;
  onBackToLeague: () => void;
};

/**
 * Sides and serve → the match started in the core (`matches.start`, MT-1) → scorer → summary. Play again comes
 * back to the toss with the same players and format. A start the core refuses (or a storage failure) is shown as
 * an alert instead of the scorer.
 */
export function LivePath({
  leagueId,
  settings,
  players,
  names,
  random,
  onBackToLeague,
}: LivePathProps) {
  const { core, ctx } = useCore();
  const [matchId, setMatchId] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const start = async (sides: { firstServer: Side; leftSide: Side }) => {
    const started = await core.matches.start(ctx, {
      leagueId,
      a: players.A,
      b: players.B,
      rules: settings.rules,
      rated: settings.rated,
      ...sides,
    });
    if (started.ok) setMatchId(started.value.id);
    else setFailed(started.error.code);
  };

  if (failed !== null) {
    return (
      <p role="alert" className="p-4">
        {`catalog: the match was not started: ${failed}`}
      </p>
    );
  }
  return (
    <div data-surface="table" className="bg-table-deep text-line grid min-h-dvh">
      {matchId === null ? (
        <TossControl
          names={names}
          random={random}
          onStart={(sides) => {
            start(sides).catch((error: unknown) => {
              reportError(error); // the alert shows the message only; keep the stack and cause
              setFailed(error instanceof Error ? error.message : String(error));
            });
          }}
        />
      ) : (
        <LiveMatchStep
          key={matchId}
          matchId={matchId}
          names={names}
          onPlayAgain={() => setMatchId(null)}
          onBackToLeague={onBackToLeague}
        />
      )}
    </div>
  );
}
