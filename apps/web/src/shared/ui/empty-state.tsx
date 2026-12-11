import type { ReactNode } from 'react';

export type EmptyStateProps = { title: string; action?: ReactNode };

/** An invitation to act, not a dead end ("Add your first player"). */
export function EmptyState({ title, action }: EmptyStateProps) {
  return (
    <div className="font-text text-ink flex flex-col items-center gap-4 px-4 py-12 text-center">
      <p className="text-title font-display max-w-full font-bold break-words">{title}</p>
      {action}
    </div>
  );
}
