import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

export type BannerProps = {
  tone?: 'info' | 'error';
  children: ReactNode;
  action?: ReactNode;
};

const TONE: Record<NonNullable<BannerProps['tone']>, string> = {
  info: 'bg-table text-line',
  error: 'bg-down text-line',
};

/** A strip about the whole screen ("Offline", "Could not sync"); errors are announced at once. */
export function Banner({ tone = 'info', children, action }: BannerProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'font-text text-body flex min-h-touch items-center gap-3 px-3 py-2 break-words',
        TONE[tone],
      )}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}
