import type { Side } from '@edgepong/domain';
import type { GameScore } from '@edgepong/domain/scoring';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Stepper } from '../../../shared/ui';

export type GameInPlayProps = {
  /** 1-based number of the game. */
  n: number;
  score: GameScore;
  names: Readonly<Record<Side, string>>;
  onChange: (score: GameScore) => void;
};

/** The edit form's game in play: a stepper per player (A, then B). Lower values are allowed; the plan refuses them. */
export function GameInPlay({ n, score, names, onChange }: GameInPlayProps) {
  const { t } = useTranslation();
  const label = t('scorer.edit.inPlay', { n });
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <p aria-hidden="true" className="text-body font-semibold">
        {label}
      </p>
      <Stepper label={names.A} value={score[0]} min={0} onChange={(a) => onChange([a, score[1]])} />
      <Stepper label={names.B} value={score[1]} min={0} onChange={(b) => onChange([score[0], b])} />
    </div>
  );
}
