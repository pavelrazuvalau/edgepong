import { useId, useRef } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK, type Surface } from './surface';
import { FIELD_BOX } from './text-field';

export type ScoreFieldProps = {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  /** After two digits, or on blur with a value. A single digit never advances ("1" may become "11"). */
  onComplete?: () => void;
  /** Highest accepted score (scores use 99). */
  max: number;
  surface?: Surface;
};

const SCORE_DIGITS = /^\d{1,2}$/;

export function ScoreField({
  label,
  value,
  onChange,
  onComplete,
  max,
  surface = 'page',
}: ScoreFieldProps) {
  const id = useId();
  // True once onComplete fired for the current entry, so the blur it causes does not fire it again.
  const completed = useRef(false);

  const handleChange = (raw: string) => {
    if (raw === '') {
      completed.current = false;
      onChange(null);
      return;
    }
    if (!SCORE_DIGITS.test(raw)) return;
    const next = Number(raw);
    if (next > max) return;
    completed.current = false;
    onChange(next);
    if (raw.length === 2) {
      completed.current = true;
      onComplete?.();
    }
  };

  return (
    <div className={cn('font-text flex min-w-0 flex-col gap-1', INK[surface].split(' ')[0])}>
      <label htmlFor={id} className="text-body font-semibold break-words">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        value={value === null ? '' : String(value)}
        onChange={(e) => handleChange(e.target.value)}
        onFocus={() => {
          completed.current = false;
        }}
        onBlur={() => {
          if (value === null || completed.current) return;
          completed.current = true;
          onComplete?.();
        }}
        className={cn(
          'font-display text-title min-h-touch w-20 rounded-control border-2 px-3 py-2 text-center font-bold tabular-nums',
          FIELD_BOX[surface],
          FOCUS_RING[surface],
        )}
      />
    </div>
  );
}
