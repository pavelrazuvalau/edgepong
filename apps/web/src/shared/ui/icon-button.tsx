import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK, type Surface } from './surface';

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
  /** The accessible name; icon-only buttons have no visible text. */
  label: string;
  surface?: Surface;
  children: ReactNode;
};

export function IconButton({
  label,
  surface = 'page',
  type = 'button',
  className,
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      className={cn(
        'inline-flex size-touch shrink-0 cursor-pointer items-center justify-center rounded-control border-2 border-transparent bg-transparent disabled:cursor-not-allowed disabled:opacity-60',
        INK[surface].split(' ')[0],
        FOCUS_RING[surface],
        className,
      )}
    >
      {children}
    </button>
  );
}
