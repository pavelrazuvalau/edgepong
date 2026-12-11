import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';

export type ResultTotalProps = {
  names: { A: string; B: string };
  total: { readonly A: number; readonly B: number };
};

/** "Anna 2 : 1 Igor": the games won so far, live while the rows are typed (names with ellipsis). */
export function ResultTotal({ names, total }: ResultTotalProps) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('record.total')}
      className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3"
    >
      <span title={names.A} className="text-lead truncate text-right font-semibold">
        {names.A}
      </span>
      <span
        data-testid="result-total"
        className="font-display text-heading font-bold whitespace-nowrap tabular-nums"
      >
        {`${total.A} : ${total.B}`}
      </span>
      <span title={names.B} className="text-lead truncate font-semibold">
        {names.B}
      </span>
    </div>
  );
}
