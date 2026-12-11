import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { refusal, type SaveFailure } from '../../../entities/match';
import '../../../shared/i18n';
import { Button, SavingBall } from '../../../shared/ui';
import { MOTION } from '../../../shared/ui/motion';
import { usePlay } from '../../../shared/ui/table/use-play';
import type { SummaryFacts } from '../model/summary-facts';
import type { SummaryFrame } from '../model/summary-frame';
import type { SummaryHandlers } from '../model/use-summary-flow';

export type SummaryActionsProps = {
  facts: SummaryFacts;
  frame: SummaryFrame;
  on: SummaryHandlers;
};

/**
 * The bottom of the summary by phase: nothing during the story and the Elo beat, the decision (Confirm result /
 * Back to scoring, with a failed save's error), the saving loader, then the final actions. The parent keeps taps
 * here from reaching its skip handler.
 */
export function SummaryActions({ facts, frame, on }: SummaryActionsProps) {
  const { t } = useTranslation();
  switch (frame.phase) {
    case 'decision':
      return <Decision error={frame.error} on={on} />;
    case 'saving':
      return <SavingBall label={t('summary.saving')} done={frame.saved} />;
    case 'final':
      return <Final note={noteFor(facts, frame)} on={on} />;
    default:
      return null;
  }
}

/** Why there is no Elo block in the final frame, if there is none. */
function noteFor(facts: SummaryFacts, frame: SummaryFrame): string | null {
  if (!facts.rated) return 'summary.note.unrated';
  if (!facts.elo) return 'summary.note.notPlayedOut';
  if (frame.eloFailed) return 'summary.note.eloFailed';
  return frame.elo === null ? 'summary.note.eloMissing' : null;
}

/**
 * Confirm result / Back to scoring. After a failed save, why: a save that can succeed when tried again keeps
 * Confirm; a permanent refusal (the match ended or was deleted elsewhere, a player left the league, the result
 * breaks the rules) drops it and offers Back to league next to Back.
 */
function Decision({ error, on }: { error: SaveFailure | null; on: SummaryHandlers }) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const failed = error === null ? null : refusal(error);
  const retry = failed === null || failed.retry;
  // The decision takes focus when it appears (and again after a failed save), so one keypress confirms; without
  // Confirm, Back takes it.
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, []);
  return (
    <div ref={root} className="flex flex-col gap-2">
      {failed === null ? null : (
        <p role="alert" className="text-body text-center font-semibold break-words">
          {failed.reason === null
            ? t('summary.saveFailedCode', { code: failed.code })
            : `${t('summary.saveFailed')} ${t(failed.reason)}`}
        </p>
      )}
      {retry ? (
        <Button variant="primary" surface="table" onClick={on.onConfirm}>
          {t('summary.confirm')}
        </Button>
      ) : null}
      <Button variant="secondary" surface="table" onClick={on.onBack}>
        {t('summary.back')}
      </Button>
      {retry ? null : (
        <Button variant="secondary" surface="table" onClick={on.onBackToLeague}>
          {t('summary.backToLeague')}
        </Button>
      )}
    </div>
  );
}

function Final({ note, on }: { note: string | null; on: SummaryHandlers }) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const play = usePlay();
  useLayoutEffect(() => {
    play(root.current, { y: [8, 0], opacity: [0, 1] }, { duration: MOTION.move / 1000 });
    root.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [play]);
  return (
    <div ref={root} data-testid="summary-final" className="flex flex-col gap-2">
      {note === null ? null : <p className="text-body text-center">{t(note)}</p>}
      <Button variant="primary" surface="table" onClick={on.onPlayAgain}>
        {t('summary.playAgain')}
      </Button>
      <Button variant="secondary" surface="table" onClick={on.onBackToLeague}>
        {t('summary.backToLeague')}
      </Button>
    </div>
  );
}
