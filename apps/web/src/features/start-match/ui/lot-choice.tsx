import type { Side } from '@edgepong/domain';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button } from '../../../shared/ui';
import type { Lot, LotChoice as Choice } from '../model/lot';

type Option<T extends string> = { value: T; label: string };

/** A labelled row of toggle buttons: one player's choice, the chosen one pressed. */
function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-2">
      <p id={labelId} className="text-body font-semibold break-words">
        {label}
      </p>
      <div className="flex gap-2">
        {options.map((option) => (
          <Button
            key={option.value}
            variant={option.value === value ? 'primary' : 'secondary'}
            surface="table"
            className="min-w-0 flex-1 px-2"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export type LotChoiceProps = {
  lot: Lot;
  names: { A: string; B: string };
  onChoose: (choice: Choice) => void;
  onAnswer: (answer: 'serve' | 'receive') => void;
};

/**
 * The choices after the lot (Law 2.13.1–2.13.2): the winner chooses Serve, Receive or End; the opponent takes the
 * other choice — the end (made with "Swap sides") after serve or receive, serve or receive after the end.
 */
export function LotChoice({ lot, names, onChoose, onAnswer }: LotChoiceProps) {
  const { t } = useTranslation();
  const opponent: Side = lot.winner === 'A' ? 'B' : 'A';
  const serveReceive = [
    { value: 'serve', label: t('newMatch.toss.lot.serve') },
    { value: 'receive', label: t('newMatch.toss.lot.receive') },
  ] as const;
  // After serve or receive the opponent chooses the end; after the end the winner has chosen it.
  const choosesEnd = lot.choice === 'end' ? lot.winner : opponent;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ChoiceRow
        label={t('newMatch.toss.lot.won', { name: names[lot.winner] })}
        options={[...serveReceive, { value: 'end', label: t('newMatch.toss.lot.end') }]}
        value={lot.choice}
        onChange={onChoose}
      />
      {lot.choice !== null ? (
        <p className="text-body">{t('newMatch.toss.lot.endHint', { name: names[choosesEnd] })}</p>
      ) : null}
      {lot.choice === 'end' ? (
        <ChoiceRow
          label={t('newMatch.toss.lot.chooses', { name: names[opponent] })}
          options={serveReceive}
          value={lot.answer}
          onChange={onAnswer}
        />
      ) : null}
    </div>
  );
}
