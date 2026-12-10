import type { ReactNode } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING } from './surface';

export type ListRowProps = {
  leading?: ReactNode;
  title: string;
  meta?: string;
  trailing?: ReactNode;
  onClick?: () => void;
};

/** A list card on the page: title and meta on one line each (ellipsis, full text in `title`). */
export function ListRow({ leading, title, meta, trailing, onClick }: ListRowProps) {
  const body = (
    <>
      {leading ? <span className="shrink-0">{leading}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span title={title} className="font-text text-lead truncate font-semibold">
          {title}
        </span>
        {meta ? (
          <span title={meta} className="font-text text-body truncate">
            {meta}
          </span>
        ) : null}
      </span>
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
    </>
  );
  const box =
    'text-ink flex h-full min-h-14 w-full min-w-0 items-center gap-3 border-b border-rule px-3';
  if (!onClick) return <div className={box}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        box,
        'cursor-pointer text-left focus-visible:-outline-offset-4',
        FOCUS_RING.page,
      )}
    >
      {body}
    </button>
  );
}
