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

const ANNOUNCE: Partial<Record<SummaryFrame['phase'], string>> = {
  decision: 'summary.announce.decision',
  final: 'summary.announce.saved',
};

/**
 * The summary at one frame (MatchSummary drives it; the catalog shows fixed frames). Layout (spec §4.5): phone
 * portrait one column with the actions at the bottom; phone landscape (`short`) two columns, the story left and the
 * actions right; tablet and up a centred column, at most 480 px. A tap anywhere skips (see `onSkip`); taps on the
 * actions stop there, so the tap that skips can never confirm.
 */
export function SummaryView({ facts, frame, on, shot }: SummaryViewProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const announce = ANNOUNCE[frame.phase];
  return (
    <section
      aria-labelledby={titleId}
      onClick={on.onSkip}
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
        {announce === undefined ? '' : t(announce)}
      </p>
    </section>
  );
}
