import { cn } from '../lib/utils';

export type SectionHeaderProps = {
  title: string;
  /** Stays at the top of the scroll container while its section scrolls (A–Z, dates). */
  sticky?: boolean;
};

export function SectionHeader({ title, sticky = false }: SectionHeaderProps) {
  return (
    <h2
      title={title}
      className={cn(
        'font-text text-body text-ink truncate border-b border-rule bg-page px-3 py-2 font-semibold',
        sticky && 'sticky top-0 z-10',
      )}
    >
      {title}
    </h2>
  );
}
