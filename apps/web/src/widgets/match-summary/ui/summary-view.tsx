import type { TFunction } from 'i18next';
import { useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import type { SummaryFacts } from '../model/summary-facts';
import type { SummaryFrame } from '../model/summary-frame';
import type { ShotHandle, SummaryHandlers } from '../model/use-summary-flow';
import { SummaryActions } from './summary-actions';
import { SummaryStage } from './summary-stage';

export type SummaryViewProps = {
  facts: SummaryFacts;
  frame: SummaryFrame;
  on: SummaryHandlers;
  shot?: Ref<ShotHandle> | undefined;
};

/** The polite announcement of a phase: the decision, and the saved result with the rating change if there is one. */
function announcement(facts: SummaryFacts, frame: SummaryFrame, t: TFunction): string {
  if (frame.phase === 'decision') return t('summary.announce.decision');
  if (frame.phase !== 'final') return '';
  if (frame.elo === null) return t('summary.announce.saved');
  const change = (delta: number) =>
    delta > 0
      ? t('structure.delta.up', { value: delta })
      : delta < 0
        ? t('structure.delta.down', { value: -delta })
        : t('structure.delta.none');
  return t('summary.announce.savedElo', {
    left: facts.names.left,
    leftChange: change(frame.elo.left.delta),
    right: facts.names.right,
    rightChange: change(frame.elo.right.delta),
  });
}

/**
 * The summary at one frame (MatchSummary drives it; the catalog shows fixed frames). Layout (spec §4.5): phone
 * portrait one column with the actions at the bottom; phone landscape (`short`) two columns, the story left and the
 * actions right; tablet and up a centred column, at most 480 px. A tap anywhere skips (see `onSkip`); taps on the
 * actions stop there, so the tap that skips can never confirm.
 */
export function SummaryView({ facts, frame, on, shot }: SummaryViewProps) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      onClick={on.onSkip}
      // how the sequences ended: observable markers for the browser test (e2e/catalog/summary.spec.ts)
      data-story-end={frame.storyEnd ?? undefined}
      data-elo-end={frame.eloEnd ?? undefined}
      className="font-text text-line short:grid short:max-w-none short:grid-cols-2 short:items-center short:gap-8 short:py-4 rail:justify-center mx-auto flex min-h-full w-full max-w-[480px] flex-col gap-6 px-4 pt-10 pb-4"
    >
      <h2 id={titleId} className="sr-only">
        {t('summary.title')}
      </h2>
      <SummaryStage facts={facts} frame={frame} shot={shot} />
      <div
        onClick={(event) => event.stopPropagation()}
        className="short:mt-0 rail:mt-0 mt-auto flex min-h-[6.5rem] min-w-0 flex-col justify-end gap-2"
      >
        <SummaryActions facts={facts} frame={frame} on={on} />
      </div>
      <p role="status" className="sr-only">
        {announcement(facts, frame, t)}
      </p>
    </section>
  );
}
