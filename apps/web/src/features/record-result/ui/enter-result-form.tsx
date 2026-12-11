import type { Side } from '@edgepong/domain';
import type { MatchOutcome, MatchRules } from '@edgepong/domain/scoring';
import { useId, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button } from '../../../shared/ui';
import type { Entry } from '../model/result-entry';
import { useResultEntry } from '../model/use-result-entry';
import { GameRow } from './game-row';
import { ResultTotal } from './result-total';

export type EnterResultFormProps = {
  rules: MatchRules;
  names: { A: string; B: string };
  /** A played match the domain accepts (`validateResult`); the summary confirms and saves it. */
  onContinue: (outcome: MatchOutcome) => void;
};

const winnerOf = ([a, b]: Entry): Side | null =>
  a === null || b === null ? null : a > b ? 'A' : 'B';

/**
 * A result entered after the fact (spec §7.4 step 4, MT-2, MT-3): a row of two score fields per game, the cursor
 * moving on as each field is completed, a new row while the match is undecided (one row for "1 game"), the running
 * games total, and the domain's `RESULT_INVALID` problems in plain words under their row. Continue only for a
 * result the domain accepts. Layout (§4.5): one column; phone landscape two columns; tablet and up centred.
 */
export function EnterResultForm({ rules, names, onContinue }: EnterResultFormProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const { check, shown, fields, actions, change, complete } = useResultEntry(rules);
  // The games the domain accepted come first; their count is the running total's sum.
  const accepted = check.total.A + check.total.B;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (check.outcome !== null) onContinue(check.outcome);
  };

  return (
    <form
      aria-labelledby={titleId}
      onSubmit={submit}
      className="font-text text-ink min-w-0 short:grid short:max-w-[720px] short:grid-cols-2 short:gap-x-8 short:py-4 mx-auto flex min-h-full w-full max-w-[480px] flex-col gap-4 px-4 py-6"
    >
      <h2 id={titleId} className="sr-only">
        {t('record.title')}
      </h2>
      <div className="flex min-w-0 flex-col gap-4">
        <p className="text-body font-semibold">
          {t('record.format', {
            format: t(`newMatch.format.${rules.gamesToWin}`),
            points: rules.pointsPerGame,
          })}
        </p>
        <ResultTotal names={names} total={check.total} />
        <div ref={fields} className="flex flex-col">
          {check.rows.map((entry, row) => (
            <GameRow
              key={row}
              n={row + 1}
              entry={entry}
              names={names}
              rules={rules}
              won={row < accepted ? winnerOf(entry) : null}
              error={shown?.row === row ? shown : null}
              errorId={`${titleId}-error-${row}`}
              onChange={(side, value) => change(row, side, value)}
              onComplete={(side, input) => complete(row, side, input)}
            />
          ))}
        </div>
      </div>
      <div
        ref={actions}
        className="short:mt-0 short:justify-center mt-auto flex min-w-0 flex-col gap-2"
      >
        {check.outcome === null ? <p className="text-body">{t('record.hint')}</p> : null}
        <Button type="submit" variant="primary" disabled={check.outcome === null}>
          {t('record.continue')}
        </Button>
      </div>
    </form>
  );
}
