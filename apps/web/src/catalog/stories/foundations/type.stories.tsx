import type { CatalogItem } from '../../model/types';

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

export const item: CatalogItem = {
  title: 'Type',
  description: 'The type scale and both families, with Cyrillic samples.',
  order: 2,
  stories: [
    { id: 'foundations/type', title: 'Type', surface: 'page', render: () => <TypeScale /> },
  ],
};
