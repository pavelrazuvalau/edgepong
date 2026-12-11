import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { Badge, Button, type Surface } from '../../../shared/ui';
import { marksOf, nextCard, type Card } from '../model/referee-rules';

const SWATCH: Record<Card, string[]> = {
  yellow: ['bg-card-yellow'],
  'yellow-red': ['bg-card-yellow', 'bg-card-red'],
  red: ['bg-card-red'],
};

function CardButton({
  card,
  surface,
  disabled,
  onClick,
}: {
  card: Card;
  surface: Surface;
  disabled: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="secondary"
      surface={surface}
      disabled={disabled}
      onClick={onClick}
      className="justify-start"
    >
      <span aria-hidden="true" className="flex shrink-0 gap-0.5">
        {SWATCH[card].map((colour) => (
          <span key={colour} className={cn('h-4 w-3 rounded-sm', colour)} />
        ))}
      </span>
      {t(`scorer.ref.card.${card}`)}
    </Button>
  );
}

export type PlayerRefereeProps = {
  side: Side;
  name: string;
  state: LiveMatchState;
  surface: Surface;
  onEvent: (event: ScoreEvent) => void;
};

/** One player's referee section: the name with received marks, Timeout (once per match), the next card, Red. */
export function PlayerReferee({ side, name, state, surface, onEvent }: PlayerRefereeProps) {
  const { t } = useTranslation();
  const next = nextCard(state, side);
  const marks = marksOf(state, side);
  const suspended = state.suspendedBy !== null;
  const card = (kind: Card) => onEvent({ type: 'card.issued', side, card: kind });
  return (
    <section
      aria-label={name}
      className={cn(
        'rounded-card flex min-w-0 flex-col gap-2 border p-2',
        surface === 'page' ? 'border-rule bg-page' : 'border-line/40',
      )}
    >
      <h3 title={name} className="text-body truncate font-bold">
        {name}
      </h3>
      {marks.length > 0 ? (
        <span className="flex flex-wrap gap-1">
          {marks.map((kind, i) => (
            <Badge key={`${kind}-${i}`} kind={kind} />
          ))}
        </span>
      ) : null}
      <Button
        variant="secondary"
        surface={surface}
        disabled={suspended || state.timeoutsUsed[side]}
        onClick={() => onEvent({ type: 'timeout.taken', side })}
      >
        {t('scorer.ref.timeout')}
      </Button>
      {next ? (
        <CardButton card={next} surface={surface} disabled={suspended} onClick={() => card(next)} />
      ) : null}
      <CardButton card="red" surface={surface} disabled={suspended} onClick={() => card('red')} />
    </section>
  );
}
