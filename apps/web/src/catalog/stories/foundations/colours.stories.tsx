import { contrastRatio } from '../../contrast';
import type { CatalogItem } from '../../model/types';

// Class names are written out in full so Tailwind finds them.
const COLOURS = [
  { token: 'table-deep', role: 'Dark surfaces, top bars', bg: 'bg-table-deep' },
  { token: 'table', role: 'Playing surface, selected, links', bg: 'bg-table' },
  { token: 'line', role: 'Lines and text on table surfaces', bg: 'bg-line' },
  { token: 'ball', role: 'The one accent', bg: 'bg-ball' },
  { token: 'on-ball', role: 'Text on ball', bg: 'bg-on-ball' },
  { token: 'page', role: 'Light page background', bg: 'bg-page' },
  { token: 'ink', role: 'Text on light pages', bg: 'bg-ink' },
  { token: 'rule', role: 'Separators and outlines', bg: 'bg-rule' },
  { token: 'up', role: 'Rating up, on light', bg: 'bg-up' },
  { token: 'down', role: 'Rating down, on light', bg: 'bg-down' },
  { token: 'up-dark', role: 'Rating up, on dark', bg: 'bg-up-dark' },
  { token: 'down-dark', role: 'Rating down, on dark', bg: 'bg-down-dark' },
  { token: 'card-yellow', role: 'Yellow card', bg: 'bg-card-yellow' },
  { token: 'card-red', role: 'Red card', bg: 'bg-card-red' },
] as const;

const tokenValue = (token: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(`--color-${token}`).trim();

/** Each swatch writes its label in whichever of ink / line contrasts better with it. */
function Swatches() {
  const ink = tokenValue('ink');
  const line = tokenValue('line');
  return (
    <ul className="grid gap-2 p-4 sm:grid-cols-2">
      {COLOURS.map(({ token, role, bg }) => {
        const value = tokenValue(token);
        const inkRatio = contrastRatio(value, ink);
        const lineRatio = contrastRatio(value, line);
        const useInk = inkRatio >= lineRatio;
        return (
          <li
            key={token}
            className={`${bg} ${useInk ? 'text-ink' : 'text-line'} rounded-card border border-rule p-3`}
          >
            <p className="font-display text-lead font-bold">{token}</p>
            <p className="text-body">
              {value.toUpperCase()} · {role}
            </p>
            <p className="text-label tabular-nums">
              {useInk ? 'ink' : 'line'} text {(useInk ? inkRatio : lineRatio).toFixed(1)}:1
            </p>
          </li>
        );
      })}
    </ul>
  );
}

const PAIRS = [
  { name: 'line on table-deep', cls: 'bg-table-deep text-line', fg: 'line', bg: 'table-deep' },
  { name: 'line on table', cls: 'bg-table text-line', fg: 'line', bg: 'table' },
  { name: 'on-ball on ball', cls: 'bg-ball text-on-ball', fg: 'on-ball', bg: 'ball' },
  { name: 'ink on page', cls: 'bg-page text-ink', fg: 'ink', bg: 'page' },
  { name: 'up on page', cls: 'bg-page text-up', fg: 'up', bg: 'page' },
  { name: 'down on page', cls: 'bg-page text-down', fg: 'down', bg: 'page' },
  { name: 'up on line (cards, sheets)', cls: 'bg-line text-up', fg: 'up', bg: 'line' },
  { name: 'down on line (cards, sheets)', cls: 'bg-line text-down', fg: 'down', bg: 'line' },
  {
    name: 'up-dark on table-deep',
    cls: 'bg-table-deep text-up-dark',
    fg: 'up-dark',
    bg: 'table-deep',
  },
  {
    name: 'down-dark on table-deep',
    cls: 'bg-table-deep text-down-dark',
    fg: 'down-dark',
    bg: 'table-deep',
  },
] as const;

function Pairs() {
  return (
    <section className="p-4">
      <h2 className="font-display text-title font-bold">Text pairs</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {PAIRS.map(({ name, cls, fg, bg }) => (
          <li key={name} className={`${cls} rounded-control p-3 text-body`}>
            {name} · {contrastRatio(tokenValue(fg), tokenValue(bg)).toFixed(1)}:1
          </li>
        ))}
      </ul>
    </section>
  );
}
export const item: CatalogItem = {
  title: 'Colours',
  description: 'Colour tokens and the contrast of every text pair.',
  order: 1,
  stories: [
    {
      id: 'foundations/colours',
      title: 'Colours',
      surface: 'page',
      render: () => (
        <>
          <Swatches />
          <Pairs />
        </>
      ),
    },
  ],
};
