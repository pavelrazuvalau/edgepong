import type { ButtonHTMLAttributes, MouseEvent } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK, type Surface } from './surface';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant: 'primary' | 'secondary' | 'quiet';
  surface?: Surface;
  /** Work in progress: announced with aria-busy, activation ignored, focus kept (not `disabled`). */
  busy?: boolean;
};

const VARIANT = (surface: Surface): Record<ButtonProps['variant'], string> => ({
  primary: 'bg-ball text-on-ball border-2 border-transparent font-semibold',
  secondary: cn('border-2 bg-transparent font-semibold', INK[surface]),
  quiet: cn(
    'border-2 border-transparent bg-transparent font-semibold underline underline-offset-4',
    surface === 'page' ? 'text-table' : 'text-line',
  ),
});

export function Button({
  variant,
  surface = 'page',
  busy = false,
  type = 'button',
  className,
  onClick,
  ...rest
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };
  return (
    <button
      {...rest}
      type={type}
      onClick={handleClick}
      {...(busy ? { 'aria-busy': true } : {})}
      className={cn(
        'font-text text-lead inline-flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-control px-4 py-2 text-center',
        'cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 aria-busy:cursor-progress aria-busy:opacity-80',
        FOCUS_RING[surface],
        VARIANT(surface)[variant],
        className,
      )}
    />
  );
}
