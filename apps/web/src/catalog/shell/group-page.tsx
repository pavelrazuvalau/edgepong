import { useEffect, useRef } from 'react';
import type { GroupDef, ResolvedItem } from '../model/types';
import { ItemSection } from './item-section';
import { usePendingSettled } from './use-pending-settled';
import { useScrollToHash } from './use-scroll-to-hash';

/** A group's page: every item with all its states; the item named by the hash is scrolled into view. */
export function GroupPage({ group, items }: { group: GroupDef; items: readonly ResolvedItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollToHash(usePendingSettled(ref));
  useEffect(() => {
    document.title = `${group.title} · EdgePong catalog`;
  }, [group]);
  return (
    <div ref={ref}>
      <h1 className="mt-6 font-display text-display font-semibold">{group.title}</h1>
      {items.map((item) => (
        <ItemSection
          key={item.slug}
          item={item}
          headingHidden={items.length === 1 && item.title === group.title}
        />
      ))}
    </div>
  );
}
