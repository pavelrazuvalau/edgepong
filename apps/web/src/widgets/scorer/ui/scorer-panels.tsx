import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Result, Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import type { ScoreEditTarget } from '../../../entities/match';
import { Sheet } from '../../../shared/ui';
import { EditScoreForm } from './edit-score-form';
import { RefereePanel } from './referee-panel';
import { RefereeSheet } from './referee-sheet';

export type ScorerPanelsProps = {
  remote: boolean;
  open: 'referee' | 'edit' | null;
  onClose: () => void;
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  onEvent: (event: ScoreEvent) => void;
  onApply: (target: ScoreEditTarget) => Promise<Result<void, string>>;
};

/** The referee (a column in the remote layout, else a sheet) and the edit form's sheet. */
export function ScorerPanels({
  remote,
  open,
  onClose,
  state,
  names,
  onEvent,
  onApply,
}: ScorerPanelsProps) {
  const { t } = useTranslation();
  return (
    <>
      {remote ? (
        <aside
          aria-label={t('scorer.referee')}
          className="col-start-2 row-span-2 row-start-1 min-h-0 overflow-y-auto"
        >
          <h2 className="sr-only">{t('scorer.referee')}</h2>
          <RefereePanel state={state} names={names} onEvent={onEvent} surface="table" />
        </aside>
      ) : (
        <RefereeSheet
          open={open === 'referee'}
          onClose={onClose}
          state={state}
          names={names}
          onEvent={onEvent}
        />
      )}
      <Sheet open={open === 'edit'} onClose={onClose} title={t('scorer.edit.title')}>
        <EditScoreForm state={state} names={names} onApply={onApply} onDone={onClose} />
      </Sheet>
    </>
  );
}
