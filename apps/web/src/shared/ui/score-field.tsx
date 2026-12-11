import { useId, useRef } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK_TEXT, type Surface } from './surface';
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
  /** Keeps the label as the accessible name but hides it (rows whose columns are labelled by a header). */
  labelHidden?: boolean;
  /** The id of the message that says why the value is not accepted: marks the field invalid and describes it. */
  errorId?: string | undefined;
};

const SCORE_DIGITS = /^\d{1,2}$/;

/** Parses the typed text and decides when the entry is complete (two digits, or left with a value). */
function useScoreEntry({
  value,
  onChange,
  onComplete,
  max,
}: Pick<ScoreFieldProps, 'value' | 'onChange' | 'max'> & { onComplete: (() => void) | undefined }) {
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

  return {
    onChange: handleChange,
    onFocus: () => {
      completed.current = false;
    },
    onBlur: () => {
      if (value === null || completed.current) return;
      completed.current = true;
      onComplete?.();
    },
  };
}

export function ScoreField({
  label,
  value,
  onChange,
  onComplete,
  max,
  surface = 'page',
  labelHidden = false,
  errorId,
}: ScoreFieldProps) {
  const id = useId();
  const entry = useScoreEntry({ value, onChange, onComplete, max });

  return (
    <div className={cn('font-text flex min-w-0 flex-col gap-1', INK_TEXT[surface])}>
      <label
        htmlFor={id}
        className={labelHidden ? 'sr-only' : 'text-body font-semibold break-words'}
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        aria-invalid={errorId === undefined ? undefined : true}
        aria-describedby={errorId}
        value={value === null ? '' : String(value)}
        onChange={(e) => entry.onChange(e.target.value)}
        onFocus={entry.onFocus}
        onBlur={entry.onBlur}
        className={cn(
          'font-display text-title min-h-touch w-20 rounded-control border-2 px-3 py-2 text-center font-bold tabular-nums',
          FIELD_BOX[surface],
          FOCUS_RING[surface],
        )}
      />
    </div>
  );
}
