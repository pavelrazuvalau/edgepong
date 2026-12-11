import type { Side } from '@edgepong/domain';
import type { MatchRules } from '@edgepong/domain/scoring';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { ScoreField } from '../../../shared/ui';
import type { Entry, EntryError } from '../model/result-entry';

export type GameRowProps = {
  n: number;
  entry: Entry;
  names: { A: string; B: string };
  rules: MatchRules;
  /** Who won this game, once the domain accepted it as a game. */
  won: Side | null;
  /** The domain's problem with this game, shown in words under the row. */
  error: EntryError | null;
  errorId: string;
  onChange: (side: Side, value: number | null) => void;
  /** A field was completed; `input` is that field, so the form can tell typing from leaving. */
  onComplete: (side: Side, input: HTMLInputElement | null) => void;
};

const SIDES: readonly Side[] = ['A', 'B'];
/** Two digits per score: deuce runs ("23 : 21") and 21-point games fit. */
const MAX_SCORE = 99;

/** What a problem's message names: the game, its score and the rule ("ends at 11, two clear after 10 all"). */
const wording = (n: number, [a, b]: Entry, rules: MatchRules) => ({
  n,
  a,
  b,
  points: rules.pointsPerGame,
  deuce: rules.pointsPerGame - 1,
});

/** One game of the entered result: "Game n", A's and B's points, and the game's winner once it is a game. */
export function GameRow({
  n,
  entry,
  names,
  rules,
  won,
  error,
  errorId,
  onChange,
  onComplete,
}: GameRowProps) {
  const { t } = useTranslation();
  const row = useRef<HTMLDivElement>(null);
  const winner = won === null ? '' : names[won];
  const message =
    error === null ? null : t(`record.error.${error.problem}`, wording(n, entry, rules));
  return (
    <div className="border-rule flex flex-col gap-1 border-b py-2">
      <div
        ref={row}
        role="group"
        aria-label={t('record.game', { n })}
        className="grid grid-cols-[auto_auto_auto_auto_minmax(0,1fr)] items-center gap-2"
      >
        <span aria-hidden="true" className="text-body w-16 shrink-0">
          {t('record.game', { n })}
        </span>
        {SIDES.map((side, i) => (
          <span key={side} className="contents">
            {i === 1 ? (
              <span aria-hidden="true" className="font-display text-title font-bold">
                :
              </span>
            ) : null}
            <ScoreField
              label={t('record.field', { name: names[side], n })}
              labelHidden
              value={entry[i] ?? null}
              max={MAX_SCORE}
              errorId={error === null ? undefined : errorId}
              onChange={(value) => onChange(side, value)}
              onComplete={() => onComplete(side, row.current?.querySelectorAll('input')[i] ?? null)}
            />
          </span>
        ))}
        <span title={winner} className="text-body truncate">
          {winner}
        </span>
      </div>
      {message === null ? null : (
        <p id={errorId} role="alert" className="text-body text-down font-semibold break-words">
          {message}
        </p>
      )}
    </div>
  );
}
