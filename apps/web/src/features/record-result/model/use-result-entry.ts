import type { Side } from '@edgepong/domain';
import type { MatchRules } from '@edgepong/domain/scoring';
import { useEffect, useRef, useState } from 'react';
import { checkEntries, withValue, type Entry, type EntryError } from './result-entry';

/** The row last typed in, and whether its field was completed (two digits, or left with a value). */
type Active = { row: number; committed: boolean } | null;
/** Where the cursor goes after the next render: a field (row * 2 + side) or Continue. */
type Focus = number | 'continue' | null;

const SIDES: readonly Side[] = ['A', 'B'];

/**
 * The state of the enter-result form: the typed rows checked by the domain (`checkEntries`), the problem to show —
 * a row's own problem waits until the row is completed or left (a single "1" may still become "11"), another
 * row's shows at once — and the cursor: a field completed by typing moves it to the next field, or to Continue
 * after the last one. `fields` holds the score inputs in order and `actions` the Continue button.
 */
export function useResultEntry(rules: MatchRules) {
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const [active, setActive] = useState<Active>(null);
  const fields = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const focusNext = useRef<Focus>(null);
  const check = checkEntries(rules, entries);
  const shown: EntryError | null =
    check.error !== null && (check.error.row !== active?.row || active.committed)
      ? check.error
      : null;

  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    focusNext.current = null;
    const next =
      typeof target === 'number' ? fields.current?.querySelectorAll('input')[target] : undefined;
    if (next) next.focus();
    else if (check.outcome !== null) actions.current?.querySelector('button')?.focus();
  });

  return {
    check,
    shown,
    fields,
    actions,
    change: (row: number, side: Side, value: number | null) => {
      setEntries((e) => withValue(e, row, side, value));
      setActive({ row, committed: false });
    },
    complete: (row: number, side: Side, input: HTMLInputElement | null) => {
      setActive({ row, committed: true });
      // Two digits typed: move on. A completion by leaving the field keeps the cursor where the person put it.
      if (input !== null && input === document.activeElement) {
        focusNext.current = row * 2 + SIDES.indexOf(side) + 1;
      }
    },
  };
}
