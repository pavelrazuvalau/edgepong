import { useEffect, useState } from 'react';

/**
 * A thin band 15 % below the top of the viewport: the section crossing it is the one being read. A thin band (not
 * the whole top third) keeps the tail of a tall section above from winning over the next one.
 */
const BAND = '-15% 0px -84% 0px';

/**
 * The id of the section in view while scrolling: the first of `ids` (in page order) crossing a band near the top of
 * the viewport, or the last one once it is wholly visible (a short last section never reaches the band). Undefined
 * above the first section (sections follow each other with no gap, so that is the only place the band is empty).
 */
export function useScrollSpy(ids: readonly string[]): string | undefined {
  const [active, setActive] = useState<string | undefined>(undefined);
  const key = ids.join('\n');

  useEffect(() => {
    const elements = key
      .split('\n')
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    const last = elements.at(-1);
    if (!last) return;
    const inBand = new Set<Element>();
    let atEnd = false;
    const update = () => {
      setActive((atEnd ? last : elements.find((el) => inBand.has(el)))?.id);
    };

    const band = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) inBand.add(e.target);
          else inBand.delete(e.target);
        }
        update();
      },
      { rootMargin: BAND },
    );
    const end = new IntersectionObserver(
      (entries) => {
        for (const e of entries) atEnd = e.isIntersecting && e.intersectionRatio >= 1;
        update();
      },
      { threshold: 1 },
    );
    for (const el of elements) band.observe(el);
    end.observe(last);
    return () => {
      band.disconnect();
      end.disconnect();
    };
  }, [key]);

  return active;
}
