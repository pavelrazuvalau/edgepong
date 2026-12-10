import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK, INK_TEXT, type Surface } from './surface';

export type StepperProps = {
  label: string;
  value: number;
  /** The decrease button stops here (aria-disabled, so focus stays on it). */
  min: number;
  onChange: (value: number) => void;
  surface?: Surface;
};

export function Stepper({ label, value, min, onChange, surface = 'page' }: StepperProps) {
  const { t } = useTranslation();
  const labelId = useId();
  const atMin = value <= min;
  const button = cn(
    'inline-flex size-touch shrink-0 cursor-pointer items-center justify-center rounded-control border-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-60',
    INK[surface],
    FOCUS_RING[surface],
  );
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={cn('font-text flex min-w-0 items-center gap-3', INK_TEXT[surface])}
    >
      <span id={labelId} className="text-body min-w-0 flex-1 font-semibold break-words">
        {label}
      </span>
      <button
        type="button"
        aria-label={t('controls.stepper.decrease')}
        aria-disabled={atMin ? true : undefined}
        onClick={() => {
          if (!atMin) onChange(value - 1);
        }}
        className={button}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 fill-none stroke-current stroke-2"
        >
          <path d="M5 12h14" />
        </svg>
      </button>
      <span className="font-display text-title min-w-10 text-center font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        aria-label={t('controls.stepper.increase')}
        onClick={() => onChange(value + 1)}
        className={button}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 fill-none stroke-current stroke-2"
        >
          <path d="M5 12h14M12 5v14" />
        </svg>
      </button>
    </div>
  );
}
