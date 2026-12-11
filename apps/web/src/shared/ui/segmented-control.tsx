import { useRef, type KeyboardEvent } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK, type Surface } from './surface';

export type SegmentedControlProps<T extends string> = {
  label: string;
  /** 2 to 4 options; labels wrap rather than truncate. */
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  surface?: Surface;
};

const STEP: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  surface = 'page',
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = STEP[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex w-full overflow-hidden rounded-control border-2 font-text', INK[surface])}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              'text-body min-h-touch min-w-0 flex-1 cursor-pointer px-2 py-2 text-center font-semibold break-words',
              FOCUS_RING[surface],
              // After FOCUS_RING so the inset offset wins the merge (the container clips an outside ring).
              'focus-visible:-outline-offset-4',
              index > 0 && 'border-l-2',
              // The ring is inset, so on the checked fill it takes the fill's text colour to stay visible.
              checked
                ? surface === 'page'
                  ? 'bg-table text-line focus-visible:outline-line'
                  : 'bg-ball text-on-ball focus-visible:outline-on-ball'
                : 'bg-transparent',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
