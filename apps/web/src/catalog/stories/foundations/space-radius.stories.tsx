import type { CatalogItem } from '../../model/types';

const SPACES = [1, 2, 3, 4, 6, 8, 12] as const;
const SPACE_CLASSES: Record<(typeof SPACES)[number], string> = {
  1: 'w-1',
  2: 'w-2',
  3: 'w-3',
  4: 'w-4',
  6: 'w-6',
  8: 'w-8',
  12: 'w-12',
};

function SpaceAndRadius() {
  return (
    <div className="grid gap-4 p-4">
      <section>
        <h2 className="font-display text-title font-bold">Spacing: 4 px grid</h2>
        <ul className="mt-2 grid gap-1">
          {SPACES.map((n) => (
            <li key={n} className="flex items-center gap-2 text-label tabular-nums">
              <span className="w-20 shrink-0">
                {n} × 4 = {n * 4} px
              </span>
              <span className={`${SPACE_CLASSES[n]} h-3 bg-table`} />
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-display text-title font-bold">Touch target: 48 × 48 px</h2>
        <button
          type="button"
          className="mt-2 inline-flex size-touch items-center justify-center rounded-control bg-ball text-on-ball"
        >
          48
        </button>
      </section>
      <section>
        <h2 className="font-display text-title font-bold">Radii</h2>
        <ul className="mt-2 flex flex-wrap gap-3 text-label">
          <li className="grid h-16 w-24 place-items-center rounded-control bg-table text-line">
            control 4
          </li>
          <li className="grid h-16 w-24 place-items-center rounded-card bg-table text-line">
            card 6
          </li>
          <li className="grid h-16 w-24 place-items-center rounded-t-sheet bg-table text-line">
            sheet 14
          </li>
        </ul>
      </section>
    </div>
  );
}

export const item: CatalogItem = {
  title: 'Space and radius',
  description: 'The 4 px spacing grid, the 48 px touch target and the radii.',
  order: 3,
  stories: [
    {
      id: 'foundations/space-radius',
      title: 'Space and radius',
      surface: 'page',
      render: () => <SpaceAndRadius />,
    },
  ],
};
