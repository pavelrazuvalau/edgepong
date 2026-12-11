import type { TFunction } from 'i18next';
import { useRef, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { ScoreDigit } from '../../../shared/ui';
import { scoreAfter, type SummaryFacts } from '../model/summary-facts';
import type { SummaryFrame } from '../model/summary-frame';
import type { ShotHandle } from '../model/use-summary-flow';
import { EloBlock } from './elo-block';
import { SummaryGames } from './summary-games';
import { SummaryNames } from './summary-names';
import { WinnerShot } from './winner-shot';

export type SummaryStageProps = {
  facts: SummaryFacts;
  frame: SummaryFrame;
  /** Given while the story can still play: the winner shot is drawn over the stage. */
  shot?: Ref<ShotHandle> | undefined;
};

/** The story part of the summary: names, the big score, the reason of an abandoned match, the games, the Elo. */
export function SummaryStage({ facts, frame, shot }: SummaryStageProps) {
  const { t } = useTranslation();
  const stage = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLSpanElement>(null);
  const right = useRef<HTMLSpanElement>(null);
  const score = scoreAfter(facts, frame.revealed);
  const winnerRef = facts.winner === 'right' ? right : left;
  const loserRef = facts.winner === 'right' ? left : right;
  return (
    <div
      ref={stage}
      className="relative flex w-full min-w-0 flex-col items-center gap-4 text-center"
    >
      <SummaryNames
        facts={facts}
        marked={frame.marked}
        underlined={frame.underlined}
        refs={{ left, right }}
      />
      <p data-testid="summary-score" className="flex items-center justify-center gap-1">
        <ScoreDigit value={score.left} size="numeral" />
        <span className="font-display text-numeral leading-[0.9] font-extrabold">{' : '}</span>
        <ScoreDigit value={score.right} size="numeral" />
      </p>
      {facts.reason === null ? null : (
        <p className="text-lead max-w-full font-semibold break-words">{reasonText(facts, t)}</p>
      )}
      <SummaryGames facts={facts} revealed={frame.revealed} />
      {frame.eloShown && frame.elo !== null ? (
        <EloBlock
          names={facts.names}
          elo={frame.elo}
          step={frame.eloStep}
          settled={frame.eloSettled}
        />
      ) : null}
      {shot !== undefined && frame.phase === 'story' && facts.winner !== null ? (
        <WinnerShot
          stage={stage}
          winner={winnerRef}
          loser={loserRef}
          side={facts.winner}
          handle={shot}
        />
      ) : null}
    </div>
  );
}

function reasonText(facts: SummaryFacts, t: TFunction): string {
  const winner = facts.winner === null ? '' : facts.names[facts.winner];
  const loser =
    facts.winner === null ? '' : facts.names[facts.winner === 'left' ? 'right' : 'left'];
  switch (facts.reason) {
    case 'retired':
      return t('summary.reason.retired', { name: loser });
    case 'disqualified':
      return t('summary.reason.disqualified', { name: loser });
    case 'walkover':
      return t('summary.reason.walkover', { name: winner });
    default:
      return t('summary.reason.other');
  }
}
