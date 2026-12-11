import type { LiveMatchState } from '@edgepong/contracts';
import type { Result, Side } from '@edgepong/domain';
import type { GameScore } from '@edgepong/domain/scoring';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import type { ScoreEditTarget } from '../../../entities/match';
import { Button } from '../../../shared/ui';
import { FinishedGames } from './finished-games';
import { GameInPlay } from './game-in-play';

/** Edit errors with their own message (`planScoreEdit` and the session's `applyEdit`); others read "rejected". */
const MESSAGES = new Set([
  'lower-than-current',
  'decides-match',
  'finished-game-changed',
  'invalid-game',
  'not-live',
  'rejected',
]);

export type EditScoreFormProps = {
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  /** Adds the points that reach the target (`useScorerSession().applyEdit`); the error is shown in place. */
  onApply: (target: ScoreEditTarget) => Promise<Result<void, string>>;
  /** After the score is applied. */
  onDone?: () => void;
};

/**
 * The edit form (spec §7.2: late start, fixes). Finished games are read-only rows; the game in play has a stepper
 * per player starting from its score. "Game finished" closes the stepped game into a row (a late start enters the
 * games already played); the last row added here can be removed again. "Apply score" sends the target; whether it is
 * reachable is `planScoreEdit`'s answer, never the form's: removing points goes through Undo, and an edit never
 * ends the match.
 */
export function EditScoreForm({ state, names, onApply, onDone }: EditScoreFormProps) {
  const { t } = useTranslation();
  const [added, setAdded] = useState<readonly GameScore[]>([]);
  const [current, setCurrent] = useState<GameScore>(state.current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const games = [...state.games, ...added];
  const oneGame = state.rules.gamesToWin === 1;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await onApply({ games, current });
    setBusy(false);
    if (r.ok) {
      onDone?.();
      return;
    }
    setError(MESSAGES.has(r.error) ? r.error : 'rejected');
  };
  const change = (next: GameScore) => {
    setCurrent(next);
    setError(null);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="font-text flex flex-col gap-4">
      <FinishedGames
        games={games}
        onRemoveLast={
          added.length > 0
            ? () => {
                setAdded(added.slice(0, -1));
                setError(null);
              }
            : undefined
        }
      />
      <GameInPlay n={games.length + 1} score={current} names={names} onChange={change} />
      {oneGame ? null : (
        <Button
          variant="secondary"
          onClick={() => {
            setAdded([...added, current]);
            change([0, 0]);
          }}
        >
          {t('scorer.edit.gameFinished')}
        </Button>
      )}
      <p className="text-body">{t('scorer.edit.hint')}</p>
      {error ? (
        <p role="alert" className="text-lead text-down font-semibold">
          {t(`scorer.edit.error.${error}`)}
        </p>
      ) : null}
      <Button type="submit" variant="primary" busy={busy}>
        {t('scorer.edit.apply')}
      </Button>
    </form>
  );
}
