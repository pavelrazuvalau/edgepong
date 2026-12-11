import { contrastRatio } from '../contrast';
import type { Story } from '../story';
import { MotionTokens } from './foundations-motion';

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

const SCALE = [
  { step: 'caption', cls: 'text-caption', rem: '0.6875' },
  { step: 'label', cls: 'text-label', rem: '0.75' },
  { step: 'body', cls: 'text-body', rem: '0.875' },
  { step: 'lead', cls: 'text-lead', rem: '1' },
  { step: 'title', cls: 'text-title', rem: '1.25' },
  { step: 'heading', cls: 'text-heading', rem: '1.75' },
  { step: 'display', cls: 'text-display', rem: '2.5' },
  { step: 'numeral', cls: 'text-numeral', rem: '4.5' },
  { step: 'score', cls: 'text-score', rem: '6' },
] as const;

function TypeScale() {
  return (
    <div className="p-4">
      <h2 className="font-display text-title font-bold">Fira Sans Condensed (display, numerals)</h2>
      <p className="font-text text-label">
        The two largest steps show one side's score; a table half holds one number.
      </p>
      <ul>
        {SCALE.map(({ step, cls, rem }) => (
          <li key={step} className="flex items-baseline gap-3 border-b border-rule py-1">
            <span className="w-28 shrink-0 font-text text-label">
              {step} {rem}
            </span>
            <span className={`${cls} min-w-0 truncate font-display font-bold tabular-nums`}>
              {Number(rem) >= 4.5 ? '23' : '23 : 21'}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 font-display text-display font-extrabold tabular-nums">
        1234 · +105 · 7 : 11
      </p>
      {/* Cyrillic lines below are font samples (pangrams, names), not UI copy. */}
      <p className="font-display text-heading font-semibold">Anna Kowalska · Иван Петров-Водкин</p>
      <p className="font-display text-title font-bold">Съешь ещё этих мягких французских булок</p>
      <p className="font-display text-title font-bold">Sphinx of black quartz, judge my vow</p>
      <h2 className="mt-4 font-display text-title font-bold">Fira Sans (text)</h2>
      <p className="font-text text-lead">Sphinx of black quartz, judge my vow. 0123456789</p>
      <p className="font-text text-lead">Съешь ещё этих мягких французских булок, да выпей чаю.</p>
      <p className="font-text text-lead font-semibold">Игрок Александра Константиновна — 1500</p>
      <p className="font-text text-body">Sentence case everywhere; no all-caps labels.</p>
      <p className="font-text text-caption">Caption: updated 2 min ago · Обновлено 2 мин назад</p>
    </div>
  );
}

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

export const foundationsStories: Story[] = [
  {
    id: 'foundations/colours',
    title: 'Colours',
    group: 'Foundations',
    surface: 'page',
    render: () => (
      <>
        <Swatches />
        <Pairs />
      </>
    ),
  },
  {
    id: 'foundations/type',
    title: 'Type',
    group: 'Foundations',
    surface: 'page',
    render: () => <TypeScale />,
  },
  {
    id: 'foundations/space-radius',
    title: 'Space and radius',
    group: 'Foundations',
    surface: 'page',
    render: () => <SpaceAndRadius />,
  },
  {
    id: 'foundations/motion',
    title: 'Motion',
    group: 'Foundations',
    surface: 'page',
    render: () => <MotionTokens />,
  },
];
