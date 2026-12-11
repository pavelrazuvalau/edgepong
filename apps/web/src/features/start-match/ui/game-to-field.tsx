import type { PointsPerGame } from '@edgepong/domain/scoring';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { SegmentedControl } from '../../../shared/ui';
import { FOCUS_RING } from '../../../shared/ui/surface';

export type GameToFieldProps = {
  value: PointsPerGame;
  onChange: (points: PointsPerGame) => void;
};

const POINTS = ['11', '21'] as const;

/**
 * "Game to 11 points ›" (spec §7.4 step 2, mock-up 10): the legacy 21-point preset hides behind this row; a tap
 * opens the choice in place.
 */
export function GameToField({ value, onChange }: GameToFieldProps) {
  const { t } = useTranslation();
  const choiceId = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={choiceId}
        onClick={() => setOpen(!open)}
        className={cn(
          'text-lead rounded-control min-h-touch flex w-full cursor-pointer items-center justify-between gap-3 text-left',
          FOCUS_RING.page,
        )}
      >
        <span>{t('newMatch.settings.gameTo')}</span>
        <span className="flex items-center gap-2 font-semibold">
          {t(`newMatch.points.${value}`)}
          {/* a square box: the chevron turns inside it without widening the row */}
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex size-5 items-center justify-center leading-none',
              open ? 'rotate-90' : 'rotate-0',
            )}
          >
            ›
          </span>
        </span>
      </button>
      <div id={choiceId} hidden={!open}>
        <SegmentedControl
          label={t('newMatch.settings.gameTo')}
          options={POINTS.map((points) => ({
            value: points,
            label: t(`newMatch.points.${points}`),
          }))}
          value={String(value) as (typeof POINTS)[number]}
          onChange={(points) => onChange(Number(points) as PointsPerGame)}
        />
      </div>
    </div>
  );
}
