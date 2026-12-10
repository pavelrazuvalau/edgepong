import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK, INK_TEXT, type Surface } from './surface';

export type SwitchProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onChange' | 'role' | 'aria-checked' | 'children'
> & {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  surface?: Surface;
};

/** A native button, so Space and Enter toggle it without extra key handling. */
export function Switch({
  label,
  checked,
  onChange,
  surface = 'page',
  className,
  ...rest
}: SwitchProps) {
  return (
    <button
      {...rest}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'font-text text-lead flex min-h-touch w-full cursor-pointer items-center justify-between gap-3 rounded-control text-left disabled:cursor-not-allowed disabled:opacity-60',
        INK_TEXT[surface],
        FOCUS_RING[surface],
        className,
      )}
    >
      <span className="min-w-0 break-words">{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          'flex h-8 w-14 shrink-0 items-center rounded-full border-2 p-0.5',
          INK[surface],
          checked
            ? cn('bg-ball', surface === 'page' ? 'border-ink' : 'border-ball', 'justify-end')
            : 'justify-start bg-transparent',
        )}
      >
        <span
          className={cn(
            'size-5 rounded-full',
            checked ? 'bg-on-ball' : surface === 'page' ? 'bg-ink' : 'bg-line',
          )}
        />
      </span>
    </button>
  );
}
